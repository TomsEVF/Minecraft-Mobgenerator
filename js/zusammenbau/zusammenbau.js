'use strict';

/* =====================================================================
 * Bereich Zusammenbau
 *
 * Links: Datapack-Einstellungen · Mitte: Loot-Stellen, Ablauf und Verweise auf Karte und Ereignisse (je ein Abschnitt,
 * siehe ASSEMBLY_SECTIONS) · Rechts: Prüfung vor dem Export, Dateien, Download als ZIP.
 * Nutzt Bausteine aus loot/loot.js (h, field, textInput …) und kern/projekt.js / datapack/datapack.js.
 * ===================================================================== */

// Abschnitte der Mitte: { key, render() → Element } – weitere Teile tragen sich hier ein
const ASSEMBLY_SECTIONS = [];
const asmOpen = new Set(['loot', 'ablauf']);

const asmChanged = debounce(() => { saveState(); renderAsmOutput(); }, 150);

function renderAssembly() {
    renderAsmSettings();
    renderAsmMain();
    renderAsmOutput();
}

/* ---------- Datapack-Einstellungen ---------- */
function renderAsmSettings() {
    const el = $('#asm-settings');
    if (!el) return;
    const dp = state.datapack;
    el.replaceChildren(
        h('h2', null, h('span', { class: 'step-no' }, '1'), tr('Datapack-Einstellungen'), infoBtn(HELP_DP.settings, tr('Datapack-Einstellungen'))),
        explain(tr('Name und Namespace gelten für das ganze Projekt. Loot-Tables ohne eigenen Namespace und alle Funktionen landen in diesem Namespace.')),
        field(tr('Name'), textInput(dp, 'name', { ch: asmChanged, placeholder: 'PvP-Event' }), tr('Nur für dich – wird als Beschreibung genutzt, wenn du unten keine eingibst')),
        field(tr('Namespace'), textInput(dp, 'namespace', {
            placeholder: 'pvp_event',
            transform: v => v.toLowerCase().replace(/\s+/g, '_'),
            ch: () => { asmChanged(); renderAsmNsHint(); }
        }), h('span', { id: 'asm-ns-hint' }), HELP.namespace),
        field(tr('Beschreibung'), textInput(dp, 'beschreibung', { ch: asmChanged, placeholder: tr('z. B. PvP-Runde mit Burg und Mine') }), tr('Erscheint in /datapack list und in der Datapack-Auswahl')),
        field(tr('Sprache der Ansagen'), seg(dp, 'sprache', [['de', 'Deutsch'], ['en', 'English']], { ch: asmChanged }),
            tr('In dieser Sprache schreibt das Datapack Titel, Chat-Nachrichten und Countdown. Umschalten während der Runde geht nicht.'), HELP_DP.sprache),
        h('div', { class: 'hint', style: 'margin-top:4px' }, tr('Funktionen aufrufen mit '), h('code', { class: 'mono' }, `/function ${dpNamespace()}:start`)));
    renderAsmNsHint();
}

function renderAsmNsHint() {
    const el = $('#asm-ns-hint');
    if (!el) return;
    const ns = state.datapack.namespace || '';
    const ok = NS_RE.test(ns) && ns !== 'minecraft';
    el.className = ok ? 'hint explain-inline' : 'hint';
    el.replaceChildren(ok ? tr('Nur a–z, 0–9, _ . -') : h('span', { style: 'color:var(--danger)' },
        ns === 'minecraft' ? tr('„minecraft“ ist reserviert') : tr('Nur Kleinbuchstaben, Zahlen und _ . - erlaubt')));
}

/* ---------- Mitte ---------- */
function asmSection(key, title, sub, content, help) {
    const d = h('details', { class: 'esec', open: asmOpen.has(key) || undefined },
        h('summary', null, title, help ? infoBtn(help, title) : null, sub ? h('span', { class: 'sub' }, sub) : null),
        h('div', { class: 'esec-body' }, content));
    d.addEventListener('toggle', () => { d.open ? asmOpen.add(key) : asmOpen.delete(key); });
    return d;
}

function renderAsmMain() {
    const el = $('#asm-main');
    if (!el) return;
    if (!datapackSupported()) {
        el.replaceChildren(explain(tr`Der Datapack-Teil (Zusammenbau und Bausteine) funktioniert ab Minecraft ${DP_MIN_VERSION}. Wähle in den Einstellungen (⚙ oben rechts) eine neuere Version – Loot-Tables und Mobs gehen weiterhin für jede Version.`));
        return;
    }
    el.replaceChildren(
        explain(tr('Hier entsteht die Runde: welche Truhe was bekommt, wo Mobs erscheinen und was wann passiert. Rechts siehst du, was im Datapack landet, und lädst es herunter.')),
        ...[...ASSEMBLY_SECTIONS].sort((a, b) => (a.order || 0) - (b.order || 0)).map(s => s.render()));
}

