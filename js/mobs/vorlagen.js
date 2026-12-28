'use strict';

/* =====================================================================
 * Mob-Vorlagen fürs Datapack
 *
 *  - Liste „Meine Mobs“ (anlegen, duplizieren, umbenennen, löschen)
 *  - Jede Vorlage wird eine Funktion: <ns>:mobs/<id>, jede Variante <ns>:mobs/<id>/<variante>
 *  - Event-Markierung: jeder beschworene Mob bekommt die Tags <ns>, <ns>_mob, mob_<id>
 *    und kurz <ns>_neu (der Aufrufer – z. B. eine Welle – ergänzt Gebiet und Welle und entfernt ihn)
 *  - Voreinstellung für Event-Mobs: kein Despawn, kein Aufheben von Items (abschaltbar)
 *  - Varianten (normal, stark, Boss …) ändern Name, Leben, Schaden, Größe, Ausrüstung und Drops
 *
 * Nutzt mobs/mob.js (mob, buildMobNbt, followUpCommands …) und kern/projekt.js (state.mobs).
 * ===================================================================== */

/* ---------- Tags ---------- */
const evTag = {
    base: () => dpNamespace(),                 // alles, was zum Event gehört (auch Reittiere, Marker)
    mob: () => dpNamespace() + '_mob',          // nur die eigentlichen Event-Mobs (werden gezählt)
    neu: () => dpNamespace() + '_neu',          // gerade beschworen, Aufrufer ergänzt Gebiet/Welle
    ride: () => dpNamespace() + '_reittier',
    of: id => 'mob_' + id,
    variante: (id, v) => `mob_${id}.${v}`      // eine bestimmte Variante
};

/* ---------- Boss: Lebensleiste und Schwellen (event.boss), siehe datapack/boss.js ---------- */
const newBoss = () => ({ an: false, farbe: 'red', stil: 'progress', radius: 48, schwellen: [] });
// Grundform oder Variante ein Boss? (Varianten: '' = wie die Grundform, 'ja', 'nein')
const istBoss = (e, v = null) => (v?.boss ? v.boss === 'ja' : !!e.event?.boss?.an);
const hatBoss = e => istBoss(e) || (e.varianten || []).some(v => istBoss(e, v));
const bossSchwellen = e => (hatBoss(e) ? [...new Set((e.event.boss.schwellen || []).map(p => Math.round(num(p, 0))).filter(p => p >= 1 && p <= 99))].sort((a, b) => b - a) : []);
const bossEreignis = (e, p) => `mob_${e.id}_p${p}`;
const bossTag = e => `${dpNamespace()}_boss_${e.id}`;

/* ---------- Varianten ---------- */
function newVariant(name = '') {
    return { id: '', name, anzeigename: '', leben: '', schaden: '', groesse: '', boss: '', equip: {}, loot: null };
}

// Mob-Zustand mit angewendeter Variante (Kopie – die Vorlage bleibt unverändert)
function applyVariant(base, v) {
    const m = clone(base);
    if (!v) return m;
    const md = MOB_BY_ID.get(m.id);
    const attrId = short => (md ? mobAttrOptions(md).find(([id]) => shortAttr(id) === short)?.[0] : null);
    const setAttr = (short, val) => {
        if (val === '' || val == null) return;
        const id = attrId(short);
        if (!id) return;
        const i = m.attrs.findIndex(a => a.id === id);
        if (i >= 0) m.attrs[i].base = +val; else m.attrs.push({ id, base: +val });
    };
    if (String(v.anzeigename || '').trim()) m.name = { ...m.name, text: v.anzeigename.trim() };
    if (v.leben !== '' && v.leben != null) m.health = +v.leben;
    setAttr('attack_damage', v.schaden);
    setAttr('scale', v.groesse);
    for (const [slot, it] of Object.entries(v.equip || {})) {
        if (it === 'leer') delete m.equip[slot];
        else if (it && it.id) m.equip[slot] = clone(it);
    }
    if (v.loot) m.loot = clone(v.loot);
    return m;
}


