'use strict';

/* =====================================================================
 * Loot-Dinge, die nach einem Import in der Welt fehlen
 *
 * Rahmen, Rüstungsständer, Loren und Boote sind Entities: Ein Treffer genügt, und sie sind weg. Fehlen sie in einer
 * neuen Welt-Datei, fragt der Generator, ob das gewollt ist:
 *   gewollt            die Loot-Stelle kommt aus dem Projekt
 *   nicht beabsichtigt sie bleibt (samt Tags), und das Datapack stellt das Ding beim Rundenstart wieder auf, falls es fehlt
 *   später             sie bleibt als „verschwunden“ markiert und wird nicht befüllt (Karte → Welt → Entscheiden)
 *
 * Felder an der Loot-Stelle: status 'weg' = fehlt, noch nicht entschieden · aufstellen true = nicht beabsichtigt ·
 * fehlt true = seit dem letzten Import nicht in der Welt · lage { x, y, z, yaw, pitch, snbt } = wie es in der alten Welt
 * stand (aus entities.json). Abgleich: kern/csv.js.
 *
 * Mit dem Haken „jede Runde wieder aufstellen“ (state.welt.aufstellenImmer, Karte → Welt) gilt das auch für alles, was beim
 * Import noch da war und danach kaputtgeht – solange es Loot bekommt. Weggerollte Fahrzeuge kommen dann an ihren Platz zurück.
 *
 * Datapack: aufstellen (Chunks laden), aufstellen/jetzt (zu Rundenbeginn, vor dem Befüllen). Die Dinge behalten ihre UUID,
 * bekommen keinen Event-Tag und bleiben deshalb nach der Runde stehen; der nächste Welt-Export kennt sie wieder.
 * ===================================================================== */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const istLootEntity = s => !!s.uuid && ENTITY_ARTS.has(spotArt(s));
const istFehlend = s => istLootEntity(s) && (s.status === 'weg' || !!s.fehlt);
// Lässt der Mob-Plan die Entity ohnehin verschwinden (entfernen, ersetzen, jede Runde neu)? Dann ist nichts zu fragen.
function planEntfernt(s) {
    const weg = ['neu', 'ersetzen', 'entfernen'];
    return weg.includes(mobEntscheid(s.uuid)?.art) || weg.includes(dingFolge('m~' + s.uuid).mob?.wirkung?.was);
}
const fehlendeOffen = () => state.welt.lootStellen.filter(s => s.status === 'weg' && istLootEntity(s) && !planEntfernt(s));
const fehlendeAufgestellt = () => state.welt.lootStellen.filter(s => s.fehlt && istLootEntity(s));

// Nach dem Abgleich: Lage und Daten der verschwundenen Entities aus dem bisherigen Scan aufheben, danach sind sie weg
function lageMerken(entities) {
    const offen = state.welt.lootStellen.filter(s => istFehlend(s) && !s.lage);
    if (!offen.length) return;
    const idx = new Map((entities || []).filter(e => e?.uuid).map(e => [e.uuid, e]));
    for (const s of offen) {
        const e = idx.get(s.uuid);
        if (e && [e.x, e.y, e.z].every(isNum)) s.lage = { x: e.x, y: e.y, z: e.z, yaw: e.yaw || 0, pitch: e.pitch || 0, snbt: e.snbt || '' };
    }
}

const FACING_NR = { down: 0, up: 1, north: 2, south: 3, west: 4, east: 5 };
const FACING_YAW = { south: 0, west: 90, north: 180, east: -90 };
// Ohne alten Scan geht es auch, nur schlichter – ein Rahmen braucht dann aber seine Richtung
const aufstellbar = s => UUID_RE.test(s.uuid) && (spotArt(s) !== 'rahmen' || !!s.lage?.snbt || s.facing in FACING_NR);
function aufstellenSetzen(s, an) {
    if (an) Object.assign(s, { aufstellen: true, fehlt: true, status: '' });
    else { delete s.aufstellen; delete s.fehlt; s.status = 'weg'; }
}
// Name des kleinsten Orts, in dem die Stelle liegt
function spotOrt(s) {
    const dim = s.dimension || OVERWORLD;
    return tagStand().orte.liste.filter(o => o.dim === dim && o.art !== 'biom' && o.enthaelt(N(s.x), N(s.y), N(s.z))).sort((a, b) => b.tiefe - a.tiefe)[0]?.name || '';
}

