'use strict';

/* =====================================================================
 * Loot-Stellen aus der CSV einlesen und abgleichen
 * CSV lesen: kern/csv.js · Datenmodell und Funktionen: datapack/loot.js · Zuordnen: Tags (welt/tags.js) auf der Karte
 * ===================================================================== */

function importLootCsv(text, fileName = '') {
    const { stellen, fehler } = Csv.lootStellen(text);
    if (fehler) { toast(fehler); return; }
    const w = state.welt;
    const r = Csv.merge(w.lootStellen, stellen, s => (w.gruppenVorgabe || {})[spotArt(s)] || '');
    w.lootStellen = r.stellen;
    lageMerken(weltEntities);
    mapUI.sel.clear();
    mapUI.vb = null;
    mapUI.spotIdx = null;
    saveState();
    showView('map');
    const geraten = stellen.filter(spotArtGuessed).length;
    toast((w.lootStellen.length === r.neu && !r.weg
        ? tr`${r.neu} Loot-Stellen importiert${fileName ? ' (' + fileName + ')' : ''}`
        : tr`Abgeglichen: ${r.bekannt} bekannt, ${r.neu} neu, ${r.weg} verschwunden`)
        + (geraten ? ' · ' + tr`bei ${geraten} fehlt die Gruppe – Art aus dem Block abgeleitet` : ''));
    fehlendeNachImport(r);
}

// Datei wählen und importieren (Projektmenü, Einstellungen); danach die Karte zeigen
function pickLootCsv() {
    const fileIn = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, onchange: async ev => {
        const f = ev.target.files[0];
        fileIn.remove();
        if (!f) return;
        importLootCsv(await f.text(), f.name);
    } });
    document.body.append(fileIn);
    fileIn.click();
}

function spotLabel(s) {
    return `${itemName(spotItem(s))} · ${s.x} ${s.y} ${s.z}${s.dimension !== 'minecraft:overworld' ? ' · ' + strip(s.dimension) : ''}`;
}

// Nach einem Abgleich: „neu“ und „verschwunden“ aufräumen (Karte → Welt)
function abgleichZeilen() {
    const w = state.welt, neu = w.lootStellen.filter(s => s.status === 'neu').length, weg = w.lootStellen.filter(s => s.status === 'weg').length;
    const offen = fehlendeOffen(), auf = fehlendeAufgestellt();
    if (!neu && !weg && !auf.length) return null;
    const zeigen = status => { mapUI.liste = true; filterSetzen(newFilter({ status: [status] })); };
    return h('div', { style: 'margin-top:8px' },
        offen.length ? h('div', { class: 'row', style: 'gap:6px;margin-bottom:4px' }, h('span', null, tr`Fehlende Loot-Dinge: ${nf(offen.length)}`), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-small', style: 'flex:none', onclick: () => fehlendeFragen(fehlendeOffen()) }, tr('Entscheiden …'))) : null,
        auf.length ? h('div', { class: 'row', style: 'gap:6px;margin-bottom:4px' }, h('span', null, tr`Wird wieder aufgestellt: ${nf(auf.length)}`), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-small', style: 'flex:none', onclick: () => fehlendeFragen(fehlendeAufgestellt()) }, tr('Ändern …'))) : null,
        neu ? h('div', { class: 'row', style: 'gap:6px' }, h('button', { class: 'link-btn', onclick: () => zeigen('neu') }, tr`${nf(neu)} neu`), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-small', onclick: () => mapEdit(() => w.lootStellen.forEach(s => { if (s.status === 'neu') s.status = ''; })) }, tr('Gesehen'))) : null,
        weg ? h('div', { class: 'row', style: 'gap:6px;margin-top:4px' }, h('button', { class: 'link-btn', onclick: () => zeigen('weg') }, tr`${nf(weg)} verschwunden`), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-small', onclick: () => { mapEdit(() => { w.lootStellen = w.lootStellen.filter(s => s.status !== 'weg'); }); melde(tr`${nf(weg)} verschwundene Loot-Stellen entfernt`); } }, tr('Entfernen'))) : null);
}
