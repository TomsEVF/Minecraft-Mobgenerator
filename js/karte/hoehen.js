'use strict';

/* =====================================================================
 * Karte: Höhen-Regler, Höhenfarben und Gänge
 *
 * Der Regler zeigt die Etagen, auf denen im sichtbaren Ausschnitt Räume, Gänge oder Höhlen liegen (welt/hoehen.js) –
 * beim Verschieben und Zoomen passt er sich an. Klick, Mausrad und Bild auf/ab springen von Etage zu Etage; jede
 * andere Höhe geht über das Zahlenfeld. Gespeichert ist weiter mapUI.stufe (Platz in mapStufen).
 * Eine Etage mit Füßen auf Y wird bei Y + 1 aufgeschnitten.
 * ===================================================================== */

const etageSchnitt = y => Math.min(weltModell.yMax - 1, y + 1);
const stufeZuSchnitt = s => mapStufen().findIndex(x => x.schnitt === s);
const ETAGE_ART = { raum: tr('Räume'), gang: tr('Gänge'), hoehle: tr('Höhle') };

// Räume der Welt einmal suchen (dauert bei 1000 × 1000 Blöcken etwa eine Sekunde), dann Regler und Karte neu
function hoehenDaten() {
    const m = weltModell;
    if (!m || m.hoehen) return m?.hoehen || null;
    if (!m.hoehenLaeuft) {
        m.hoehenLaeuft = true;
        hoehenBerechnen(m, () => new Promise(r => setTimeout(r, 60))).then(D => {
            m.hoehen = D;
            if (weltModell === m && $('#height-rail')) { railNeu(); drawMap(); }
        });
    }
    return null;
}
const ausschnitt = () => { const v = mapUI.vb; return v ? { x1: Math.floor(v.x), z1: Math.floor(v.z), x2: Math.ceil(v.x + v.w), z2: Math.ceil(v.z + v.h) } : null; };
function etagenJetzt() {
    const D = hatWelt() ? hoehenDaten() : null, b = ausschnitt();
    return D && b ? hoehenEtagen(D, b) : { liste: [], weitere: 0 };
}

function setStufe(i) {
    const n = mapStufen().length;
    const v = Math.max(0, Math.min(n - 1, i));
    if (v === mapUI.stufe) return;
    mapUI.stufe = v;
    saveMapPrefs();
    railNeu();
    drawMap();
    drawSchnitt();
    renderListe();
}
// Zur nächsten Etage: 1 = tiefer, −1 = höher. Ohne Etagen im Ausschnitt blockweise
function etageWechseln(d) {
    const alle = [0, ...etagenJetzt().liste.map(e => stufeZuSchnitt(etageSchnitt(e.y)))].filter(i => i >= 0).sort((a, b) => a - b);
    if (alle.length < 2) { setStufe(mapUI.stufe + d); return; }
    const cur = mapUI.stufe | 0, ziel = d > 0 ? alle.find(i => i > cur) : alle.reverse().find(i => i < cur);
    if (ziel != null) setStufe(ziel);
}

let railStand = '';
function railNeu() { const r = $('#height-rail'); if (r) { const s = r.querySelector('.rail-liste')?.scrollTop || 0; r.replaceWith(heightRail()); railSichtbar(s); } }
// Nach Verschieben und Zoomen: nur neu bauen, wenn sich die Etagen geändert haben
const railBald = debounce(() => { if ($('#height-rail') && !$('#height-rail input:focus') && JSON.stringify(etagenJetzt()) !== railStand) railNeu(); }, 180);
function railSichtbar(rollt = 0) {
    const l = $('#height-rail .rail-liste'), an = l?.querySelector('.on');
    if (!l) return;
    l.scrollTop = rollt;
    if (an) l.scrollTop = Math.max(Math.min(l.scrollTop, an.offsetTop - l.offsetTop), an.offsetTop - l.offsetTop + an.offsetHeight - l.clientHeight);
}

