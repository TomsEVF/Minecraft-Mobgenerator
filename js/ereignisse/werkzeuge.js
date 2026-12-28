'use strict';

/* =====================================================================
 * Ereignisse: Vorlagen und Wellen-Generator
 *
 * Vorlagen legen ein fertiges Gebiet an (Burg-Verteidigung, Dorf-Raid, Hinterhalt, Arena) – mit normalen
 * Minecraft-Mobs, die sich danach gegen eigene Mobs tauschen lassen. Dazu entsteht eine Regel, die die Wellen startet
 * (wer den Bereich betritt, Glocke, Zeitpunkt) – frei wählbar.
 * Der Generator macht aus Welle 1 und ein paar Regeln (mehr Mobs je Welle, ab Welle X eine stärkere
 * Variante, Boss am Schluss) eine Reihe normaler Wellen, die man danach einzeln bearbeiten kann.
 * ===================================================================== */

const V = (vanilla, anzahl) => ({ mob: '', vanilla, variante: '', anzahl });
const ansage = (de, en, ton, farbe = 'gold') => ({ an: true, titel: { de, en }, untertitel: { de: '', en: '' }, farbe, ton, ziel: 'gebiet' });

const EVENT_PRESETS = [
    {
        id: 'burg', icon: 'iron_sword', label: tr('Burg-Verteidigung'), form: 'rechteck', groesse: 40, ausloeser: 'betritt',
        desc: tr('Wer die Burg betritt, wird von ihren Wachen angegriffen: vier Wellen, zum Schluss der Burgherr. Eine Belohnung (z. B. die Schatzkammer öffnen) stellst du danach im Editor ein.'),
        build: g => {
            g.wellen = [
                { mobs: [V('skeleton', 3), V('zombie', 3)], abstand: 1, ansage: ansage('Die Burgwache erwacht!', 'The castle guard awakens!', 'entity.wither.spawn', 'red') },
                { mobs: [V('skeleton', 4), V('zombie', 4)], abstand: 1, ansage: ansage('Verstärkung rückt an!', 'Reinforcements arrive!', 'event.raid.horn') },
                { mobs: [V('vindicator', 3), V('skeleton', 4)], abstand: 1.5, ansage: ansage('Die Elitegarde!', 'The elite guard!', 'event.raid.horn') },
                { mobs: [V('vindicator', 2), V('evoker', 1)], abstand: 2, ansage: ansage('Der Burgherr erscheint!', 'The lord of the castle appears!', 'entity.ender_dragon.growl', 'dark_red') }
            ];
            g.anzeige.an = true;
            g.grenzen.max = 12;
        }
    },
    {
        id: 'raid', icon: 'crossbow', label: tr('Dorf-Raid'), form: 'kreis', groesse: 48, ausloeser: 'glocke',
        desc: tr('Ein Überfall wie im echten Raid: Plünderer, Diener, Hexen und Verwüster in fünf Wellen, mit Bossbar und Raid-Horn.'),
        build: g => {
            const horn = n => ansage(`Überfall – Welle ${n}`, `Raid – wave ${n}`, 'event.raid.horn', 'red');
            g.wellen = [
                { mobs: [V('pillager', 4)], abstand: 1, ansage: horn(1) },
                { mobs: [V('pillager', 3), V('vindicator', 2)], abstand: 1, ansage: horn(2) },
                { mobs: [V('pillager', 3), V('vindicator', 2), V('witch', 1)], abstand: 1, ansage: horn(3) },
                { mobs: [V('pillager', 4), V('vindicator', 3), V('ravager', 1)], abstand: 1, ansage: horn(4) },
                { mobs: [V('pillager', 4), V('vindicator', 4), V('evoker', 1), V('ravager', 1)], abstand: 1, ansage: horn(5) }
            ];
            g.anzeige = { an: true, farbe: 'red', stil: 'notched_10', titel: { de: 'Überfall', en: 'Raid' } };
            g.grenzen.max = 16;
            g.grenzen.abstand = 12;
        }
    },
    {
        id: 'hinterhalt', icon: 'cobweb', label: tr('Hinterhalt in der Mine'), form: 'punkte', groesse: 0, ausloeser: 'betritt',
        desc: tr('Plötzlich kommen sie von überall: zwei schnelle Wellen auf einmal an festen Spawnpunkten. Die Punkte setzt du danach auf der Karte.'),
        build: g => {
            g.wellen = [
                { mobs: [V('spider', 3), V('cave_spider', 3)], abstand: 0, ansage: ansage('Ein Hinterhalt!', 'An ambush!', 'entity.spider.ambient', 'red') },
                { mobs: [V('zombie', 4), V('skeleton', 2)], abstand: 0, verzoegerung: 3 }
            ];
            g.grenzen.abstand = 4;
            g.grenzen.reset = true;
        }
    },
    {
        id: 'arena', icon: 'netherite_sword', label: tr('Arena (endlos)'), form: 'kreis', groesse: 20, ausloeser: 'takt', takt: true,
        desc: tr('Solange jemand in der Arena steht, kommt alle 30 Sekunden die nächste Welle – nach der letzten wieder von vorn.'),
        build: g => {
            g.ausloeser.takt = 30;
            g.wellen = [{ mobs: [V('zombie', 3)], abstand: 0.5 }, { mobs: [V('skeleton', 3)], abstand: 0.5 }, { mobs: [V('husk', 2), V('stray', 2)], abstand: 0.5 }];
            g.grenzen.max = 10;
        }
    }
];

