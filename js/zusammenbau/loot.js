'use strict';

/* =====================================================================
 * Zusammenbau: Loot-Stellen und Kategorien (Oberfläche)
 * CSV lesen: kern/csv.js · Datenmodell und Funktionen: datapack/loot.js
 * ===================================================================== */
const lootView = { filter: { text: '', art: '', kategorie: '', status: '' }, sel: new Set(), shown: 200, zeigeAus: false };

function importLootCsv(text, fileName = '') {
    const { stellen, fehler } = Csv.lootStellen(text);
    if (fehler) { toast(fehler); return; }
    const w = state.welt;
    const r = Csv.merge(w.lootStellen, stellen, s => (w.gruppenVorgabe || {})[spotArt(s)] || '');
    w.lootStellen = r.stellen;
    lootView.sel.clear();
    saveState();
    renderAsmMain();
    renderAsmOutput();
    const geraten = stellen.filter(spotArtGuessed).length;
    toast((w.lootStellen.length === r.neu && !r.weg
        ? tr`${r.neu} Loot-Stellen importiert${fileName ? ' (' + fileName + ')' : ''}`
        : tr`Abgeglichen: ${r.bekannt} bekannt, ${r.neu} neu, ${r.weg} verschwunden`)
        + (geraten ? ' · ' + tr`bei ${geraten} fehlt die Gruppe – Art aus dem Block abgeleitet` : ''));
}

// Datei wählen und importieren (Knopf hier und im Einstellungsfenster); danach den Zusammenbau zeigen
function pickLootCsv() {
    const fileIn = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, onchange: async ev => {
        const f = ev.target.files[0];
        fileIn.remove();
        if (!f) return;
        if (currentView() !== 'assembly') showView('assembly');
        asmOpen.add('loot');
        importLootCsv(await f.text(), f.name);
    } });
    document.body.append(fileIn);
    fileIn.click();
}

function spotLabel(s) {
    return `${itemName(spotItem(s))} · ${s.x} ${s.y} ${s.z}${s.dimension !== 'minecraft:overworld' ? ' · ' + strip(s.dimension) : ''}`;
}

function filteredSpots() {
    const f = lootView.filter;
    const q2 = f.text.trim().toLowerCase();
    return state.welt.lootStellen.filter(s =>
        (lootView.zeigeAus || !spotHidden(s)) &&
        (!f.art || spotArt(s) === f.art) &&
        (!f.kategorie || (f.kategorie === '#ohne' ? !s.kategorie : s.kategorie === f.kategorie)) &&
        (!f.status || s.status === f.status || (f.status === 'ok' && !s.status)) &&
        (!q2 || `${s.block} ${itemName(spotItem(s))} ${s.name} ${LOOT_ARTS[spotArt(s)].label} ${s.x} ${s.y} ${s.z}`.toLowerCase().includes(q2)));
}

function renderLootSection() {
    const w = state.welt;
    const counts = {};
    const sichtbar = visibleSpots();
    const aus = w.lootStellen.length - sichtbar.length;
    sichtbar.forEach(s => { counts[spotArt(s)] = (counts[spotArt(s)] || 0) + 1; });
    const neu = w.lootStellen.filter(s => s.status === 'neu').length, weg = w.lootStellen.filter(s => s.status === 'weg').length;
    const body = h('div',
        explain(tr('Die Positionen deiner Truhen, Fässer, Regale, Töpfe, Öfen, Braustände, verdächtigen Blöcke und Item-Rahmen kommen als CSV aus dem Server-Panel oder aus tools/lootscan.py. Ordne sie Kategorien zu – jede Kategorie hat eine Loot-Table.')),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:12px' },
            h('button', { class: 'btn btn-small btn-accent', onclick: pickLootCsv }, w.lootStellen.length ? tr('CSV erneut importieren (abgleichen)') : tr('CSV importieren')),
            infoBtn(HELP_DP.csv, tr('CSV-Import')),
            w.lootStellen.length ? h('span', { class: 'hint' }, tr`${sichtbar.length} Stellen: ` + Object.entries(counts).map(([a, n]) => `${n} ${LOOT_ARTS[a].label}`).join(', ')) : null,
            aus ? h('span', { class: 'badge', title: tr('Ausgeblendete Stellen werden nie befüllt') }, tr`${aus} ausgeblendet`) : null,
            neu ? h('span', { class: 'badge green' }, tr`${neu} neu`) : null,
            weg ? h('span', { class: 'badge', style: 'color:#ffb0ab;border-color:#7a3a36' }, tr`${weg} verschwunden`) : null,
            weg ? h('button', { class: 'btn btn-small btn-danger', onclick: () => {
                if (!confirm(tr`${weg} verschwundene Loot-Stellen aus der Liste entfernen?`)) return;
                w.lootStellen = w.lootStellen.filter(s => s.status !== 'weg');
                saveState(); renderAsmMain(); renderAsmOutput();
            } }, tr('Verschwundene entfernen')) : null,
            neu ? h('button', { class: 'btn btn-small btn-ghost', onclick: () => { w.lootStellen.forEach(s => { if (s.status === 'neu') s.status = ''; }); saveState(); renderAsmMain(); } }, tr('„neu“-Markierung entfernen')) : null),
        kategorienEditor(),
        w.lootStellen.length ? spotsTable() : null);
    return asmSection('loot', tr('Loot-Stellen'), w.lootStellen.length ? tr`${sichtbar.length} Stellen · ${w.kategorien.length} Kategorien` : null, body, HELP_DP.lootStellen);
}