/* ---------- Rückfrage ---------- */
function fehlendeNachImport(r) {
    const neu = new Set(r.fragen.map(Csv.key));
    // auch Älteres, das noch nicht entschieden ist
    const offen = new Set(fehlendeOffen());
    const liste = state.welt.lootStellen.filter(s => offen.has(s) || (s.fehlt && istLootEntity(s) && neu.has(Csv.key(s)) && !planEntfernt(s)));
    if (liste.length) fehlendeFragen(liste);
}

function fehlendeFragen(liste) {
    if (!liste.length) return;
    // Entscheidungen erst beim Übernehmen anwenden
    const wahl = new Map(liste.map(s => [Csv.key(s), s.aufstellen ? 'auf' : '']));
    const gruppen = Object.keys(LOOT_ARTS).filter(a => ENTITY_ARTS.has(a)).map(a => [a, liste.filter(s => spotArt(s) === a)]).filter(g => g[1].length);
    const WAHL = [['weg', tr('Gewollt')], ['auf', tr('Nicht beabsichtigt')]];
    const knoepfe = (l, name) => {
        const an = v => l.every(s => wahl.get(Csv.key(s)) === v);
        return h('div', { class: 'seg', role: 'group', 'aria-label': name }, WAHL.map(([v, text]) => {
            const geht = v === 'weg' ? l : l.filter(aufstellbar);
            return h('button', { type: 'button', class: an(v) ? 'on' : '', 'aria-pressed': String(an(v)), disabled: !geht.length,
                title: geht.length ? null : tr('Die Richtung dieses Rahmens ist unbekannt, das Datapack kann ihn nicht aufstellen.'),
                onclick: () => { geht.forEach(s => wahl.set(Csv.key(s), v)); zeichnen(); } }, text);
        }));
    };
    const inhalt = h('div', { class: 'fehlend' }), fertig = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => uebernehmen() }, tr('Übernehmen'));
    const offeneArten = new Set(liste.length <= 12 ? gruppen.map(g => g[0]) : []);
    const m = openModal({ title: tr('Loot-Dinge fehlen in der Welt'), wide: true, body: inhalt,
        foot: [h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, tr('Später entscheiden')), fertig] });
    function zeichnen() {
        const rollt = m.body.scrollTop, n = v => [...wahl.values()].filter(x => x === v).length;
        inhalt.replaceChildren(
            h('p', null, liste.length === 1 ? tr('Das hier war in der alten Welt noch da und fehlt in der neuen. Ist das gewollt?')
                : tr`${nf(liste.length)} Dinge, die Loot haben können, waren in der alten Welt noch da und fehlen in der neuen. Ist das gewollt?`),
            h('ul', { class: 'hint' },
                h('li', null, h('b', null, tr('Gewollt: ')), tr('Die Loot-Stelle wird mit ihren Tags aus dem Projekt entfernt.')),
                h('li', null, h('b', null, tr('Nicht beabsichtigt: ')), tr('Die Loot-Stelle bleibt. Das Datapack stellt das Ding beim Rundenstart am alten Platz wieder auf, falls es fehlt.'))),
            liste.length > 1 ? h('div', { class: 'row fehlend-alle' }, h('b', null, tr('Für alle')), h('span', { class: 'spacer' }), knoepfe(liste, tr('Für alle'))) : null,
            gruppen.map(([a, l]) => h('details', { open: offeneArten.has(a) || null, ontoggle: ev => { if (ev.target.open) offeneArten.add(a); else offeneArten.delete(a); } },
                h('summary', null, icon(spotItem(l[0])), h('b', null, LOOT_ARTS[a].label), h('span', { class: 'muted zahl' }, nf(l.length)), h('span', { class: 'spacer' }),
                    l.length > 1 ? h('span', { onclick: ev => ev.preventDefault() }, knoepfe(l, LOOT_ARTS[a].label)) : null),
                // von dieser Art gibt es in der neuen Datei gar nichts: vielleicht beim Export abgewählt
                !state.welt.lootStellen.some(s => spotArt(s) === a && !istFehlend(s)) && l.length > 1 ? h('div', { class: 'hint' }, tr('In der neuen Datei steht gar nichts von dieser Art. Vielleicht wurde sie beim Export abgewählt, dann entscheide später und lade die Welt neu.')) : null,
                l.map(s => h('div', { class: 'fehlend-zeile' }, icon(spotItem(s)),
                    h('div', { class: 'fehlend-name' }, h('div', null, s.name || itemName(spotItem(s))), h('div', { class: 'hint zahl' }, [spotOrt(s), `${s.x} / ${s.y} / ${s.z}`].filter(Boolean).join(' · '))),
                    h('div', { class: 'tags eng' }, dingTags('l~' + Csv.key(s)).map(x => schild(x.tag))),
                    knoepfe([s], `${s.name || itemName(spotItem(s))} ${s.x} ${s.y} ${s.z}`))))),
            n('') && n('') < liste.length ? h('p', { class: 'hint' }, tr`${nf(n(''))} noch nicht entschieden. Sie bleiben als verschwunden markiert und werden nicht befüllt.`) : null);
        fertig.disabled = n('') === liste.length;
        m.body.scrollTop = rollt;
    }
    function uebernehmen() {
        const art = v => new Set(liste.filter(s => wahl.get(Csv.key(s)) === v).map(Csv.key));
        const weg = art('weg'), auf = art('auf');
        m.close();
        mapEdit(() => {
            state.welt.lootStellen = state.welt.lootStellen.filter(s => !(weg.has(Csv.key(s)) && istFehlend(s)));
            for (const s of state.welt.lootStellen) if (auf.has(Csv.key(s)) && istFehlend(s)) aufstellenSetzen(s, true);
            for (const k of weg) mapUI.sel.delete('l' + SEP + k);
        });
        melde([weg.size ? tr`Aus dem Projekt entfernt: ${nf(weg.size)}` : '', auf.size ? tr`Wird wieder aufgestellt: ${nf(auf.size)}` : ''].filter(Boolean).join(' · '));
    }
    zeichnen();
}