function heightRail() {
    const st = mapStufen(), welt = hatWelt();
    const cur = Math.max(0, Math.min(st.length - 1, mapUI.stufe | 0));
    if (!wmLaedt) mapUI.stufe = cur;   // ohne Welt gibt es weniger Höhen: die gemerkte nicht verlieren
    const x = st[cur], E = etagenJetzt(), mehr = [];
    railStand = JSON.stringify(E);
    const zeile = (an, tun, titel, inhalt, cls = '') => h('button', { type: 'button', class: 'rail-zeile' + (an ? ' on' : '') + cls, 'aria-pressed': String(an), title: titel, onclick: tun }, inhalt);
    const zeilen = [zeile(cur === 0, () => setStufe(0), tr('Oberfläche||Karte'), h('b', null, tr('Oben')), ' top')];
    if (welt) {
        const gross = Math.max(1, ...E.liste.map(e => e.n));
        const l = E.liste.map(e => ({ s: etageSchnitt(e.y), e }));
        if (cur > 0 && !l.some(z => z.s === x.schnitt)) l.push({ s: x.schnitt });   // von Hand gewählte Höhe dazwischen
        l.sort((a, b) => b.s - a.s);
        for (const { s, e } of l) {
            if (!e) { zeilen.push(zeile(true, () => {}, tr`Schnitt bei Y ${s}`, [h('b', null, s - 1), h('span', { class: 'rail-art' }, tr('frei gewählt'))], ' frei')); continue; }
            const teile = Object.entries(e.arten).sort((a, b) => b[1].n - a[1].n).map(([k, a]) => tr`${ETAGE_ART[k]}: ${a.zahl} (${nf(a.n)} Blöcke)`);
            zeilen.push(zeile(s === x.schnitt, () => setStufe(stufeZuSchnitt(s)), [tr`Füße auf Y ${e.y}`, ...teile].join('\n'),
                [h('b', null, e.y), h('span', { class: 'rail-art' }, ETAGE_ART[e.art], h('i', { class: 'art-' + e.art, style: `width:${Math.max(6, Math.sqrt(e.n / gross) * 100)}%` }))]));
        }
        if (!weltModell.hoehen) mehr.push(tr('Etagen werden gesucht …'));
        else if (!E.liste.length) mehr.push(tr('Hier gibt es keine Räume oder Höhlen.'));
        else if (E.weitere) mehr.push(tr`+ ${E.weitere} kleinere: näher heranzoomen`);
    } else st.slice(1).forEach((y, i) => zeilen.push(zeile(cur === i + 1, () => setStufe(i + 1), `Y ${y.y_oben} … ${y.y_unten}`, h('b', null, `${y.y_oben} … ${y.y_unten}`))));
    const feld = welt ? h('input', { type: 'number', class: 'zahl', min: weltModell.yMin, max: weltModell.yMax - 2, value: cur ? x.schnitt - 1 : '', placeholder: 'Y', 'aria-label': tr('Höhe der Füße (Y)'), title: tr('Jede andere Höhe: Y der Füße eintippen'),
        onchange: ev => { const y = parseInt(ev.target.value, 10); ev.target.blur(); setStufe(Number.isFinite(y) ? stufeZuSchnitt(Math.max(weltModell.yMin, Math.min(weltModell.yMax - 1, y + 1))) : 0); } }) : null;
    const rail = h('div', { class: 'height-rail', id: 'height-rail', role: 'group', 'aria-label': tr('Höhe') },
        h('div', { class: 'rail-head' }, tr('Höhe'), infoBtn(HELP_DP.hoehe, tr('Höhe'))),
        h('div', { class: 'rail-liste' }, zeilen),
        mehr.length ? h('div', { class: 'rail-mehr' }, mehr) : null,
        h('div', { class: 'rail-fuss' },
            welt ? h('button', { type: 'button', class: 'rail-mode', title: tr('Einen Block höher'), 'aria-label': tr('Einen Block höher'), onclick: () => setStufe(cur - 1) }, '▴') : null, feld,
            welt ? h('button', { type: 'button', class: 'rail-mode', title: tr('Einen Block tiefer'), 'aria-label': tr('Einen Block tiefer'), onclick: () => setStufe(cur + 1) }, '▾') : null,
            h('button', { type: 'button', class: 'rail-mode' + (mapUI.nachHoehe ? ' on' : ''), title: mapUI.nachHoehe ? tr('Loot und Bereiche: nur in dieser Höhe (klicken: immer alle)') : tr('Loot und Bereiche: immer alle (klicken: nur in dieser Höhe)'),
                onclick: () => { mapUI.nachHoehe = !mapUI.nachHoehe; saveMapPrefs(); renderMapView(); } }, mapUI.nachHoehe ? '⇕' : '∞')));
    rail.addEventListener('wheel', railRad, { passive: false });
    return rail;
}
// Mausrad: eine Raste = eine Etage; das Trackpad schickt viele kleine Schritte, die zählen erst zusammen
let radSumme = 0, radZeit = 0;
function railRad(ev) {
    ev.preventDefault();
    const jetzt = Date.now();
    if (jetzt - radZeit > 250) radSumme = 0;
    radZeit = jetzt;
    radSumme += ev.deltaMode ? ev.deltaY * 40 : ev.deltaY || ev.deltaX;   // mit Umschalt wird aus senkrecht waagerecht
    if (Math.abs(radSumme) < 40) return;
    const d = Math.sign(radSumme);
    radSumme = 0;
    if (ev.shiftKey) setStufe(mapUI.stufe + d); else etageWechseln(d);
}

