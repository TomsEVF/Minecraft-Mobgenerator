'use strict';

/* =====================================================================
 * Loot-Table vorschlagen lassen
 *
 * Man beschreibt, was in der Truhe sein soll („Schmiede, mittlere Stärke“), ein Sprachmodell macht daraus eine
 * Loot-Table. Sie wird geprüft und gezeigt; ins Projekt kommt sie erst mit „Übernehmen“. Zwei Wege:
 *   lokal   ein Modell auf diesem Rechner (Ollama; LM Studio und andere mit OpenAI-Schnittstelle)
 *   cli     ein Programm wie Claude Code, das tools/mcp/server.mjs für die Seite startet (Browser dürfen das nicht)
 * Gefragt wird nur mit der Beschreibung, der Minecraft-Version und Listen erlaubter IDs, dazu auf Wunsch mit der
 * Geschichte des Projekts. Die Leitung zum Modell (vorsLeitung, vorsAnfrage) benutzt auch geschichte/geschichte.js.
 *
 * Gemerkt wird in diesem Browser: tools.vorschlag = { mit, url, lokal, cli }.
 * ===================================================================== */
const vors = { mit: 'lokal', url: 'http://localhost:11434', lokal: '', cli: '' };
try { const s = JSON.parse(localStorage.getItem('tools.vorschlag') || '{}'); for (const k of Object.keys(vors)) if (typeof s[k] === 'string') vors[k] = s[k]; } catch { /* egal */ }
const vorsMerken = () => { try { localStorage.setItem('tools.vorschlag', JSON.stringify(vors)); } catch { /* egal */ } };