// Karte → Welt: Haken „jede Runde wieder aufstellen“
function aufstellenImmerZeile() {
    if (!state.welt.lootStellen.some(istLootEntity)) return null;
    return h('div', { style: 'margin-top:8px' }, checkInput(state.welt, 'aufstellenImmer', tr('Loot-Dinge jede Runde wieder aufstellen'), { ch: () => saveState(), help: HELP_DP.aufstellenImmer }));
}

/* ---------- Datapack ---------- */
const uuidZahlen = u => u.replace(/-/g, '').match(/.{8}/g).map(x => parseInt(x, 16) | 0).join(',');
// Was das Datapack aufstellt, jede UUID einmal, mit der Lage aus dem aktuellen Scan (fehlt es dort: wie es früher stand)
function aufstellListe() {
    const w = state.welt, scan = new Map(weltEntities.filter(e => e?.uuid).map(e => [e.uuid, e])), out = new Map();
    for (const s of w.lootStellen) {
        if (!istLootEntity(s) || s.status === 'weg' || out.has(s.uuid)) continue;
        const immer = !!w.aufstellenImmer && !!s.kategorie && !spotHidden(s);
        if (!(s.aufstellen || immer) || planEntfernt(s)) continue;
        const e = s.fehlt ? null : scan.get(s.uuid);
        const lage = e && [e.x, e.y, e.z].every(isNum) ? { x: e.x, y: e.y, z: e.z, yaw: e.yaw || 0, pitch: e.pitch || 0, snbt: e.snbt || '' } : s.lage;
        out.set(s.uuid, { ...s, lage, zurueckholen: immer && spotArt(s) === 'fahrzeug' });
    }
    return [...out.values()];
}
// Steht am Platz schon das gleiche Ding (von Hand ersetzt), kommt kein zweites dazu. Standen dort von Anfang an mehrere, zählt nur die UUID.
function platzFrei(s, typ, p) {
    const r = spotArt(s) === 'rahmen' ? 0.4 : 0.7, typen = spotArt(s) === 'rahmen' ? ['minecraft:item_frame', 'minecraft:glow_item_frame'] : [typ];
    if (weltEntities.some(e => e?.uuid !== s.uuid && typen.includes(nsId(e?.typ || '')) && Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) < r)) return '';
    return typen.map(t => `unless entity @e[type=${t},distance=..${r}] `).join('');
}
const INHALT = ['Item', 'Items', 'LootTable', 'LootTableSeed', 'equipment', 'ArmorItems', 'HandItems'];
function aufstellenBefehl(s) {
    const art = spotArt(s), typ = nsId(s.block), l = s.lage;
    const lore = /minecart$/.test(typ) ? 0.0625 : 0;
    const p = l || { x: N(s.x) + 0.5, y: N(s.y) + (art === 'rahmen' ? 0.5 : lore), z: N(s.z) + 0.5, yaw: FACING_YAW[s.facing] ?? 0, pitch: 0 };
    const ohne = new Set(['UUID', 'Pos', 'Motion', 'Rotation', 'FallDistance', 'fall_distance', 'OnGround', 'PortalCooldown', 'Fire', 'Passengers', 'id',
        ...(s.kategorie ? INHALT : [])]);     // den Inhalt bringt der Loot-Tag
    const alt = l?.snbt ? (snbtTeile(l.snbt) || []).filter(([k]) => !ohne.has(k)) : [];
    const teile = [['UUID', `[I;${uuidZahlen(s.uuid)}]`], ...(art === 'rahmen' ? [] : [['Rotation', `[${mpPos(p.yaw || 0)}f,${mpPos(p.pitch || 0)}f]`]]), ...alt];
    if (art === 'rahmen') {
        // Rahmen prüfen beim Laden ihren Block gegen die Position in den Daten – fehlt eins davon, steht ein Fehler im Server-Log
        teile.push(['Pos', `[${[p.x, p.y, p.z].map(v => mpPos(v) + 'd').join(',')}]`]);
        if (!alt.some(([k]) => k === 'block_pos')) teile.push(['block_pos', `[I;${s.x},${s.y},${s.z}]`]);
        if (!alt.some(([k]) => k === 'Facing')) teile.push(['Facing', `${FACING_NR[s.facing] ?? 1}b`]);
    }
    const xyz = [p.x, p.y, p.z].map(v => mpPos(v)).join(' '), am = `execute in ${s.dimension || OVERWORLD} positioned ${[p.x, p.y, p.z].map(v => { const t = String(mpPos(v)); return t.includes('.') ? t : t + '.0'; }).join(' ')} `;
    const weggerollt = `${am}as ${s.uuid} unless entity @s[distance=..1.5] run `;
    return [`${am}${platzFrei(s, typ, p)}unless entity ${s.uuid} run summon ${typ} ${xyz} ${snbtBauen(teile)}`,
        ...(s.zurueckholen ? [`${weggerollt}data merge entity @s {Motion:[0.0d,0.0d,0.0d]}`, `${weggerollt}tp @s ${xyz} ${mpPos(p.yaw || 0)} ${mpPos(p.pitch || 0)}`] : [])];
}

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const alle = aufstellListe(), l = alle.filter(aufstellbar);
    if (alle.length > l.length) rt.problems.push(['warn', tr`${alle.length - l.length} fehlende Rahmen lassen sich nicht aufstellen: Ihre Richtung ist unbekannt.`]);
    if (!l.length) return;
    const c = chunkCmds(l.map(s => ({ dimension: s.dimension || OVERWORLD, x: Math.floor(num(s.lage?.x, s.x)), z: Math.floor(num(s.lage?.z, s.z)) })), 'auf');
    if (c.n > 300) rt.problems.push(['warn', tr`Wieder aufstellen: Die Stellen liegen in ${c.n} Chunks. Das Laden kann den Server kurz bremsen.`]);
    rt.add(fnPath('aufstellen'), fnHeader(tr('Fehlende Rahmen, Rüstungsständer und Fahrzeuge: Chunks laden (aufgestellt wird zu Rundenbeginn)')) + fnBody(c.add));
    rt.add(fnPath('aufstellen/jetzt'), fnHeader(tr('Fehlende Rahmen, Rüstungsständer und Fahrzeuge wieder aufstellen')) + fnBody([l.flatMap(aufstellenBefehl), c.remove]));
    rt.hook.vorbereiten.push(`function ${fnId('aufstellen')}`);
    rt.hook.los.push(`function ${fnId('aufstellen/jetzt')}`);
    // Stopp vor Rundenbeginn: die Chunks trotzdem freigeben
    rt.hook.stop.push(c.remove);
});
