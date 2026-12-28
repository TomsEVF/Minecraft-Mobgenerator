'use strict';

/* =====================================================================
 * Geschichte: Hintergrund des Projekts und Entwürfe, die dazu passen
 *
 * Man schreibt auf, worum es in der Welt geht. Ein Sprachmodell (Leitung aus loot/vorschlag.js) macht daraus erst
 * kurze Ideen und arbeitet dann nur die angehakten aus. Ins Projekt kommt ein Entwurf erst mit „Übernehmen“.
 * Die Geschichte selbst steht nur im Projekt, nie im Datapack: Sie sorgt dafür, dass alles zusammenpasst.
 *
 * state.geschichte = { text, wunsch, arten, menge, ideen: [Idee] }
 * Idee = { id, art, name, text, ort (Schlüssel wie r~halle oder ''), fuer (nur Loot: truhe | mob), an,
 *          stand: 'idee' | 'entwurf' | 'drin', entwurf, ziel (ID im Projekt, wenn drin) }
 * Entwurf je Art:
 *   ort       { name, info }                          benennt einen vorhandenen Ort
 *   mob       { mob: Mob-Zustand, beute: Verweis }
 *   loot      { table, fuellen: Truhen am Ort damit füllen }
 *   ereignis  { name, wenn, sekunden, einmal, texte: [{ text, form, wer }], ton, mobs: [{ mob, anzahl }], wellen: [{ titel, mobs }] }
 *   dazu immer: weg (was die Prüfung gestrichen hat), warum (Begründung des Modells)
 * Verweis: ID im Projekt oder 'idee:<ID>' auf einen anderen Entwurf; der kommt beim Übernehmen mit.
 *
 * Ohne Oberfläche: die Seite dazu steht in oberflaeche/geschichte.js.
 * ===================================================================== */
const GESCH_ARTEN = [
    ['ort', tr('Orte und Räume'), 'filled_map'],
    ['mob', tr('Mobs und Bosse'), 'iron_sword'],
    ['loot', tr('Loot und Gegenstände'), 'chest'],
    ['ereignis', tr('Ereignisse und Ansagen'), 'bell']
];
const GESCH_REIHE = ['ort', 'loot', 'mob', 'ereignis'];     // ausarbeiten in dieser Reihe: Mobs brauchen Loot, Ereignisse brauchen Mobs
const GESCH_MENGE = { wenig: 6, mittel: 12, viel: 24 };
const GESCH_FARBEN = [['', tr('Standard')], ['white', tr('Weiß')], ['gray', tr('Grau')], ['yellow', tr('Gelb')], ['gold', tr('Gold')], ['red', tr('Rot')], ['dark_red', tr('Dunkelrot')], ['green', tr('Grün')], ['dark_green', tr('Dunkelgrün')], ['aqua', tr('Aqua')], ['blue', tr('Blau')], ['light_purple', tr('Pink')], ['dark_purple', tr('Violett')]];
const GESCH_WENN = [['start', tr('Beim Rundenstart')], ['zeit', tr('Nach einer Zeit')], ['alle', tr('Immer wieder')], ['betritt', tr('Jemand betritt den Ort')], ['verlaesst', tr('Der Letzte verlässt den Ort')], ['glocke', tr('Jemand läutet eine Glocke')], ['knopf', tr('Per Knopf im Panel')]];
const GESCH_TEXT_MAX = 16000;   // Zeichen der Geschichte, die mitgeschickt werden (lokale Modelle haben wenig Platz)
const GESCH_ORTE_MAX = 140;

const newIdee = (extra = {}) => ({ id: uid(), art: 'ort', name: '', text: '', ort: '', fuer: 'truhe', an: true, stand: 'idee', entwurf: null, ziel: '', ...extra });
const ideeById = id => state.geschichte.ideen.find(i => i.id === id);

