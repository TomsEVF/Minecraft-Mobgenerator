'use strict';

/* =====================================================================
 * Filter für Dinge (Loot-Stellen und Mobs): Auswahlfelder mit Trefferzahlen
 *
 * filterForm(f, geaendert, opt)   Felder für einen Filter (welt/tags.js: newFilter) – links auf der Karte und in Tags
 *   opt.tags = false              ohne Tag-Merkmale (automatische Zuordnung: ein Tag darf nicht von Tags abhängen)
 *   opt.ausschnitt = false        ohne „nur im Kartenausschnitt“
 * filterTreffer(f, dim)           passende Dinge
 * filterSpalte()                  der Reiter „Filter“ auf der Karte mit allem, was man mit den Treffern tun kann
 *
 * Innerhalb eines Felds gilt „oder“, zwischen den Feldern „und“. Die Zahl an einer Möglichkeit sagt, wie viele Dinge
 * passen würden, wenn man nur dieses Feld ändert.
 * ===================================================================== */

const mobWirkt = d => mobArt(d.obj) || dingFolge(d.key).mob?.wirkung.was || '';
function filterKontext(opt = {}) {
    const st = tagStand();
    return { orte: st.orte.idx, tags: opt.tags === false ? null : d => (st.tags.get(d.key) || []).map(x => x.tag.id), vb: mapUI.vb, mobArt: mobWirkt };
}
function filterTreffer(f, dim = null, opt = {}) {
    const k = filterKontext(opt);
    return tagStand().dinge.filter(d => (!dim || d.dim === dim) && filterPasst(d, f, k));
}

// Zählt je Feld, was die einzelnen Möglichkeiten bringen
function filterZahlen(f, dim, opt = {}) {
    const k = filterKontext(opt), st = tagStand();
    const z = { arten: new Map(), typ: new Map(), tags: new Map(), orte: new Map(), scan: new Map(), status: new Map(), mob: new Map() };
    const plus = (m, x) => m.set(x, (m.get(x) || 0) + 1);
    const ohneScan = { ...f, scan: '' };
    for (const d of st.dinge) {
        if (dim && d.dim !== dim) continue;
        if (filterPasst(d, f, k, 'arten')) { plus(z.arten, d.art); if (d.k === 'mob') plus(z.typ, 'typ:' + d.obj.typ); }
        if (k.tags && filterPasst(d, f, k, 'tags')) { const t = k.tags(d); if (!t.length) plus(z.tags, '#ohne'); t.forEach(x => plus(z.tags, x)); }
        if (filterPasst(d, f, k, 'orte')) for (const o of st.orte.liste) if (o.dim === d.dim && o.enthaelt(d.x, d.y, d.z)) plus(z.orte, o.key);
        if (d.k === 'loot' && filterPasst(d, ohneScan, k)) { if (spotEmptyAtScan(d.obj)) plus(z.scan, 'leer'); else if (!['', null, undefined].includes(d.obj.inhalt)) plus(z.scan, 'voll'); }
        if (filterPasst(d, f, k, 'status')) dingStatus(d).forEach(x => plus(z.status, x));
        if (d.k === 'mob' && filterPasst(d, f, k, 'mob')) plus(z.mob, mobWirkt(d));
    }
    return z;
}