/* ---------- Auf der Karte ---------- */
// Boden-Höhen des gezeigten Bildes: Block-Y an (x, z) oder WM_OHNE
function bodenBild() {
    if (!hatWelt()) return null;
    const st = aktStufe(), m = weltModell;
    if (st.ebene !== 'schicht' || st.schnitt == null) return null;
    const { bodenY, innen, lava, W, H } = wmBildCache(m, st.schnitt, Math.max(1, +mapUI.tiefe || 16));
    return { schnitt: st.schnitt, unten: st.schnitt - 1 - Math.max(1, +mapUI.tiefe || 16), an: (x, z) => (x < m.x1 || z < m.z1 || x >= m.x1 + W || z >= m.z1 + H ? WM_OHNE : bodenY[(z - m.z1) * W + x - m.x1]),
        lava: (x, z) => x >= m.x1 && z >= m.z1 && x < m.x1 + W && z < m.z1 + H && lava[(z - m.z1) * W + x - m.x1] === 1,
        innen: (x, z) => x >= m.x1 && z >= m.z1 && x < m.x1 + W && z < m.z1 + H && innen[(z - m.z1) * W + x - m.x1] === 1 };
}
// Linien zwischen Blöcken verschiedener Höhe (nah genug): dünn für eine Stufe, kräftig für mehr. Draußen nur an hohen
// Kanten wie Mauern, sonst läge ein Gitter über jedem Hang
function hoehenKanten(g, vb, sx) {
    const B = mapUI.hoehenTon && sx / (window.devicePixelRatio || 1) >= 4 ? bodenBild() : null;
    if (!B) return;
    const x2 = Math.ceil(vb.x + vb.w), z2 = Math.ceil(vb.z + vb.h);
    const duenn = new Path2D(), dick = new Path2D();
    for (let z = Math.floor(vb.z); z <= z2; z++) for (let x = Math.floor(vb.x); x <= x2; x++) {
        const a = B.an(x, z);
        if (a < B.unten) continue;
        const heiss = B.lava(x, z);   // der Grund eines Lavasees ist nicht zu sehen
        const l = heiss && B.lava(x - 1, z) ? a : B.an(x - 1, z), o = heiss && B.lava(x, z - 1) ? a : B.an(x, z - 1), drin = B.innen(x, z);
        if (l >= B.unten && l !== a && (drin || B.innen(x - 1, z) || Math.abs(l - a) > 3)) { const p = Math.abs(l - a) > 1 ? dick : duenn; p.moveTo(x, z); p.lineTo(x, z + 1); }
        if (o >= B.unten && o !== a && (drin || B.innen(x, z - 1) || Math.abs(o - a) > 3)) { const p = Math.abs(o - a) > 1 ? dick : duenn; p.moveTo(x, z); p.lineTo(x + 1, z); }
    }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1 / sx * (window.devicePixelRatio || 1); g.stroke(duenn);
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5 / sx * (window.devicePixelRatio || 1); g.stroke(dick);
}
// Höhe als Zahl in Räumen und Gängen, dazu der Verlauf der Gänge (nur was im Schnitt wirklich zu sehen ist)
function hoehenLayer(u) {
    const D = weltModell?.hoehen, b = ausschnitt(), out = [];
    if (!D || !b || !mapUI.layers.bild || (!mapUI.hoehenTon && !mapUI.gangLinien)) return out;
    const B = bodenBild();
    if (!B) return out;
    const tiefe = Math.max(1, +mapUI.tiefe || 16), farbe = y => `rgb(${hoehenFarbe(y + 1 - B.schnitt).join(',')})`;
    const da = ([x, y, z]) => B.an(x, z) === y - 1;
    if (mapUI.gangLinien) for (const l of D.linien) {
        if (l.length / u < 14 || !l.some(p => p[0] >= b.x1 && p[0] <= b.x2 && p[2] >= b.z1 && p[2] <= b.z2)) continue;
        for (let i = 0; i < l.length; i++) {
            if (!da(l[i])) continue;
            const a = i;
            while (i + 1 < l.length && da(l[i + 1])) i++;
            if (i - a < 2) continue;
            const stueck = l.slice(a, i + 1), pts = stueck.map(p => `${p[0] + 0.5},${p[2] + 0.5}`).join(' ');
            out.push(svg('polyline', { class: 'gang-rand', points: pts }), svg('polyline', { class: 'gang-linie', points: pts, style: `--c:${farbe(stueck[stueck.length >> 1][1])}` }));
            // geht der Gang über oder unter dem Schnitt weiter?
            for (const [ende, weiter] of [[l[a], l[a - 1]], [l[i], l[i + 1]]]) if (weiter && weiter[1] !== ende[1]) out.push(svg('text', { x: ende[0] + 0.5, y: ende[2] + 0.5 + 4 * u, 'font-size': 11 * u, 'text-anchor': 'middle', class: 'hoehe-zahl' }, weiter[1] > ende[1] ? '▲' : '▼'));
        }
    }
    if (mapUI.hoehenTon) {
        const zahlen = [];
        for (const r of D.raeume) {
            if (r.y > B.schnitt || r.y < B.schnitt - tiefe || r.x2 < b.x1 || r.x1 > b.x2 || r.z2 < b.z1 || r.z1 > b.z2) continue;
            if (Math.max(r.x2 - r.x1, r.z2 - r.z1) / u < 26 || Math.sqrt(r.n) / u < 12) continue;
            // die Zelle, die der Mitte am nächsten liegt und im Bild ist
            let best = -1, dd = Infinity;
            for (let k = 0; k < r.n; k++) {
                const d = (r.xs[k] - r.mx) ** 2 + (r.zs[k] - r.mz) ** 2;
                if (d < dd && Math.abs(B.an(r.xs[k], r.zs[k]) + 1 - r.y) <= 1) { dd = d; best = k; }
            }
            if (best >= 0) zahlen.push({ r, x: r.xs[best] + 0.5, z: r.zs[best] + 0.5 });
        }
        zahlen.sort((a, c) => c.r.n - a.r.n);
        const platz = [];
        for (const { r, x, z } of zahlen) {
            if (platz.length >= 160) break;
            if (platz.some(p => Math.abs(p[0] - x) < 26 * u && Math.abs(p[1] - z) < 13 * u)) continue;   // nicht übereinander
            platz.push([x, z]);
            out.push(svg('text', { x, y: z + 15 * u, 'font-size': 11 * u, 'text-anchor': 'middle', class: 'hoehe-zahl' + (Math.abs(r.y + 1 - B.schnitt) <= 1 ? ' jetzt' : ''), style: `--c:${farbe(r.y)}` }, String(r.y)));
        }
    }
    return out;
}
