'use strict';

/* =====================================================================
 * Vergleich – Kits, Loot, Drops und Wellen gegeneinander, mit festen Regeln
 *
 * Stufen: Was braucht man, um etwas zu schaffen?
 *   1  mit dem Start-Kit
 *   2  mit dem, was man in Stufe 1 dazu findet
 *   3  mit den Items der Stufe 2
 *   4  schwierig: mit den Items der Stufe 3 oder nur mit gutem Spielen
 *   5  (nur intern) selbst damit kaum zu schaffen
 * Loot der Stufe n ist das, was man in Stufe n findet; damit geht man in Stufe n + 1.
 *
 * Eine Stufe kommt aus drei Quellen, in dieser Reihe: von Hand (state.vergleich.stufen[Schlüssel]), aus dem Namen
 * („Loot-Stufe 3“, chests/stufe_3, auch vom Tag, der die Loot-Table verteilt), sonst berechnet.
 * Schlüssel: l~<Loot-Table> · m~<Mob> · w~<Spawn-Gebiet> · s~<Tag>~<Wirkung „spawn“>
 *
 * vgRechnen() liefert alles auf einmal; die Seite (oberflaeche/vergleich.js), das Sprachmodell (vergleich/ki.js) und
 * MCP (kern/api.js) benutzen dasselbe Ergebnis. Im Datapack steht davon nichts.
 * ===================================================================== */
