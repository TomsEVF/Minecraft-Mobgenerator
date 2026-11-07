'use strict';

/* =====================================================================
 * Datapack erzeugen
 *
 * buildDatapack() liefert alle Dateien des Datapacks und die Prüfung vor dem Export:
 *   { files: [[pfad, inhalt], …], problems: [['err' | 'warn' | 'ok', text], …] }
 * Fehler ('err') blockieren den Export, Hinweise ('warn') nicht.
 *
 * Das Datapack ist reines Vanilla (Funktionen, Loot-Tables, Scoreboard, Marker) und
 * wird für die oben gewählte Version geschrieben – ab 1.21.5.
 * ===================================================================== */

// Alles, was sich zwischen den Versionen an der Befehlsschreibweise ändert, steht hier.
// (Ordnernamen seit 1.21 in der Einzahl.)
const DP_VERSION = {
    functionDir: () => 'function',
    lootDir: () => 'loot_table'
};

function datapackFolder() {
    return `data/${dpNamespace()}`;
}

function buildDatapack() {
    if (typeof syncMobEntry === 'function') syncMobEntry();
    const problems = [];
    const files = new Map();
    const add = (path, content) => {
        if (files.has(path)) problems.push(['err', tr`Die Datei ${path} würde doppelt entstehen.`]);
        files.set(path, content);
    };
    const dp = state.datapack;

    // ---------- Grundprüfungen ----------
    if (!datapackSupported()) {
        problems.push(['err', tr`Datapacks erzeugt der Generator erst ab Minecraft ${DP_MIN_VERSION}. Wähle oben eine neuere Version.`]);
    }
    if (!NS_RE.test(dp.namespace || '')) problems.push(['err', tr('Datapack-Einstellungen: Der Namespace darf nur a–z, 0–9, _ . - enthalten.')]);
    else if (dp.namespace === 'minecraft') problems.push(['err', tr('Datapack-Einstellungen: Der Namespace „minecraft“ ist für Minecraft selbst reserviert – nimm einen eigenen, z. B. pvp_event.')]);
    if (!String(dp.name || '').trim()) problems.push(['warn', tr('Datapack-Einstellungen: Gib dem Datapack einen Namen.')]);

    // ---------- pack.mcmeta ----------
    add('pack.mcmeta', packMcmeta(String(dp.beschreibung || '').trim() || String(dp.name || '').trim() || dpNamespace()) + '\n');

    // ---------- Loot-Tables ----------
    const seen = new Map();
    for (const t of state.tables) {
        const id = tableId(t);
        if (seen.has(id)) { problems.push(['err', tr`Zwei Loot-Tables heißen „${id}“ – gib einer einen anderen Pfad.`]); continue; }
        seen.set(id, t);
        for (const [cls, msg] of validate(t)) {
            if (cls === 'ok') continue;
            problems.push([cls, tr`Loot-Table ${id}: ${msg}`]);
        }
        const [ns, path] = [tableNs(t), t.path];
        add(`data/${ns}/${DP_VERSION.lootDir()}/${path}.json`, tableJson(t) + '\n');
    }

    // ---------- weitere Teile (Funktionen, Mobs, Gebiete …) ----------
    for (const part of DATAPACK_PARTS) part({ add, problems, files });

    return { files: [...files.entries()], problems };
}

// Weitere Teile tragen sich hier ein: fn({ add, problems, files })
const DATAPACK_PARTS = [];

function datapackFileName() {
    return `${dpNamespace()}.zip`;
}

function downloadDatapack() {
    const { files, problems } = buildDatapack();
    const errs = problems.filter(p => p[0] === 'err');
    if (errs.length) {
        alert(tr('Das Datapack hat noch Fehler und wird nicht erzeugt:\n\n') + errs.map(p => '• ' + p[1]).join('\n'));
        return false;
    }
    const blob = Zip.build(files);
    const a = h('a', { href: URL.createObjectURL(blob), download: datapackFileName() });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(tr`${datapackFileName()} heruntergeladen – ${files.length} Dateien`);
    return true;
}

/* ---------- Hilfen für Funktionsdateien ---------- */
// Kopfzeile jeder erzeugten .mcfunction
function fnHeader(what) {
    return `# ${what}\n# ${tr`erstellt mit Minecraft Tools (${versionLabel()})`}\n`;
}
// Liste von Befehlen → Dateiinhalt (ohne führenden „/“, leere Einträge fallen weg)
function fnBody(lines) {
    return lines.flat(Infinity).filter(l => l != null && l !== false && l !== '').map(l => String(l).replace(/^\//, '')).join('\n') + '\n';
}
