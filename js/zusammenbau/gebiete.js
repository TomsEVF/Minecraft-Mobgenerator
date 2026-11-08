'use strict';

/* =====================================================================
 * Zusammenbau: Spawn-Gebiete und Wellen (Oberfläche)
 * Datenmodell und Datapack-Funktionen stehen in datapack/gebiete.js.
 * ===================================================================== */
const gebOpen = new Set();
const SOUNDS = ['entity.wither.spawn', 'entity.ender_dragon.growl', 'event.raid.horn', 'block.bell.use', 'entity.elder_guardian.curse',
    'entity.warden.emerge', 'block.note_block.pling', 'entity.experience_orb.pickup', 'entity.player.levelup', 'ui.toast.challenge_complete'];

// Zwei Eingabefelder für Deutsch und Englisch
function bilingual(obj, opts = {}) {
    const ch = opts.ch || asmChanged;
    return h('div', { class: 'bilingual' },
        h('label', null, h('span', { class: 'lang-tag' }, 'DE'), textInput(obj, 'de', { ch, placeholder: opts.de || '' })),
        h('label', null, h('span', { class: 'lang-tag' }, 'EN'), textInput(obj, 'en', { ch, placeholder: opts.en || tr('leer = wie Deutsch') })));
}

function xyzInput(p, ch = asmChanged) {
    return h('div', { class: 'range-input xyz' },
        h('span', null, 'X'), numInput(p, 'x', { step: 1, width: 80, ch }),
        h('span', null, 'Y'), numInput(p, 'y', { step: 1, width: 70, ch }),
        h('span', null, 'Z'), numInput(p, 'z', { step: 1, width: 80, ch }));
}

// „x y z“-Zeilen (auch mit Kommas, z. B. aus F3 oder einer Liste) in Punkte umwandeln
function parsePoints(text) {
    return String(text).split(/\n|;/).map(l => l.trim().match(/^(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)/))
        .filter(Boolean).map(m => ({ x: Math.floor(+m[1]), y: Math.floor(+m[2]), z: Math.floor(+m[3]) }));
}

function renderGebieteSection() {
    const list = state.welt.gebiete;
    const body = h('div',
        explain(tr('Ein Spawn-Gebiet ist ein Ort, an dem Mobs erscheinen: wo genau, wann es losgeht, welche Mobs in welchen Wellen kommen und wann Schluss ist. Die Mobs kommen aus deinen Vorlagen im Bereich Mobs.')),
        h('div', { class: 'row', style: 'gap:10px;margin-bottom:12px;flex-wrap:wrap' },
            field(tr('Höchstens Event-Mobs gleichzeitig (ganze Runde)'), numInput(state.welt, 'maxMobs', { min: 1, step: 1, width: 90, ch: asmChanged }),
                tr('Vorgabe 60 – schützt den Server vor zu vielen Mobs'), HELP_DP.maxMobs)),
        list.map((g, i) => gebietCard(g, i)),
        h('button', { class: 'add-pool', onclick: () => {
            const g = newGebiet(tr`Gebiet ${list.length + 1}`);
            g.id = uniqueId(list, g.name);
            g.farbe = ['#d14b3d', '#3d8bd1', '#5fbf4a', '#d1a43d', '#9b59b6', '#16a085'][list.length % 6];
            list.push(g);
            gebOpen.add(g.id);
            saveState();
            renderAsmMain();
            renderAsmOutput();
        } }, tr('+ Spawn-Gebiet')));
    return asmSection('gebiete', tr('Spawn-Gebiete & Wellen'), list.length ? tr`${list.length} Gebiete` : null, body, HELP_DP.gebiete);
}

