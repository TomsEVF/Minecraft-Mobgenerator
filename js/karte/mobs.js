'use strict';

/* =====================================================================
 * Karte: Mobs (Ebene „Mobs“, Werkzeug „Mob“, Eigenschaften)
 *
 * Ebene: jedes Entity aus dem Mob-Scan als Punkt in der Farbe seines Tags oder seiner Entscheidung, nah als Spawn-Ei mit
 *        Blickrichtung (gezeichnet von karte/dinge.js über mobZeichnen); neue Mobs als Stern. Ausblenden nach Gruppe
 *        (Monster, Tiere …), Art oder einzeln – links unter „Mobs in der Welt“.
 * Werkzeug „Mob“ (B): Klick setzt einen Wunsch-Mob, eingerastet auf den Boden mit genug Platz für diesen Mob.
 * Rechts: Entscheidung je Mob oder für die ganze Auswahl (bleibt, jede Runde neu, ersetzen, entfernen).
 * Refs: m~<uuid> (Scan) · mw~<id> (Wunsch-Mob). Modell: welt/mobs.js, Datapack: datapack/mobplan.js.
 * ===================================================================== */

mapUI.mobNeu = mapUI.mobNeu || { mob: '', vanilla: 'zombie', variante: '' };
mapUI.mobWann = mapUI.mobWann || 'runde';
mapUI.zeigeAusMobs = !!mapUI.zeigeAusMobs;

const mapWuensche = () => (mapUI.dim !== MOBPLAN_DIM ? [] : mobplan().wunsch.filter(w => inY(w.y)));
const mobRef = e => 'm' + SEP + e.uuid;
const wunschRef = w => 'mw' + SEP + w.id;
// Blickrichtung (Yaw: 0 = Süden, 90 = Westen) als Einheitsvektor auf der Karte
const yawDir = yaw => { const a = num(yaw, 0) * Math.PI / 180; return [-Math.sin(a), Math.cos(a)]; };
const BLICK = [[0, tr('Süden')], [-90, tr('Osten')], [180, tr('Norden')], [90, tr('Westen')]];

function mobZeichnen(d, u, isSel, label) {
    const e = d.obj, ref = d.key, on = isSel(ref), art = mobArt(e) || dingFolge(ref).mob?.wirkung.was || '';
    const bilder = u < 0.16, rr = bilder ? 12 * u : Math.max(4.5 * u, 0.5);
    const x = num(e.x, 0), z = num(e.z, 0);
    const cls = 'map-mob' + (on ? ' sel' : '') + (art ? ' ' + art : '') + (e.fehlt ? ' fehlt' : '') + (dingVersteckt(d) ? ' aus' : '');
    const grp = svg('g', { class: cls, style: `--c:${dingFarbe(d)}`, 'data-ref': ref });
    if (bilder) {
        const [dx, dz] = yawDir(e.yaw);
        grp.append(svg('line', { x1: x, y1: z, x2: x + dx * rr * 1.7, y2: z + dz * rr * 1.7, class: 'blick' }));
        grp.append(svg('circle', { cx: x, cy: z, r: rr * (on ? 1.15 : 1), class: 'ring' }));
        const url = iconUrl(mobBild(e.typ), drawMapSoon);
        if (url) grp.append(svg('image', { href: url, x: x - rr * 0.7, y: z - rr * 0.7, width: rr * 1.4, height: rr * 1.4, style: 'image-rendering:pixelated' }));
        if (art === 'entfernen') grp.append(svg('path', { d: `M${x - rr} ${z - rr} L${x + rr} ${z + rr} M${x + rr} ${z - rr} L${x - rr} ${z + rr}`, class: 'kreuz' }));
        const name = e.name && label(x, z - rr - 4 * u, e.name, 10);
        if (name) grp.append(name);
    } else {
        grp.append(svg('circle', { cx: x, cy: z, r: on ? rr * 1.5 : rr, class: 'punkt' }));
    }
    grp.append(svg('title', null, `${dingName(d)} · ${d.x} ${d.y} ${d.z} · ${folgeText(d)}${e.fehlt ? ' · ' + tr('nicht mehr im Scan') : ''}\n${dingTags(ref).map(t => t.tag.name).join(', ') || tr('ohne Tag')}`));
    return grp;
}
function wunschLayer(u, isSel, label) {
    const out = [], bilder = u < ICON_ZOOM;
    const g = svg('g', { class: 'map-mobs' });
    for (const w of mapWuensche()) {
        const ref = wunschRef(w), on = isSel(ref);
        const x = N(w.x) + 0.5, z = N(w.z) + 0.5;
        const r = bilder ? 13 * u : Math.max(6 * u, 0.8);
        const grp = svg('g', { class: 'map-wunsch' + (on ? ' sel' : '') + ' ' + w.wann, 'data-ref': ref },
            svg('path', { d: formPath('stern', x, z, on ? r * 1.2 : r) }));
        if (bilder) {
            const [dx, dz] = yawDir(w.yaw);
            grp.append(svg('line', { x1: x, y1: z, x2: x + dx * r * 1.6, y2: z + dz * r * 1.6, class: 'blick' }));
            const url = iconUrl(mobBild(w.vanilla || mobEntryById(w.mob)?.mob.id || ''), drawMapSoon);
            if (url) grp.append(svg('image', { href: url, x: x - r * 0.5, y: z - r * 0.5, width: r, height: r, style: 'image-rendering:pixelated' }));
            const name = label(x, z - r - 4 * u, wunschName(w), 10);
            if (name) grp.append(name);
        }
        grp.append(svg('title', null, `${wunschName(w)} · ${w.x} ${w.y} ${w.z} · ${WUNSCH_WANN.find(x => x[0] === w.wann)?.[1]}`));
        g.append(grp);
    }
    out.push(g);
    return out;
}

