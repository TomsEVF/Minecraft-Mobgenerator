'use strict';

/* =====================================================================
 * Bereich Runde: Ablauf als Zeitstrahl, Spielregeln, Regeln, was aus den Tags dazukommt
 *
 * Die Kästen mit den Einstellungen kommen aus zusammenbau/spiel.js (spielKaesten), die Regeln aus zusammenbau/regeln.js.
 * renderAsmMain() zeichnet die Seite; so rufen es auch die Editoren nach einer Änderung auf.
 * ===================================================================== */

const rundeUI = { seite: 'ablauf', phase: 'lobby' };
// Abschnitte des Zeitstrahls: [key, Name, Kästen, an?, Untertitel]
const PHASEN = [
    ['lobby', tr('Lobby'), ['lobby'], sp => sp.lobby.an, sp => tr`ab ${sp.lobby.min} Spielern`],
    ['start', tr('Start'), ['start'], sp => sp.start.an, sp => (sp.start.gleiter ? tr`${sp.start.countdown} s, dann gleiten` : tr`Countdown ${sp.start.countdown} s`)],
    ['kit', tr('Kit'), ['kit'], sp => sp.kits.length > 0, sp => (sp.start.an && sp.start.kitNachLandung ? tr('nach der Landung') : tr`${sp.kits.length} Kits`)],
    ['schutz', tr('Schutzzeit'), ['schutzzeit'], sp => sp.schutzzeit.an || sp.start.an, sp => (sp.schutzzeit.an ? tr`${sp.schutzzeit.sekunden} s kein PvP` : tr`PvP ${sp.start.pvpNach} s nach Landung`)],
    ['kampf', tr('Kampf'), ['sieg', 'kills', 'ortung'], sp => sp.sieg.an || sp.kills.an || !!sp.ortung.art, sp => (sp.sieg.an ? (num(sp.sieg.leben, 1) > 1 ? tr`${sp.sieg.leben} Leben` : tr('1 Leben')) : tr('ohne Sieg'))],
    ['grenze', tr('Weltgrenze'), [], () => grenzen().length > 0, () => (grenzen().length === 1 ? grenzen()[0].name : tr`${grenzen().length} Bausteine`)],
    ['ende', tr('Ende||Runde'), ['zeitlimit', 'runde'], sp => sp.zeitlimit.an, sp => tr`nach ${sp.zeitlimit.minuten} Min.`]
];
const IMMER = ['modus', 'regeln', 'anzeige', 'verboten'];
const SPIEL_NAMEN = { lobby: tr('Lobby'), start: tr('Startpaket'), kit: tr('Startausrüstung (Kit)'), schutzzeit: tr('Schutzzeit'), sieg: tr('Leben, Respawn & Sieg'), kills: tr('Belohnung für Kills'), ortung: tr('Ortung von Gegnern'),
    zeitlimit: tr('Zeitlimit & Sudden Death'), runde: tr('Rundenmodus'), modus: tr('Spielmodus & Teams'), regeln: tr('Spielregeln & Schwierigkeit'), anzeige: tr('Anzeige'), verboten: tr('Verbotene Items') };
const RUNDE_ZIELE = () => Object.entries(SPIEL_NAMEN);
const grenzen = () => state.bausteine.filter(b => b.typ === 'weltgrenze');

// Einen Kasten der Spiel-Einstellungen oder eine Seite öffnen
function openRunde(key) {
    const p = PHASEN.find(x => x[0] === key || x[2].includes(key));
    if (IMMER.includes(key)) rundeUI.seite = 'immer'; else if (p) { rundeUI.seite = 'ablauf'; rundeUI.phase = p[0]; } else rundeUI.seite = key;
    if (SPIEL_NAMEN[key]) spielOpen.add(key);
    showView('assembly');
    setTimeout(() => $(`#asm-main .spiel-box[data-key="${key}"]`)?.scrollIntoView({ block: 'nearest' }), 40);
}