function kategorienEditor() {
    const w = state.welt;
    const ch = asmChanged;
    const redraw = () => { saveState(); renderAsmMain(); renderAsmOutput(); };
    const tableOpts = [['', tr('– Loot-Table wählen –')], ...state.tables.map(t => [t.id, `${tableId(t)} · ${TYPE_BY_ID.get(t.type)?.label}`]), ['#custom', tr('Eigene ID …')]];
    return h('div', { class: 'kat-list' },
        h('div', { class: 'section-label' }, tr('Kategorien'), infoBtn(HELP_DP.kategorien, tr('Kategorien'))),
        w.kategorien.map((k, i) => {
            const n = spotsOf(k).length;
            const lt = k.lootTable;
            const t = lt.mode === 'library' ? tableById(lt.value) : null;
            const arts = [...new Set(spotsOf(k).map(spotArt))];
            const bad = t ? arts.filter(a => !tableFits(t).includes(a)) : [];
            return h('div', { class: 'kat-card', style: `border-left-color:${k.farbe}` },
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px' },
                    h('input', { type: 'color', class: 'color-input', value: k.farbe, oninput: ev => { k.farbe = ev.target.value; ch(); } }),
                    h('input', { type: 'text', value: k.name, placeholder: tr('Name, z. B. Burg'), style: 'width:150px', oninput: ev => { k.name = ev.target.value; ch(); },
                        onchange: () => { if (k.idAuto !== false) { const old = k.id; k.id = uniqueId(w.kategorien, k.name || 'kategorie', k); renameKatRefs(old, k.id); } redraw(); } }),
                    h('select', { value: lt.mode === 'library' ? lt.value : '#custom', style: 'flex:1;min-width:200px', onchange: ev => {
                        if (ev.target.value === '#custom') lt.mode = 'custom'; else { lt.mode = 'library'; lt.value = ev.target.value; }
                        redraw(); renderLibrary();
                    } }, tableOpts.map(([v, l]) => h('option', { value: v }, l))),
                    lt.mode === 'custom' ? textInput(lt, 'value', { ch, placeholder: 'minecraft:chests/simple_dungeon', style: 'width:230px' }) : null,
                    t ? h('button', { class: 'btn btn-small btn-ghost', onclick: () => { selectTable(t.id); showView('loot'); } }, tr('Bearbeiten →')) : null,
                    h('span', { class: 'badge' }, tr`${n} Stellen`),
                    h('button', { class: 'icon-btn', title: tr('Kategorie löschen'), onclick: () => {
                        if (n && !confirm(tr`Kategorie „${k.name}“ löschen? ${n} Loot-Stellen verlieren ihre Zuordnung.`)) return;
                        w.kategorien.splice(i, 1);
                        w.lootStellen.forEach(s => { if (s.kategorie === k.id) s.kategorie = ''; });
                        for (const g of w.gebiete) if (g.belohnung.kategorie === k.id) g.belohnung.kategorie = '';
                        redraw();
                    } }, '🗑')),
                bad.length ? h('div', { class: 'cond-warn' }, tr`⚠ Die Loot-Table passt zu ${tableFitsLabel(t)} – nicht zu ${bad.map(a => LOOT_ARTS[a].label).join(', ')}.`) : null,
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:8px' },
                    arts.includes('behaelter') || !arts.length ? h('div', { class: 'range-input' }, h('span', null, tr('Behälter:')),
                        seg(k, 'befuellung', [['vanilla', tr('wie Vanilla (beim Öffnen)')], ['sofort', tr('sofort befüllen')]], { ch }), infoBtn(HELP_DP.befuellung, tr('Befüllung'))) : null,
                    h('div', { class: 'range-input' }, checkInput(k.nachfuellen, 'an', tr('Nachfüllen nach'), { ch, after: redraw }),
                        k.nachfuellen.an ? [numInput(k.nachfuellen, 'nach', { min: 1, step: 1, width: 80, ch }), h('span', null, tr('Sekunden')), checkInput(k.nachfuellen, 'wiederholen', tr('immer wieder'), { ch })] : null)),
                h('div', { class: 'hint', style: 'margin-top:4px' }, h('code', null, `/function ${dpNamespace()}:loot/kategorie/${k.id}`)));
        }),
        h('button', { class: 'btn btn-small', onclick: () => {
            const k = newKategorie(tr`Kategorie ${w.kategorien.length + 1}`);
            k.id = uniqueId(w.kategorien, k.name);
            k.farbe = ['#d14b3d', '#3d8bd1', '#5fbf4a', '#d1a43d', '#9b59b6', '#16a085', '#e67e22'][w.kategorien.length % 7];
            const t = state.tables.find(x => x.type === 'chest');
            if (t) k.lootTable = { mode: 'library', value: t.id };
            w.kategorien.push(k);
            redraw(); renderLibrary();
        } }, tr('+ Kategorie')));
}