// Was die Wellen einer Vorlage startet (wird eine Regel)
const PRESET_WANN = [
    ['betritt', tr('Wer den Bereich betritt')],
    ['glocke', tr('Glocke im Bereich läuten')],
    ['zeit', tr('Nach 5 Minuten')],
    ['knopf', tr('Nur per Knopf im Panel')]
];

function openEventPresets() {
    const opt = { preset: EVENT_PRESETS[0].id, name: '', dim: 'minecraft:overworld', x: 0, z: 0, groesse: EVENT_PRESETS[0].groesse, ausloeser: EVENT_PRESETS[0].ausloeser, aufKarte: true };
    const body = h('div');
    const draw = () => {
        const p = EVENT_PRESETS.find(x => x.id === opt.preset);
        body.replaceChildren(
            h('div', { class: 'type-grid preset-grid' }, EVENT_PRESETS.map(x => h('button', {
                type: 'button', class: 'type-card' + (x.id === opt.preset ? ' on' : ''), title: x.desc,
                onclick: () => { opt.preset = x.id; opt.groesse = x.groesse; opt.ausloeser = x.ausloeser; draw(); }
            }, icon(x.icon, { eager: true }), x.label))),
            h('p', { class: 'hint' }, p.desc),
            h('div', { class: 'grid-2' },
                field(tr('Name'), textInput(opt, 'name', { ch: () => {}, placeholder: p.label })),
                field(tr('Dimension'), selectInput(opt, 'dim', DIMENSIONS, { ch: () => {} }))),
            p.takt ? h('p', { class: 'hint' }, tr('Läuft endlos im Takt, solange jemand im Bereich ist.'))
                : field(tr('Wann geht es los?'), selectInput(opt, 'ausloeser', PRESET_WANN, { ch: () => {}, style: 'max-width:340px' }), tr('Wird eine Regel – später frei änderbar.'), HELP_DP.wann),
            p.form !== 'punkte' ? h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap' },
                field(tr('Mitte (X, Z)'), h('div', { class: 'range-input' }, numInput(opt, 'x', { step: 1, width: 90, ch: () => {} }), numInput(opt, 'z', { step: 1, width: 90, ch: () => {} }))),
                field(p.form === 'kreis' ? tr('Radius') : tr('Größe (Kantenlänge)'), numInput(opt, 'groesse', { min: 1, step: 1, width: 80, ch: () => {} }), tr('Blöcke'))) : null,
            checkInput(opt, 'aufKarte', tr('Danach auf der Karte zeigen (zum Verschieben und Anpassen)'), { ch: () => {} }),
            h('p', { class: 'hint' }, tr('Die Vorlage nutzt normale Minecraft-Mobs. Im Editor tauschst du sie gegen eigene Mobs, änderst Anzahl und Wellen oder erzeugst mit „⚡ Wellen erzeugen“ mehr davon.')));
    };
    draw();
    const m = openModal({
        title: tr('Ereignis aus Vorlage'), wide: true, body,
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, tr('Abbrechen')),
            h('button', { class: 'btn btn-primary', onclick: () => { m.close(); createFromPreset(opt); } }, tr('Anlegen'))]
    });
}