function rundeAblauf() {
    const sp = state.spiel, p = PHASEN.find(x => x[0] === rundeUI.phase) || PHASEN[0];
    const wahl = x => { rundeUI.phase = x[0]; if (x[2][0]) spielOpen.add(x[2][0]); renderAsmMain(); };
    return [
        h('p', null, tr('Klick auf einen Abschnitt, um ihn einzustellen.')),
        h('div', { class: 'strang' }, PHASEN.map(x => { const an = !!x[3](sp); return h('button', { type: 'button', class: 'phase' + (an ? ' ein' : '') + (x === p ? ' an' : ''), 'aria-pressed': String(x === p), onclick: () => wahl(x) }, h('b', null, x[1]), h('span', null, an ? x[4](sp) : tr('aus'))); })),
        p[2].length ? spielKaesten(p[2]) : null,
        p[0] === 'grenze' ? rundeGrenze() : null,
        rundeZeitleiste()
    ];
}
function rundeGrenze() {
    const l = grenzen();
    return h('div', { class: 'herkunft' },
        l.map(b => { const r = state.regeln.filter(x => x.an && x.dann.some(d => d.art === 'baustein' && d.baustein === b.id)); return h('div', { class: 'w-zeile' }, icon('barrier'), h('span', null, h('b', null, b.name), h('div', { class: 'hint' }, r.length ? r.map(regelName).join(', ') : tr('noch in keiner Regel'))), h('span', { class: 'spacer' }),
            h('button', { class: 'btn btn-small', onclick: () => { state.currentBlock = b.id; showView('blocks'); } }, tr('Bearbeiten'))); }),
        h('div', { class: 'w-zeile' }, h('span', { style: 'color:var(--text-2)' }, tr('Die Weltgrenze ist ein Baustein: Startgröße und Phasen, in denen sie schrumpft. Eine Regel startet sie.')), h('span', { class: 'spacer' }),
            h('button', { class: 'btn btn-small', onclick: () => {
                const b = newBlock('weltgrenze');
                b.id = uniqueId(state.bausteine, 'weltgrenze');
                state.bausteine.push(b);
                const r = regelAnlegen({ wenn: { ...newRegel().wenn, art: 'start' }, dann: [{ ...newDann('baustein'), baustein: b.id, phase: b.phasen.length ? 'alle' : '' }] }, tr('Weltgrenze'));
                saveState();
                state.currentBlock = b.id;
                showView('blocks');
                toast(tr`Regel „${regelName(r)}“ startet sie beim Rundenstart.`);
            } }, tr('+ Weltgrenze'))),
        h('div', { class: 'w-zeile' }, h('span', { style: 'color:var(--text-2)' }, tr('Beim Sudden Death kann die Grenze zusätzlich schrumpfen.')), h('span', { class: 'spacer' }), h('button', { class: 'link-btn', onclick: () => openRunde('zeitlimit') }, tr('Zeitlimit öffnen'))));
}
// Was passiert wann: alle Regeln mit festem Zeitpunkt, auch die aus den Tags
function rundeZeitleiste() {
    const l = mitTags(u => state.regeln.filter(r => r.an && ['start', 'zeit', 'alle'].includes(r.wenn.art)).map(r => ({ r: { id: r.id, name: regelName(r), text: regelSummary(r) }, zeit: regelZeit(r), eigen: !u.regeln || state.regeln.indexOf(r) >= 0 })));
    const eigene = new Set(state.regeln.map(r => r.id));
    if (!l.length) return null;
    return [h('h2', null, tr('Zu festen Zeiten')), h('div', { class: 'herkunft' }, l.sort((a, b) => a.zeit - b.zeit).map(({ r, zeit }) => h('div', { class: 'w-zeile' }, h('span', { class: 'mono', style: 'width:52px;color:var(--text-2)' }, fmtUhr(zeit)), h('span', { style: 'min-width:0' }, h('b', null, r.name), h('div', { class: 'hint' }, r.text)), h('span', { class: 'spacer' }),
        eigene.has(r.id) ? h('button', { class: 'link-btn', onclick: () => openRegel(r.id) }, tr('bearbeiten')) : h('span', { class: 'hint' }, tr('aus einem Tag')))))];
}
function rundeTags() {
    const l = state.welt.tags.filter(t => t.tut.length);
    return [h('p', null, tr('Das kommt aus deinen Tags dazu. Klick auf einen Tag, um es zu ändern.')),
        l.length ? h('div', { class: 'herkunft' }, l.flatMap(t => t.tut.map(w => h('div', { class: 'w-zeile' }, h('button', { type: 'button', class: 'link-btn', onclick: () => oeffneTag(t.id) }, schild(t)), h('span', { style: 'min-width:0' }, wirkungText(w), h('div', { class: 'hint' }, giltText(t, w))))))) : h('p', { style: 'margin-top:12px' }, tr('Noch keine Tags mit Wirkung.'))];
}

function renderAsmMain() {
    const el = $('#asm-main');
    if (!el) return;
    if (!datapackSupported()) {
        el.replaceChildren(h('h1', null, tr('Runde')), h('p', null, tr`Datapacks gehen ab Minecraft ${DP_MIN_VERSION}. Wähle in den Einstellungen (Menü oben links) eine neuere Version – Loot-Tables und Mobs gehen weiterhin für jede Version.`));
        return;
    }
    const rollt = el.scrollTop, strang = el.querySelector('.strang')?.scrollLeft || 0;
    const tagN = state.welt.tags.reduce((s, t) => s + t.tut.length, 0);
    const seiten = [['ablauf', tr('Ablauf')], ['immer', tr('Spielmodus und Spielregeln')], ['regeln', tr`Regeln ${state.regeln.length}`], ['tags', tr`Aus Tags ${tagN}`]];
    el.replaceChildren(h('h1', null, tr('Runde')),
        h('div', { class: 'gruppen' }, seiten.map(([k, l]) => h('button', { type: 'button', class: rundeUI.seite === k ? 'an' : '', onclick: () => { rundeUI.seite = k; el.scrollTop = 0; renderAsmMain(); } }, l))),
        ...[{ ablauf: rundeAblauf, immer: () => [h('p', null, tr('Gilt vom Start bis zum Ende, ohne Regel.')), spielKaesten(IMMER)], regeln: renderRegeln, tags: rundeTags }[rundeUI.seite]()].flat(Infinity).filter(Boolean));
    el.scrollTop = rollt;
    const s = el.querySelector('.strang');
    if (s) s.scrollLeft = strang;
}