function renameKatRefs(old, id) {
    if (old === id) return;
    const w = state.welt;
    w.lootStellen.forEach(s => { if (s.kategorie === old) s.kategorie = id; });
    w.gebiete.forEach(g => { if (g.belohnung.kategorie === old) g.belohnung.kategorie = id; });
    for (const [gr, k] of Object.entries(w.gruppenVorgabe || {})) if (k === old) w.gruppenVorgabe[gr] = id;
}

// Regeln je Art: ganze Art ausblenden oder nur die Stellen, die beim Scan leer waren
function hideRules(arten, redraw) {
    const w = state.welt;
    const r = w.ausblenden;
    const toggle = (list, art, on) => { const i = r[list].indexOf(art); if (on && i < 0) r[list].push(art); if (!on && i >= 0) r[list].splice(i, 1); };
    return h('details', { class: 'box', open: (r.arten.length || r.leer.length) ? true : undefined, style: 'margin-bottom:10px' },
        h('summary', null, tr('Ausblenden nach Art'), infoBtn(HELP_DP.ausblenden, tr('Ausblenden')),
            (r.arten.length || r.leer.length) ? h('span', { class: 'sub' }, tr`${r.arten.length + r.leer.length} Regeln`) : null),
        h('table', { class: 'stats hide-rules' },
            h('thead', null, h('tr', null, h('th', null, tr('Art')), h('th', { class: 'num' }, tr('Stellen')), h('th', null, tr('Alle ausblenden')), h('th', null, tr('Leere ausblenden (beim Scan leer)')))),
            h('tbody', null, arten.map(a => {
                const all = w.lootStellen.filter(s => spotArt(s) === a);
                const leer = all.filter(spotEmptyAtScan).length;
                return h('tr', null,
                    h('td', null, h('div', { class: 'item-cell' }, icon(LOOT_ARTS[a].icon), LOOT_ARTS[a].label)),
                    h('td', { class: 'num' }, all.length),
                    h('td', null, h('input', { type: 'checkbox', checked: r.arten.includes(a) || undefined, onchange: ev => { toggle('arten', a, ev.target.checked); redraw(); } })),
                    h('td', null, leer ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: r.leer.includes(a) || undefined, disabled: r.arten.includes(a) || undefined,
                        onchange: ev => { toggle('leer', a, ev.target.checked); redraw(); } }), tr`${leer} leer`) : h('span', { class: 'muted' }, '–')));
            }))),
        h('div', { class: 'hint', style: 'margin-top:6px' }, tr('Gilt auch für neue Stellen beim nächsten Import. Einzelne Stellen blendest du in der Liste mit ⊘ aus oder mit ↺ wieder ein – das geht auch gegen die Regel.')));
}