// Gebiet zum Bearbeiten öffnen (z. B. von der Karte aus)
function openGebietEditor(id) {
    showView('assembly');
    asmOpen.add('gebiete');
    gebOpen.add(id);
    renderAsmMain();
    requestAnimationFrame(() => [...document.querySelectorAll('.gebiet[open]')].find(d => d.textContent.includes(gebietById(id)?.name || id))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

function gebietSummary(g) {
    const trig = TRIGGERS.find(t => t[0] === g.ausloeser.art)?.[1] || '';
    const mobs = g.wellen.reduce((s, w) => s + wellenMobCount(w), 0);
    return `${g.wellen.length} ${g.wellen.length === 1 ? tr('Welle') : tr('Wellen')} · ${mobs} Mobs · ${trig}`;
}

function gebietCard(g, i) {
    const list = state.welt.gebiete;
    const redraw = () => { saveState(); renderAsmMain(); renderAsmOutput(); };
    const d = h('details', { class: 'pool gebiet', open: gebOpen.has(g.id) || undefined },
        h('summary', { class: 'pool-head' },
            h('span', { class: 'color-dot', style: `background:${g.farbe}` }),
            h('span', { class: 'pool-title' }, g.name || g.id, h('span', { class: 'badge' }, gebietSummary(g))),
            h('span', { class: 'spacer' }),
            h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: ev => {
                ev.preventDefault();
                const c = clone(g);
                c.name = g.name + tr(' (Kopie)');
                c.id = uniqueId(list, c.name);
                list.splice(i + 1, 0, c);
                gebOpen.add(c.id);
                redraw();
            } }, '⧉'),
            h('button', { class: 'icon-btn', title: tr('Löschen'), onclick: ev => {
                ev.preventDefault();
                const deps = list.filter(x => x !== g && x.ausloeser.art === 'ereignis' && x.ausloeser.ereignis.gebiet === g.id).map(x => x.name);
                const msg = deps.length ? tr`Gebiet „${g.name}“ löschen?\n\nDiese Gebiete werden durch seine Wellen ausgelöst und verlieren ihren Auslöser:\n${deps.map(n => '• ' + n).join('\n')}` : tr`Gebiet „${g.name}“ löschen?`;
                if (!confirm(msg)) return;
                list.splice(i, 1);
                redraw();
            } }, '🗑')),
        h('div', { class: 'pool-body' }, gebietBody(g, redraw)));
    d.addEventListener('toggle', () => { d.open ? gebOpen.add(g.id) : gebOpen.delete(g.id); });
    return d;
}

