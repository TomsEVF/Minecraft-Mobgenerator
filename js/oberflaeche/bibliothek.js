'use strict';

/* =====================================================================
 * Bereich Bibliothek: Kacheln für Loot-Tables, Mobs, Wellen, Bausteine und Kits
 *
 * Hier stehen die Einzelteile, die Tags und Runde benutzen. Eine Kachel öffnet den jeweiligen Editor (eigene Ansichten
 * loot, mob, events, blocks; Kits stehen in der Runde). Die Krume oben im Editor führt zurück. Der letzte Abschnitt,
 * „Vergleich“, steht in oberflaeche/vergleich.js.
 * ===================================================================== */

const bibUI = { gruppe: 'loot', text: '' };
const kopieName = n => n + tr(' (Kopie)');
// Tags, die etwas benutzen
const tagsMit = pred => state.welt.tags.filter(t => t.tut.some(pred));

const BIB = {
    loot: { label: tr('Loot-Tables'), leer: tr('Noch keine Loot-Table.'), neu: [[tr('+ Neue Loot-Table'), () => { addTable(newTable()); saveState(); showView('loot'); }], [tr('Vorschlagen lassen …'), () => openLootVorschlag()]],
        liste: () => state.tables.map(t => {
            const items = t.pools.flatMap(p => p.entries), nutzer = lootTableUsage(t.id);
            return { name: t.path || tr('(ohne Pfad)'), sub: `${TYPE_BY_ID.get(t.type)?.label || t.type} · ${items.length === 1 ? tr('1 Eintrag') : tr`${items.length} Einträge`}`,
                bilder: [...new Set(items.map(eintragBild).filter(Boolean))].slice(0, 6), sonst: TYPE_BY_ID.get(t.type)?.icon || 'chest',
                tags: tagsMit(w => w.art === 'loot' && w.lootTable.mode === 'library' && w.lootTable.value === t.id), nutzer,
                auf: () => { selectTable(t.id); showView('loot'); },
                menue: [{ text: tr('Testweise auswürfeln'), tun: () => { selectTable(t.id); openSimulation(); } }, { text: tr('Duplizieren'), tun: () => { const c = clone(t); delete c.id; addTable(c, false); saveState(); renderBibliothek(); } }],
                weg: () => { removeTable(t.id); renderBibliothek(); } };
        }) },
    mobs: { label: tr('Mobs'), leer: tr('Noch kein eigener Mob.'), neu: [[tr('+ Neuer Mob'), () => { newMobTemplate(); showView('mob'); }], [tr('Mob-Datei laden …'), () => $('#mob-load').click()]],
        liste: () => { syncMobEntry(); return state.mobs.map(e => {
            const md = MOB_BY_ID.get(e.mob.id);
            return { name: mobEntryLabel(e), sub: `${md ? mobName(md) : e.mob.id}` + (e.varianten.length ? tr` · ${e.varianten.length} Varianten` : ''), bilder: [md ? mobIconId(md) : 'barrier'],
                tags: tagsMit(w => (w.art === 'mob' && w.was === 'ersetzen' && !w.vanilla && w.mob === e.id) || (w.art === 'regel' && w.dann.some(d => d.art === 'mobs' && !d.vanilla && d.mob === e.id))),
                nutzer: mobUsage(e.id), auf: () => { selectMobEntry(e.id); showView('mob'); },
                menue: [{ text: tr('Duplizieren'), tun: () => { duplicateMobEntry(e); renderBibliothek(); } }], weg: () => { removeMobEntry(e); renderBibliothek(); } };
        }); } },
    wellen: { label: tr('Wellen'), leer: tr('Noch keine Wellen. Leg eine Vorlage an und gib sie über einen Tag an Orte, oder zeichne auf der Karte ein Spawn-Gebiet.'),
        neu: [[tr('+ Neue Wellen'), () => { const g = newGebietNamed(); g.vorlage = true; state.welt.gebiete.push(g); saveState(); openGebietEditor(g.id); }], [tr('Aus Vorlage …'), () => { showView('events'); openEventPresets(); }]],
        liste: () => state.welt.gebiete.map(g => ({ name: g.name || g.id, sub: (g.vorlage ? tr('Vorlage für Tags') + ' · ' : '') + gebietSummary(g), bilder: [...new Set(g.wellen.flatMap(w => w.mobs.map(x => mobBild(x.vanilla || mobEntryById(x.mob)?.mob.id || 'zombie'))))].slice(0, 6), sonst: 'spawner',
            tags: tagsMit(w => (w.art === 'wellen' && w.gebiet === g.id) || (w.art === 'regel' && w.dann.some(d => d.art === 'wellen' && d.gebiet === g.id))), nutzer: gebietBenutzer(g).map(regelName),
            auf: () => openGebietEditor(g.id),
            menue: [g.vorlage ? null : { text: tr('Auf der Karte zeigen'), tun: () => ortZeigenVon('g~' + g.id) },
                { text: tr('Duplizieren'), tun: () => { const l = state.welt.gebiete, c = clone(g); c.name = kopieName(g.name); c.id = uniqueId(l, c.name); l.splice(l.indexOf(g) + 1, 0, c); saveState(); tagsNeu(); renderBibliothek(); } }],
            weg: () => {
                const nutzt = [...gebietBenutzer(g).map(regelName), ...tagsMit(w => w.art === 'wellen' && w.gebiet === g.id).map(t => tr`Tag „${t.name}“`)];
                if (nutzt.length && !confirm(tr`„${g.name}“ löschen?\n\nWird noch benutzt von:\n${nutzt.map(n => '• ' + n).join('\n')}`)) return;
                state.welt.gebiete = state.welt.gebiete.filter(x => x !== g);
                ortVerweise(new Set(['g~' + g.id]));
                saveState(); tagsNeu(); renderBibliothek();
                melde(tr`„${g.name}“ gelöscht`);
            } })) },
    bausteine: { label: tr('Bausteine'), leer: tr('Noch kein Baustein: Startplattformen, Countdown, Weltgrenze, Nachricht, Effekte.'),
        neu: BLOCK_TYPES.map(t => [t.label, () => { const b = newBlock(t.typ); b.id = uniqueId(state.bausteine, t.typ); state.bausteine.push(b); state.currentBlock = b.id; saveState(); showView('blocks'); }, t.icon]),
        liste: () => state.bausteine.map(b => ({ name: b.name || b.id, sub: BLOCK_BY_TYP.get(b.typ).label, bilder: [BLOCK_BY_TYP.get(b.typ).icon],
            tags: tagsMit(w => w.art === 'regel' && w.dann.some(d => d.art === 'baustein' && d.baustein === b.id)), nutzer: state.regeln.filter(r => r.dann.some(d => d.art === 'baustein' && d.baustein === b.id)).map(regelName).concat(state.spiel.start.an && state.spiel.start.plattformen === b.id ? [tr('Startpaket')] : []),
            auf: () => { state.currentBlock = b.id; showView('blocks'); },
            menue: [{ text: tr('Duplizieren'), tun: () => { const l = state.bausteine, c = clone(b); c.name = kopieName(b.name); c.id = uniqueId(l, c.name); l.splice(l.indexOf(b) + 1, 0, c); saveState(); renderBibliothek(); } }],
            weg: () => { removeBlock(b); renderBibliothek(); } })) },
    kits: { label: tr('Kits'), leer: tr('Noch kein Kit. Ein Kit ist die Ausrüstung, mit der Spieler starten.'), neu: [[tr('+ Neues Kit'), () => { state.spiel.kits.push(newSpielKit()); saveState(); openRunde('kit'); }]],
        liste: () => state.spiel.kits.map((k, i) => ({ name: pick(k.titel) || tr`Kit ${i + 1}`, sub: k.fuer ? tr`für Team ${k.fuer}` : state.spiel.lobby.an && k.waehlbar ? tr('in der Lobby wählbar') : tr('für alle'), bilder: kitBilder(k), sonst: 'iron_chestplate', tags: [], nutzer: [tr('Runde')],
            auf: () => openRunde('kit'), menue: [{ text: tr('Duplizieren'), tun: () => { state.spiel.kits.splice(i + 1, 0, clone(k)); saveState(); renderBibliothek(); } }],
            weg: () => { state.spiel.kits.splice(i, 1); saveState(); renderBibliothek(); melde(tr('Kit gelöscht')); } })) }
};
// Bild eines Eintrags einer Loot-Table
function eintragBild(e) {
    const id = e.item || e.name || e.id;
    return typeof id === 'string' && !id.startsWith('#') ? strip(id) : null;
}
// Items eines Kits, egal in welchem Feld sie stehen
function kitBilder(k) {
    const out = [], sammeln = v => {
        if (!v || typeof v !== 'object' || out.length > 40) return;
        if (typeof v.id === 'string' && 'count' in v) { out.push(strip(v.id)); return; }
        Object.values(v).forEach(sammeln);
    };
    sammeln(k);
    return [...new Set(out)].slice(0, 6);
}