function filterForm(f, geaendert, opt = {}) {
    const dim = opt.dim || null;
    const felder = h('div', { class: 'filter-felder' });
    const offen = filterForm.offen;
    const wechsel = (liste, x) => { const i = liste.indexOf(x); if (i >= 0) liste.splice(i, 1); else liste.push(x); neu(); };
    const neu = () => { geaendert(); malen(); };
    const chip = (an, inhalt, n, tun, titel) => h('button', { type: 'button', class: 'f-chip' + (an ? ' an' : '') + (!n && !an ? ' leer' : ''), 'aria-pressed': String(an), title: titel || null, onclick: tun }, inhalt, n != null ? h('span', { class: 'zahl' }, nf(n)) : null);
    const gruppe = (key, titel, chips, aktiv) => {
        chips = chips.filter(Boolean);
        if (!chips.length) return null;
        const d = h('details', { class: 'f-gruppe', open: offen.has(key) || aktiv ? true : null }, h('summary', null, titel, aktiv ? h('span', { class: 'f-aktiv' }) : null), h('div', { class: 'f-chips' }, chips));
        d.addEventListener('toggle', () => { d.open ? offen.add(key) : offen.delete(key); });
        return d;
    };
    const malen = () => {
        const z = filterZahlen(f, dim, opt), idx = tagStand().orte;
        const arten = [...z.arten.keys(), ...f.arten.filter(a => !z.arten.has(a) && !a.startsWith('typ:') && a !== 'loot' && a !== 'mob')];
        const summe = p => [...z.arten].filter(([a]) => p(a)).reduce((s, [, n]) => s + n, 0);
        const alleLoot = summe(a => !a.startsWith('mob:')), alleMobs = summe(a => a.startsWith('mob:'));
        const artChip = a => chip(f.arten.includes(a), [a.startsWith('mob:') ? null : icon(LOOT_ARTS[a]?.icon || 'chest'), artLabel(a)], z.arten.get(a) || 0, () => wechsel(f.arten, a));
        const typen = [...new Set([...z.typ.keys(), ...f.arten.filter(a => a.startsWith('typ:'))])].sort((a, b) => (z.typ.get(b) || 0) - (z.typ.get(a) || 0));
        const orte = (key, tiefe) => idx.liste.filter(o => (o.eltern || null) === key && (!dim || o.dim === dim)).sort((a, b) => a.name.localeCompare(b.name)).flatMap(o => [
            h('button', { type: 'button', class: 'zeile f-ort' + (f.orte.includes(o.key) ? ' an' : ''), 'aria-pressed': String(f.orte.includes(o.key)), style: `padding-left:${7 + tiefe * 14}px`, onclick: () => wechsel(f.orte, o.key) },
                h('span', { class: 'farbe', style: `--c:${o.farbe}` }), h('span', { class: 'z-name' }, o.name), h('span', { class: 'zahl' }, nf(z.orte.get(o.key) || 0))), ...orte(o.key, tiefe + 1)]);
        const ortListe = orte(null, 0);
        felder.replaceChildren(...[
            gruppe('arten', tr('Art'), [
                alleLoot && alleMobs ? chip(f.arten.includes('loot'), tr('alle Loot-Stellen'), alleLoot, () => wechsel(f.arten, 'loot')) : null,
                alleLoot && alleMobs ? chip(f.arten.includes('mob'), tr('alle Mobs'), alleMobs, () => wechsel(f.arten, 'mob')) : null,
                ...arten.sort((a, b) => a.startsWith('mob:') - b.startsWith('mob:') || (z.arten.get(b) || 0) - (z.arten.get(a) || 0)).map(artChip)], f.arten.some(a => !a.startsWith('typ:'))),
            gruppe('typ', tr('Mob-Art'), typen.map(a => chip(f.arten.includes(a), [icon(mobBild(a.slice(4))), mobTypName(a.slice(4))], z.typ.get(a) || 0, () => wechsel(f.arten, a))), f.arten.some(a => a.startsWith('typ:'))),
            opt.tags === false ? null : gruppe('tags', tr('Tags'), [chip(f.ohneTag, tr('ohne Tag'), z.tags.get('#ohne') || 0, () => { f.ohneTag = !f.ohneTag; neu(); }),
                ...state.welt.tags.map(t => chip(f.tags.includes(t.id), schild(t), z.tags.get(t.id) || 0, () => wechsel(f.tags, t.id)))], f.ohneTag || f.tags.length > 0),
            ortListe.length ? (() => { const g = gruppe('orte', tr('Ort'), [h('div', { class: 'f-orte' }, ortListe)], f.orte.length > 0); return g; })() : null,
            gruppe('scan', tr('Beim Scan'), [chip(f.scan === 'leer', tr('leer'), z.scan.get('leer') || 0, () => { f.scan = f.scan === 'leer' ? '' : 'leer'; neu(); }),
                chip(f.scan === 'voll', tr('nicht leer'), z.scan.get('voll') || 0, () => { f.scan = f.scan === 'voll' ? '' : 'voll'; neu(); })], !!f.scan),
            gruppe('mob', tr('Was mit dem Mob passiert'), MOB_ENTSCHEIDUNGEN.map(([k, l]) => (z.mob.get(k) || f.mob.includes(k) ? chip(f.mob.includes(k), l, z.mob.get(k) || 0, () => wechsel(f.mob, k)) : null)), f.mob.length > 0),
            gruppe('status', tr('Besonderes'), FILTER_STATUS.map(([k, l]) => (z.status.get(k) || f.status.includes(k) ? chip(f.status.includes(k), l, z.status.get(k) || 0, () => wechsel(f.status, k)) : null)), f.status.length > 0)
        ].filter(Boolean));
    };
    const tippen = debounce(neu, 180);
    malen();
    const el = h('div', { class: 'filter-form' },
        h('input', { type: 'text', class: 'f-text', placeholder: tr('Name, Block oder Koordinaten'), 'aria-label': tr('Name, Block oder Koordinaten'), value: f.text, spellcheck: 'false', oninput: ev => { f.text = ev.target.value; tippen(); } }),
        felder,
        h('div', { class: 'f-hoehe' }, h('span', null, tr('Höhe')), numInput(f, 'yVon', { step: 1, width: 66, placeholder: tr('unten'), ch: tippen }), h('span', null, tr('bis')), numInput(f, 'yBis', { step: 1, width: 66, placeholder: tr('oben'), ch: tippen })),
        opt.ausschnitt === false ? null : checkInput(f, 'ausschnitt', tr('nur im Kartenausschnitt'), { ch: neu }));
    el.malen = malen;
    return el;
}
filterForm.offen = new Set(['arten', 'tags', 'orte']);