function gebietBody(g, redraw) {
    const a = g.ausloeser;
    const ch = asmChanged;
    const tb = triggerBox(g);
    const others = state.welt.gebiete.filter(x => x !== g);
    return [
        // Name, ID, Farbe, Dimension
        h('div', { class: 'grid-3' },
            field(tr('Name'), textInput(g, 'name', { ch: () => { ch(); }, placeholder: tr('z. B. Burg') })),
            field(tr('ID (Funktionen)'), h('input', { type: 'text', value: g.id, spellcheck: 'false',
                onchange: ev => {
                    const old = g.id;
                    g.id = uniqueId(state.welt.gebiete, ev.target.value || g.name, g);
                    for (const x of state.welt.gebiete) if (x.ausloeser.ereignis.gebiet === old) x.ausloeser.ereignis.gebiet = g.id;
                    gebOpen.add(g.id);
                    redraw();
                } }), tr`/function ${dpNamespace()}:gebiete/${g.id}/ausloesen`),
            field(tr('Dimension'), selectInput(g, 'dimension', DIMENSIONS, { ch, after: redraw }))),
        field(tr('Farbe (Karte)'), h('input', { type: 'color', value: g.farbe, class: 'color-input', oninput: ev => { g.farbe = ev.target.value; ch(); } })),

        // Wo
        h('div', { class: 'section-label' }, tr('Wo erscheinen die Mobs?'), infoBtn(HELP_DP.wo, tr('Wo'))),
        seg(g, 'art', [['punkte', tr('Feste Spawnpunkte')], ['rechteck', tr('Fläche: Rechteck')], ['kreis', tr('Fläche: Kreis')]], { ch, after: redraw }),
        h('div', { style: 'margin:10px 0 14px' },
            g.art === 'punkte' ? pointsEditor(g, redraw) : null,
            g.art === 'rechteck' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Ecke 1 (X, Z)'), h('div', { class: 'range-input' }, numInput(g.rechteck, 'x1', { step: 1, width: 90, ch }), numInput(g.rechteck, 'z1', { step: 1, width: 90, ch }))),
                field(tr('Ecke 2 (X, Z)'), h('div', { class: 'range-input' }, numInput(g.rechteck, 'x2', { step: 1, width: 90, ch }), numInput(g.rechteck, 'z2', { step: 1, width: 90, ch })))) : null,
            g.art === 'kreis' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Mitte (X, Z)'), h('div', { class: 'range-input' }, numInput(g.kreis, 'x', { step: 1, width: 90, ch }), numInput(g.kreis, 'z', { step: 1, width: 90, ch }))),
                field(tr('Radius'), numInput(g.kreis, 'r', { min: 1, step: 1, width: 80, ch }), tr('Blöcke'))) : null,
            g.art !== 'punkte' ? h('div', { class: 'hint explain-inline' }, tr('Mobs erscheinen an einer zufälligen Stelle auf der Oberfläche – nicht im Wasser und nicht zu nah an Spielern.')) : null),

        // Auslöse-Bereich
        h('div', { class: 'section-label' }, tr('Auslöse-Bereich'), infoBtn(HELP_DP.bereich, tr('Auslöse-Bereich'))),
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Rand um das Gebiet'), numInput(a, 'rand', { min: 0, step: 1, width: 80, ch }), tr('Blöcke (Vorgabe 8)')),
            field(tr('Höhe von … bis (optional)'), h('div', { class: 'range-input' }, numInput(a, 'yVon', { step: 1, width: 100, ch, placeholder: tr('ganz unten') }), h('span', null, tr('bis')), numInput(a, 'yBis', { step: 1, width: 100, ch, placeholder: tr('ganz oben') })),
                tr('Damit z. B. ein Dungeon unter der Erde nicht durch Spieler darüber ausgelöst wird'))),
        tb ? h('div', { class: 'hint', style: 'margin:-4px 0 12px' }, tr`Bereich: X ${tb.x1} … ${tb.x2}, Y ${tb.y1} … ${tb.y2}, Z ${tb.z1} … ${tb.z2}`) : null,

        // Wann
        h('div', { class: 'section-label' }, tr('Wann geht es los?'), infoBtn(HELP_DP.wann, tr('Auslöser'))),
        field(null, selectInput(a, 'art', TRIGGERS, { ch, after: redraw, style: 'max-width:340px' })),
        a.art === 'naehe' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Punkt'), xyzInput(a.punkt)),
            field(tr('Abstand'), numInput(a, 'radius', { min: 1, step: 1, width: 80, ch }), tr('Blöcke'))) : null,
        a.art === 'zeit' ? field(tr('Sekunden nach Rundenstart'), numInput(a, 'zeit', { min: 0, step: 1, width: 100, ch }), tr('300 = 5 Minuten')) : null,
        a.art === 'ereignis' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Wenn in Gebiet'), selectInput(a.ereignis, 'gebiet', [['', tr('– Gebiet wählen –')], ...others.map(x => [x.id, x.name || x.id])], { ch, after: redraw })),
            field(tr('Welle besiegt ist'), selectInput(a.ereignis, 'welle', (gebietById(a.ereignis.gebiet)?.wellen || [newWelle()]).map((w, k) => [String(k + 1), tr`Welle ${k + 1}`]), { ch: () => { a.ereignis.welle = +a.ereignis.welle; ch(); } }))) : null,
        a.art === 'takt' ? field(tr('Alle … Sekunden, solange ein Spieler im Bereich ist'), numInput(a, 'takt', { min: 1, step: 1, width: 90, ch }),
            tr('Jeder Takt spawnt die nächste Welle (nach der letzten wieder Welle 1). Die Mobs davor müssen nicht tot sein.')) : null,
        a.art === 'knopf' ? h('div', { class: 'hint' }, tr('Nur von Hand: im Server-Panel oder mit '), h('code', null, `/function ${dpNamespace()}:gebiete/${g.id}/ausloesen`)) : null,
        a.art !== 'takt' ? h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap;margin:6px 0 14px' },
            seg(a, 'wiederholen', [[false, tr('Einmal pro Runde')], [true, tr('Wiederholbar')]], { ch, after: redraw }),
            a.wiederholen ? h('div', { class: 'range-input' }, h('span', null, tr('Abkühlzeit')), numInput(a, 'abkuehlung', { min: 0, step: 1, width: 80, ch }), h('span', null, tr('Sekunden nach der letzten Welle'))) : null) : null,

        // Wellen
        h('div', { class: 'section-label' }, tr('Wellen'), infoBtn(HELP_DP.wellen, tr('Wellen'))),
        g.wellen.map((w, k) => welleCard(g, w, k, redraw)),
        h('button', { class: 'btn btn-small', onclick: () => { g.wellen.push(newWelle()); redraw(); } }, tr('+ Welle')),

        // Belohnung
        a.art !== 'takt' ? [h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Belohnung nach der letzten Welle'), infoBtn(HELP_DP.belohnung, tr('Belohnung'))),
            belohnungEditor(g, redraw)] : null,

        // Grenzen
        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Grenzen'), infoBtn(HELP_DP.grenzen, tr('Grenzen'))),
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Höchstens gleichzeitig'), numInput(g.grenzen, 'max', { min: 1, step: 1, width: 80, ch }), tr('Mobs in diesem Gebiet (Vorgabe 8)')),
            field(tr('Mindestabstand zu Spielern'), numInput(g.grenzen, 'abstand', { min: 0, step: 1, width: 80, ch }), tr('Blöcke (Vorgabe 6)'))),
        h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
            checkInput(g.grenzen, 'reset', tr('Gebiet zurücksetzen, wenn alle Spieler es verlassen haben'), { ch, after: redraw }),
            g.grenzen.reset ? h('div', { class: 'range-input' }, h('span', null, tr('nach')), numInput(g.grenzen, 'resetNach', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Sekunden'))) : null)
    ];
}

