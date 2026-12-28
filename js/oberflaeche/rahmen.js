'use strict';

/* =====================================================================
 * Rahmen: Kopfzeile, fünf Bereiche, Projektmenü, Suche (⌘K), Hinweise, Export
 *
 * Bereiche und Ansichten: Karte (map) · Tags (tags) · Bibliothek (library, darin loot, mob, blocks, events) · Runde (assembly) · Geschichte (story).
 * showView(name) wechselt die Ansicht; der Bereich darüber ergibt sich daraus. Jede Ansicht trägt sich in viewRenderers ein.
 * ===================================================================== */

const BEREICHE = [
    ['map', tr('Karte'), 'filled_map', tr('Was ist wo in der Welt?')],
    ['tags', tr('Tags'), 'name_tag', tr('Was passiert mit allem, das einen Tag hat?')],
    ['library', tr('Bibliothek'), 'bookshelf', tr('Loot-Tables, Mobs, Wellen, Bausteine und Kits')],
    ['assembly', tr('Runde'), 'clock', tr('Ablauf, Spielregeln, Regeln')],
    ['story', tr('Geschichte'), 'writable_book', tr('Hintergrund und Entwürfe, die dazu passen')]
];
const VIEWS = ['map', 'tags', 'library', 'loot', 'mob', 'blocks', 'events', 'assembly', 'story'];
const VIEW_BEREICH = { loot: 'library', mob: 'library', blocks: 'library', events: 'library' };
const viewRenderers = {};
let aktiveAnsicht = 'map';

function showView(name) {
    if (!VIEWS.includes(name)) name = 'map';
    menueZu();
    aktiveAnsicht = name;
    for (const v of VIEWS) $('#view-' + v).hidden = v !== name;
    const bereich = VIEW_BEREICH[name] || name;
    document.querySelectorAll('.tab').forEach(t => {
        t.classList.toggle('on', t.dataset.view === bereich);
        t.setAttribute('aria-selected', String(t.dataset.view === bereich));
    });
    try { localStorage.setItem('tools.view', name); } catch { /* egal */ }
    viewRenderers[name]?.();
    renderKopf();
    window.scrollTo(0, 0);
}
const currentView = () => aktiveAnsicht;
// Alles neu zeichnen (nach dem Laden eines Projekts und nach „Rückgängig“)
function renderAllViews() {
    renderSettings();
    refresh();
    if (aktiveAnsicht !== 'loot') viewRenderers[aktiveAnsicht]?.();
    renderKopf();
}
// Zuletzt geöffnete Ansicht wieder zeigen (siehe main.js)
function showLastView() {
    let view = 'map';
    try { view = localStorage.getItem('tools.view') || 'map'; } catch { /* egal */ }
    showView(view);
}

/* ---------- Kopfzeile ---------- */
const TASTE = /Mac|iP(hone|ad)/.test(navigator.platform || '') ? '⌘' : tr('Strg+');
function projektMenue(el) {
    const welt = state.welt.modell;
    menueAn(el, [
        { text: tr('Projekt öffnen …'), tun: () => $('#btn-load').click() },
        { text: tr('Projekt speichern'), rechts: TASTE + 'S', tun: saveProjectFile },
        { text: tr('Als Kopie speichern …'), tun: saveProjectCopy },
        { text: tr('Neues Projekt …'), tun: newProject },
        '-',
        { text: welt ? tr('Neuen Welt-Export laden …') : tr('Welt-Export laden …'), tun: pickWeltExport },
        { text: state.welt.lootStellen.length ? tr('Loot-Stellen abgleichen (CSV) …') : tr('Loot-Stellen importieren (CSV) …'), tun: pickLootCsv },
        '-',
        { text: tr('Name, Namespace, Sprache …'), tun: openDatapack },
        { text: tr('Mit Sprachmodell verbinden …'), rechts: verb.stand === 'verbunden' ? tr('Verbunden') : '', tun: openVerbindung },
        { text: tr('Einstellungen …'), rechts: state.version, tun: () => openSettings('oberflaeche') },
        { text: uiPrefs.theme === 'hell' ? tr('Dunkles Design') : tr('Helles Design'), tun: designWechseln },
        { text: tr('Anleitung'), rechts: 'F1', tun: () => openGuide(guideStartFor(currentView())) }
    ], [h('b', null, state.datapack.name || 'Datapack'), `${dpNamespace()} · Minecraft ${state.version}`]);
}
function designWechseln() {
    uiPrefs.theme = document.documentElement.dataset.theme === 'light' ? 'dunkel' : 'hell';
    saveUiPrefs();
    viewRenderers[aktiveAnsicht]?.();
}