function renderBibliothek() {
    const el = $('#bibliothek');
    if (!el || currentView() !== 'library') return;
    const reiter = () => h('div', { class: 'gruppen' }, [...Object.entries(BIB).map(([k, x]) => [k, `${x.label} ${x.liste().length}`]), ['vergleich', tr('Vergleich')]].map(([k, text]) => h('button', { type: 'button', class: k === bibUI.gruppe ? 'an' : '', onclick: () => { bibUI.gruppe = k; bibUI.text = ''; renderBibliothek(); } }, text)));
    if (bibUI.gruppe === 'vergleich') { vglSeite(el, reiter()); return; }
    const g = BIB[bibUI.gruppe], q = bibUI.text.trim().toLowerCase(), alle = g.liste(), l = alle.filter(x => !q || (x.name + ' ' + x.sub).toLowerCase().includes(q));
    const kachel = x => {
        const punkte = () => [{ text: tr('Bearbeiten'), tun: x.auf }, ...x.menue, '-', { text: tr('Löschen'), rot: true, tun: x.weg }];
        const b = x.bilder.length ? x.bilder : [x.sonst];
        return h('button', { type: 'button', class: 'kachel', onclick: x.auf, ...kontext((X, Y) => menue(X, Y, punkte(), [h('b', null, x.name)])) },
            h('div', { class: 'bilder' }, b.map(i => icon(i))), h('b', null, x.name), h('small', null, x.sub),
            x.tags.length ? h('div', { class: 'tags eng' }, x.tags.map(t => schild(t))) : h('small', { style: 'margin-top:9px', title: x.nutzer.join('\n') }, x.nutzer.length ? tr`benutzt von ${x.nutzer[0]}` + (x.nutzer.length > 1 ? tr` + ${x.nutzer.length - 1} weitere` : '') : tr('noch nicht benutzt')));
    };
    const suche = h('input', { type: 'text', value: bibUI.text, placeholder: tr('Suchen'), 'aria-label': tr('Suchen'), spellcheck: 'false', oninput: ev => { bibUI.text = ev.target.value; renderBibliothek(); const s = $('#bibliothek input[type=text]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); } });
    const neu = g.neu.length > 2 ? h('button', { type: 'button', class: 'btn btn-primary', onclick: ev => menueAn(ev.currentTarget, g.neu.map(([text, tun, ic]) => ({ el: h('span', { class: 'm-zwei' }, icon(ic), h('span', null, text)), tun }))) }, tr('+ Neuer Baustein'))
        : g.neu.map(([text, tun], i) => h('button', { type: 'button', class: 'btn' + (i ? '' : ' btn-primary'), onclick: tun }, text));
    el.replaceChildren(h('h1', null, tr('Bibliothek')), h('p', null, tr('Einzelteile, die Tags und Runde benutzen. Was hier steht, wirkt erst, wenn etwas es verwendet.')),
        reiter(),
        h('div', { class: 'bib-leiste' }, neu, h('span', { class: 'spacer' }), alle.length > 6 || q ? suche : null),
        l.length ? h('div', { class: 'kacheln' }, l.map(kachel)) : h('p', null, q ? tr('Nichts gefunden.') : g.leer));
}
function zeigeBibliothek(gruppe) { bibUI.gruppe = gruppe; showView('library'); }

/* ---------- Editor-Ansichten: Krume zurück, Ausgabe rechts ein- und ausklappen ---------- */
function initBibliothek() {
    viewRenderers.library = renderBibliothek;
    let zu = false;
    try { zu = localStorage.getItem('tools.ausgabe') !== 'auf'; } catch { /* egal */ }
    const knoepfe = [];
    const stand = () => {
        document.body.classList.toggle('ohne-ausgabe', zu);
        for (const { b, out } of knoepfe) {
            const n = out.querySelectorAll('.warnings li.warn, .warnings li.err').length;
            b.replaceChildren(zu ? tr('Ausgabe zeigen') : tr('Ausgabe ausblenden'), n && zu ? h('span', { class: 'badge gold', style: 'margin-left:6px', title: tr('Hinweise in der Ausgabe') }, n) : '');
        }
    };
    document.querySelectorAll('.toolbar-title[data-bib]').forEach(el => {
        const k = el.dataset.bib, seite = el.closest('.view'), out = seite.querySelector('.output');
        el.replaceChildren(h('div', { class: 'krume' }, h('button', { type: 'button', onclick: () => zeigeBibliothek(k) }, '‹ ' + tr('Bibliothek')), h('span', { style: 'color:var(--text-3)' }, '/'), h('b', null, BIB[k].label)));
        const b = h('button', { type: 'button', class: 'btn', onclick: () => { zu = !zu; try { localStorage.setItem('tools.ausgabe', zu ? 'zu' : 'auf'); } catch { /* egal */ } stand(); } });
        seite.querySelector('.toolbar-actions').prepend(b);
        knoepfe.push({ b, out });
        new MutationObserver(stand).observe(out, { childList: true, subtree: true });
    });
    stand();
}