function spotsTable() {
    const w = state.welt;
    const f = lootView.filter;
    const list = filteredSpots();
    const redraw = () => { saveState(); renderAsmMain(); renderAsmOutput(); };
    const kats = w.kategorien;
    const katName = id => kats.find(k => k.id === id)?.name || '';
    const katColor = id => kats.find(k => k.id === id)?.farbe || 'transparent';
    const arten = Object.keys(LOOT_ARTS).filter(a => w.lootStellen.some(s => spotArt(s) === a));
    const sichtbar = visibleSpots();
    const ausN = w.lootStellen.length - sichtbar.length;
    const sel = lootView.sel;
    const assign = h('select', { style: 'width:auto' }, h('option', { value: '' }, tr('– Kategorie –')), h('option', { value: '#ohne' }, tr('(keine)')), kats.map(k => h('option', { value: k.id }, k.name)));
    const keyOf = s => Csv.key(s);
    const shown = list.slice(0, lootView.shown);
    const refilter = debounce(() => { lootView.shown = 200; renderAsmMain(); }, 250);
    return h('div', { class: 'spots' },
        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Zuordnen'), infoBtn(HELP_DP.zuordnen, tr('Zuordnen'))),
        // Voreinstellung je Art (gilt auch für neue Stellen beim nächsten Import)
        arten.length ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:10px' },
            h('span', { class: 'hint' }, tr('Ganze Art zuordnen:')),
            arten.map(gr => h('label', { class: 'group-pick' }, h('span', null, LOOT_ARTS[gr].label, h('small', null, ` (${sichtbar.filter(s => spotArt(s) === gr).length})`)),
                h('select', { value: (w.gruppenVorgabe || {})[gr] || '', onchange: ev => {
                    w.gruppenVorgabe = w.gruppenVorgabe || {};
                    if (ev.target.value) w.gruppenVorgabe[gr] = ev.target.value; else delete w.gruppenVorgabe[gr];
                    if (ev.target.value) sichtbar.forEach(s => { if (spotArt(s) === gr) s.kategorie = ev.target.value; });
                    redraw();
                } }, h('option', { value: '' }, tr('–')), kats.map(k => h('option', { value: k.id }, k.name)))))) : null,
        hideRules(arten, redraw),
        // Filter
        h('div', { class: 'row spot-filter', style: 'gap:6px;flex-wrap:wrap' },
            h('input', { type: 'text', placeholder: tr('Suchen (Block, Name, Koordinaten) …'), value: f.text, style: 'width:220px', oninput: ev => { f.text = ev.target.value; refilter(); } }),
            selectInput(f, 'art', [['', tr('Alle Arten')], ...Object.entries(LOOT_ARTS).map(([k, a]) => [k, a.label])], { ch: () => {}, after: () => { lootView.shown = 200; renderAsmMain(); }, style: 'width:auto' }),
            selectInput(f, 'kategorie', [['', tr('Alle Kategorien')], ['#ohne', tr('ohne Kategorie')], ...kats.map(k => [k.id, k.name])], { ch: () => {}, after: () => renderAsmMain(), style: 'width:auto' }),
            selectInput(f, 'status', [['', tr('Alle')], ['neu', tr('neu')], ['weg', tr('verschwunden')], ['ok', tr('unverändert')]], { ch: () => {}, after: () => renderAsmMain(), style: 'width:auto' }),
            ausN ? checkInput(lootView, 'zeigeAus', tr`Ausgeblendete zeigen (${ausN})`, { ch: () => {}, after: () => renderAsmMain() }) : null),
        // Auswahl zuordnen
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:8px 0' },
            h('button', { class: 'btn btn-small', onclick: () => { list.forEach(s => sel.add(keyOf(s))); renderAsmMain(); } }, tr`Alle ${list.length} gefilterten wählen`),
            sel.size ? h('button', { class: 'btn btn-small btn-ghost', onclick: () => { sel.clear(); renderAsmMain(); } }, tr`Auswahl aufheben (${sel.size})`) : null,
            h('span', { class: 'hint' }, sel.size ? tr`${sel.size} gewählt →` : tr('Zeilen anhaken, dann:')), assign,
            h('button', { class: 'btn btn-small btn-primary', onclick: () => {
                if (!sel.size || !assign.value) { toast(tr('Erst Stellen anhaken und eine Kategorie wählen.')); return; }
                const v = assign.value === '#ohne' ? '' : assign.value;
                w.lootStellen.forEach(s => { if (sel.has(keyOf(s))) s.kategorie = v; });
                toast(tr`${sel.size} Stellen zugeordnet`);
                sel.clear();
                redraw();
            } }, tr('Zuordnen')),
            sel.size ? [
                h('button', { class: 'btn btn-small', title: tr('Gewählte Stellen erscheinen nicht mehr auf Karte und Liste und werden nie befüllt'), onclick: () => {
                    w.lootStellen.forEach(s => { if (sel.has(keyOf(s))) setSpotHidden(s, true); });
                    toast(tr`${sel.size} Stellen ausgeblendet`); sel.clear(); redraw();
                } }, tr('Ausblenden')),
                lootView.zeigeAus ? h('button', { class: 'btn btn-small', onclick: () => {
                    w.lootStellen.forEach(s => { if (sel.has(keyOf(s))) setSpotHidden(s, false); });
                    toast(tr`${sel.size} Stellen eingeblendet`); sel.clear(); redraw();
                } }, tr('Einblenden')) : null
            ] : null),
        h('div', { class: 'spot-table' },
            h('table', { class: 'stats' },
                h('thead', null, h('tr', null, h('th', null, ''), h('th', null, tr('Stelle')), h('th', null, tr('Art')), h('th', { class: 'num' }, tr('Plätze')), h('th', null, tr('Kategorie')), h('th', null, ''))),
                h('tbody', null, shown.map(s => {
                    const k = keyOf(s);
                    const hidden = spotHidden(s);
                    return h('tr', { class: (s.status ? 'st-' + s.status : '') + (hidden ? ' st-aus' : '') },
                        h('td', null, h('input', { type: 'checkbox', checked: sel.has(k), onchange: ev => { ev.target.checked ? sel.add(k) : sel.delete(k); } })),
                        h('td', null, h('div', { class: 'item-cell' }, icon(spotItem(s)), h('span', null, spotLabel(s), s.name ? h('small', { class: 'muted' }, ` „${s.name}“`) : null))),
                        h('td', null, spotArtGuessed(s) ? h('span', { class: 'muted', title: tr('Ohne Gruppe in der CSV – aus dem Block abgeleitet') }, LOOT_ARTS[spotArt(s)].label + ' *') : LOOT_ARTS[spotArt(s)].label),
                        h('td', { class: 'num' }, spotSlots(s)),
                        h('td', null, h('select', { value: s.kategorie, class: 'kat-select', style: `border-left:4px solid ${katColor(s.kategorie)}`, onchange: ev => { s.kategorie = ev.target.value; redraw(); } },
                            h('option', { value: '' }, tr('– keine –')), kats.map(kk => h('option', { value: kk.id }, kk.name)),
                            s.kategorie && !katName(s.kategorie) ? h('option', { value: s.kategorie }, tr`(fehlt: ${s.kategorie})`) : null)),
                        h('td', { class: 'nowrap' }, s.status === 'neu' ? h('span', { class: 'badge green' }, tr('neu')) : s.status === 'weg' ? h('span', { class: 'badge', style: 'color:#ffb0ab' }, tr('verschwunden')) : null,
                            h('button', { class: 'icon-btn', title: hidden ? tr('Wieder einblenden') : tr('Ausblenden (z. B. nur Baublock) – wird nie befüllt'),
                                onclick: () => { setSpotHidden(s, !hidden); sel.delete(k); redraw(); } }, hidden ? '↺' : '⊘')));
                })))),
        list.length > shown.length ? h('button', { class: 'btn btn-small', style: 'margin-top:8px', onclick: () => { lootView.shown += 500; renderAsmMain(); } }, tr`${list.length - shown.length} weitere zeigen`) : null,
        !list.length ? h('div', { class: 'empty-note' }, tr('Keine Stelle passt zum Filter.')) : null);
}

ASSEMBLY_SECTIONS.push({ key: 'loot', order: 1, render: renderLootSection });