/* ---------- Hinweise: was fehlt noch? ---------- */
function hinweisListe() {
    const out = [], st = tagStand();
    const offen = st.dinge.filter(d => d.k === 'loot' && d.obj.ausgeblendet !== true && !dingFolge(d.key).loot && !dingFolge(d.key).deko);
    if (offen.length) out.push({ text: tr`${nf(offen.length)} Loot-Stellen bekommen nichts`, tun: () => karteWaehlen(offen.map(d => d.key)) });
    for (const t of state.welt.tags) {
        if (!t.tut.length) out.push({ text: tr`„${t.name}“ bewirkt noch nichts`, tun: () => oeffneTag(t.id) });
        else if (!st.zahl[t.id] && !t.orte.length && !t.tut.every(w => w.art === 'regel')) out.push({ text: tr`„${t.name}“ hat noch nichts zugeordnet`, tun: () => oeffneTag(t.id) });
    }
    return out;
}
const exportStand = { fehler: 0, warnungen: 0 };
const pruefeExport = debounce(() => {
    if (!datapackSupported()) return;
    const { problems } = buildDatapack();
    exportStand.fehler = problems.filter(p => p[0] === 'err').length;
    exportStand.warnungen = problems.filter(p => p[0] === 'warn').length;
    renderKopfZahlen();
}, 1200);
function hinweisMenue(el) {
    const l = hinweisListe(), karte = kartenPruefung(mapUI.dim).filter(e => e.stufe !== 'info');
    menueAn(el, [
        ...l.slice(0, 12), l.length > 12 ? h('div', { class: 'm-hinweis' }, tr`… und ${l.length - 12} weitere`) : null, '-',
        karte.length ? { text: tr('Prüfung der Karte'), rechts: karte.length, unter: karte.slice(0, 14).map(e => ({ text: e.text, tun: () => { showView('map'); pruefZeigen(e); } })) } : null,
        exportStand.fehler + exportStand.warnungen ? { text: tr('Prüfung vor dem Export'), rechts: exportStand.fehler + exportStand.warnungen, tun: openDatapack } : null
    ], [h('b', null, tr('Hinweise')), tr('Klick springt zur Stelle')]);
}
function renderKopf() {
    if ($('#projekt-name')) $('#projekt-name').textContent = state.datapack.name || 'Datapack';
    renderKopfZahlen();
    pruefeExport();
}
function renderKopfZahlen() {
    const el = $('#btn-hinweise');
    if (!el) return;
    const n = hinweisListe().length + exportStand.fehler;
    el.hidden = !n;
    el.replaceChildren(h('span', { class: 'punkt-warn' + (exportStand.fehler ? ' err' : '') }), n === 1 ? tr('1 Hinweis') : tr`${n} Hinweise`);
}
// Zahlen oben nach jeder Änderung nachziehen (saveState ruft das auf)
const kopfBald = debounce(() => { if (document.getElementById('btn-hinweise')) renderKopf(); }, 400);