function pointsEditor(g, redraw) {
    const ch = asmChanged;
    const paste = h('textarea', { rows: 3, spellcheck: 'false', placeholder: tr('Je Zeile „x y z“, z. B.\n120 64 -45\n124 64 -40') });
    return h('div', null,
        g.punkte.map((p, i) => h('div', { class: 'list-row' },
            h('span', { class: 'hint', style: 'width:22px' }, `${i + 1}.`),
            xyzInput(p, ch),
            h('button', { class: 'icon-btn', title: tr('Punkt entfernen'), onclick: () => { g.punkte.splice(i, 1); redraw(); } }, '🗑'))),
        !g.punkte.length ? h('div', { class: 'empty-note' }, tr('Noch keine Spawnpunkte.')) : null,
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            h('button', { class: 'btn btn-small', onclick: () => { const l = g.punkte[g.punkte.length - 1]; g.punkte.push(l ? { ...l } : { x: '', y: '', z: '' }); redraw(); } }, tr('+ Punkt'))),
        h('details', { class: 'box' },
            h('summary', null, tr('Mehrere Punkte auf einmal einfügen')),
            paste,
            h('button', { class: 'btn btn-small', style: 'margin-top:6px', onclick: () => {
                const pts = parsePoints(paste.value);
                if (!pts.length) { toast(tr('Keine Koordinaten erkannt – je Zeile „x y z“.')); return; }
                g.punkte.push(...pts);
                redraw();
                toast(tr`${pts.length} Punkte hinzugefügt`);
            } }, tr('Übernehmen'))));
}

function welleCard(g, w, k, redraw) {
    const ch = asmChanged;
    const last = k === g.wellen.length - 1;
    const takt = g.ausloeser.art === 'takt';
    const mobOpts = state.mobs.map(e => [e.id, mobEntryLabel(e)]);
    const an = w.ansage;
    return h('div', { class: 'welle-card' },
        h('div', { class: 'welle-head' },
            h('b', null, tr`Welle ${k + 1}`),
            h('span', { class: 'hint' }, tr`${wellenMobCount(w)} Mobs`),
            h('span', { class: 'spacer' }),
            k > 0 ? h('button', { class: 'icon-btn', title: tr('Nach oben'), onclick: () => { g.wellen.splice(k - 1, 0, g.wellen.splice(k, 1)[0]); redraw(); } }, '↑') : null,
            h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: () => { g.wellen.splice(k + 1, 0, clone(w)); redraw(); } }, '⧉'),
            h('button', { class: 'icon-btn', title: tr('Welle entfernen'), onclick: () => { g.wellen.splice(k, 1); redraw(); } }, '🗑')),
        // Mobs × Anzahl
        w.mobs.map((x, i) => {
            const e = mobEntryById(x.mob);
            return h('div', { class: 'list-row' },
                e ? icon(mobIconId(MOB_BY_ID.get(e.mob.id) || MD.mobs[0])) : specialIcon('?'),
                h('select', { value: x.mob, style: 'flex:1;min-width:150px', onchange: ev => { x.mob = ev.target.value; x.variante = ''; redraw(); } },
                    e ? null : h('option', { value: x.mob }, tr`(fehlt: ${x.mob})`),
                    mobOpts.map(([id, l]) => h('option', { value: id }, l))),
                e && e.varianten.length ? h('select', { value: x.variante || '', style: 'width:auto', onchange: ev => { x.variante = ev.target.value; ch(); } },
                    h('option', { value: '' }, tr('normal')), e.varianten.map(v => h('option', { value: v.id }, v.name || v.id))) : null,
                h('span', { class: 'hint' }, '×'),
                numInput(x, 'anzahl', { min: 1, step: 1, width: 70, ch }),
                h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { w.mobs.splice(i, 1); redraw(); } }, '🗑'));
        }),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:10px' },
            mobOpts.length ? h('button', { class: 'btn btn-small', onclick: () => { w.mobs.push({ mob: state.currentMob || mobOpts[0][0], variante: '', anzahl: 1 }); redraw(); } }, tr('+ Mob'))
                : h('span', { class: 'hint' }, tr('Lege zuerst im Bereich Mobs eine Vorlage an.')),
            h('button', { class: 'btn btn-small btn-ghost', onclick: () => showView('mob') }, tr('Mobs bearbeiten →'))),
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Verzögerung'), numInput(w, 'verzoegerung', { min: 0, step: 0.5, width: 80, ch }), tr('Sekunden nach dem Start der Welle')),
            field(tr('Abstand zwischen den Mobs'), numInput(w, 'abstand', { min: 0, step: 0.5, width: 80, ch }), tr('Sekunden (0 = alle auf einmal)')),
            !last && !takt ? field(tr('Nächste Welle'), h('div', { class: 'row' },
                selectInput(w.naechste, 'art', NEXT_WAVE, { ch, after: redraw, style: 'width:auto' }),
                w.naechste.art !== 'alle_tot' ? numInput(w.naechste, 'wert', { min: 0, step: 1, width: 70, ch }) : null,
                w.naechste.art === 'zeit' ? h('span', { class: 'hint' }, tr('Sek. nach Wellenstart')) : w.naechste.art === 'rest' ? h('span', { class: 'hint' }, tr('Mobs übrig')) : null)) : null),
        // Ansage
        h('div', { class: 'field' }, checkInput(an, 'an', tr('Ansage beim Start (Titel, Ton)'), { ch, after: redraw })),
        an.an ? h('div', { class: 'ansage' },
            field(tr('Titel'), bilingual(an.titel, { de: tr('z. B. Die Burgwache erwacht!'), en: 'The castle guard awakens!' })),
            field(tr('Untertitel (optional)'), bilingual(an.untertitel)),
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Farbe'), selectInput(an, 'farbe', COLORS.filter(c => c[0]).map(c => [c[0], c[1]]), { ch, style: 'width:auto' })),
                field(tr('Ton'), h('div', null, h('input', { type: 'text', list: 'dl-sounds', value: an.ton, placeholder: 'entity.wither.spawn', spellcheck: 'false',
                    oninput: ev => { an.ton = ev.target.value.trim(); ch(); } }),
                    h('datalist', { id: 'dl-sounds' }, SOUNDS.map(s => h('option', { value: s })))), tr('leer = kein Ton')),
                field(tr('An wen'), seg(an, 'ziel', [['gebiet', tr('Spieler im Bereich')], ['alle', tr('Alle Spieler')]], { ch })))) : null);
}