const VG_STUFEN = [
    [1, tr('Stufe 1'), tr('mit dem Start-Kit schaffbar')],
    [2, tr('Stufe 2'), tr('mit zusätzlichen Items, die man findet')],
    [3, tr('Stufe 3'), tr('mit Items der Stufe 2')],
    [4, tr('Stufe 4'), tr('schwierig, mit gutem Spielen machbar')]
];
const vgStufeName = n => (n === 5 ? tr('zu schwer') : n ? tr`Stufe ${n}` : '–');
const vgMitte = l => { const s = [...l].sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
const vgKitItems = k => k.items.map(x => x.item).filter(i => i && i.id);
const vgKitName = (k, i) => pick(k.titel) || tr`Kit ${i + 1}`;

// Stufe von Hand oder aus einem Namen → { n, von: 'hand' | 'name' } oder null
function vgSoll(key, namen) {
    const hand = state.vergleich.stufen[key];
    if (hand) return { n: hand, von: 'hand' };
    for (const x of namen) { const m = String(x || '').match(/(?:stufe|tier|stage|level)[\s_-]*([1-4])(?!\d)/i); if (m) return { n: +m[1], von: 'name' }; }
    return null;
}

// Stufe aus dem Namen, auch wenn von Hand eine andere eingestellt ist (für die Auswahl „automatisch“)
const vgSollOhneHand = x => vgSoll('', x.namen)?.n || null;

const VG_KISTEN = new Set(['chest', 'armor_stand', 'generic']);
function vgLootQuellen() {
    // Wie viele Plätze bekommen welche Loot-Table, und über welche Tags?
    const st = tagStand(), orte = new Map(), tags = new Map();
    for (const f of st.folge.values()) { const t = f.loot?.wirkung.lootTable; if (t?.mode === 'library' && t.value) orte.set(t.value, (orte.get(t.value) || 0) + 1); }
    for (const t of state.welt.tags) for (const w of t.tut) if (w.art === 'loot' && w.lootTable.mode === 'library' && w.lootTable.value) tags.set(w.lootTable.value, [...(tags.get(w.lootTable.value) || []), t.name]);
    return { orte, tags };
}
const vgTable = src => (src?.mode === 'library' && src.value ? state.tables.find(t => t.id === src.value) : null);
// Loot-Tables, die als Belohnung einer Welle kommen
function vgBelohnung(g) {
    const b = g.belohnung;
    if (!b?.art) return [];
    if (b.art === 'kategorie') return (state.welt.tags.find(t => t.id === b.kategorie)?.tut || []).filter(w => w.art === 'loot').map(w => vgTable(w.lootTable)).filter(Boolean);
    return [vgTable(b.lootTable)].filter(Boolean);
}
// Drops eines Mobs: eigene Loot-Table und Ausrüstung; null = normale Minecraft-Drops, die kennt der Generator nicht
function vgDrops(m) {
    const t = vgTable(m.loot), out = t ? vgFunde(t) : [];
    for (const [platz, it] of Object.entries(m.equip)) {
        const d = m.drop[platz];
        if (!it?.id || !ITEMS.has(strip(it.id))) continue;
        const p = d?.mode === 'never' ? 0 : d?.mode === 'always' ? 1 : d && d.mode !== 'default' ? Math.min(1, num(d.pct) / 100) : DROP_DEFAULT;
        if (p) out.push({ it: { ...it, count: 1 }, p, erw: p });
    }
    return t || m.loot?.mode === 'empty' || m.loot?.mode === 'none' ? out : null;
}

function vgRechnen() {
    const R = state.vergleich.regeln, funde = [];
    const melden = (regel, ernst, key, name, text) => funde.push({ regel, ernst, key, name, text });
    const pr = f => Math.round((f - 1) * 100);

    /* ---------- Kits ---------- */
    const kits = state.spiel.kits.map((k, i) => ({ key: 'k~' + i, i, name: vgKitName(k, i), start: kitZumStart(k), items: vgKitItems(k), aus: vgAusruestung(vgKitItems(k), k.effekte), effekte: k.effekte }));
    const start = kits.filter(k => k.start).sort((a, b) => a.aus.summe - b.aus.summe);
    const basis = start.length ? start[(start.length - 1) >> 1] : { name: '', items: [], effekte: [], aus: vgAusruestung([]) };
    const mitteKit = start.length ? vgMitte(start.map(k => k.aus.summe)) : 0;
    for (const k of kits) k.mal = start.length ? vgFaktor(k.aus.summe - mitteKit) : 1;
    const ruestung = basis.items.map(vgItem);
    // Maßstab für die Ausrüstung im Loot. Auch ohne gutes Kit gelten Leder und Stein als Stufe 1
    const niveauKit = Math.max(12, (VG_PLAETZE.reduce((a, p) => a + Math.max(0, ...ruestung.filter(v => v.platz === p[1]).map(v => v.punkte)), 0) + Math.max(0, ...ruestung.filter(v => v.art === 'nah' || v.art === 'fern').map(vgNiveau))) / 2);
    if (R.kits && start.length > 1) {
        const grenze = 1 + R.toleranz / 100;
        for (const k of start) {
            const teile = Object.entries({ [tr('Angriff')]: 'angriff', [tr('Schutz')]: 'schutz', [tr('Heilung')]: 'heilung', [tr('Nutzen')]: 'nutzen' }).map(([n, f]) => [n, k.aus.punkte[f] - vgMitte(start.map(x => x.aus.punkte[f]))]).sort((a, b) => (k.mal > 1 ? b[1] - a[1] : a[1] - b[1]));
            if (k.mal > grenze) melden('kits', 'warn', k.key, k.name, tr`${pr(k.mal)} % stärker als das mittlere Kit, vor allem bei ${teile[0][0]}.`);
            else if (k.mal < 1 / grenze) melden('kits', 'warn', k.key, k.name, tr`${-pr(k.mal)} % schwächer als das mittlere Kit, vor allem bei ${teile[0][0]}.`);
        }
        for (const k of kits) if (!k.start && k.aus.summe > mitteKit) melden('kits', 'info', k.key, k.name, tr('Dieses Respawn-Kit ist stärker als das mittlere Start-Kit. Sterben lohnt sich dann.'));
    }

    /* ---------- Loot ---------- */
    const mitItem = it => vgAusruestung([...basis.items, it], basis.effekte).summe - basis.aus.summe;
    // Wert je Truhe: was der Inhalt einem Spieler mit dem mittleren Kit im Mittel bringt
    const wert = l => l.reduce((a, f) => a + Math.max(0, f.erw > 1 ? mitItem({ ...f.it, count: f.erw * f.it.count }) : f.erw * mitItem(f.it)), 0);
    const niveau = l => {
        const teile = l.map(f => [vgNiveau(vgItem(f.it)), f]).filter(x => x[0] !== null), summe = teile.reduce((a, [, f]) => a + f.erw, 0);
        return teile.length && 1 - teile.reduce((a, [, f]) => a * (1 - f.p), 1) >= .2 ? teile.reduce((a, [n, f]) => a + n * f.erw, 0) / summe : null;
    };
    // Wie viel besser als das mittlere Kit? Mit Leder und Holz im Kit: Kette = Stufe 2, Eisen = 3, gut verzaubert oder Diamant = 4
    const stufeAus = n => (n === null ? null : [7, 14, 22].findIndex(g => n - niveauKit <= g) + 1 || 4);
    const { orte, tags } = vgLootQuellen(), dropTables = new Set(state.mobs.flatMap(e => [e.mob.loot, ...e.varianten.map(v => v.loot)]).filter(x => x?.mode === 'library').map(x => x.value));
    const loot = state.tables.filter(t => t.type !== 'entity' && !dropTables.has(t.id) && t.pools.some(p => p.entries.length)).map(t => {
        const f = vgFunde(t), n = niveau(f), key = 'l~' + t.id, namen = [t.path, ...(tags.get(t.id) || [])], soll = vgSoll(key, namen), ist = stufeAus(n);
        return { key, t, namen, name: t.path || tr('(ohne Pfad)'), funde: f, wert: wert(f), niveau: n, ist, soll, stufe: soll?.n || ist, orte: orte.get(t.id) || 0, frei: orte.size > 0 && !orte.get(t.id) && !lootTableUsage(t.id).length, kiste: VG_KISTEN.has(t.type) };
    });

    /* ---------- Mobs und Wellen ---------- */
    const mobs = state.mobs.map(e => {
        const w = vgMob({ mob: e.id }), drops = vgDrops(e.mob), key = 'm~' + e.id;
        return { key, e, name: mobEntryLabel(e), w, gruppe: [[{ w, n: 1 }]], opt: { spieler: istBoss(e) ? R.spieler : 1 }, drops, wert: drops ? wert(drops) : null, lootStufe: drops ? stufeAus(niveau(drops)) : null, namen: [e.name], soll: vgSoll(key, [e.name]) };
    }).filter(m => !m.w.harmlos);
    const wellen = [];
    for (const g of state.welt.gebiete) {
        const gruppe = g.wellen.map(w => w.mobs.map(x => ({ w: vgMob(x), n: num(x.anzahl, 1), x })).filter(x => x.w)).filter(l => l.some(x => !x.w.harmlos));
        if (!gruppe.length) continue;
        const b = vgBelohnung(g), drops = gruppe.flat().map(({ x, n }) => { const e = x.vanilla ? null : mobEntryById(x.mob); return [e ? vgDrops(applyVariant(e.mob, e.varianten.find(v => v.id === x.variante))) || [] : [], n]; });
        const funde2 = [...b.flatMap(t => vgFunde(t)), ...drops.flatMap(([d, n]) => d.map(f => ({ ...f, erw: f.erw * n, p: 1 - (1 - Math.min(.999, f.p)) ** n })))];
        wellen.push({ key: 'w~' + g.id, g, name: g.name || g.id, gruppe, opt: { spieler: R.spieler, max: Math.max(1, num(g.grenzen.max, 8)) }, belohnung: b, drops: funde2, wert: wert(funde2), lootStufe: stufeAus(niveau(funde2)), namen: [g.name], soll: vgSoll('w~' + g.id, [g.name]) });
    }
    for (const t of state.welt.tags) for (const w of t.tut) {
        if (w.art !== 'spawn' || !w.mobs.length) continue;
        const l = w.mobs.map(x => ({ w: vgMob(x), g: Math.max(0, num(x.gewicht, 1)), k: (num(x.von, 1) + num(x.bis, 1)) / 2, neutral: MOB_BY_ID.get(x.vanilla ? strip(x.vanilla) : mobEntryById(x.mob)?.mob.id)?.cat === 'neutral' })).filter(x => x.w), summe = l.reduce((a, x) => a + x.g * x.k, 0);
        // Tiere, die nur zurückschlagen, sind keine Gegner
        if (!summe || l.every(x => x.w.harmlos || x.neutral)) continue;
        const max = Math.max(1, num(w.max, 8)), key = `s~${t.id}~${w.id}`;
        // was höchstens gleichzeitig da ist, nach Häufigkeit gemischt
        let rest = max;
        const gruppe = l.sort((a, b) => b.g * b.k - a.g * a.k).map(x => { const n = Math.min(rest, Math.max(1, Math.round(max * x.g * x.k / summe))); rest -= n; return { w: x.w, n }; }).filter(x => x.n > 0);
        wellen.push({ key, tag: t, name: t.name + (t.tut.filter(y => y.art === 'spawn').length > 1 ? ` (${t.tut.filter(y => y.art === 'spawn').indexOf(w) + 1})` : ''), spawn: true, gruppe: [gruppe], opt: { spieler: w.je === 'spieler' ? 1 : R.spieler, max }, belohnung: [], drops: null, wert: null, lootStufe: null, namen: [t.name], soll: vgSoll(key, [t.name]) });
    }

    /* ---------- Leiter: mit welcher Ausrüstung geht man in welche Stufe? ---------- */
    const leiter = [{ stufe: 1, items: basis.items, aus: basis.aus }], ziele = [...mobs, ...wellen];
    const kampf = (z, aus) => vgKampf(z.gruppe, aus, z.opt);
    for (const z of ziele) { z.kampf = kampf(z, basis.aus); z.ist = z.kampf.last <= 1 ? 1 : null; }
    for (let n = 1; n < 4; n++) {
        // Fundstellen der Stufe: Truhen (sonst alles, was Loot hat) und besiegte Wellen samt Belohnung, nach Zahl der Plätze gemischt
        const da = loot.filter(l => (l.stufe || 1) === n && (l.orte || !orte.size)), kisten = da.some(l => l.kiste) ? da.filter(l => l.kiste) : da;
        const stellen = [...kisten.map(l => ({ funde: l.funde, n: l.orte || 1 })), ...wellen.filter(w => !w.spawn && (w.soll?.n || w.ist) === n && w.drops.length).map(w => ({ funde: w.drops, n: 1 }))];
        const plaetze = stellen.reduce((a, x) => a + x.n, 0), gegner = mobs.filter(m => !istBoss(m.e) && (m.soll?.n || m.ist) === n && m.drops?.length);
        const quellen = [...stellen.map(x => ({ funde: x.funde, mal: R.truhen * x.n / plaetze })), ...gegner.map(m => ({ funde: m.drops, mal: R.gegner / gegner.length }))];
        const items = [...leiter[n - 1].items, ...vgTypisch(quellen, leiter[n - 1].items)], aus = vgAusruestung(items, basis.effekte);
        leiter.push({ stufe: n + 1, items, aus, quellen: quellen.length });
        for (const z of ziele) if (!z.ist) { const k = kampf(z, aus); if (n < 3 ? k.last <= 1 : k.last <= R.gut) { z.ist = n + 1; z.kampf = k; } else if (n === 3) { z.ist = 5; z.kampf = k; } }
    }
    for (const z of ziele) {
        z.stufe = z.soll?.n || z.ist;
        z.lasten = leiter.map(l => kampf(z, l.aus).last);      // Belastung mit der Ausrüstung jeder Stufe
    }
    for (const k of kits) k.schafft = wellen.filter(w => kampf(w, k.aus).last <= 1).length;

    /* ---------- Regeln: Loot ---------- */
    if (R.loot) {
        if (!start.length) melden('loot', 'info', '', tr('Kein Start-Kit'), tr('Verglichen wird mit einem Spieler ohne Ausrüstung.'));
        for (const l of loot) {
            if (l.soll && l.ist && l.soll.n !== l.ist) melden('loot', Math.abs(l.soll.n - l.ist) > 1 ? 'warn' : 'info', l.key, l.name, l.ist > l.soll.n ? tr`Soll ${vgStufeName(l.soll.n)} sein, die Ausrüstung darin ist aber so gut wie ${vgStufeName(l.ist)}.` : tr`Soll ${vgStufeName(l.soll.n)} sein, die Ausrüstung darin ist aber nur so gut wie ${vgStufeName(l.ist)}.`);
            if (l.t.type === 'chest' && !l.frei && l.wert < .3) melden('loot', 'info', l.key, l.name, tr('Bringt einem Spieler mit Start-Kit fast nichts.'));
        }
        for (const [n] of VG_STUFEN) {
            const g = loot.filter(l => l.stufe === n && l.t.type === 'chest' && !l.frei && l.niveau !== null);
            if (g.length < 4) continue;
            const mitte = vgMitte(g.map(l => l.wert));
            for (const l of g) if (l.wert > 2.5 * mitte) melden('loot', 'warn', l.key, l.name, tr`Je Truhe ${(l.wert / mitte).toFixed(1)}-mal so viel wert wie üblich in ${vgStufeName(n)}.`); else if (l.wert < .3 * mitte) melden('loot', 'info', l.key, l.name, tr`Je Truhe nur ${Math.round(l.wert / mitte * 100)} % von dem wert, was in ${vgStufeName(n)} üblich ist.`);
        }
        leiter.slice(1).forEach((x, i) => {
            const vor = leiter[i], n = i + 1, plus = x.aus.summe - vor.aus.summe;
            if (!ziele.some(z => z.stufe > n)) return;
            if (!x.quellen) melden('loot', 'info', '', vgStufeName(n), tr`In ${vgStufeName(n)} findet man nichts, was für ${vgStufeName(n + 1)} hilft.`);
            else if (plus < 5) melden('loot', 'info', '', vgStufeName(n), tr`Der Loot aus ${vgStufeName(n)} macht kaum stärker. Der Sprung zu ${vgStufeName(n + 1)} fehlt.`);
        });
    }

    /* ---------- Regeln: Drops ---------- */
    if (R.drops) {
        const mit = mobs.filter(m => m.wert !== null), je = n => mit.filter(m => m.stufe === n).map(m => m.wert), leicht = vgMitte(je(1));
        for (const m of mit) {
            if (m.stufe >= 3 && m.wert <= Math.max(1, leicht * 1.2)) melden('drops', m.stufe >= 4 ? 'warn' : 'info', m.key, m.name, tr`Ein Gegner der ${vgStufeName(Math.min(4, m.stufe))}, der kaum mehr fallen lässt als einer der Stufe 1.`);
            if (m.stufe < 4 && m.lootStufe && m.lootStufe > m.stufe + 1) melden('drops', 'warn', m.key, m.name, tr`Lässt Ausrüstung der ${vgStufeName(m.lootStufe)} fallen, ist aber schon in ${vgStufeName(m.stufe)} zu besiegen.`);
            const hoch = je(m.stufe + 1);
            if (m.stufe < 4 && hoch.length > 1 && m.wert > 3 && m.wert > 1.5 * vgMitte(hoch) && !(m.lootStufe > m.stufe + 1)) melden('drops', 'info', m.key, m.name, tr`Lohnt sich mehr als stärkere Gegner der ${vgStufeName(m.stufe + 1)}.`);
        }
        for (const m of mobs) if (m.soll && m.soll.n !== m.ist) melden('drops', m.ist === 5 || Math.abs(m.soll.n - m.ist) > 1 ? 'warn' : 'info', m.key, m.name, tr`Soll ${vgStufeName(m.soll.n)} sein, ist berechnet aber ${vgStufeName(m.ist)}.`);
    }

    /* ---------- Regeln: Wellen ---------- */
    if (R.wellen) for (const w of wellen) {
        if (w.ist === 5) melden('wellen', 'warn', w.key, w.name, tr`Selbst mit den Items der Stufe 3 kaum zu schaffen: etwa ${w.kampf.last.toFixed(1)}-mal so viel Schaden, wie man aushält.`);
        else if (w.soll && w.soll.n !== w.ist) melden('wellen', Math.abs(w.soll.n - w.ist) > 1 ? 'warn' : 'info', w.key, w.name, tr`Soll ${vgStufeName(w.soll.n)} sein, ist berechnet aber ${vgStufeName(w.ist)}.`);
        if (!w.spawn && w.stufe >= 2 && w.wert < 1) melden('wellen', 'info', w.key, w.name, tr('Fordert die Spieler, bringt ihnen aber nichts.'));
        else if (!w.spawn && w.lootStufe && w.stufe <= 4 && Math.abs(w.lootStufe - w.stufe) > 1) melden('wellen', 'info', w.key, w.name, w.lootStufe > w.stufe ? tr`Die Belohnung ist mit ${vgStufeName(w.lootStufe)} zu gut für ${vgStufeName(w.stufe)}.` : tr`Die Belohnung ist mit ${vgStufeName(w.lootStufe)} zu schwach für ${vgStufeName(w.stufe)}.`);
        if (!w.spawn && w.gruppe.length > 1) {
            const last = w.gruppe.map(g => vgKampf([g], basis.aus, w.opt).last), i = last.findIndex((x, j) => j && x < .6 * last[j - 1]);
            if (i > 0) melden('wellen', 'info', w.key, w.name, tr`Welle ${i + 1} ist deutlich leichter als Welle ${i}.`);
        }
    }
    return { kits, basis, mitteKit, niveauKit, loot, mobs, wellen, leiter, funde: funde.sort((a, b) => (a.ernst === b.ernst ? 0 : a.ernst === 'warn' ? -1 : 1)) };
}

// Kurzfassung für MCP (nur Zahlen und Texte, keine Verweise auf Objekte)
function vgKurz(was) {
    const r = vgRechnen(), will = k => !was?.length || was.includes(k), z = (x, n = 1) => (x === null || x === undefined ? null : +(+x).toFixed(n));
    const stufe = x => ({ stufe: x.stufe ?? null, berechnet: x.ist ?? null, ...(x.soll ? { soll: x.soll.n, soll_von: x.soll.von } : {}) });
    return {
        stufen: Object.fromEntries(VG_STUFEN.map(([n, , text]) => [n, text])), hinweis: 'stufe 5 = selbst mit guter Ausrüstung kaum zu schaffen. belastung = Schaden im Verhältnis zu dem, was ein Spieler mit der Ausrüstung von Stufe 1, 2, 3, 4 aushält (bis 1 = geschafft).',
        einstellungen: state.vergleich.regeln,
        auffaellig: r.funde.filter(f => will(f.regel)).map(f => ({ regel: f.regel, wichtig: f.ernst === 'warn', schluessel: f.key, name: f.name, text: f.text })),
        ausruestung_je_stufe: r.leiter.map(l => ({ stufe: l.stufe, punkte: z(l.aus.summe, 0), schaden_je_sekunde: z(l.aus.dps), heilung: z(l.aus.heil) })),
        ...(will('kits') ? { kits: r.kits.map(k => ({ nr: k.i, name: k.name, start: k.start, punkte: z(k.aus.summe, 0), zum_mittleren: z(k.mal, 2), ...Object.fromEntries(Object.entries(k.aus.punkte).map(([a, b]) => [a, z(b, 0)])) })) } : {}),
        ...(will('loot') ? { loot: r.loot.map(l => ({ schluessel: l.key, path: l.name, ...stufe(l), wert_je_truhe: z(l.wert), plaetze: l.orte })) } : {}),
        ...(will('drops') ? { drops: r.mobs.map(m => ({ schluessel: m.key, name: m.name, typ: m.e.mob.id, ...stufe(m), staerke: z(m.w.punkte, 0), leben: z(m.w.hp, 0), schaden_je_sekunde: z(m.w.dps), drops_wert: z(m.wert) })) } : {}),
        ...(will('wellen') ? { wellen: r.wellen.map(w => ({ schluessel: w.key, name: w.name, ...(w.spawn ? { spawn: true } : {}), ...stufe(w), belastung: w.lasten.map(x => z(x, 2)), belohnung_wert: z(w.wert) })) } : {})
    };
}