/* ---------- Suche ---------- */
function suchZiele() {
    const st = tagStand(), w = state.welt, ziele = [];
    const dazu = (text, art, tun, el) => ziele.push({ text, art, tun, el });
    for (const [v, l] of BEREICHE) dazu(tr`Gehe zu ${l}`, tr('Bereich||Seite'), () => showView(v));
    for (const t of w.tags) dazu(t.name, tr('Tag||Etikett'), () => oeffneTag(t.id), schild(t));
    for (const o of st.orte.liste) dazu(o.name, tr('Ort'), () => ortZeigen(o.key));
    for (const t of state.tables) dazu(tableId(t), 'Loot-Table', () => { selectTable(t.id); showView('loot'); });
    for (const e of state.mobs) dazu(mobEntryLabel(e), tr('Mob'), () => { state.currentMob = e.id; setMobFromEntry(); showView('mob'); });
    for (const g of w.gebiete) dazu(g.name || g.id, tr('Wellen'), () => openGebietEditor(g.id));
    for (const b of state.bausteine) dazu(b.name || b.id, tr('Baustein'), () => { state.currentBlock = b.id; showView('blocks'); });
    for (const r of state.regeln) dazu(regelName(r), tr('Regel'), () => openRegel(r.id));
    for (const [k, l] of RUNDE_ZIELE()) dazu(l, tr('Runde'), () => openRunde(k));
    for (const f of w.filter) dazu(f.name, tr('Filter'), () => { showView('map'); filterSetzen(clone(f.f)); });
    const arten = new Map();
    for (const d of st.dinge) arten.set(d.art, (arten.get(d.art) || 0) + 1);
    for (const [a, n] of arten) dazu(tr`Alle auswählen: ${artLabel(a)}`, nf(n), () => karteWaehlen(st.dinge.filter(d => d.art === a).map(d => d.key)));
    dazu(tr('Alles ohne Tag auswählen'), nf(st.dinge.filter(d => !dingTags(d.key).length).length), () => karteWaehlen(tagStand().dinge.filter(d => !dingTags(d.key).length).map(d => d.key)));
    dazu(tr('Datapack exportieren'), tr('Befehl'), openDatapack);
    dazu(tr('Helles oder dunkles Design'), tr('Befehl'), designWechseln);
    dazu(tr('Einstellungen'), tr('Befehl'), () => openSettings());
    dazu(tr('Mit Sprachmodell verbinden'), tr('Befehl'), openVerbindung);
    dazu(tr('Anleitung'), tr('Befehl'), () => openGuide(guideStartFor(currentView())));
    return ziele;
}
function openSuche() {
    if ($('.befehl')) return;
    menueZu();
    const ziele = suchZiele();
    const zu = () => { schleier.remove(); box.remove(); };
    const ein = h('input', { type: 'text', placeholder: tr('Suchen oder Befehl eingeben'), 'aria-label': tr('Suchen'), spellcheck: 'false' });
    const liste = h('div', { class: 'treffer' });
    const malen = () => {
        const q = ein.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let l = ziele.filter(z => q.every(w => z.text.toLowerCase().includes(w)));
        if (q.length) l = l.sort((a, b) => b.text.toLowerCase().startsWith(q[0]) - a.text.toLowerCase().startsWith(q[0]));
        // Koordinaten: „120 -45“ oder „120 64 -45“
        const m = ein.value.trim().match(/^(-?\d+)[\s,/]+(?:(-?\d+)[\s,/]+)?(-?\d+)$/);
        if (m) l = [{ text: tr`Karte bei ${m[1]} / ${m[3]}`, art: tr('Koordinaten'), tun: () => karteHin(+m[1], +m[3]) }, ...l];
        // Dinge mit passendem Namen (eigene Namen von Mobs und Truhen)
        if (q.length && q[0].length > 1) {
            const d = tagStand().dinge.filter(x => x.obj.name && q.every(w => x.obj.name.toLowerCase().includes(w))).slice(0, 6);
            l = [...l, ...d.map(x => ({ text: `${dingName(x)} · ${x.x} / ${x.y} / ${x.z}`, art: x.k === 'mob' ? tr('Mob') : tr('Loot-Stelle'), tun: () => { karteWaehlen([x.key]); } }))];
        }
        liste.replaceChildren(...l.slice(0, 14).map(z => h('button', { type: 'button', class: 'm', onclick: () => { zu(); z.tun(); } }, z.el || h('span', { class: 'm-text' }, z.text), h('span', { class: 'rechts' }, z.art))),
            l.length ? '' : h('div', { class: 'm-hinweis' }, tr('Nichts gefunden')));
    };
    const schleier = h('div', { class: 'schleier', onclick: zu });
    const box = h('div', { class: 'befehl', role: 'dialog', 'aria-label': tr('Suche'), onkeydown: ev => {
        const b = [...liste.querySelectorAll('button')], i = b.indexOf(document.activeElement);
        if (ev.key === 'Escape') { zu(); ev.stopPropagation(); }
        if (ev.key === 'ArrowDown') { b[Math.min(i + 1, b.length - 1)]?.focus(); ev.preventDefault(); }
        if (ev.key === 'ArrowUp') { (i > 0 ? b[i - 1] : ein).focus(); ev.preventDefault(); }
        if (ev.key === 'Enter' && document.activeElement === ein) b[0]?.click();
    } }, ein, liste);
    ein.addEventListener('input', malen);
    malen();
    document.body.append(schleier, box);
    ein.focus();
}

/* ---------- Tastatur in allen Bereichen ---------- */
function globalKeys(ev) {
    if (ev.key === 'F1') { ev.preventDefault(); if (!$('#modal-root').children.length) openGuide(guideStartFor(currentView())); return; }
    if (!(ev.metaKey || ev.ctrlKey)) return;
    const k = ev.key.toLowerCase();
    if (k === 'k') { ev.preventDefault(); openSuche(); return; }
    if (k === 's') { ev.preventDefault(); saveProjectFile(); return; }
    // in Textfeldern macht der Browser selbst rückgängig
    if (ev.target.closest?.('input[type=text],input[type=number],textarea') || $('#modal-root').children.length) return;
    if (k === 'z') { ev.preventDefault(); verlaufZurueck(ev.shiftKey); }
    if (k === 'y') { ev.preventDefault(); verlaufZurueck(true); }
}

function initRahmen() {
    viewRenderers.loot = () => { renderSettings(); refresh(); };
    viewRenderers.mob = () => renderMobView();
    $('#brand-icon').append(icon('grass_block', { eager: true }));
    for (const [v, , , titel] of BEREICHE) { const t = $('#tab-' + v); t.title = titel; t.addEventListener('click', () => showView(v)); }
    $('#btn-projekt').addEventListener('click', ev => projektMenue(ev.currentTarget));
    $('#btn-suche').addEventListener('click', openSuche);
    $('#btn-suche kbd').textContent = TASTE + 'K';
    $('#btn-hinweise').addEventListener('click', ev => hinweisMenue(ev.currentTarget));
    $('#btn-zurueck').addEventListener('click', () => verlaufZurueck());
    $('#btn-vor').addEventListener('click', () => verlaufZurueck(true));
    document.addEventListener('keydown', globalKeys);
    versionListeners.push(() => { if (aktiveAnsicht !== 'loot') viewRenderers[aktiveAnsicht]?.(); renderKopf(); });
    verlaufLeeren();
}