/* ---------- Werkzeug ---------- */
function mobToolHint() {
    return tr('Klick setzt einen neuen Mob. Mit Weltmodell rastet er auf den Boden unter der Schnitthöhe ein – mit so viel Platz, wie der Mob braucht.');
}
function mobToolOptions() {
    return [h('span', { class: 'hint' }, tr('Neuer Mob')), regelMobWahl(mapUI.mobNeu, () => {}, renderMapMain),
        seg(mapUI, 'mobWann', WUNSCH_WANN, { ch: () => {} })];
}
// Y zum Draufstellen für einen Mob dieser Art (Boden + 1), null ohne Weltmodell oder ohne passenden Boden
function mobStehY(x, z, typ) {
    if (!hatWelt()) return null;
    const st = aktStufe();
    const von = st.ebene === 'schicht' && st.schnitt != null ? st.schnitt : weltModell.yMax - 1;
    const b = wmBoden(weltModell, x, z, von, weltModell.yMin, mobHoehe(typ));
    return b && b.y > -Infinity ? b.y + 1 : null;
}
function mobKlick(pt) {
    const n = mapUI.mobNeu;
    if (!n.mob && !n.vanilla) { toast(tr('Erst oben einen Mob wählen.')); return; }
    const typ = n.vanilla || mobEntryById(n.mob)?.mob.id || 'zombie';
    let y = mobStehY(pt.x, pt.z, typ);
    if (y == null) {
        y = Math.round(num(mapUI.y, 64));
        if (hatWelt()) toast(tr`Dort ist kein Boden mit ${mobHoehe(typ)} Blöcken Platz – Y ${y} von Hand prüfen.`);
    }
    const list = mobplan().wunsch;
    const w = newWunschMob({ ...n, x: pt.x, y, z: pt.z, wann: mapUI.mobWann });
    w.id = uniqueId(list, n.vanilla || n.mob || 'mob');
    mapEdit(() => { list.push(w); mapUI.sel = new Set([wunschRef(w)]); });
}

