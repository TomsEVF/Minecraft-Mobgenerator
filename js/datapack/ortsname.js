'use strict';

/* =====================================================================
 * Ortsname beim Betreten: Name und Gefahr eines Orts in der Actionbar
 *
 *   ortsname/spieler   als jeder Spieler im Takt: Ort suchen, bei einem Wechsel anzeigen
 *   ortsname/suchen    alle Orte, die kleinsten zuerst – der erste passende gewinnt (Räume vor Bereichen vor Biomen)
 *   ortsname/zeigen    Name (und Gefahr) des neuen Orts
 *
 * Einstellungen: state.welt.ortsname = { an, form } für alle, an jedem Ort gefahr ('' oder 1–5) und ohneName.
 * Scoreboards: <ns>.ort (Nummer des Orts, 0 = keiner) und <ns>.ort_vorher.
 * ===================================================================== */

const newOrtsname = () => ({ an: false, form: 'stufe' });
const ORTSNAME_FORMEN = [['stufe', tr('Name und Stufe')], ['schaedel', tr('Name und Totenköpfe')], ['farbe', tr('Nur der Name in Farbe')]];
const GEFAHR_FARBEN = ['green', 'yellow', 'gold', 'red', 'dark_red'];
const GEFAHR = [['', tr('keine Angabe')], ...[tr('1 – harmlos'), tr('2 – etwas gefährlich'), tr('3 – gefährlich'), tr('4 – sehr gefährlich'), tr('5 – tödlich')].map((t, i) => [String(i + 1), t])];
const gefahrStufe = o => { const n = Math.round(num(o.gefahr, 0)); return n >= 1 && n <= 5 ? n : 0; };

// Orte mit Namen, die kleinsten zuerst: [{ o, name, stufe }] (o wie in orteBauen, welt/tags.js)
function ortsnamenListe() {
    if (!state.welt.ortsname?.an) return [];
    // Gebiete, die nur aus einem Tag entstanden sind, tragen keinen eigenen Namen
    const ausTag = mitTags(u => u.herkunft), rang = { raum: 0, gebiet: 1, zone: 1, biom: 2 };
    const eng = o => (o.art === 'biom' ? (o.obj.alle ? 1e6 : o.obj.biome.length) - (biomHatHoehe(o.obj) ? 0.5 : 0) : o.groesse);
    return orteBauen(state.welt).liste
        .filter(o => !o.obj.ohneName && !ausTag.has('g~' + o.obj.id) && (o.art !== 'zone' || String(o.obj.text || '').trim()) && (o.art !== 'biom' || o.obj.alle || o.obj.biome.length))
        .sort((a, b) => rang[a.art] - rang[b.art] || eng(a) - eng(b))
        .map(o => ({ o, name: o.name, stufe: gefahrStufe(o.obj) }));
}
// Text wie im Spiel: [Text, Farbe][]
function ortsnameTeile(name, stufe, form = state.welt.ortsname.form) {
    const farbe = stufe ? GEFAHR_FARBEN[stufe - 1] : 'white';
    if (!stufe || form === 'farbe') return [[name, farbe]];
    return form === 'schaedel' ? [[name, farbe], [' ' + '☠'.repeat(stufe), farbe]] : [[name, 'white'], [' · ', 'gray'], [L(`Stufe ${stufe}`, `Level ${stufe}`), farbe]];
}