/* ---------- Frage ---------- */
const VORS_OHNE = /_cushion$|(_boat|_raft|_map)$|spawn_egg|music_disc|disc_fragment|_pattern|pottery_sherd|_template|_dye|_harness|bundle$|minecart|command|debug|structure|knowledge_book|filled_map|written_book|writable_book|firework_star|(_bucket$)(?<!^(water|lava|milk)_bucket)/;
const VORS_BLOECKE = 'torch lantern soul_torch cobweb tnt obsidian crying_obsidian oak_planks oak_log cobblestone stone bricks dirt gravel sand glass white_wool hay_block slime_block honey_block sponge ladder scaffolding crafting_table furnace blast_furnace smoker anvil smithing_table grindstone stonecutter brewing_stand enchanting_table bookshelf cauldron chest barrel ender_chest shulker_box campfire candle cake bell redstone_block coal_block copper_block iron_block gold_block lapis_block emerald_block diamond_block netherite_block ancient_debris raw_iron_block lever tripwire_hook piston dispenser hopper rail powered_rail respawn_anchor lodestone red_bed iron_bars iron_chain oak_boat nether_wart sugar_cane bamboo cactus vine wither_skeleton_skull red_mushroom brown_mushroom turtle_egg'.split(' ');
function vorsItems() {
    return [...ALL_ITEMS.filter(i => !i.block && !VORS_OHNE.test(i.id)).map(i => i.id), ...VORS_BLOECKE.filter(id => ITEMS.has(id))].filter(id => availIn('items', id));
}
const VORS_ZAHL = { type: 'integer' }, VORS_TEXT = { type: 'string' };
const vorsObj = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
// eigen: Einträge dürfen einen eigenen Namen und Lore haben (wenn es eine Geschichte gibt)
const vorsSchema = (eigen = false) => {
    const zahl = VORS_ZAHL, text = VORS_TEXT, obj = vorsObj;
    return obj({
        name: text, begruendung: text,
        pools: { type: 'array', items: obj({
            wuerfe_min: zahl, wuerfe_max: zahl,
            eintraege: { type: 'array', items: obj({ item: text, gewicht: zahl, anzahl_min: zahl, anzahl_max: zahl, trank: text, zufaellig_verzaubert: { type: 'boolean' }, verzauberungen: { type: 'array', items: obj({ id: text, stufe: zahl }) }, ...(eigen ? { eigenname: text, lore: { type: 'array', items: text } } : {}) }, ['item', 'gewicht', 'anzahl_min', 'anzahl_max']) }
        }) }
    });
};
const vorsEnchListe = () => `Verzauberungen (höchste Stufe): ${ENCH_LIST.filter(e => availIn('enchantments', e.id)).map(e => `${e.id} ${e.max}`).join(', ')}`;
const VORS_EIGEN_REGEL = '- eigenname und lore (1 bis 3 kurze Zeilen): nur für ein oder zwei besondere Einzelstücke je Loot-Table, die in der Geschichte eine Rolle spielen könnten. Andeuten, nicht nacherzählen. Alles Gewöhnliche bleibt ohne.';
function vorsFrage(text, typ, geschichte = '') {
    const englisch = (geschichte ? state.datapack.sprache : LANG) === 'en';
    const system = `Du entwirfst Loot-Tables für PvP-Runden in Minecraft Java ${state.version}. Du bekommst eine Beschreibung und antwortest nur mit JSON nach dem Schema.

So ist eine Loot-Table aufgebaut: Sie hat Pools. Jeder Pool würfelt wuerfe_min bis wuerfe_max mal; jeder Wurf zieht einen Eintrag, die Chance eines Eintrags ist sein gewicht geteilt durch die Summe der Gewichte im Pool. anzahl_min bis anzahl_max Stück davon landen ${typ === 'entity' ? 'beim Tod des Mobs auf dem Boden' : 'in der Truhe'}.

Regeln:
- Nur Items aus der Liste, genau so geschrieben. „nichts“ ist ein leerer Eintrag, mit ihm wird Seltenes seltener.
- 2 bis 4 Pools, zum Beispiel Grundausstattung, Ausrüstung, seltener Fund. ${typ === 'entity' ? 'Zusammen höchstens etwa 4 Stapel.' : 'Zusammen etwa 4 bis 9 Stapel je Truhe.'} Je Pool 3 bis 10 verschiedene Einträge, je Item nur einmal je Pool.
- Der Inhalt passt zum beschriebenen Ort, und was beschrieben ist, kommt vor.
- Stärke: schwach = Leder, Kupfer, Stein, Essen; mittel = Kette und Eisen, wenig Verzauberung, Diamant höchstens sehr selten; stark = Diamant, gute Verzauberungen, goldene Äpfel; legendär = Netherit, Totem. Ohne Angabe: mittel.
- Waffen, Rüstung und Werkzeug immer mit Anzahl 1. Pfeile, Essen und Material in passenden Mengen.
- verzauberungen: feste Verzauberungen mit Stufe, nur wenn sie zum Item passen. zufaellig_verzaubert: true heißt eine zufällige passende Verzauberung. Nie beides, und bei mittlerer Stärke nur bei wenigen, seltenen Stücken. Ohne Verzauberung beide Felder weglassen.
- trank: nur bei potion, splash_potion, lingering_potion und tipped_arrow eine ID aus der Trankliste, sonst weglassen.
- name: kurzer Name der Loot-Table (1 bis 3 Wörter). begruendung: ein bis zwei Sätze, was man findet und warum. Beides auf ${englisch ? 'Englisch' : 'Deutsch'}.${geschichte ? '\n' + VORS_EIGEN_REGEL : ''}

Items: ${vorsItems().join(' ')} nichts

${vorsEnchListe()}

Tränke: ${inVersion('potions', POTIONS).map(([id]) => id).join(' ')}`;
    return { system, frage: `${geschichte ? `Hintergrundgeschichte, zu der alles passen soll:\n${geschichte}\n\n` : ''}Beschreibung der Loot-Table: ${text}`, schema: vorsSchema(!!geschichte) };
}