/* ---------- Seitenleiste ---------- */
function mobSide() {
    const alle = mobEintraege();
    const p = mobplan();
    if (!alle.length && !p.wunsch.length) return h('div', { class: 'hint' }, tr('Kein Mob-Scan geladen. Er kommt mit dem Welt-Export des Panels (entities.json). Neue Mobs setzt du mit dem Werkzeug „Mob“ (B).'));
    const nach = (key) => { const m = new Map(); alle.forEach(e => { const k = key(e); m.set(k, (m.get(k) || 0) + 1); }); return m; };
    const gruppen = nach(e => mobGruppe(e.typ));
    const arten = [...nach(e => e.typ)].sort((a, b) => b[1] - a[1]);
    const neu = () => { saveState(); renderMapSide(); drawMap(); renderListe(); };
    const umschalten = (liste, k) => { const i = liste.indexOf(k); if (i >= 0) liste.splice(i, 1); else liste.push(k); neu(); };
    const waehlen = pred => karteWaehlen(alle.filter(e => pred(e) && (mapUI.zeigeAusMobs || !mobVersteckt(e))).map(mobRef), false);
    const zahl = {};
    alle.forEach(e => { const a = mobArt(e); zahl[a] = (zahl[a] || 0) + 1; });
    return h('div', null,
        h('div', { class: 'map-legend' }, MOB_GRUPPEN.filter(([k]) => gruppen.get(k)).map(([k, l]) => h('div', { class: 'legend-row' },
            h('input', { type: 'checkbox', checked: !p.aus.gruppen.includes(k), title: tr('auf der Karte zeigen'), onchange: () => umschalten(p.aus.gruppen, k) }),
            h('span', { class: 'legend-name' }, l), h('span', { class: 'muted' }, gruppen.get(k)),
            h('button', { class: 'link-btn', onclick: () => waehlen(e => mobGruppe(e.typ) === k) }, tr('wählen'))))),
        klappMerken('mob-arten', h('details', { class: 'mob-arten' }, h('summary', null, tr`${arten.length} Arten`),
            h('div', { class: 'map-legend', 'data-rollt': 'mob-arten' }, arten.map(([typ, n]) => h('div', { class: 'legend-row' + (p.aus.arten.includes(typ) ? ' aus' : '') },
                h('input', { type: 'checkbox', checked: !p.aus.arten.includes(typ), title: tr('auf der Karte zeigen'), onchange: () => umschalten(p.aus.arten, typ) }),
                icon(mobBild(typ), { cls: 'legend-icon' }), h('span', { class: 'legend-name' }, mobTypName(typ)), h('span', { class: 'muted' }, n),
                h('button', { class: 'link-btn', onclick: () => waehlen(e => e.typ === typ) }, tr('wählen'))))))),
        p.versteckt.length ? h('button', { class: 'link-btn', onclick: () => { mapEdit(() => { p.versteckt = []; }); } }, tr`${p.versteckt.length} einzeln ausgeblendete wieder zeigen`) : null,
        h('div', { class: 'map-legend', style: 'margin-top:8px' }, MOB_ENTSCHEIDUNGEN.filter(([a]) => a && zahl[a]).map(([a, l]) => h('div', { class: 'legend-row' },
            h('span', { class: 'color-dot', style: `background:${MOB_FARBE[a]}` }), h('span', { class: 'legend-name' }, l), h('span', { class: 'muted' }, zahl[a]),
            h('button', { class: 'link-btn', onclick: () => waehlen(e => mobArt(e) === a) }, tr('wählen'))))),
        p.wunsch.length ? h('div', { class: 'hint' }, tr`${p.wunsch.length} neue Mobs (Werkzeug „Mob“)`) : null);
}