function belohnungEditor(g, redraw) {
    const b = g.belohnung;
    const ch = asmChanged;
    const kats = state.welt.kategorien || [];
    const lt = b.lootTable;
    return h('div', null,
        field(null, selectInput(b, 'art', REWARDS, { ch, after: redraw, style: 'max-width:340px' })),
        b.art === 'kategorie' ? (kats.length
            ? field(tr('Kategorie'), selectInput(b, 'kategorie', [['', tr('– wählen –')], ...kats.map(k => [k.id, k.name])], { ch }))
            : h('div', { class: 'hint' }, tr('Lege zuerst unter „Loot-Stellen“ eine Kategorie an.'))) : null,
        b.art && b.art !== 'kategorie' ? h('div', null,
            field(tr('Loot-Table'), h('div', { class: 'row', style: 'flex-wrap:wrap' },
                h('select', { value: lt.mode === 'library' ? lt.value : '#custom', style: 'max-width:320px', onchange: ev => {
                    if (ev.target.value === '#custom') { lt.mode = 'custom'; } else { lt.mode = 'library'; lt.value = ev.target.value; }
                    ch(); redraw();
                } },
                    h('option', { value: '' }, tr('– Loot-Table wählen –')),
                    state.tables.map(t => h('option', { value: t.id }, tableId(t))),
                    h('option', { value: '#custom' }, tr('Eigene ID …'))),
                lt.mode === 'custom' ? textInput(lt, 'value', { ch, placeholder: 'minecraft:chests/simple_dungeon', style: 'width:260px' }) : null)),
            field(b.art === 'items' ? tr('Wo fallen die Items?') : tr('Position der Truhe'), xyzInput(b.pos)),
            b.art === 'truhe_setzen' ? field(tr('Ausrichtung'), selectInput(b, 'facing', FACINGS, { ch, style: 'width:auto' })) : null,
            h('div', { class: 'hint explain-inline' }, {
                truhe_entsperren: tr('Die Truhe muss in der Welt stehen. Während der Runde ist sie verschlossen; nach der letzten Welle wird sie geöffnet und befüllt.'),
                truhe_setzen: tr('Nach der letzten Welle erscheint hier eine Truhe mit dieser Beute. Beim Rundenende wird sie wieder entfernt.'),
                items: tr('Nach der letzten Welle fällt die Beute an dieser Stelle auf den Boden.')
            }[b.art])) : null);
}

ASSEMBLY_SECTIONS.push({ key: 'gebiete', order: 2, render: renderGebieteSection });