/* ---------- Antwort ---------- */
// Text des Modells → Objekt (auch mit Text oder ``` drumherum)
function vorsJson(text) {
    const s = String(text || '').replace(/<think>[^]*?<\/think>/g, ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
    try { const v = JSON.parse(s.slice(a, b + 1)); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
function vorsLesen(text) {
    const v = vorsJson(text);
    if (Array.isArray(v?.pools)) return v;
    throw new Error(tr('Das Modell hat keine brauchbare Loot-Table geliefert. Versuch es noch einmal oder mit einem größeren Modell.'));
}
const vorsZeile = (s, n = 90) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const vorsLore = l => (Array.isArray(l) ? l : []).map(z => vorsZeile(z)).filter(Boolean).slice(0, 4).map(text => ({ text, color: 'gray', italic: false, bold: false }));
// Objekt → { table, weg }: nur Items, Verzauberungen und Tränke, die es in der Version gibt; weg = was fehlt und warum
function vorsTable(v, typ = 'chest') {
    const weg = new Set(), ganz = (x, d, lo, hi) => Math.max(lo, Math.min(hi, Math.round(num(x, d))));
    const id = x => strip(String(x || '').trim().toLowerCase().replace(/\s+/g, '_'));
    const t = newTable();
    t.type = typ;
    t.path = `${typ === 'entity' ? 'entities' : 'chests'}/${slugify(String(v.name || '').slice(0, 60), 'vorschlag')}`;
    t.pools = v.pools.slice(0, 12).map(p => {
        const pool = newPool(), da = new Set(), min = ganz(p?.wuerfe_min, 1, 0, 27), max = ganz(p?.wuerfe_max, min, 0, 27);
        pool.rolls = { min: Math.min(min, max), max: Math.max(1, min, max) };
        for (const x of (Array.isArray(p?.eintraege) ? p.eintraege : []).slice(0, 60)) {
            let name = id(x?.item);
            const gewicht = ganz(x?.gewicht, 1, 1, 1000);
            if (['nichts', 'nothing', 'empty', 'air', ''].includes(name)) { if (name) pool.entries.push({ ...newEntry('empty'), weight: gewicht }); continue; }
            if (!ITEMS.has(name)) { weg.add(tr`„${name.slice(0, 40)}“ gibt es nicht`); continue; }
            if (!availIn('items', name)) { weg.add(tr`${itemName(name)}: ${missingIn('items', name)}`); continue; }
            const fest = (Array.isArray(x.verzauberungen) ? x.verzauberungen : []).map(z => ({ id: id(z?.id), stufe: z?.stufe }));
            if (name === 'book' && (fest.length || x.zufaellig_verzaubert)) name = 'enchanted_book';
            const e = newEntry('item', name), stapel = itemInfo(name).maxStack || 64;
            e.weight = gewicht;
            const a = ganz(x.anzahl_min, 1, 1, stapel === 1 ? 1 : 64), b = ganz(x.anzahl_max, a, 1, stapel === 1 ? 1 : 64);
            e.count = { min: Math.min(a, b), max: Math.max(a, b) };
            if (POTION_ITEMS.has(name)) {
                const tk = id(x.trank);
                if (POTIONS.has(tk) && availIn('potions', tk)) e.potion = tk;
                else { weg.add(tr`${itemName(name)} ohne gültigen Trank`); continue; }
            }
            const buch = name === 'enchanted_book', liste = [];
            for (const z of fest) {
                const en = ENCH.get(z.id);
                if (!en || !availIn('enchantments', z.id)) { weg.add(tr`Verzauberung „${z.id.slice(0, 40)}“ gibt es nicht`); continue; }
                if (!buch && !en.items.has(name)) { weg.add(tr`${enchName(z.id)} passt nicht auf ${itemName(name)}`); continue; }
                if (!liste.some(y => y.id === z.id)) liste.push({ id: z.id, min: ganz(z.stufe, 1, 1, en.max), max: ganz(z.stufe, 1, 1, en.max) });
            }
            if (liste.length) { e.ench.mode = 'fixed'; e.ench.list = liste; } else if (buch || (x.zufaellig_verzaubert && ENCHANTABLE.has(name))) e.ench.mode = 'random';
            e.customName.text = vorsZeile(x.eigenname, 60);
            e.lore = vorsLore(x.lore);
            const gleich = `${name}|${e.customName.text}|${e.potion}|${JSON.stringify(liste)}|${e.ench.mode}`;
            if (da.has(gleich)) continue;
            da.add(gleich);
            pool.entries.push(e);
        }
        return pool;
    }).filter(p => p.entries.some(e => e.kind !== 'empty'));
    if (!t.pools.length) throw new Error(tr('In dem Vorschlag war kein Item, das es in dieser Version gibt. Versuch es noch einmal oder mit einem größeren Modell.'));
    return { table: hydrate(t), weg: [...weg], text: String(v.begruendung || '').slice(0, 600) };
}

/* ---------- Leitung ---------- */
// Lokales Modell: direkt; lässt es die Seite nicht herein (GitHub Pages, geöffnete Datei), über die Brücke
async function vorsLokal(pfad, daten, signal) {
    const url = vors.url.replace(/\/+$/, '');
    let r;
    try { r = await fetch(url + pfad, { signal, ...(daten ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten) } : {}) }); } catch (e) {
        if (signal?.aborted || !verb.code) throw e;
        return vorsBruecke('lokal', { url, pfad, daten }, signal);
    }
    if (r.ok) return r.json();
    if (r.status === 403 && verb.code) return vorsBruecke('lokal', { url, pfad, daten }, signal);
    throw new Error(tr`Das lokale Modell meldet Fehler ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
async function vorsBruecke(pfad, daten, signal) {
    let r;
    try { r = await verbSenden(pfad, daten, { signal }); } catch (e) { if (signal?.aborted) throw e; throw Object.assign(new Error(tr('Die Brücke auf deinem Rechner läuft nicht.')), { bruecke: true }); }
    if (r.status === 401) throw Object.assign(new Error(tr('Der Verbindungscode stimmt nicht.')), { bruecke: true });
    if (r.status === 404) throw Object.assign(new Error(tr('Die Brücke ist eine ältere Fassung. Beende sie und starte sie neu.')), { bruecke: true });
    const a = await r.json();
    if (pfad === 'programme') return a;
    if (!a.ok) throw new Error(a.fehler);
    return a.ergebnis;
}
// Welche Modelle gibt es lokal? → { art: 'ollama' | 'openai', modelle }
async function vorsModelle(signal) {
    try { const r = await vorsLokal('/api/tags', null, signal); if (Array.isArray(r.models)) return { art: 'ollama', modelle: r.models.map(m => m.name) }; } catch (e) { if (signal?.aborted) throw e; }
    const r = await vorsLokal('/v1/models', null, signal);
    return { art: 'openai', modelle: (r.data || []).map(m => m.id) };
}
// Frage stellen → Text der Antwort. art: 'ollama' | 'openai' (nur beim lokalen Modell)
async function vorsAnfrage({ system, frage, schema }, art, signal) {
    if (vors.mit === 'cli') return (await vorsBruecke('cli', { system, frage, schema, modell: vors.cli.trim() }, signal)).text;
    const messages = [{ role: 'system', content: system }, { role: 'user', content: `${frage}\n\nAntworte nur mit JSON nach diesem Schema: ${JSON.stringify(schema)}` }];
    // etwa 2,5 Zeichen je Token (die langen Listen von IDs), dazu Platz für die Antwort
    const platz = Math.min(32768, Math.max(16384, Math.ceil((system.length + frage.length) / 2.5) + 6000));
    const r = art === 'ollama'
        ? await vorsLokal('/api/chat', { model: vors.lokal, messages, stream: false, think: false, format: schema, options: { num_ctx: platz, temperature: 0.7 } }, signal)
        : await vorsLokal('/v1/chat/completions', { model: vors.lokal, messages, temperature: 0.7, response_format: { type: 'json_schema', json_schema: { name: 'antwort', schema } } }, signal);
    return art === 'ollama' ? r.message?.content : r.choices?.[0]?.message?.content;
}
const vorsHolen = async (text, typ, art, signal, geschichte = '') => vorsLesen(await vorsAnfrage(vorsFrage(text, typ, geschichte), art, signal));

/* ---------- Vorschau ---------- */
// Chance je Truhe, dass ein Eintrag mindestens einmal dabei ist (Würfe gleich verteilt, ohne Bedingungen)
function vorsChance(pool, e) {
    const p = e.weight / totalWeight(pool), { min, max } = pool.rolls;
    let s = 0;
    for (let n = min; n <= max; n++) s += 1 - (1 - p) ** n;
    return s / (max - min + 1) * 100;
}
const vorsEnch = e => (e.ench.mode === 'fixed' ? e.ench.list.map(x => `${enchName(x.id)} ${roman(x.max)}`).join(', ') : e.ench.mode === 'random' ? tr('zufällig verzaubert') : '');
function vorsVorschau({ table, weg, text }) {
    return h('div', { class: 'vors-vorschau' },
        h('h4', null, table.path), text ? h('p', null, text) : null,
        table.pools.map((p, i) => h('div', { class: 'vors-pool' },
            h('div', { class: 'section-label' }, tr`Pool ${i + 1}: ${p.rolls.min === p.rolls.max ? p.rolls.min : `${p.rolls.min}–${p.rolls.max}`} × würfeln`),
            h('table', { class: 'stats' }, h('tbody', null, [...p.entries].sort((a, b) => b.weight - a.weight).map(e => h('tr', { class: e.kind === 'empty' ? 'muted' : '' },
                h('td', null, h('div', { class: 'item-cell' }, entryIcon(e), h('span', null, entryTitle(e), e.potion ? ` (${POTIONS.get(e.potion)})` : '', vorsEnch(e) ? h('span', { class: 'hint' }, ' · ' + vorsEnch(e)) : null, e.kind === 'item' && e.customName.text ? h('span', { class: 'hint' }, ` · ${itemName(e.name)}`) : null, e.lore.map(l => h('div', { class: 'vors-lore' }, l.text))))),
                h('td', { class: 'num' }, e.kind === 'empty' ? '' : countLabel(e) || '1'),
                h('td', { class: 'num', title: tr('Chance, dass es dabei ist') }, fmtPct(vorsChance(p, e))))))))),
        weg.length ? h('p', { class: 'hint' }, tr`Weggelassen: ${weg.join(' · ')}`) : null);
}

/* ---------- Fenster ---------- */
const vorsStart = () => {
    const m = verbBefehl().match(/"([^"]+)"$/);
    return `node "${m ? m[1] : ''}" --bruecke`;
};
// Auswahl „lokal oder Programm“ mit allem, was dazu nötig ist – für dieses Fenster und die Seite „Geschichte“.
// malen: zeichnet den Aufrufer neu
function vorsLeitung(malen) {
    const st = { art: '', modelle: null, cli: '', fehler: '', bruecke: false, sucht: false, gesucht: false };
    let suche = null;
    const suchen = async () => {
        suche?.abort();
        const s = suche = new AbortController();
        Object.assign(st, { sucht: true, gesucht: true, fehler: '', bruecke: false, modelle: null, cli: '' });
        malen();
        try {
            if (vors.mit === 'cli') {
                if (!verb.code) throw Object.assign(new Error(tr('Noch nicht mit deinem Rechner verbunden.')), { bruecke: true });
                const { cli } = await vorsBruecke('programme', {}, s.signal);
                if (!cli) throw new Error(tr('Auf deinem Rechner ist kein passendes Programm. Installiere Claude Code, oder setz MOBGENERATOR_CLI (siehe README).'));
                st.cli = cli;
            } else {
                const r = await vorsModelle(s.signal);
                Object.assign(st, r);
                if (!r.modelle.length) st.fehler = tr('Es läuft, hat aber noch kein Modell. In Ollama zum Beispiel: ollama pull gemma4:12b');
                else if (!r.modelle.includes(vors.lokal)) vors.lokal = r.modelle[0];
            }
        } catch (e) {
            if (s.signal.aborted) return;
            st.fehler = vors.mit === 'cli' || e.bruecke ? e.message : tr('Unter dieser Adresse antwortet kein Modell.');
            st.bruecke = vors.mit === 'cli' ? !!e.bruecke : !['localhost', '127.0.0.1'].includes(location.hostname);
        }
        if (s === suche) { st.sucht = false; vorsMerken(); malen(); }
    };
    const einrichten = () => h('div', { class: 'vors-einrichten' },
        h('p', null, tr('Starte im Terminal die Brücke und lass sie offen (braucht Node ab Version 22). Läuft Claude Code mit dem Generator verbunden, ist sie schon da.')),
        h('div', { class: 'cmd' }, h('code', null, vorsStart()), h('button', { class: 'icon-btn', title: tr('Kopieren'), onclick: () => copyText(vorsStart()) }, '⧉')),
        h('p', null, tr('Sie zeigt dir den Verbindungscode. Trag ihn hier ein:')),
        (() => { const c = { code: verb.code.replace(/(.{4})(?=.)/g, '$1-') }, ok = () => { verb.code = c.code.toUpperCase().replace(/[^A-Z0-9]/g, ''); verbMerken(); if (verb.code) suchen(); };
            return h('div', { class: 'row', style: 'gap:8px' }, h('input', { type: 'text', class: 'mono', value: c.code, placeholder: 'XXXX-XXXX-XXXX', spellcheck: 'false', autocomplete: 'off', oninput: e => { c.code = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') ok(); } }), h('button', { class: 'btn', onclick: ok }, tr('Verbinden'))); })());
    return {
        st, suchen, stopp: () => suche?.abort(),
        bereit: () => st.gesucht && !st.sucht && !st.fehler && (vors.mit === 'cli' ? !!st.cli : !!vors.lokal),
        name: () => (vors.mit === 'cli' ? st.cli || tr('Programm (CLI)') : vors.lokal || tr('Lokales Modell')),
        wahl: () => field(tr('Vorschlag von'), seg(vors, 'mit', [['lokal', tr('Lokales Modell')], ['cli', tr('Programm (CLI)')]], { ch: () => {}, after: () => { vorsMerken(); suchen(); } })),
        felder: () => [
            vors.mit === 'lokal' ? h('div', { class: 'grid-2' },
                field(tr('Adresse'), h('input', { type: 'text', value: vors.url, spellcheck: 'false', onchange: ev => { vors.url = ev.target.value.trim() || 'http://localhost:11434'; suchen(); } }), tr('Ollama: Port 11434, LM Studio: Port 1234')),
                st.modelle?.length ? field(tr('Modell'), selectInput(vors, 'lokal', st.modelle.map(x => [x, x]), { ch: vorsMerken })) : null)
                : st.cli ? field(tr('Modell (leer = Standard)'), textInput(vors, 'cli', { ch: vorsMerken, placeholder: 'sonnet' }), tr`Gefragt wird ${st.cli} auf deinem Rechner, mit deinem Zugang dort. Das kann Guthaben oder Kontingent verbrauchen.`) : null,
            st.sucht ? h('p', { class: 'hint' }, tr('Sucht …')) : st.fehler ? h('div', { class: 'explain' }, h('div', null, h('p', null, st.fehler), st.bruecke ? einrichten() : null, h('button', { class: 'btn btn-small', onclick: suchen }, tr('Noch einmal versuchen')))) : null].filter(Boolean)
    };
}
const vorsFehlerText = e => (e instanceof TypeError ? tr('Die Verbindung zum Modell ist abgebrochen.') : e.message);

function openLootVorschlag(danach = null) {
    const st = { text: '', typ: 'chest', geschichte: true, laeuft: null, seit: 0, vorschlag: null, meldung: '' };
    const body = h('div', { class: 'vors-dialog' });
    let uhr = 0;
    const leitung = vorsLeitung(() => malen());
    const mitGeschichte = () => (st.geschichte ? state.geschichte.text.trim() : '');
    const los = async () => {
        if (st.laeuft || !bereit()) return;
        const a = st.laeuft = new AbortController();
        Object.assign(st, { seit: Date.now(), meldung: '' });
        uhr = setInterval(() => { const z = body.querySelector('.vors-zeit'); if (z) z.textContent = zeit(); }, 1000);
        malen();
        try { st.vorschlag = vorsTable(await vorsHolen(st.text.trim(), st.typ, leitung.st.art, a.signal, mitGeschichte()), st.typ); } catch (e) { if (!a.signal.aborted) st.meldung = vorsFehlerText(e); }
        clearInterval(uhr);
        if (st.laeuft !== a) return;
        st.laeuft = null;
        malen();
        body.querySelector('.vors-vorschau, .vors-meldung')?.scrollIntoView({ block: 'nearest' });
    };
    const zeit = () => tr`Denkt nach … ${Math.round((Date.now() - st.seit) / 1000)} s`;
    const bereit = () => !!st.text.trim() && leitung.bereit();
    const nehmen = () => {
        const t = addTable(st.vorschlag.table);
        verlaufPunkt();
        m.close();
        if (danach) danach(t); else { showView('loot'); selectTable(t.id); }
        melde(tr`Loot-Table „${t.path}“ übernommen`);
    };
    const knopf = h('button', { class: 'btn btn-primary', onclick: los });
    const knopfStand = () => { knopf.disabled = !bereit(); knopf.textContent = st.vorschlag ? tr('Neuer Vorschlag') : tr('Vorschlagen'); knopf.className = 'btn' + (st.vorschlag ? '' : ' btn-primary'); };
    const feld = h('textarea', { rows: 3, placeholder: tr('z. B. Schmiede, mittlere Stärke. Viel Eisen, selten ein verzaubertes Schwert.'), oninput: ev => { st.text = ev.target.value; knopfStand(); }, onkeydown: ev => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) los(); } });
    const malen = () => {
        knopfStand();
        const v = st.vorschlag, rollt = body.parentElement?.scrollTop || 0;
        const fokus = document.activeElement === feld ? [feld.selectionStart, feld.selectionEnd] : null;
        feld.disabled = !!st.laeuft;
        body.replaceChildren(
            field(tr('Was soll darin sein?'), feld),
            h('div', { class: 'grid-2' },
                field(tr('Für'), selectInput(st, 'typ', [['chest', TYPE_BY_ID.get('chest').label], ['entity', TYPE_BY_ID.get('entity').label]], { ch: () => {} })),
                leitung.wahl()),
            ...leitung.felder(),
            state.geschichte.text.trim() ? checkInput(st, 'geschichte', tr('Passend zur Geschichte'), { ch: () => {}, after: () => malen() }) : '',
            h('p', { class: 'hint' }, vors.mit === 'cli' ? (mitGeschichte() ? tr('Gesendet werden deine Beschreibung, die Geschichte, die Minecraft-Version und Listen von Items.') : tr('Gesendet werden nur deine Beschreibung, die Minecraft-Version und Listen von Items – nichts aus deinem Projekt.')) : tr('Alles bleibt auf deinem Rechner.')),
            h('div', { class: 'row', style: 'gap:8px' }, st.laeuft ? [h('span', { class: 'vors-zeit' }, zeit()), h('button', { class: 'btn', onclick: () => { st.laeuft.abort(); st.laeuft = null; clearInterval(uhr); malen(); } }, tr('Abbrechen'))] : knopf),
            st.meldung ? h('p', { class: 'vors-meldung' }, st.meldung) : '',
            v ? vorsVorschau(v) : '',
            v && !st.laeuft ? h('div', { class: 'row vors-knoepfe' }, h('button', { class: 'btn btn-primary', onclick: nehmen }, tr('Übernehmen')), h('span', { class: 'hint' }, tr('Danach kannst du alles ändern, auch rückgängig machen.'))) : '');
        if (body.parentElement) body.parentElement.scrollTop = rollt;
        if (fokus && !feld.disabled) { feld.focus(); feld.setSelectionRange(...fokus); }
    };
    const m = openModal({ title: tr('Loot-Table vorschlagen lassen'), body, onClose: () => { st.laeuft?.abort(); leitung.stopp(); clearInterval(uhr); } });
    leitung.suchen();
    feld.focus();
    return m;
}