/* ---------- Entscheidung (einzeln und für eine Auswahl) ---------- */
function mobEntscheidEditor(liste, redraw) {
    const arten = new Set(liste.map(mobArt));
    const d0 = liste.length === 1 ? mobEntscheid(liste[0].uuid) : null;
    const wahl = { art: arten.size === 1 ? [...arten][0] : '#', mob: d0?.mob || '', vanilla: d0?.vanilla || '', variante: d0?.variante || '', zurueck: !!d0?.zurueck, team: d0?.team || '' };
    const anwenden = () => {
        if (wahl.art === '#') return;
        if (wahl.art === 'neu' && liste.some(e => !e.snbt)) toast(tr('Für manche Mobs fehlen die Daten aus dem Scan – sie bleiben unverändert.'));
        mapEdit(() => liste.forEach(e => {
            if (wahl.art === 'neu' && !e.snbt && !mobEntscheid(e.uuid)?.snbt) return;
            setMobEntscheid(e, wahl.art, wahl.art === 'ersetzen' ? { mob: wahl.mob, vanilla: wahl.vanilla, variante: wahl.variante } : wahl.art === 'bleibt' ? { zurueck: wahl.zurueck, team: wahl.team } : wahl.art === 'neu' ? { team: wahl.team } : {});
        }));
    };
    const durchTag = liste.length === 1 ? dingFolge(mobRef(liste[0])).mob : null;
    const optionen = [...(arten.size > 1 ? [['#', tr('– gemischt –')]] : []), ...MOB_ENTSCHEIDUNGEN.map(([k, l]) => [k, k ? l : durchTag ? tr`wie der Tag sagt (${wirkungText(durchTag.wirkung)})` : liste.length > 1 ? tr('nichts von Hand – Tags gelten') : l])];
    const erklaerung = {
        '': durchTag ? '' : tr('Das Datapack lässt den Mob in Ruhe – er kann z. B. verschwinden, wenn kein Spieler in der Nähe ist.'),
        bleibt: tr('Einmal markiert, damit er nie von selbst verschwindet. Auf Wunsch zu Rundenbeginn zurück an seinen Platz (wenn sein Chunk geladen ist).'),
        neu: tr('Das Original wird einmal ohne Beute entfernt. Jede Runde erscheint an seinem Platz eine Kopie mit allen Daten aus dem Scan (Name, Ausrüstung, Leben …), die am Rundenende wieder verschwindet.'),
        ersetzen: tr('Das Original wird einmal entfernt. Jede Runde erscheint dort der gewählte Mob – z. B. eine eigene Vorlage mit Ausrüstung.'),
        entfernen: tr('Einmal ohne Beute entfernen (mit allem, was auf ihm reitet).')
    }[wahl.art];
    return [
        h('div', { class: 'section-label' }, tr('Von Hand entscheiden')),
        selectInput(wahl, 'art', optionen, { ch: () => {}, after: () => { anwenden(); redraw(); }, style: 'width:100%' }),
        wahl.art === 'ersetzen' ? h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:6px' }, regelMobWahl(wahl, anwenden, redraw)) : null,
        wahl.art === 'bleibt' ? checkInput(wahl, 'zurueck', tr('zu Rundenbeginn zurück an seinen Platz'), { ch: anwenden }) : null,
        ['bleibt', 'neu'].includes(wahl.art) ? field(tr('Team'), mobTeamWahl(wahl, anwenden, redraw), null, HELP_DP.mobTeam) : null,
        erklaerung ? h('div', { class: 'hint', style: 'margin-top:6px' }, erklaerung) : null
    ];
}

function mobInspector(it, head) {
    const e = it.obj, d = mapDing(refOf(it));
    const versteckt = mobVersteckt(e);
    const redraw = () => { renderMapInspector(); };
    const aus = Object.entries(e.ausruestung || {});
    return [
        head(dingName(d), [e.name ? mobTypName(e.typ) : '', `${d.x} / ${d.y} / ${d.z}`, e.fehlt ? tr('nicht mehr im Scan') : ''].filter(Boolean).join(' · '), icon(mobBild(e.typ))),
        tagLeiste([d]),
        dingFolgeBlock(d),
        h('div', { style: 'margin-top:12px' }, mobEntscheidEditor([e], redraw)),
        h('details', null, h('summary', null, tr('Details')), h('table', { class: 'stats' }, h('tbody', null,
            [[tr('Position'), `${Math.floor(e.x)} ${Math.floor(e.y)} ${Math.floor(e.z)}`],
                [tr('Blick'), `${Math.round(num(e.yaw, 0))}°`],
                e.leben != null ? [tr('Leben'), String(e.leben)] : null,
                e.persistent != null && !e.fehlt ? [tr('Verschwindet nie'), e.persistent ? tr('ja') : tr('nein')] : null,
                e.tags?.length ? [tr('Tags'), e.tags.join(', ')] : null,
                aus.length ? [tr('Ausrüstung'), aus.map(([s, id]) => `${s}: ${itemName(id)}`).join(', ')] : null,
                e.reiter?.length ? [tr('Reiter'), e.reiter.map(mobTypName).join(', ')] : null,
                [tr('Gruppe'), MOB_GRUPPEN.find(x => x[0] === mobGruppe(e.typ))?.[1]],
                ['UUID', e.uuid]]
                .filter(Boolean).map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: k === 'UUID' ? 'mono' : null }, v)))))),
        e.fehlt ? h('div', { class: 'hint' }, tr('Dieser Mob fehlt im aktuellen Scan – meist, weil das Datapack ihn schon entfernt oder ersetzt hat. Die Entscheidung gilt weiter.')) : null,
        e.snbt ? h('details', { style: 'margin-top:10px' }, h('summary', null, tr('Daten aus dem Scan (SNBT)')), h('pre', { class: 'mono snbt' }, e.snbt)) : null,
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:12px' },
            h('button', { class: 'btn btn-small', onclick: () => dingeAusblenden([d], !versteckt) }, versteckt ? tr('Wieder einblenden') : tr('Ausblenden')),
            h('button', { class: 'btn btn-small', title: tr('Alle sichtbaren Mobs dieser Art auswählen'), onclick: () => karteWaehlen(kartenDinge().hell.filter(x => x.k === 'mob' && x.obj.typ === e.typ).map(x => x.key), false) }, tr`Alle: ${mobTypName(e.typ)}`))
    ];
}

