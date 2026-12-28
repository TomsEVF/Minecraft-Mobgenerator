'use strict';

/* =====================================================================
 * Export: Name, Namespace und Sprache des Datapacks, Prüfung, Dateien und Download
 *
 * openDatapack() öffnet das Fenster (Knopf „Datapack exportieren“). Die Runde selbst: oberflaeche/runde.js.
 * Nutzt Bausteine aus loot/loot.js (h, field, textInput …) und kern/projekt.js / datapack/datapack.js.
 * ===================================================================== */

const asmChanged = debounce(() => { saveState(); renderAsmOutput(); }, 150);

function openDatapack() {
    menueZu();
    if (!datapackSupported()) { toast(tr`Datapacks gehen ab Minecraft ${DP_MIN_VERSION}.`); return; }
    openModal({ title: tr('Datapack exportieren'), iconEl: icon('grass_block'), wide: true,
        body: h('div', { class: 'export-fenster' }, h('div', { id: 'asm-settings' }), h('div', { id: 'asm-output' })), onClose: () => { renderKopf(); viewRenderers[currentView()]?.(); } });
    renderAsmSettings();
    renderAsmOutput();
}

/* ---------- Datapack-Einstellungen ---------- */
function renderAsmSettings() {
    const el = $('#asm-settings');
    if (!el) return;
    const dp = state.datapack;
    el.replaceChildren(
        h('div', { class: 'section-label' }, tr('Einstellungen'), infoBtn(HELP_DP.settings, tr('Datapack-Einstellungen'))),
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
        checkInput(dp, 'testhilfen', tr('Test-Hilfen einbauen'), { ch: asmChanged, help: HELP_DP.testhilfen }),
        h('div', { class: 'hint' }, tr('Für den Probelauf: Protokoll im Chat, welche Regel wann auslöst, und jede Regel per Klick auslösen. Vor der echten Runde wieder abschalten.')),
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

// Welche Knöpfe kommen in panel.json? Nach Gruppen, jeder einzeln und jede Gruppe im Ganzen abwählbar
let panelOffen = false;
function panelAuswahl(knoepfe) {
    if (!knoepfe.length) return null;
    const dp = state.datapack, ohne = new Set(dp.panelOhne || []), gruppen = new Map();
    for (const k of knoepfe) { if (!gruppen.has(k.gruppe)) gruppen.set(k.gruppe, []); gruppen.get(k.gruppe).push(k); }
    const setzen = (liste, an) => {
        for (const k of liste) if (an) ohne.delete(panelPfad(k)); else ohne.add(panelPfad(k));
        dp.panelOhne = [...ohne];
        saveState();
        renderAsmOutput();
    };
    const haken = (liste, text, extra = {}) => {
        const an = liste.filter(k => !ohne.has(panelPfad(k))).length;
        const box = h('input', { type: 'checkbox', checked: an === liste.length ? true : null, onchange: ev => setzen(liste, ev.target.checked) });
        box.indeterminate = an > 0 && an < liste.length;
        return h('label', { class: 'check', ...extra }, box, text);
    };
    const n = knoepfe.filter(k => !ohne.has(panelPfad(k))).length;
    return h('details', { class: 'box', open: panelOffen ? true : null, ontoggle: ev => { panelOffen = ev.target.open; } },
        h('summary', null, tr`Knöpfe im Server-Panel (${n} von ${knoepfe.length})`),
        h('p', { class: 'hint', style: 'margin:0 0 8px' }, tr('Was hier abgewählt ist, bekommt im Panel keinen Knopf. Die Funktion bleibt im Datapack und lässt sich mit /function aufrufen.')),
        [...gruppen].map(([name, liste]) => h('div', { style: 'margin-bottom:10px' },
            haken(liste, h('b', null, name)),
            h('div', { style: 'margin-left:24px' }, liste.map(k => haken([k], k.name, { title: k.funktion, style: 'display:flex' }))))));
}

/* ---------- Rechts: Prüfung und Export ---------- */
function renderAsmOutput() {
    const el = $('#asm-output');
    if (!el) return;
    const { files, problems, knoepfe } = buildDatapack();
    const errs = problems.filter(p => p[0] === 'err');
    const list = problems.length ? problems : [['ok', tr`Alles in Ordnung – bereit für ${versionLabel()}.`]];
    // Fehler zuerst
    list.sort((a, b) => ({ err: 0, warn: 1, ok: 2 })[a[0]] - ({ err: 0, warn: 1, ok: 2 })[b[0]]);
    const tree = files.map(([p]) => p).sort();
    el.replaceChildren(
        h('div', { class: 'output-head' },
            h('div', { class: 'section-label', style: 'margin:0' }, tr('Prüfung und Download'), infoBtn(HELP_DP.export, tr('Datapack'))),
            h('div', { class: 'output-actions' },
                h('button', { class: 'btn btn-primary', disabled: errs.length ? true : null, onclick: downloadDatapack }, tr('ZIP herunterladen')))),
        h('div', { class: 'path-box' }, '📦 ', h('b', null, datapackFileName()), tr` · ${files.length} Dateien`),
        h('ul', { class: 'warnings' }, list.slice(0, 60).map(([c, t]) => h('li', { class: c }, t)),
            list.length > 60 ? h('li', { class: 'warn' }, tr`… und ${list.length - 60} weitere`) : null),
        panelAuswahl(knoepfe),
        h('details', { class: 'box' },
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

function initAssembly() {
    $('#asm-download').addEventListener('click', openDatapack);
    viewRenderers.assembly = renderAsmMain;
}