function createFromPreset(opt) {
    const p = EVENT_PRESETS.find(x => x.id === opt.preset);
    const g = newGebietNamed(String(opt.name || '').trim() || p.label);
    g.dimension = opt.dim;
    g.art = p.form;
    const x = Math.round(num(opt.x, 0)), z = Math.round(num(opt.z, 0)), s = Math.max(1, Math.round(num(opt.groesse, p.groesse || 16)));
    if (p.form === 'kreis') g.kreis = { x, z, r: s };
    if (p.form === 'rechteck') g.rechteck = { x1: x - Math.floor(s / 2), z1: z - Math.floor(s / 2), x2: x + Math.ceil(s / 2) - 1, z2: z + Math.ceil(s / 2) - 1 };
    p.build(g);
    g.wellen = g.wellen.map(w => withDefaults(newWelle(), { ...newWelle(), ...w, ansage: { ...newWelle().ansage, ...(w.ansage || {}) } }));
    g.ausloeser.art = p.takt ? 'takt' : 'regel';
    state.welt.gebiete.push(g);
    regelFuerGebiet(g, opt.ausloeser);
    evUI.cur = g.id;
    evUI.fokus = -1;
    saveEvUI();
    saveState();
    if (opt.aufKarte) showGebietOnMap(g); else renderEvents();
    toast(tr`„${g.name}“ angelegt – ${g.wellen.length} Wellen`);
}

/* ---------- Wellen-Generator ---------- */
function openWaveGenerator(g) {
    const base = g.wellen[0];
    if (!base || !base.mobs.length) { toast(tr('Leg zuerst Welle 1 mit ein paar Mobs an – sie ist die Vorlage für alle weiteren.')); return; }
    const opt = { anzahl: Math.max(3, g.wellen.length), plus: 25, varianteAb: 3, varianten: {}, boss: false, bossMob: '', bossVanilla: 'ravager', bossVariante: '', naechste: base.naechste.art, wert: num(base.naechste.wert, 30), ansage: base.ansage.an };
    // Mobs aus Welle 1, die Varianten haben
    const mitVarianten = base.mobs.map((x, i) => [x, i]).filter(([x]) => !x.vanilla && mobEntryById(x.mob)?.varianten.length);
    mitVarianten.forEach(([x, i]) => { opt.varianten[i] = mobEntryById(x.mob).varianten[0].id; });
    const body = h('div');
    const preview = h('div', { class: 'gen-preview' });
    const draw = () => {
        body.replaceChildren(
            h('p', { class: 'hint' }, tr('Welle 1 ist die Vorlage. Daraus entstehen neue Wellen nach diesen Regeln – danach kannst du jede einzeln ändern. Alle bisherigen Wellen außer Welle 1 werden ersetzt.')),
            h('div', { class: 'grid-2' },
                field(tr('Wie viele Wellen insgesamt?'), numInput(opt, 'anzahl', { min: 2, max: 30, step: 1, width: 80, ch: upd })),
                field(tr('Mehr Mobs je Welle'), h('div', { class: 'range-input' }, numInput(opt, 'plus', { min: 0, max: 300, step: 5, width: 80, ch: upd }), h('span', null, '%')), tr('25 % = jede Welle ein Viertel mehr'))),
            mitVarianten.length ? h('div', null,
                h('div', { class: 'section-label' }, tr('Stärkere Variante')),
                field(tr('Ab Welle'), numInput(opt, 'varianteAb', { min: 2, step: 1, width: 80, ch: upd })),
                mitVarianten.map(([x, i]) => { const e = mobEntryById(x.mob); return field(mobEntryLabel(e), selectInput(opt.varianten, i, [['', tr('bleibt normal')], ...e.varianten.map(v => [v.id, v.name || v.id])], { ch: upd, style: 'width:auto' })); }))
                : h('p', { class: 'hint' }, tr('Stärkere Varianten gibt es für eigene Mobs mit Varianten (Bereich Mobs, z. B. „stark“ oder „Boss“).')),
            h('div', { class: 'section-label' }, tr('Letzte Welle')),
            checkInput(opt, 'boss', tr('Zusätzlich ein Boss in der letzten Welle'), { ch: () => {}, after: () => { draw(); upd(); } }),
            opt.boss ? h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:6px' },
                selectInput(opt, 'bossMob', [['', tr('normaler Mob:')], ...state.mobs.map(e => [e.id, mobEntryLabel(e)])], { ch: () => {}, after: () => { opt.bossVariante = ''; draw(); upd(); }, style: 'width:auto' }),
                !opt.bossMob ? selectInput(opt, 'bossVanilla', vanillaMobOptions(), { ch: upd, style: 'width:auto' }) : null,
                opt.bossMob && mobEntryById(opt.bossMob)?.varianten.length ? selectInput(opt, 'bossVariante', [['', tr('normal')], ...mobEntryById(opt.bossMob).varianten.map(v => [v.id, v.name || v.id])], { ch: upd, style: 'width:auto' }) : null) : null,
            h('div', { class: 'section-label' }, tr('Zwischen den Wellen')),
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
                selectInput(opt, 'naechste', NEXT_WAVE, { ch: () => {}, after: () => { draw(); upd(); }, style: 'width:auto' }),
                opt.naechste !== 'alle_tot' ? numInput(opt, 'wert', { min: 0, step: 1, width: 70, ch: upd }) : null,
                opt.naechste === 'zeit' ? h('span', { class: 'hint' }, tr('Sek. nach Wellenstart')) : opt.naechste === 'rest' ? h('span', { class: 'hint' }, tr('Mobs übrig')) : null),
            checkInput(opt, 'ansage', tr('Ansage „Welle X“ zu jeder Welle'), { ch: upd }),
            h('div', { class: 'section-label' }, tr('Vorschau')),
            preview);
        upd();
    };
    function upd() { preview.replaceChildren(...generateWaves(g, opt).map((w, k) => h('div', { class: 'gen-row' }, h('b', null, tr`Welle ${k + 1}`), h('span', null, w.mobs.map(mobShort).join(' · '))))); }
    draw();
    const m = openModal({
        title: tr('Wellen erzeugen'), body,
        foot: [h('button', { class: 'btn', onclick: () => m.close() }, tr('Abbrechen')),
            h('button', { class: 'btn btn-primary', onclick: () => {
                if (g.wellen.length > 1 && !confirm(tr`Die Wellen 2 bis ${g.wellen.length} werden ersetzt. Weiter?`)) return;
                g.wellen = generateWaves(g, opt);
                m.close();
                evUI.fokus = -1;
                evRedraw();
                toast(tr`${g.wellen.length} Wellen erzeugt`);
            } }, tr('Erzeugen'))]
    });
}