function hydrateGeschichte(g) {
    const out = newGeschichte(), S = v => String(v ?? '');
    if (!g || typeof g !== 'object') return out;
    out.text = S(g.text);
    out.wunsch = S(g.wunsch);
    if (Array.isArray(g.arten)) out.arten = GESCH_ARTEN.map(a => a[0]).filter(a => g.arten.includes(a));
    if (g.menge in GESCH_MENGE) out.menge = g.menge;
    const da = new Set();
    for (const x of Array.isArray(g.ideen) ? g.ideen : []) {
        if (!x || typeof x !== 'object' || !GESCH_ARTEN.some(a => a[0] === x.art)) continue;
        const i = newIdee({ art: x.art, name: S(x.name), text: S(x.text), ort: S(x.ort), fuer: x.fuer === 'mob' ? 'mob' : 'truhe', an: x.an !== false, ziel: S(x.ziel) });
        if (x.id && !da.has(x.id)) i.id = S(x.id);
        da.add(i.id);
        i.entwurf = hydrateEntwurf(i.art, x.entwurf);
        i.stand = x.stand === 'drin' ? 'drin' : i.entwurf ? 'entwurf' : 'idee';
        out.ideen.push(i);
    }
    return out;
}
function hydrateEntwurf(art, e) {
    if (!e || typeof e !== 'object') return null;
    const L = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []), mobs = v => L(v).map(x => ({ mob: String(x.mob || ''), anzahl: Math.max(1, num(x.anzahl, 1)) }));
    const o = { weg: (Array.isArray(e.weg) ? e.weg : []).map(String), warum: String(e.warum || '') };
    if (art === 'ort') return { ...o, name: String(e.name || ''), info: String(e.info || '') };
    if (art === 'mob') return e.mob?.id ? { ...o, mob: withDefaults(newMobState(e.mob.id), e.mob), beute: String(e.beute || '') } : null;
    if (art === 'loot') return Array.isArray(e.table?.pools) ? { ...o, table: hydrate(e.table), fuellen: !!e.fuellen } : null;
    return { ...o, name: String(e.name || ''), wenn: GESCH_WENN.some(w => w[0] === e.wenn) ? e.wenn : 'zeit', sekunden: Math.max(1, num(e.sekunden, 300)), einmal: e.einmal !== false,
        texte: L(e.texte).map(t => ({ text: String(t.text || ''), form: REGEL_FORM.some(f => f[0] === t.form) ? t.form : 'titel', wer: t.wer === 'ort' ? 'ort' : 'alle' })),
        ton: String(e.ton || ''), mobs: mobs(e.mobs), wellen: L(e.wellen).map(w => ({ titel: String(w.titel || ''), mobs: mobs(w.mobs) })).filter(w => w.mobs.length) };
}