// Funktionen aus mobs/mob.js mit einem anderen Mob-Zustand ausführen
function withMobState(m, fn) {
    const keep = mob;
    mob = m;
    try { return fn(); } finally { mob = keep; }
}

/* ---------- Befehle der Vorlage ---------- */
function injectTags(parts, tags) {
    const i = parts.findIndex(p => p.startsWith('Tags:['));
    const list = tags.map(q).join(',');
    if (i >= 0) parts[i] = parts[i].replace('Tags:[', `Tags:[${list},`).replace(/,\]$/, ']');
    else parts.push(`Tags:[${list}]`);
}
function setFlag(parts, key, value) {
    const i = parts.findIndex(p => p.startsWith(key + ':'));
    if (i >= 0) parts[i] = `${key}:${value}`; else parts.push(`${key}:${value}`);
}

/** Befehle, die eine Vorlage (optional als Variante) an der ausführenden Position beschwören. */
function templateCommands(entry, variant = null) {
    const state0 = applyVariant(entry.mob, variant);
    return withMobState(state0, () => {
        const m = curMob();
        const fm = fieldMap(m);
        const parts = buildMobNbt();
        injectTags(parts, [evTag.base(), evTag.mob(), evTag.of(entry.id), ...(variant ? [evTag.variante(entry.id, variant.id)] : []), evTag.neu(), ...(istBoss(entry, variant) ? [bossTag(entry)] : [])]);
        if (entry.event.team && fm.has('Health')) setFlag(parts, 'Team', q(mobTeamId(entry.event.team)));
        if (entry.event.persistent && fm.has('PersistenceRequired')) setFlag(parts, 'PersistenceRequired', '1b');
        if (entry.event.noPickup && fm.has('CanPickUpLoot')) setFlag(parts, 'CanPickUpLoot', '0b');
        // Reiter auf dem Mob gehören auch zum Event (zum Aufräumen), zählen aber nicht mit
        const pi = parts.findIndex(p => p.startsWith('Passengers:['));
        if (pi >= 0) parts[pi] = parts[pi].replace(/\{id:("[^"]+")/g, `{id:$1,Tags:[${q(evTag.base())},${q(evTag.neu())}]`);
        let cmd;
        if (mob.mount && MOB_BY_ID.has(mob.mount)) {
            const rider = `{${[`id:${q(nsId(m.id))}`, ...parts].join(',')}}`;
            cmd = `summon ${nsId(mob.mount)} ~ ~ ~ {Tags:[${q(evTag.base())},${q(evTag.ride())},${q(evTag.neu())}],PersistenceRequired:1b,Passengers:[${rider}]}`;
        } else {
            cmd = `summon ${nsId(m.id)} ~ ~ ~ {${parts.join(',')}}`;
        }
        return [cmd, ...followUpCommands().map(c => c.replace(/^\//, ''))];
    });
}

const mobFnId = (entry, variant) => `${dpNamespace()}:mobs/${entry.id}${variant ? '/' + variant.id : ''}`;
const mobFnPath = (entry, variant) => `data/${dpNamespace()}/function/mobs/${entry.id}${variant ? '/' + variant.id : ''}.mcfunction`;

function templateFile(entry, variant = null) {
    const what = tr`Mob-Vorlage „${mobEntryLabel(entry)}“` + (variant ? tr` – Variante „${variant.name || variant.id}“` : '') + ` (minecraft:${entry.mob.id})`;
    return fnHeader(what) + tr`# Beschwört den Mob an der ausführenden Position, z. B. /execute positioned 10 64 20 run function ${mobFnId(entry, variant)}` + '\n'
        + fnBody(templateCommands(entry, variant));
}

/* ---------- Datapack: je Vorlage eine Funktion ---------- */
DATAPACK_PARTS.push(({ add, problems }) => {
    if (!datapackSupported()) return;
    for (const e of state.mobs) {
        const md = MOB_BY_ID.get(e.mob.id);
        const label = mobEntryLabel(e);
        if (!md || !mobAvailable(md)) {
            problems.push(['err', tr`Mob „${label}“: ${md ? mobName(md) : e.mob.id} gibt es in ${versionLabel()} nicht.`]);
            continue;
        }
        if (!/^[a-z0-9_]+$/.test(e.id)) problems.push(['err', tr`Mob „${label}“: Der Funktionsname „${e.id}“ darf nur a–z, 0–9 und _ enthalten.`]);
        add(mobFnPath(e), templateFile(e));
        const ids = new Set();
        for (const v of e.varianten) {
            if (!v.id || ids.has(v.id)) { problems.push(['err', tr`Mob „${label}“: Zwei Varianten heißen gleich.`]); continue; }
            ids.add(v.id);
            add(mobFnPath(e, v), templateFile(e, v));
        }
        for (const [cls, msg] of withMobState(e.mob, () => mobWarnings(''))) {
            if (cls === 'err') problems.push(['err', tr`Mob „${label}“: ${msg}`]);
        }
    }
});

/* ---------- Wo wird eine Vorlage verwendet? ---------- */
// Alle Stellen, an denen Mobs stehen: fn(liste mit { mob, … }, Text der Stelle, einzeln). einzeln: Wird die Vorlage gelöscht,
// bleibt der Eintrag leer stehen (eine Entscheidung), sonst fällt er aus der Liste.
function mobStellen(fn) {
    const w = state.welt || {};
    for (const g of w.gebiete || []) (g.wellen || []).forEach((x, i) => fn(x.mobs || [], tr`Gebiet „${g.name}“, Welle ${i + 1}`, false));
    for (const r of state.regeln || []) fn([...r.dann.filter(d => d.art === 'mobs'), ...(r.wenn.art === 'mobtot' ? [r.wenn] : [])], tr`Regel „${regelName(r)}“`, true);
    for (const t of w.tags || []) for (const x of t.tut) {
        const text = tr`Tag „${t.name}“`;
        if (x.art === 'mob') fn([x], text, true);
        if (x.art === 'regel') fn([...x.dann.filter(d => d.art === 'mobs'), ...(x.wenn.art === 'mobtot' ? [x.wenn] : [])], text, true);
        if (x.art === 'spawn') fn(x.mobs, text, false);
    }
    const p = w.mobplan;
    if (p) { fn(Object.values(p.entscheid), tr('Mobs in der Welt'), true); fn(p.wunsch, tr('Neue Mobs auf der Karte'), true); }
}
function mobUsage(id) {
    const out = new Set();
    mobStellen((l, text) => { if (l.some(x => x.mob === id)) out.add(text); });
    return [...out];
}

// Funktionsname (ID) ändern und alle Verweise mitziehen
function renameMobId(entry, wanted) {
    const alt = entry.id, id = uniqueId(state.mobs, wanted, entry);
    if (id === alt) return id;
    mobStellen(l => l.forEach(x => { if (x.mob === alt) x.mob = id; }));
    for (const w of regelWenns()) if (String(w.ereignis || '').startsWith(`mob_${alt}_p`)) w.ereignis = `mob_${id}_p${w.ereignis.slice(`mob_${alt}_p`.length)}`;
    entry.id = id;
    return id;
}

/* ---------- Liste „Meine Mobs“ ---------- */
function selectMobEntry(id) {
    syncMobEntry();
    if (!mobEntryById(id)) return;
    state.currentMob = id;
    setMobFromEntry();
    saveState();
    renderMobView();
}

function newMobTemplate() {
    syncMobEntry();
    addMobEntry(newMobState(mob?.id || 'zombie'), true);
    setMobFromEntry();
    saveState();
    renderMobView();
    toast(tr('Neue Mob-Vorlage angelegt – deine anderen bleiben links in der Liste erhalten.'));
}

function duplicateMobEntry(e) {
    syncMobEntry();
    const c = clone(e);
    const copy = addMobEntry(c.mob, true, e.name ? e.name + tr(' (Kopie)') : '');
    copy.varianten = c.varianten;
    copy.event = c.event;
    setMobFromEntry();
    saveState();
    renderMobView();
}

function removeMobEntry(e) {
    const used = mobUsage(e.id);
    const msg = used.length
        ? tr`Mob „${mobEntryLabel(e)}“ wird noch verwendet:\n\n${used.map(u => '• ' + u).join('\n')}\n\nTrotzdem löschen? An diesen Stellen fehlt er danach.`
        : tr`Mob „${mobEntryLabel(e)}“ wirklich löschen?`;
    if (!confirm(msg)) return;
    state.mobs = state.mobs.filter(x => x !== e);
    mobStellen((l, _, einzeln) => { if (einzeln) l.forEach(x => { if (x.mob === e.id) Object.assign(x, { mob: '', variante: '' }); }); else for (let i = l.length - 1; i >= 0; i--) if (l[i].mob === e.id) l.splice(i, 1); });
    if (!state.mobs.length) addMobEntry(newMobState(), true);
    if (!mobEntryById(state.currentMob)) state.currentMob = state.mobs[0].id;
    setMobFromEntry();
    saveState();
    renderMobView();
}

function mobLibraryPanel() {
    syncMobEntry();
    const cur = currentMobEntry();
    return h('div', { class: 'library' },
        h('div', { class: 'library-head' },
            h('span', null, tr('Meine Mobs')), h('span', { class: 'badge' }, state.mobs.length),
            infoBtn(HELP_DP.mobLibrary, tr('Meine Mobs'))),
        h('div', { class: 'library-list' }, state.mobs.map(e => {
            const md = MOB_BY_ID.get(e.mob.id);
            const used = mobUsage(e.id);
            return h('div', {
                class: 'lib-item' + (e === cur ? ' on' : ''), title: tr`${mobFnId(e)}\nKlicken zum Öffnen`,
                onclick: () => selectMobEntry(e.id)
            },
                icon(md ? mobIconId(md) : 'barrier'),
                h('div', { class: 'lib-text' },
                    h('div', { class: 'lib-name' }, mobEntryLabel(e)),
                    h('div', { class: 'lib-sub' }, `${md ? mobName(md) : e.mob.id}` + (e.varianten.length ? tr` · ${e.varianten.length} Varianten` : '')),
                    used.length ? h('div', { class: 'lib-link', title: tr('Verwendet in:') + '\n' + used.join('\n') },
                        tr`Verwendet in: ${used[0]}${used.length > 1 ? tr` + ${used.length - 1} weitere` : ''}`) : null),
                h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: ev => { ev.stopPropagation(); duplicateMobEntry(e); } }, '⧉'),
                h('button', { class: 'icon-btn', title: tr('Löschen'), onclick: ev => { ev.stopPropagation(); removeMobEntry(e); } }, '🗑'));
        })),
        h('button', { class: 'btn btn-small lib-add', onclick: newMobTemplate }, tr('+ Neuer Mob')),
        // Name und Funktionsname der geöffneten Vorlage
        cur ? h('div', { class: 'mob-entry-meta' },
            field(tr('Name der Vorlage'), h('input', {
                type: 'text', value: cur.name, placeholder: mobEntryLabel({ ...cur, name: '' }), spellcheck: 'false',
                oninput: ev => { cur.name = ev.target.value; saveState(); refreshMobLibraryNames(); },
                // solange der Funktionsname nicht von Hand geändert wurde, folgt er dem Namen
                onchange: () => { if (cur.idAuto !== false && cur.name.trim()) { renameMobId(cur, cur.name); saveState(); renderMobView(); } }
            }), null, HELP_DP.mobName),
            field(tr('Funktion im Datapack'), h('div', { class: 'row' },
                h('span', { class: 'mono hint' }, `${dpNamespace()}:mobs/`),
                h('input', {
                    type: 'text', value: cur.id, spellcheck: 'false', style: 'flex:1',
                    onchange: ev => { cur.idAuto = false; ev.target.value = renameMobId(cur, ev.target.value); saveState(); renderMobView(); }
                })), tr('Nur a–z, 0–9 und _. Verweise in Wellen werden beim Ändern mitgezogen.'))) : null);
}

// Namen in der Liste aktualisieren, ohne das Eingabefeld neu zu zeichnen
const refreshMobLibraryNames = debounce(() => {
    document.querySelectorAll('#mob-list .lib-item').forEach((el, i) => {
        const e = state.mobs[i];
        const n = el.querySelector('.lib-name');
        if (e && n) n.textContent = mobEntryLabel(e);
    });
}, 100);

/* ---------- Abschnitt „Im Datapack“ im Mob-Editor ---------- */
function datapackMobSection() {
    const e = currentMobEntry();
    if (!e) return null;
    const m = curMob();
    const fm = fieldMap(m);
    const ch = () => { saveMob(); renderMobOutputSoon(); };
    const body = h('div');
    const draw = () => body.replaceChildren(
        explain(tr`Im Datapack wird dieser Mob zur Funktion `, h('code', null, mobFnId(e)), tr`. Spawn-Gebiete und Wellen rufen nur diese Funktion auf – änderst du hier etwas, wirkt es überall.`),
        h('div', { class: 'gen-grid' },
            fm.has('PersistenceRequired') ? h('div', { class: 'field gen-bool' }, checkInput(e.event, 'persistent', tr('Kein Despawn'), { ch, help: HELP_DP.persistent })) : null,
            fm.has('CanPickUpLoot') ? h('div', { class: 'field gen-bool' }, checkInput(e.event, 'noPickup', tr('Hebt keine Items auf'), { ch, help: HELP_DP.noPickup })) : null),
        fm.has('Health') ? [bossEditor(e, ch, () => { draw(); refreshMobLibraryNames(); }),
            field(tr('Team'), mobTeamWahl(e.event, ch, draw), tr('Mobs im selben Team greifen sich nicht an, z. B. Räuber und ihre Gefangenen.'), HELP_DP.mobTeam)] : null,
        h('div', { class: 'hint', style: 'margin:2px 0 12px' }, tr('Tags beim Beschwören: '),
            h('code', null, [evTag.base(), evTag.mob(), evTag.of(e.id)].join(', ')), tr(' – dazu Gebiet und Welle, wenn eine Welle ihn beschwört.')),
        h('div', { class: 'section-label' }, tr('Varianten'), infoBtn(HELP_DP.variants, tr('Varianten'))),
        ...e.varianten.map((v, i) => variantCard(e, v, i, draw)),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            [[tr('Stark'), 1.5, 1.5, ''], [tr('Boss'), 4, 2, 1.5], [tr('Eigene'), '', '', '']].map(([n, hp, dmg, sc]) => h('button', {
                class: 'btn btn-small', onclick: () => {
                    const v = newVariant(n === tr('Eigene') ? '' : n);
                    v.id = uniqueId(e.varianten, v.name || 'variante');
                    const md = MOB_BY_ID.get(e.mob.id);
                    const baseHp = Number(e.mob.health) || attrDefault(md, 'max_health') || 20;
                    const baseDmg = mobAttrOptions(md).some(([id]) => shortAttr(id) === 'attack_damage') ? (attrDefault(md, 'attack_damage') ?? 2) : null;
                    if (hp) v.leben = Math.round(baseHp * hp);
                    if (dmg && baseDmg != null) v.schaden = +(baseDmg * dmg).toFixed(1);
                    if (sc) v.groesse = sc;
                    if (n === tr('Boss')) v.boss = 'ja';
                    if (n === tr('Boss')) v.anzeigename = (e.mob.name.text || mobName(md)) + ' ★';
                    e.varianten.push(v);
                    ch(); draw(); refreshMobLibraryNames();
                }
            }, tr`+ Variante ${n}`))));
    draw();
    return mobSection('datapack', tr('Im Datapack (Event-Mob)'), e.varianten.length ? tr`${e.varianten.length} Varianten` : mobFnId(e), body, HELP_DP.mobDatapack);
}

function variantCard(e, v, i, redraw) {
    const md = MOB_BY_ID.get(e.mob.id);
    const ch = () => { saveMob(); renderMobOutputSoon(); };
    const hasDmg = mobAttrOptions(md).some(([id]) => shortAttr(id) === 'attack_damage');
    const hasScale = mobAttrOptions(md).some(([id]) => shortAttr(id) === 'scale');
    const fm = fieldMap(md);
    const slots = (fm.has('equipment') || fm.has('ArmorItems') || fm.has('HandItems')) ? slotsOf(md) : [];
    const equipRow = h('div', { class: 'equip-grid' }, slots.map(([slot, label]) => {
        const ov = v.equip[slot];
        const mode = ov === 'leer' ? 'leer' : ov?.id ? 'eigen' : 'wie';
        const baseIt = e.mob.equip[slot];
        const shown = mode === 'eigen' ? ov : mode === 'wie' ? baseIt : null;
        return h('div', { class: 'equip-card' + (shown?.id ? '' : ' empty') },
            h('div', { class: 'equip-slot-label' }, label),
            h('button', {
                class: 'slot equip-slot', title: mode === 'eigen' ? tr('Bearbeiten') : tr('Eigenes Item wählen'),
                onclick: () => {
                    if (mode === 'eigen') { openMobItemEditor(slot, ov, { onDone: redraw }); return; }
                    openItemPicker({ title: tr`${label}: Item wählen`, filter: slotFilter(md, slot), onPick: id => { v.equip[slot] = newItem(id); ch(); redraw(); openMobItemEditor(slot, v.equip[slot], { onDone: redraw }); } });
                }
            }, shown?.id ? icon(shown.id) : h('span', { class: 'plus' }, '+')),
            h('select', {
                class: 'drop-select', value: mode,
                onchange: ev => {
                    if (ev.target.value === 'wie') delete v.equip[slot];
                    else if (ev.target.value === 'leer') v.equip[slot] = 'leer';
                    else if (baseIt?.id) v.equip[slot] = clone(baseIt);
                    else {
                        openItemPicker({ title: tr`${label}: Item wählen`, filter: slotFilter(md, slot), onPick: id => { v.equip[slot] = newItem(id); ch(); redraw(); } });
                        ev.target.value = mode;
                        return;
                    }
                    ch(); redraw();
                }
            }, [['wie', tr('wie normal')], ['eigen', tr('eigenes Item')], ['leer', tr('leer')]].map(([val, l]) => h('option', { value: val }, l))));
    }));
    const lootBox = h('div');
    const drawLoot = () => lootBox.replaceChildren(
        h('label', { class: 'check' }, h('input', {
            type: 'checkbox', checked: !!v.loot,
            onchange: ev => { v.loot = ev.target.checked ? clone(e.mob.loot) : null; ch(); drawLoot(); renderLibrary(); }
        }), tr('Eigene Drops für diese Variante')),
        v.loot ? h('div', { style: 'margin-top:8px' }, lootSourceEditor(v.loot, 'entity')) : null);
    drawLoot();
    return h('div', { class: 'variant-card' },
        h('div', { class: 'variant-head' },
            h('input', { type: 'text', value: v.name, placeholder: tr('Name der Variante, z. B. Boss'), style: 'flex:1;min-width:140px',
                oninput: ev => { v.name = ev.target.value; ch(); } ,
                onchange: ev => { v.id = uniqueId(e.varianten, ev.target.value || 'variante', v); ch(); redraw(); } }),
            h('span', { class: 'mono hint' }, `mobs/${e.id}/${v.id}`),
            h('button', { class: 'icon-btn', title: tr('Variante entfernen'), onclick: () => {
                const used = variantUsage(e.id, v.id);
                if (used.length && !confirm(tr`Die Variante wird noch verwendet:\n\n${used.map(u => '• ' + u).join('\n')}\n\nTrotzdem entfernen? Diese Wellen nutzen danach den normalen Mob.`)) return;
                for (const g of state.welt?.gebiete || []) for (const w of g.wellen || []) for (const x of w.mobs || []) if (x.mob === e.id && x.variante === v.id) x.variante = '';
                e.varianten.splice(i, 1); ch(); redraw(); refreshMobLibraryNames();
            } }, '🗑')),
        h('div', { class: 'gen-grid' },
            field(tr('Anzeigename'), textInput(v, 'anzeigename', { ch, placeholder: e.mob.name.text || mobName(md) }), tr('leer = wie normal')),
            fm.has('Health') ? field(tr('Lebenspunkte'), numInput(v, 'leben', { min: 1, step: 1, ch, placeholder: String(Number(e.mob.health) || attrDefault(md, 'max_health') || 20) }), tr('leer = wie normal')) : null,
            hasDmg ? field(tr('Schaden pro Treffer'), numInput(v, 'schaden', { min: 0, step: 0.5, ch, placeholder: fmtNum(attrDefault(md, 'attack_damage') ?? 2) }), schadenText(applyVariant(e.mob, v)) || tr('2 = ein Herz')) : null,
            fm.has('Health') ? field(tr('Boss'), h('select', { value: v.boss || '', onchange: ev => { v.boss = ev.target.value; ch(); redraw(); } }, [['', tr('wie normal')], ['ja', tr('ja, mit Lebensleiste')], ['nein', tr('nein')]].map(([k, l]) => h('option', { value: k }, l)))) : null,
            hasScale ? field(tr('Größe'), numInput(v, 'groesse', { min: 0.0625, max: 16, step: 0.1, ch, placeholder: '1' }), tr('1 = normal')) : null),
        slots.length ? h('div', { class: 'field-label', style: 'margin:4px 0 6px' }, tr('Ausrüstung')) : null,
        slots.length ? equipRow : null,
        fm.has('DeathLootTable') ? h('div', { style: 'margin-top:10px' }, lootBox) : null);
}

function variantUsage(mobId, variantId) {
    const out = [];
    for (const g of state.welt?.gebiete || []) (g.wellen || []).forEach((w, i) => {
        if ((w.mobs || []).some(x => x.mob === mobId && x.variante === variantId)) out.push(tr`Gebiet „${g.name}“, Welle ${i + 1}`);
    });
    return out;
}

/* ---------- Ausgabe rechts: Funktion im Datapack ---------- */
function datapackMobOutput() {
    const e = currentMobEntry();
    if (!e || !datapackSupported()) return null;
    const text = templateFile(e);
    return h('details', { class: 'box' },
        h('summary', null, tr('Funktion im Datapack'), infoBtn(HELP_DP.mobDatapack, tr('Im Datapack'))),
        h('div', { class: 'path-box' }, mobFnPath(e).replace(/^data\//, '')),
        h('div', { class: 'hint', style: 'margin:6px 0' }, tr('Aufruf: '), h('code', null, `/function ${mobFnId(e)}`),
            e.varianten.length ? h('span', null, tr(' · Varianten: '), e.varianten.map(v => h('code', { style: 'margin-right:6px' }, mobFnId(e, v)))) : null),
        h('pre', { class: 'json cmd-out' }, highlightCmd(text)));
}