/* ---------- Rechts: Prüfung und Export ---------- */
function renderAsmOutput() {
    const el = $('#asm-output');
    if (!el) return;
    const { files, problems } = buildDatapack();
    const errs = problems.filter(p => p[0] === 'err');
    const list = problems.length ? problems : [['ok', tr`Alles in Ordnung – bereit für ${versionLabel()}.`]];
    // Fehler zuerst
    list.sort((a, b) => ({ err: 0, warn: 1, ok: 2 })[a[0]] - ({ err: 0, warn: 1, ok: 2 })[b[0]]);
    const tree = files.map(([p]) => p).sort();
    el.replaceChildren(
        h('div', { class: 'output-head' },
            h('h2', null, h('span', { class: 'step-no' }, '3'), tr('Datapack'), infoBtn(HELP_DP.export, tr('Datapack'))),
            h('div', { class: 'output-actions' },
                h('button', { class: 'btn btn-small btn-primary', disabled: errs.length ? true : null, onclick: downloadDatapack }, tr('ZIP herunterladen')))),
        h('div', { class: 'path-box' }, '📦 ', h('b', null, datapackFileName()), tr` · ${files.length} Dateien`),
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Prüfung vor dem Export')),
        h('ul', { class: 'warnings' }, list.slice(0, 60).map(([c, t]) => h('li', { class: c }, t)),
            list.length > 60 ? h('li', { class: 'warn' }, tr`… und ${list.length - 60} weitere`) : null),
        h('details', { class: 'box', open: true },
            h('summary', null, tr('Dateien im Datapack')),
            h('pre', { class: 'g-tree asm-tree' }, tree.join('\n'))),
        h('details', { class: 'box' },
            h('summary', null, tr('So installierst du das Datapack')),
            h('ol', { class: 'hint', style: 'padding-left:18px;margin:0' },
                h('li', null, tr('ZIP herunterladen (nicht entpacken)')),
                h('li', null, tr('In den Ordner '), h('span', { class: 'mono' }, 'world/datapacks/'), tr(' deines Servers legen')),
                h('li', null, tr('Im Spiel oder in der Konsole '), h('span', { class: 'mono' }, '/reload'), tr(' ausführen')),
                h('li', null, tr('Mit '), h('span', { class: 'mono' }, '/datapack list'), tr(' prüfen, ob es aktiv ist'))),
            h('p', { class: 'hint', style: 'margin:8px 0 0' }, tr('Mit dem Minecraft Server Panel: unter Datapacks → Hochladen. Die Knöpfe aus panel.json (Runde starten, Loot befüllen, Wellen auslösen …) erscheinen dann dort.'))));
}

// Die Karte hat einen eigenen Tab – hier nur der Weg dorthin
ASSEMBLY_SECTIONS.push({ key: 'karte', order: 0, render: () => {
    const w = state.welt;
    return h('div', { class: 'esec map-link' },
        h('div', { class: 'map-link-in' }, icon('filled_map', { eager: true }),
            h('div', { style: 'flex:1' }, h('b', null, tr('Karte')),
                h('div', { class: 'hint' }, tr`Gebiete zeichnen, Loot-Stellen auf der Karte zuordnen und die Runde planen · ${visibleSpots().length} Loot-Stellen, ${w.gebiete.length} Gebiete, ${(w.planung || []).length} Notizen/Zonen/Wege`)),
            h('button', { class: 'btn btn-accent', onclick: () => showView('map') }, tr('Karte öffnen →'))));
} });

// Spawn-Gebiete haben einen eigenen Tab (Ereignisse) – hier nur der Weg dorthin
ASSEMBLY_SECTIONS.push({ key: 'gebiete', order: 2, render: () => {
    const list = state.welt.gebiete;
    return h('div', { class: 'esec map-link' },
        h('div', { class: 'map-link-in' }, icon('spawner', { eager: true }),
            h('div', { style: 'flex:1' }, h('b', null, tr('Ereignisse: Spawn-Gebiete & Wellen')),
                h('div', { class: 'hint' }, list.length ? list.map(g => `${g.name || g.id} (${gebietSummary(g)})`).join(' · ') : tr('Noch keine – Burg-Verteidigung, Dorf-Raid, Hinterhalt …'))),
            h('button', { class: 'btn btn-accent', onclick: () => showView('events') }, tr('Ereignisse öffnen →'))));
} });

function initAssembly() {
    $('#asm-download').addEventListener('click', downloadDatapack);
    viewRenderers.assembly = renderAssembly;
}