/* ---------- Was das Modell vom Projekt erfährt ---------- */
// Orte, Mobs und Loot bekommen kurze Kürzel (O1, M1, L1); damit antwortet das Modell, und die Antwort lässt sich prüfen
function geschKontext() {
    const w = state.welt, st = tagStand(), o = new Map(), m = new Map(), l = new Map();
    const rang = { zone: 0, gebiet: 1, biom: 2, raum: 3 }, flaeche = x => (x.box.x2 - x.box.x1 + 1) * (x.box.z2 - x.box.z1 + 1);
    const wichtig = new Set(state.geschichte.ideen.map(i => i.ort).filter(Boolean));
    // erst Orte mit Ideen, dann Bereiche, dann Räume (große zuerst)
    const orte = [...st.orte.liste].sort((a, b) => wichtig.has(b.key) - wichtig.has(a.key) || rang[a.art] - rang[b.art] || b.groesse - a.groesse).slice(0, GESCH_ORTE_MAX);
    orte.forEach((x, i) => o.set('O' + (i + 1), x));
    const kuerzel = new Map([...o].map(([k, x]) => [x.key, k]));
    const heisst = new Map(state.geschichte.ideen.filter(i => i.art === 'ort' && i.stand !== 'drin' && i.an && i.name).map(i => [i.ort, i.entwurf?.name || i.name]));
    const inhalt = new Map(orte.map(x => [x.key, {}]));
    for (const d of st.dinge) for (const x of orte) if (x.dim === d.dim && x.art !== 'biom' && x.enthaelt(d.x, d.y, d.z)) { const z = inhalt.get(x.key), a = artLabel(d.art); z[a] = (z[a] || 0) + 1; }
    const ortZeile = ([k, x]) => {
        const z = Object.entries(inhalt.get(x.key)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a, n]) => `${n}× ${a}`), tags = ortTags(x.key).map(t => t.name);
        return `${k} „${x.name}“ (${{ zone: 'Bereich', gebiet: 'Wellen-Gebiet', biom: 'Biom', raum: x.obj.innen ? 'Raum innen' : 'Raum' }[x.art]}${x.art === 'biom' ? '' : `, ${x.box.x2 - x.box.x1 + 1}×${x.box.z2 - x.box.z1 + 1}, Y ${x.box.y1}–${x.box.y2}`}${kuerzel.get(x.eltern) ? ', in ' + kuerzel.get(x.eltern) : ''})${z.length ? ': ' + z.join(', ') : ''}${tags.length ? ` [Tags: ${tags.join(', ')}]` : ''}${heisst.has(x.key) ? `, soll künftig „${heisst.get(x.key)}“ heißen` : ''}${x.obj.info ? ` – ${vorsZeile(x.obj.info, 160)}` : ''}`;
    };
    const mobDazu = (ref, name, text) => m.set('M' + (m.size + 1), { ref, name, text });
    for (const e of state.mobs.slice(0, 60)) mobDazu(e.id, mobEntryLabel(e), `${e.mob.id}${e.mob.health ? `, ${e.mob.health} Leben` : ''}`);
    const lootDazu = (ref, name, typ, text) => l.set('L' + (l.size + 1), { ref, name, typ, text });
    for (const t of state.tables.slice(0, 60)) if (t.pools.some(p => p.entries.length)) lootDazu(t.id, t.path, t.type, [...new Set(t.pools.flatMap(p => p.entries.filter(e => e.kind === 'item').map(e => e.customName.text || e.name)))].slice(0, 8).join(', '));
    for (const i of state.geschichte.ideen) {
        if (i.stand === 'drin' || !i.an) continue;
        if (i.art === 'mob') mobDazu('idee:' + i.id, i.entwurf?.mob.name.text || i.name, i.entwurf ? `${i.entwurf.mob.id}, Entwurf` : `Idee: ${i.text}`);
        if (i.art === 'loot') lootDazu('idee:' + i.id, i.name, i.fuer === 'mob' ? 'entity' : 'chest', i.text);
    }
    const teil = (titel, zeilen) => (zeilen.length ? `${titel}:\n${zeilen.join('\n')}` : '');
    const rest = st.orte.liste.length - orte.length, sp = state.spiel;
    const biome = biomDaten() ? [...biomDaten().flaechen()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([id]) => biomName(id)).join(', ') : '';
    const text = [
        `Projekt „${state.datapack.name}“${state.datapack.beschreibung ? `: ${state.datapack.beschreibung}` : ''}. ${sp.zeitlimit.an ? `Eine Runde dauert ${sp.zeitlimit.minuten} Minuten.` : ''}${biome ? ` Biome der Welt: ${biome}.` : ''}`,
        teil('Orte (Breite × Tiefe in Blöcken)', [...o].map(ortZeile).concat(rest > 0 ? [`… und ${rest} weitere, kleinere`] : [])) || 'Orte: noch keine angelegt.',
        teil('Mobs', [...m].map(([k, x]) => `${k} „${x.name}“ (${x.text})`)),
        teil('Loot-Tables', [...l].map(([k, x]) => `${k} „${x.name}“ (${x.typ === 'entity' ? 'Mob-Beute' : 'Truhe'}): ${x.text}`)),
        teil('Wellen', w.gebiete.slice(0, 30).map(g => `„${g.name || g.id}“: ${gebietSummary(g)}`)),
        teil('Regeln', state.regeln.slice(0, 40).map(r => `„${regelName(r)}“: ${regelSummary(r)}`)),
        teil('Tags', w.tags.slice(0, 40).map(t => `„${t.name}“`))
    ].filter(Boolean).join('\n\n');
    const suche = (map, v, name) => { const s = String(v ?? '').trim(), k = s.match(/^([OML])\s*(\d+)\b/i); return (k && map.get(k[1].toUpperCase() + k[2])) || (s && [...map.values()].find(x => name(x).toLowerCase() === s.replace(/[„“"]/g, '').toLowerCase())) || null; };
    return {
        text, orte: o, mobs: m, loot: l, kuerzel,
        // Kürzel, die das Modell trotzdem in einen Text schreibt: in Klammern weg, sonst der Name dafür
        ohne: s => String(s ?? '').replace(/\s*\(\s*[OML]\d+(?:\s*,\s*[OML]\d+)*\s*\)/g, '').replace(/\b[OML]\d+\b/g, k => { const x = o.get(k) || m.get(k) || l.get(k); return x ? heisst.get(x.key) || x.name : k; }),
        ort: v => suche(o, v, x => x.name)?.key || '',
        mobRef: v => suche(m, v, x => x.name)?.ref || '',
        lootRef: v => suche(l, v, x => x.name)?.ref || ''
    };
}

/* ---------- Fragen ---------- */
const geschSprache = () => (state.datapack.sprache === 'en' ? 'Englisch' : 'Deutsch');
const geschText = () => state.geschichte.text.trim().slice(0, GESCH_TEXT_MAX);
const geschKopf = ctx => `Du hilfst beim Bau einer PvP-Runde in Minecraft Java ${state.version}. Es gibt eine Hintergrundgeschichte. Sie ist das Konzept im Hintergrund: Durch sie passen Namen, Gegner, Beute und Ereignisse zusammen. Spieler müssen sie nicht erzählt bekommen. Texte im Spiel nur, wo sie wirklich passen, und dann kurz. Du antwortest nur mit JSON nach dem Schema, alle Namen und Texte auf ${geschSprache()}.

Hintergrundgeschichte:
${geschText()}

Das Projekt bisher (mit Kürzeln wie O1, M1, L1 verweist du darauf, aber nur in den Feldern, die ein Kürzel verlangen, nie in Namen, Sätzen und Texten):

${ctx.text}`;
const GESCH_ART_FRAGE = {
    ort: 'ort: ein vorhandener Ort bekommt einen passenden Namen (kurz, 1 bis 3 Wörter) und eine Bedeutung. Immer mit Kürzel eines Orts, jeden Ort höchstens einmal. Was dort liegt und wie groß er ist, muss dazu passen',
    mob: 'mob: ein besonderer Gegner oder Boss mit eigenem Namen',
    loot: 'loot: eine Loot-Table mit Eigenem darin. fuer: „truhe“ (Truhen an einem Ort) oder „mob“ (Beute eines Mobs)',
    ereignis: 'ereignis: etwas, das in der Runde passiert, zum Beispiel ein Überfall, Wellen von Gegnern oder eine Ansage, mit klarem Auslöser (Rundenstart, nach Minuten, jemand betritt einen Ort, Glocke)'
};
function ideenFrage(ctx = geschKontext()) {
    const g = state.geschichte, arten = g.arten.filter(a => a !== 'ort' || ctx.orte.size);
    const da = g.ideen.map(i => `${i.art}: ${i.name}`);
    const system = `${geschKopf(ctx)}

Aufgabe: Schlage Ideen vor, die aus der Geschichte kommen und in dieses Projekt passen. Noch keine Einzelheiten.
Mögliche Arten:
${arten.map(a => '- ' + GESCH_ART_FRAGE[a]).join('\n')}

Regeln:
- Etwa ${GESCH_MENGE[g.menge]} Ideen zusammen, gut auf die Arten verteilt. Ein Mob, seine Beute und das Ereignis mit ihm dürfen zusammengehören.
- name: kurz. text: genau ein Satz, der sagt, was es ist und wie es zur Geschichte gehört.
- ort: das Kürzel des Orts, zu dem die Idee gehört, sonst leer. Erfinde keine Orte.
- Nichts vorschlagen, was es schon gibt${da.length ? ', auch keine dieser Ideen: ' + da.join('; ') : ''}.`;
    const schema = vorsObj({ ideen: { type: 'array', items: vorsObj({ art: { type: 'string', enum: arten }, name: VORS_TEXT, text: VORS_TEXT, ort: VORS_TEXT, fuer: { type: 'string', enum: ['truhe', 'mob', ''] } }) } });
    return { system, frage: g.wunsch.trim() ? `Mach die Ideen. Besonderer Wunsch dafür: ${g.wunsch.trim()}` : 'Mach die Ideen.', schema };
}
// Antwort → neue Ideen (noch nicht im Projekt)
function ideenLesen(text, ctx) {
    const v = vorsJson(text), g = state.geschichte, da = new Set(g.ideen.map(i => `${i.art}|${i.name.toLowerCase()}`)), orte = new Set(g.ideen.filter(i => i.art === 'ort').map(i => i.ort));
    const out = [];
    for (const x of (Array.isArray(v?.ideen) ? v.ideen : []).slice(0, 80)) {
        const art = String(x?.art || ''), name = vorsZeile(ctx.ohne(x?.name), 60), ort = ctx.ort(x?.ort);
        if (!g.arten.includes(art) || !name || da.has(`${art}|${name.toLowerCase()}`)) continue;
        if (art === 'ort') { if (!ort || orte.has(ort)) continue; orte.add(ort); }
        da.add(`${art}|${name.toLowerCase()}`);
        out.push(newIdee({ art, name, text: vorsZeile(ctx.ohne(x.text), 300), ort, fuer: x.fuer === 'mob' ? 'mob' : 'truhe' }));
    }
    if (!out.length) throw new Error(tr('Das Modell hat keine brauchbaren neuen Ideen geliefert. Versuch es noch einmal oder mit einem größeren Modell.'));
    return out;
}

const geschMobListe = () => MD.mobs.filter(m => mobAvailable(m) && m.cat !== 'other');
const GESCH_TRAGBAR = /_(sword|axe|pickaxe|hoe|shovel|spear|helmet|chestplate|leggings|boots)$|^(bow|crossbow|trident|mace|shield|elytra|totem_of_undying|carved_pumpkin|stick|bone|torch|blaze_rod|fishing_rod|spyglass)$/;
const ideeSatz = (i, ctx) => `„${i.name}“: ${i.text}${i.ort && ctx.orte.size ? ` Ort: ${ctx.kuerzel.get(i.ort) || ''} „${ortVon(i.ort)?.name || ''}“.` : ''}`;
function entwurfFrage(i, ctx = geschKontext()) {
    if (i.art === 'loot') return vorsFrage(`${i.name}. ${i.text}${i.ort && ortVon(i.ort) ? ` Ort: ${ortVon(i.ort).name}.${ortVon(i.ort).obj.info ? ' ' + ortVon(i.ort).obj.info : ''}` : ''}`, i.fuer === 'mob' ? 'entity' : 'chest', geschText());
    const kopf = geschKopf(ctx), zahl = VORS_ZAHL, text = VORS_TEXT;
    if (i.art === 'ort') return {
        system: `${kopf}\n\nAufgabe: Arbeite die Idee für einen Ort aus.\n- name: 1 bis 3 Wörter, wie auf einer Landkarte.\n- beschreibung: zwei bis drei Sätze: was der Ort ist, was dort geschah, was man heute dort findet. Sie muss zu Größe und Inhalt passen, nennt aber keine Maße, Mengen oder Koordinaten. Nur als Notiz für den Erbauer.`,
        frage: `Die Idee: ${ideeSatz(i, ctx)}`, schema: vorsObj({ name: text, beschreibung: text })
    };
    if (i.art === 'mob') return {
        system: `${kopf}\n\nAufgabe: Arbeite die Idee für einen Mob aus.
- mob: eine ID aus der Mob-Liste. Nur Mobs mit + tragen Ausrüstung.
- name: der Name über dem Kopf, nicht einfach der Name eines normalen Mobs. farbe: ${GESCH_FARBEN.map(f => f[0]).filter(Boolean).join(', ')}.
- leben: Lebenspunkte (Zombie 20, starker Gegner 40 bis 80, Boss 150 bis 400). schaden: Grundschaden im Nahkampf (Zombie 3, stark 6 bis 10), 0 = wie üblich. tempo: Prozent des üblichen Tempos (80 bis 130), 100 = wie üblich. groesse: Prozent (100 = normal, Boss bis 200).
- ausruestung: platz ist mainhand, offhand, head, chest, legs oder feet; item aus der Item-Liste. Nur besondere Stücke bekommen eigenname und lore (1 bis 2 kurze Zeilen, andeuten statt erzählen), sonst weglassen.
- effekte: dauerhafte Effekte aus der Effekt-Liste, meist keine oder einer.
- beute: Kürzel einer Loot-Table für Mob-Beute, die passt, sonst leer (dann normale Beute).
- begruendung: ein Satz.

Mobs: ${geschMobListe().map(m => m.id + (slotsOf(m).length ? '+' : '')).join(' ')}

Items: ${vorsItems().filter(x => GESCH_TRAGBAR.test(x)).join(' ')}

${vorsEnchListe()}

Effekte: ${effectOptions().map(x => x[0]).join(' ')}`,
        frage: `Die Idee: ${ideeSatz(i, ctx)}`,
        schema: vorsObj({ mob: text, name: text, farbe: text, leben: zahl, schaden: zahl, tempo: zahl, groesse: zahl,
            ausruestung: { type: 'array', items: vorsObj({ platz: { type: 'string', enum: ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet'] }, item: text, verzauberungen: { type: 'array', items: vorsObj({ id: text, stufe: zahl }) }, eigenname: text, lore: { type: 'array', items: text } }, ['platz', 'item']) },
            effekte: { type: 'array', items: vorsObj({ id: text, stufe: zahl }) }, beute: text, begruendung: text })
    };
    const mobs = { type: 'array', items: vorsObj({ mob: text, anzahl: zahl }) };
    return {
        system: `${kopf}\n\nAufgabe: Arbeite die Idee für ein Ereignis in der Runde aus.
- wenn: start (Rundenstart), zeit (nach sekunden), alle (immer wieder nach sekunden), betritt (jemand betritt den Ort), verlaesst (der Letzte verlässt den Ort), glocke (jemand läutet dort eine Glocke), knopf (die Spielleitung löst aus). sekunden nur bei zeit und alle wichtig, sonst 0.
- ort: das Kürzel des Orts. betritt, verlaesst und alle Mobs brauchen einen. Ohne Ort leer lassen.
- einmal: true, wenn es höchstens einmal je Runde passiert.
- texte: null bis zwei Ansagen, nur wenn die Spieler etwas wissen müssen. form: titel (groß, höchstens 30 Zeichen), actionbar (klein, höchstens 60) oder chat. wer: alle oder ort (Spieler am Ort).
- ton: einer aus der Ton-Liste oder leer.
- mobs: Gegner, die einmal erscheinen. wellen: mehrere Wellen nacheinander, die nächste kommt, wenn die vorige besiegt ist (titel: kurze Ansage oder leer; hat die erste Welle einen, gibt es keinen Text mit form titel). Nie beides, oft keins von beidem. mob ist ein Kürzel (M1) oder eine ID aus der Mob-Liste. Zusammen je Welle höchstens etwa 8, Bosse einzeln.
- begruendung: ein Satz.

Mobs: ${geschMobListe().filter(m => m.cat !== 'passive').map(m => m.id).join(' ')}

Töne: ${SOUNDS.join(' ')}`,
        frage: `Die Idee: ${ideeSatz(i, ctx)}`,
        schema: vorsObj({ name: text, wenn: { type: 'string', enum: GESCH_WENN.map(w => w[0]) }, sekunden: zahl, ort: text, einmal: { type: 'boolean' },
            texte: { type: 'array', items: vorsObj({ text, form: { type: 'string', enum: ['titel', 'actionbar', 'chat'] }, wer: { type: 'string', enum: ['alle', 'ort'] } }) },
            ton: text, mobs, wellen: { type: 'array', items: vorsObj({ titel: text, mobs }) }, begruendung: text })
    };
}

/* ---------- Antworten prüfen → Entwurf ---------- */
const geschId = x => strip(String(x || '').trim().toLowerCase().replace(/\s+/g, '_'));
const geschGanz = (x, d, lo, hi) => Math.max(lo, Math.min(hi, Math.round(num(x, d))));
// Freie Texte der Antwort ohne Kürzel (die Felder mit Verweisen bleiben)
function geschOhne(v, ctx) {
    if (Array.isArray(v)) return v.map(x => (typeof x === 'string' ? ctx.ohne(x) : geschOhne(x, ctx)));
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? (['name', 'text', 'titel', 'beschreibung', 'begruendung', 'eigenname'].includes(k) ? ctx.ohne(x) : x) : geschOhne(x, ctx)]));
}
function entwurfLesen(i, text, ctx) {
    if (i.art === 'loot') {
        const { table, weg, text: warum } = vorsTable(vorsLesen(text), i.fuer === 'mob' ? 'entity' : 'chest');
        return { table, weg, warum, fuellen: i.fuer !== 'mob' && ortLeereTruhen(i.ort) > 0 };
    }
    const v = geschOhne(vorsJson(text), ctx);
    if (!v) throw new Error(tr('Das Modell hat keinen brauchbaren Entwurf geliefert. Versuch es noch einmal oder mit einem größeren Modell.'));
    return { ort: entwurfOrt, mob: entwurfMob, ereignis: entwurfEreignis }[i.art](v, i, ctx);
}
// Loot-Stellen an einem Ort, die bisher nichts bekommen
const ortLootStellen = key => { const o = key && ortVon(key); return o ? tagStand().dinge.filter(d => d.k === 'loot' && d.dim === o.dim && o.enthaelt(d.x, d.y, d.z)) : []; };
const ortLeereTruhen = key => ortLootStellen(key).filter(d => !dingFolge(d.key).loot && !dingFolge(d.key).deko).length;
const entwurfOrt = (v, i) => ({ name: vorsZeile(v.name, 60) || i.name, info: vorsZeile(v.beschreibung, 800), weg: [], warum: '' });

const GESCH_RUESTUNG = [['head', /_helmet$|_head$|_skull$|^carved_pumpkin$/], ['chest', /_chestplate$|^elytra$/], ['legs', /_leggings$/], ['feet', /_boots$/]];
function entwurfMob(v, i, ctx) {
    const weg = new Set(), typ = geschId(v.mob).replace(/\+$/, ''), m = MOB_BY_ID.get(typ);
    if (!m || !mobAvailable(m)) throw new Error(tr`Das Modell hat den Mob „${String(v.mob || '?').slice(0, 40)}“ gewählt, den es in dieser Version nicht gibt. Versuch es noch einmal.`);
    const mob = newMobState(typ), farbe = geschId(v.farbe);
    Object.assign(mob.name, { text: vorsZeile(v.name, 60) || i.name, visible: true, color: GESCH_FARBEN.some(f => f[0] === farbe) ? farbe : '' });
    const leben = geschGanz(v.leben, 0, 0, 1000);
    if (leben > 0) mob.health = leben;
    const attr = (kurz, wert) => { const a = mobAttrOptions(m).find(([id]) => shortAttr(id) === kurz); if (a) mob.attrs.push({ id: a[0], base: Math.round(wert * 1000) / 1000 }); };
    const schaden = geschGanz(v.schaden, 0, 0, 40), tempo = geschGanz(v.tempo, 100, 50, 200), groesse = geschGanz(v.groesse, 100, 30, 400);
    if (schaden > 0) attr('attack_damage', schaden);
    if (tempo !== 100 && attrDefault(m, 'movement_speed') != null) attr('movement_speed', attrDefault(m, 'movement_speed') * tempo / 100);
    if (groesse !== 100) attr('scale', groesse / 100);
    const plaetze = new Set(slotsOf(m).map(s => s[0]));
    for (const x of (Array.isArray(v.ausruestung) ? v.ausruestung : []).slice(0, 12)) {
        const id = geschId(x?.item);
        if (!id || ['nichts', 'none', 'air'].includes(id)) continue;
        if (!ITEMS.has(id)) { weg.add(tr`„${id.slice(0, 40)}“ gibt es nicht`); continue; }
        if (!availIn('items', id)) { weg.add(tr`${itemName(id)}: ${missingIn('items', id)}`); continue; }
        // Rüstung gehört an ihren Platz, alles andere in die Hand
        const ruestung = GESCH_RUESTUNG.find(r => r[1].test(id))?.[0], platz = ruestung || (x.platz === 'offhand' ? 'offhand' : 'mainhand');
        if (!plaetze.has(platz)) { weg.add(tr`${mobName(m)} trägt nichts an dieser Stelle: ${itemName(id)}`); continue; }
        if (mob.equip[platz]) continue;
        const it = newItem(id);
        it.name.text = vorsZeile(x.eigenname, 60);
        it.lore = vorsLore(x.lore);
        for (const z of Array.isArray(x.verzauberungen) ? x.verzauberungen : []) {
            const zid = geschId(z?.id), en = ENCH.get(zid);
            if (!en || !availIn('enchantments', zid)) { weg.add(tr`Verzauberung „${zid.slice(0, 40)}“ gibt es nicht`); continue; }
            if (!en.items.has(id)) { weg.add(tr`${enchName(zid)} passt nicht auf ${itemName(id)}`); continue; }
            if (!it.ench.some(e => e.id === zid)) it.ench.push({ id: zid, lvl: geschGanz(z.stufe, 1, 1, en.max) });
        }
        mob.equip[platz] = it;
    }
    for (const x of (Array.isArray(v.effekte) ? v.effekte : []).slice(0, 6)) {
        const id = geschId(x?.id);
        if (!id || ['none', 'keine', 'nichts'].includes(id)) continue;
        if (!effectOptions().some(([e]) => e === id)) { weg.add(tr`Effekt „${id.slice(0, 40)}“ gibt es nicht`); continue; }
        if (!mob.effects.some(e => e.id === id)) mob.effects.push({ id, level: geschGanz(x.stufe, 1, 1, 10), seconds: 60, infinite: true, particles: true, ambient: false });
    }
    const beute = ctx.lootRef(v.beute);
    if (v.beute && !beute && String(v.beute).trim()) weg.add(tr`Beute „${String(v.beute).slice(0, 40)}“ gibt es nicht`);
    return { mob, beute, weg: [...weg], warum: vorsZeile(v.begruendung, 400) };
}

const geschBrauchtOrt = e => wennBrauchtOrt(e.wenn) || e.mobs.length > 0 || e.wellen.length > 0 || e.texte.some(t => t.wer === 'ort');
function entwurfEreignis(v, i, ctx) {
    const weg = new Set();
    const mobs = l => (Array.isArray(l) ? l : []).slice(0, 8).map(x => {
        const ref = ctx.mobRef(x?.mob), id = geschId(x?.mob), m = !ref && MOB_BY_ID.get(id);
        if (!ref && !(m && mobAvailable(m))) { weg.add(tr`Mob „${String(x?.mob || '?').slice(0, 40)}“ gibt es nicht`); return null; }
        return { mob: ref || 'minecraft:' + id, anzahl: geschGanz(x.anzahl, 1, 1, 20) };
    }).filter(Boolean);
    const ort = ctx.ort(v.ort);
    if (ort && !i.ort) i.ort = ort;
    const e = {
        name: vorsZeile(v.name, 60) || i.name, wenn: GESCH_WENN.some(w => w[0] === v.wenn) ? v.wenn : 'zeit', sekunden: geschGanz(v.sekunden, 0, 0, 7200) || 300, einmal: v.einmal !== false,
        texte: (Array.isArray(v.texte) ? v.texte : []).slice(0, 4).map(t => ({ text: vorsZeile(t?.text, 200), form: ['titel', 'actionbar', 'chat'].includes(t?.form) ? t.form : 'titel', wer: t?.wer === 'ort' ? 'ort' : 'alle' })).filter(t => t.text),
        ton: '', mobs: mobs(v.mobs), wellen: (Array.isArray(v.wellen) ? v.wellen : []).slice(0, 10).map(w => ({ titel: vorsZeile(w?.titel, 60), mobs: mobs(w?.mobs) })).filter(w => w.mobs.length),
        weg: [], warum: vorsZeile(v.begruendung, 400)
    };
    const ton = geschId(v.ton);
    if (SOUNDS.includes(ton)) e.ton = ton; else if (ton && !['keiner', 'none', 'leer'].includes(ton)) weg.add(tr`Ton „${ton.slice(0, 40)}“ steht nicht auf der Liste`);
    if (e.wellen.length && e.mobs.length) { e.wellen.unshift({ titel: '', mobs: e.mobs }); e.mobs = []; }
    // zwei Titel im selben Moment: der zweite löscht den ersten
    if (e.wellen[0]?.titel && e.texte.some(t => t.form === 'titel')) { e.texte.push({ text: e.wellen[0].titel, form: 'chat', wer: 'alle' }); e.wellen[0].titel = ''; }
    if (!e.texte.length && !e.ton && !e.mobs.length && !e.wellen.length) throw new Error(tr('In dem Entwurf passiert nichts. Versuch es noch einmal oder mit einem größeren Modell.'));
    e.weg = [...weg];
    return e;
}

/* ---------- Übernehmen ---------- */
// Andere Entwürfe, die dieser braucht (Beute eines Mobs, Mobs eines Ereignisses)
function entwurfBraucht(i) {
    const e = i.entwurf;
    if (!e) return [];
    const refs = i.art === 'mob' ? [e.beute] : i.art === 'ereignis' ? [...e.mobs, ...e.wellen.flatMap(w => w.mobs)].map(x => x.mob) : [];
    return [...new Set(refs.filter(r => r.startsWith('idee:')))].map(r => ideeById(r.slice(5))).filter(Boolean);
}
// Was fehlt noch, bevor man übernehmen kann? → Text oder ''
function entwurfFehlt(i) {
    if (i.stand !== 'entwurf') return tr('Noch nicht ausgearbeitet.');
    if (i.art === 'ort' && !ortVon(i.ort)) return tr('Wähl den Ort, der so heißen soll.');
    const offen = entwurfBraucht(i).filter(x => x.stand === 'idee');
    if (offen.length) return tr`Arbeite zuerst aus: ${offen.map(x => `„${x.name}“`).join(', ')}`;
    return '';
}
const geschRef = r => (r.startsWith('idee:') ? ideeById(r.slice(5))?.ziel || '' : r);
const geschTexte = text => ({ de: '', en: '', [state.datapack.sprache]: text });
const geschMobRef = x => (x.mob.startsWith('minecraft:') ? { mob: '', vanilla: x.mob.slice(10), variante: '', anzahl: x.anzahl } : { mob: geschRef(x.mob), vanilla: '', variante: '', anzahl: x.anzahl });
const GESCH_REIN = {
    ort(i, e) {
        const o = ortVon(i.ort);
        if (o.art === 'zone') o.obj.text = e.name; else o.obj.name = e.name;
        o.obj.info = e.info;
        return i.ort;
    },
    loot(i, e) {
        const t = addTable(clone(e.table), false);
        if (e.fuellen && i.ort && i.fuer !== 'mob') tagAnlegen(i.name, { orte: [i.ort], tut: [hydrateWirkung({ art: 'loot', lootTable: { mode: 'library', value: t.id } })] });
        return t.id;
    },
    mob(i, e) {
        const m = clone(e.mob), beute = geschRef(e.beute);
        if (tableById(beute)) m.loot = { mode: 'library', value: beute };
        return addMobEntry(m, false).id;
    },
    // Regel an einem Ort; mit Wellen (oder ohne den nötigen Ort) ein Tag, den man auch an andere Orte kleben kann
    ereignis(i, e) {
        const o = ortVon(i.ort), dann = e.texte.map(t => ({ ...newDann('nachricht'), text: geschTexte(t.text), form: t.form, wer: t.wer }));
        if (e.ton) dann.push({ ...newDann('ton'), ton: e.ton, wer: 'alle' });
        for (const x of e.mobs) dann.push({ ...newDann('mobs'), ...geschMobRef(x) });
        const wenn = { ...newRegel().wenn, art: e.wenn, zeit: e.sekunden, alle: e.sekunden }, wieOft = { art: e.einmal ? 'einmal' : 'immer', abkuehlung: e.einmal ? 0 : 60 };
        if (!e.wellen.length && (o || !geschBrauchtOrt(e))) return 'regel:' + regelAnlegen({ ort: o ? ortAlsRegelOrt(o) : newRegel().ort, wenn, dann, wieOft }, e.name).id;
        const tut = [];
        if (e.wellen.length) {
            const g = newGebietNamed(e.name);
            g.vorlage = true;
            g.wellen = e.wellen.map(w => { const n = newWelle(); n.mobs = w.mobs.map(geschMobRef); if (w.titel) { n.ansage.an = true; n.ansage.titel = geschTexte(w.titel); } return n; });
            state.welt.gebiete.push(g);
            const direkt = !dann.length && e.einmal && ['start', 'zeit', 'betritt', 'knopf'].includes(e.wenn);
            tut.push({ art: 'wellen', gebiet: g.id, wenn: direkt ? e.wenn : 'knopf', zeit: e.sekunden });
            if (!direkt) dann.push({ ...newDann('wellen'), gebiet: '#hier' });
        }
        if (dann.length) tut.push({ art: 'regel', name: e.name, wenn, dann, wieOft });
        return 'tag:' + tagAnlegen(e.name, { orte: o ? [i.ort] : [], tut: tut.map(hydrateWirkung) }).id;
    }
};
// Entwürfe ins Projekt (samt denen, die sie brauchen) – ein Schritt für „Rückgängig“. → übernommene Ideen
function geschUebernehmen(ids) {
    const drin = [];
    const rein = i => {
        if (!i || i.stand !== 'entwurf' || entwurfFehlt(i)) return;
        i.stand = 'drin';           // zuerst: Verweise im Kreis laufen sonst endlos
        entwurfBraucht(i).forEach(rein);
        i.ziel = GESCH_REIN[i.art](i, i.entwurf);
        i.entwurf = null;
        i.an = false;
        drin.push(i);
        tagsNeu();
    };
    verlaufPunkt();
    [...ids].map(ideeById).filter(Boolean).sort((a, b) => GESCH_REIHE.indexOf(a.art) - GESCH_REIHE.indexOf(b.art)).forEach(rein);
    saveState();
    verlaufPunkt();
    return drin;
}