function mobShort(x) {
    const n = Math.round(num(x.anzahl, 0));
    if (x.vanilla) { const md = MOB_BY_ID.get(x.vanilla); return `${n}× ${md ? mobName(md) : x.vanilla}`; }
    const e = mobEntryById(x.mob);
    const v = e && x.variante ? e.varianten.find(vv => vv.id === x.variante) : null;
    return `${n}× ${e ? mobEntryLabel(e) : x.mob}${v ? ' (' + (v.name || v.id) + ')' : ''}`;
}

// Welle 1 + Regeln → alle Wellen (Welle 1 bleibt unverändert)
function generateWaves(g, opt) {
    const base = g.wellen[0];
    const K = Math.max(2, Math.min(30, Math.round(num(opt.anzahl, 5))));
    const f = 1 + Math.max(0, num(opt.plus, 0)) / 100;
    const out = [];
    for (let k = 0; k < K; k++) {
        const w = clone(base);
        w.mobs = base.mobs.map((x, i) => {
            const y = { ...x, anzahl: Math.max(1, Math.round(num(x.anzahl, 1) * Math.pow(f, k))) };
            if (k + 1 >= num(opt.varianteAb, 99) && opt.varianten[i]) y.variante = opt.varianten[i];
            return y;
        });
        if (k === K - 1 && opt.boss) w.mobs.push(opt.bossMob ? { mob: opt.bossMob, vanilla: '', variante: opt.bossVariante || '', anzahl: 1 } : V(opt.bossVanilla || 'ravager', 1));
        w.naechste = { art: opt.naechste, wert: num(opt.wert, 30) };
        if (opt.ansage) w.ansage = { ...base.ansage, an: true, titel: { de: `Welle ${k + 1}`, en: `Wave ${k + 1}` }, ton: base.ansage.ton || 'event.raid.horn' };
        else if (k > 0) w.ansage = { ...base.ansage, an: false };
        out.push(w);
    }
    if (!opt.ansage) out[0].ansage = clone(base.ansage);
    return out;
}