DATAPACK_PARTS.push(rt => {
    const liste = datapackSupported() ? ortsnamenListe() : [];
    if (!liste.length) return;
    const O = dpObj('ort'), OV = dpObj('ort_vorher');
    const add = (path, what, lines) => rt.add(fnPath(`ortsname/${path}`), fnHeader(tr`Ortsname: ${what}`) + fnBody(lines));
    rt.hook.objectives.push(`scoreboard objectives add ${O} dummy`, `scoreboard objectives add ${OV} dummy`);
    rt.hook.los.push(`scoreboard players reset * ${O}`, `scoreboard players reset * ${OV}`);
    rt.hook.takt.push(`execute as @a[gamemode=!spectator] at @s run ${fnIdCall('ortsname/spieler')}`);
    add('spieler', tr('Ort des Spielers suchen, bei einem Wechsel anzeigen'), [
        `scoreboard players operation @s ${OV} = @s ${O}`,
        `scoreboard players set @s ${O} 0`,
        fnIdCall('ortsname/suchen'),
        `execute if score @s ${O} matches 1.. unless score @s ${O} = @s ${OV} run ${fnIdCall('ortsname/zeigen')}`
    ]);
    const wo = ({ o }) => {
        const b = o.box, x = o.obj;
        if (o.art === 'raum') return `if score @s ${dpObj('raum')} matches ${raumNummer(x.id)}`;
        if (o.art === 'biom') { const y = biomHoehe(x); return `${biomIf(x)}${biomHatHoehe(x) ? ` if entity @s[y=${y.y1},dy=${y.y2 - y.y1}]` : ''}`; }
        const kreis = o.art === 'zone' ? x.form === 'kreis' && x : x.art === 'kreis' && x.kreis;
        const quader = `if dimension ${o.dim} if entity @s[x=${b.x1},y=${b.y1},z=${b.z1},dx=${b.x2 - b.x1},dy=${b.y2 - b.y1},dz=${b.z2 - b.z1}]`;
        return kreis ? `${quader} positioned ${Math.floor(N(kreis.x)) + 0.5} ~ ${Math.floor(N(kreis.z)) + 0.5} if entity @s[distance=..${Math.round(N(kreis.r)) + 0.5}]` : quader;
    };
    add('suchen', tr('der kleinste passende Ort gewinnt'), liste.map((x, i) => `execute ${wo(x)} run return run scoreboard players set @s ${O} ${i + 1}`));
    add('zeigen', tr('Name des Orts in der Actionbar'), liste.map(({ name, stufe }, i) =>
        `execute if score @s ${O} matches ${i + 1} run return run title @s actionbar [${ortsnameTeile(name, stufe).map(([t, f]) => textComp(t, f)).join(',')}]`));
});

/* ---------- Oberfläche ---------- */
const ortsnameVorschau = (name, stufe) => h('span', { class: 'mc-tooltip', style: 'display:inline-block;padding:4px 10px' }, ortsnameTeile(name, stufe).map(([t, f]) => h('span', { style: `color:${COLOR_HEX[f]}` }, t)));
// Einstellung für alle Orte (Runde → Anzeige)
function ortsnameEditor(ch, redraw) {
    const w = state.welt.ortsname, n = w.an ? ortsnamenListe().length : 0;
    return h('div', { class: 'field', style: 'margin-top:12px' },
        checkInput(w, 'an', tr('Beim Betreten eines Orts seinen Namen und die Gefahr zeigen'), { ch, after: redraw, help: HELP_DP.ortsname }),
        w.an ? h('div', { style: 'margin:8px 0 0 26px' },
            seg(w, 'form', ORTSNAME_FORMEN, { ch, after: redraw }),
            h('div', { style: 'margin-top:8px' }, ortsnameVorschau(tr('Alte Burg'), 2), ' ', ortsnameVorschau(tr('Der Riss'), 4)),
            h('div', { class: 'hint', style: 'margin-top:8px' }, n ? tr`${n} Orte mit Namen. Die Gefahr stellst du an jedem Ort auf der Karte ein.` : tr('Noch keine Orte mit Namen – zeichne auf der Karte Bereiche oder Räume.'))) : null);
}
// Felder an einem Ort (Karte)
function ortsnameFeld(o, ch) {
    const w = state.welt.ortsname, box = h('div'), neu = () => { ch(); zeichnen(); };
    const zeichnen = () => box.replaceChildren(field(tr('Gefahr'), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('select', { value: String(gefahrStufe(o) || ''), style: 'width:auto', 'aria-label': tr('Gefahr'), onchange: ev => { o.gefahr = ev.target.value; neu(); } }, GEFAHR.map(([k, l]) => h('option', { value: k }, l))),
        checkInput(o, 'ohneName', tr('Name nicht anzeigen'), { ch, after: zeichnen })),
        w.an ? (o.ohneName ? null : h('span', null, tr('Beim Betreten steht im Spiel: '), ortsnameVorschau(o.text || o.name || (o.biome ? biomOrtName(o) : '?'), gefahrStufe(o))))
            : h('button', { type: 'button', class: 'link-btn', onclick: () => { w.an = true; neu(); } }, tr('Ortsnamen beim Betreten anzeigen'))));
    zeichnen();
    return box;
}