function wunschInspector(it, head) {
    const w = it.obj;
    const ch = () => { mapPushUndo(false); saveState(); drawMap(); renderMapSide(); drawSchnitt(); pruefInspectorNeu(); };
    const typ = w.vanilla || mobEntryById(w.mob)?.mob.id || '';
    return [
        head(wunschName(w), tr('Neuer Mob'), icon(mobBild(w.vanilla || mobEntryById(w.mob)?.mob.id || ''))),
        field(tr('Name'), textInput(w, 'name', { ch: inspChange, placeholder: tr('optional, nur für dich') })),
        field(tr('Mob'), h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, regelMobWahl(w, ch, renderMapInspector))),
        field(tr('Position'), h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, coordRow(w, ['x', 'y', 'z']),
            hatWelt() ? h('button', { class: 'btn btn-small', title: tr('Auf den Boden unter der Schnitthöhe setzen, mit genug Platz für diesen Mob'), onclick: () => {
                const y = mobStehY(N(w.x), N(w.z), typ);
                if (y == null) { toast(tr`Dort ist kein Boden mit ${mobHoehe(typ)} Blöcken Platz.`); return; }
                mapEdit(() => { w.y = y; });
            } }, tr('⤓ auf den Boden')) : null)),
        field(tr('Blickrichtung'), selectInput(w, 'yaw', BLICK, { ch: () => { w.yaw = N(w.yaw); ch(); }, style: 'width:auto' })),
        field(tr('Wann'), seg(w, 'wann', WUNSCH_WANN, { ch, after: renderMapInspector }),
            w.wann === 'einmal' ? tr('Wird einmal beschworen und bleibt dauerhaft in der Welt (auch nach der Runde). Erneutes Anwenden ersetzt ihn.')
                : tr('Erscheint zu jedem Rundenbeginn und verschwindet am Ende.')),
        h('div', { class: 'hint' }, `ID ${w.id}`),
        h('div', { style: 'margin-top:12px' }, delBtn())
    ];
}

// Teil der Mehrfachauswahl: Entscheidung für alle gewählten Mobs
function mobMulti(items) {
    const mobs = items.filter(it => it.t === 'm').map(it => it.obj);
    if (!mobs.length) return null;
    const arten = new Map();
    mobs.forEach(e => arten.set(e.typ, (arten.get(e.typ) || 0) + 1));
    return h('details', { open: true }, h('summary', null, tr`Mobs (${mobs.length})`),
        mobEntscheidEditor(mobs, renderMapInspector),
        arten.size > 1 ? h('div', { style: 'margin-top:8px' }, [...arten].sort((a, b) => b[1] - a[1]).map(([t, n]) => h('button', { class: 'zeile', onclick: () => karteWaehlen(items.filter(it => it.t === 'm' && it.obj.typ === t).map(refOf), false) },
            icon(mobBild(t)), h('span', { class: 'z-name' }, tr`nur ${mobTypName(t)}`), h('span', { class: 'zahl' }, nf(n))))) : null);
}