/* ---------- Reiter „Filter“ auf der Karte ---------- */
let filterFormEl = null;
function filterSetzen(f) {
    mapUI.filter = f;
    mapUI.reiter = 'filter';
    renderMapView();
}
function filterGeaendert() {
    drawMap();
    renderListe();
    filterFussNeu();
}
// Nach einer Änderung am Projekt: Zahlen nachziehen, ohne die Eingabefelder neu zu bauen
function filterNachziehen() { if (filterFormEl?.isConnected) { filterFormEl.malen(); filterFussNeu(); } }
function filterFussNeu() { const el = $('#filter-fuss'); if (el) el.replaceWith(filterFuss()); }

function filterFuss() {
    const f = mapUI.filter, l = filterTreffer(f, mapUI.dim), keys = l.map(d => d.key), leer = filterLeer(f);
    const mehr = ev => menueAn(ev.currentTarget, [
        { text: tr('Zur Auswahl dazunehmen'), tun: () => karteWaehlen([...mapUI.sel, ...keys], false) },
        { text: tr('Aus der Auswahl nehmen'), aus: !mapUI.sel.size, tun: () => { const weg = new Set(keys); karteWaehlen([...mapUI.sel].filter(k => !weg.has(k)), false); } },
        { text: tr('Hinzoomen'), tun: () => karteHinZu(l) }, '-',
        { text: tr('Ausblenden'), tun: () => dingeAusblenden(l, true) },
        { text: tr('Wieder einblenden'), tun: () => dingeAusblenden(l, false) }, '-',
        { text: tr('Filter speichern …'), aus: leer, tun: filterSpeichern },
        { text: tr('Als automatische Zuordnung'), aus: leer || f.ohneTag || f.tags.length > 0 || f.ausschnitt, titel: tr('Alles, was passt, bekommt den Tag von selbst – auch, was beim nächsten Welt-Export dazukommt.'),
            unter: () => tagWahl(t => { mapEdit(() => t.auto.push(clone(f))); melde(tr`„${t.name}“ gilt jetzt automatisch für ${nf(l.length)} Dinge`); }) }
    ], [h('b', null, tr`${nf(l.length)} Treffer`), filterText(f)]);
    return h('div', { class: 'fuss', id: 'filter-fuss' },
        h('div', { class: 'row' }, h('b', { class: 'zahl' }, tr`${nf(l.length)} Treffer`), h('span', { class: 'spacer' }),
            leer ? null : h('button', { class: 'link-btn', onclick: () => filterSetzen(newFilter()) }, tr('Zurücksetzen'))),
        h('div', { class: 'row', style: 'gap:6px;margin-top:8px' },
            h('button', { class: 'btn btn-small btn-primary', disabled: l.length ? null : true, onclick: () => karteWaehlen(keys, false) }, tr('Auswählen')),
            h('button', { class: 'btn btn-small', disabled: l.length ? null : true, onclick: ev => menueAn(ev.currentTarget, tagWahl(t => dingeTaggen(l, t, true))) }, tr('Tag geben')),
            h('button', { class: 'btn btn-small', 'aria-label': tr('Mehr'), title: tr('Mehr'), onclick: mehr }, '···')),
        leer ? null : checkInput(mapUI, 'filterBlass', tr('Rest blass zeigen'), { ch: saveMapPrefs, after: drawMap }));
}
function filterSpeichern() {
    const name = prompt(tr('Name des Filters'), filterText(mapUI.filter).slice(0, 40));
    if (!name) return;
    mapEdit(() => state.welt.filter.push({ id: uid(), name: name.trim(), f: clone(mapUI.filter) }));
    renderMapSide();
}
function filterSpalte() {
    const gesp = state.welt.filter;
    filterFormEl = filterForm(mapUI.filter, filterGeaendert, { dim: mapUI.dim });
    return [h('div', { class: 'rollt' },
        gesp.length ? h('div', { class: 'f-gespeichert' }, gesp.map(x => h('button', { type: 'button', class: 'f-chip', title: filterText(x.f), onclick: () => filterSetzen(clone(x.f)),
            ...kontext((X, Y) => menue(X, Y, [
                { text: tr('Anwenden'), tun: () => filterSetzen(clone(x.f)) },
                { text: tr('Umbenennen …'), tun: () => { const n = prompt(tr('Name des Filters'), x.name); if (n) { mapEdit(() => { x.name = n.trim(); }); renderMapSide(); } } },
                { text: tr('Mit dem jetzigen Filter überschreiben'), tun: () => mapEdit(() => { x.f = clone(mapUI.filter); }) }, '-',
                { text: tr('Löschen'), rot: true, tun: () => { mapEdit(() => { state.welt.filter = state.welt.filter.filter(y => y !== x); }); melde(tr`Filter „${x.name}“ gelöscht`); } }], [h('b', null, x.name), filterText(x.f)])) }, x.name))) : null,
        filterFormEl, h('p', { class: 'm-hinweis' }, tr('Wie der Filter rechnet: '), infoBtn(HELP_DP.filter, tr('Filter')))), filterFuss()];
}

// Einen Filter in einem Fenster bearbeiten (automatische Zuordnung eines Tags)
function filterFenster(titel, f, fertig, opt = {}) {
    const g = clone(f), zahl = h('b');
    const upd = () => { zahl.textContent = tr`${nf(filterTreffer(g, null, opt).length)} Treffer`; };
    upd();
    const m = openModal({ title: titel, body: h('div', { class: 'filter-fenster' }, filterForm(g, upd, opt)),
        foot: [zahl, h('span', { class: 'spacer' }), h('button', { class: 'btn', onclick: () => m.close() }, tr('Abbrechen')),
            h('button', { class: 'btn btn-primary', onclick: () => { m.close(); fertig(g); } }, tr('Übernehmen'))] });
}
