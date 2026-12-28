'use strict';

/* =====================================================================
 * Bereich Ereignisse: Spawn-Gebiete, Wellen, Raids (Oberfläche)
 *
 * Links: Liste der Gebiete, neu oder aus einer Vorlage · Mitte: Editor mit Zeitleiste der Wellen ·
 * Rechts: Prüfung und Funktionen des Gebiets. Vorlagen und Wellen-Generator: ereignisse/werkzeuge.js.
 * Datenmodell und Datapack-Funktionen stehen in datapack/gebiete.js; die Fläche zeichnet man auch auf der Karte.
 * ===================================================================== */
const evUI = { cur: '', fokus: -1 };
try { Object.assign(evUI, JSON.parse(localStorage.getItem('tools.ereignisse') || '{}')); } catch { /* egal */ }
const saveEvUI = () => { try { localStorage.setItem('tools.ereignisse', JSON.stringify({ cur: evUI.cur })); } catch { /* egal */ } };
const curGebiet = () => gebietById(evUI.cur) || state.welt.gebiete[0] || null;
const evChanged = debounce(() => { saveState(); renderEventsList(); renderEventsOutput(); }, 150);
const evRedraw = () => { saveState(); renderEvents(); };
const SOUNDS = ['entity.wither.spawn', 'entity.ender_dragon.growl', 'event.raid.horn', 'block.bell.use', 'entity.elder_guardian.curse',
    'entity.warden.emerge', 'block.note_block.pling', 'entity.experience_orb.pickup', 'entity.player.levelup', 'ui.toast.challenge_complete'];

// Zwei Eingabefelder für Deutsch und Englisch
function bilingual(obj, opts = {}) {
    const ch = opts.ch || asmChanged;
    return h('div', { class: 'bilingual' },
        h('label', null, h('span', { class: 'lang-tag' }, 'DE'), textInput(obj, 'de', { ch, placeholder: opts.de || '' })),
        h('label', null, h('span', { class: 'lang-tag' }, 'EN'), textInput(obj, 'en', { ch, placeholder: opts.en || tr('leer = wie Deutsch') })));
}

function xyzInput(p, ch = evChanged) {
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

// Raum für ein Spawn-Gebiet „Raum“ wählen
function raumWahl(g, ch, redraw) {
    const raeume = state.welt.raeume || [];
    if (!raeume.length) return h('div', { class: 'hint explain-inline' }, tr('Noch keine Räume. Räume erkennst oder zeichnest du auf der Karte mit dem Werkzeug „Raum“.'));
    const r = raumById(g.raum);
    return h('div', null,
        field(tr('Raum'), selectInput(g, 'raum', [['', tr('– Raum wählen –')], ...raeume.map(x => [x.id, x.name || x.id])], { ch, after: redraw, style: 'max-width:340px' })),
        h('div', { class: 'hint explain-inline' }, r
            ? (r.plaetze.length ? tr`Mobs erscheinen auf einem der ${r.plaetze.length} Spawnplätze im Raum – nicht zu nah an Spielern.`
                : tr('Der Raum hat noch keine Spawnplätze – bis dahin erscheinen die Mobs auf der Oberfläche darüber.'))
            : tr('Wähle den Raum, in dem die Mobs erscheinen.')));
}

// Gebiet zum Bearbeiten öffnen (z. B. von der Karte aus)
function openGebietEditor(id) {
    evUI.cur = id;
    saveEvUI();
    showView('events');
}

// Regeln, die die Wellen dieses Gebiets starten
const gebietRegeln = g => (state.regeln || []).filter(r => r.dann.some(d => d.art === 'wellen' && d.gebiet === g.id));

function gebietSummary(g) {
    const mobs = g.wellen.reduce((s, w) => s + wellenMobCount(w), 0);
    const regeln = gebietRegeln(g);
    const wann = g.ausloeser.art === 'takt' ? tr('endlos im Takt') : regeln.length ? wennText(regeln[0]) + (regeln.length > 1 ? tr` (+${regeln.length - 1})` : '') : tr('nur per Knopf');
    return `${g.wellen.length} ${g.wellen.length === 1 ? tr('Welle') : tr('Wellen')} · ${mobs} Mobs · ${wann}`;
}

// ID eines Gebiets ändern: Verweise in Regeln mitnehmen
function gebietUmbenennen(old, neu) {
    for (const r of state.regeln || []) {
        if (r.ort.art === 'gebiet' && r.ort.gebiet === old) r.ort.gebiet = neu;
        for (const d of r.dann) if (d.art === 'wellen' && d.gebiet === old) d.gebiet = neu;
        const m = String(r.wenn.ereignis || '').match(/^(.+)_(w\d+|fertig)$/);
        if (r.wenn.art === 'ereignis' && m && m[1] === old) r.wenn.ereignis = `${neu}_${m[2]}`;
    }
}
// Regeln, die von einem Gebiet abhängen (für die Rückfrage beim Löschen)
const gebietBenutzer = g => (state.regeln || []).filter(r => (r.ort.art === 'gebiet' && r.ort.gebiet === g.id) || r.dann.some(d => d.art === 'wellen' && d.gebiet === g.id)
    || (r.wenn.art === 'ereignis' && String(r.wenn.ereignis).startsWith(g.id + '_')));

// Wann geht es los? Modus und die Regeln, die das Gebiet starten
function gebietWann(g, redraw) {
    const a = g.ausloeser;
    const regeln = gebietRegeln(g);
    const neu = (wenn, label) => h('button', { class: 'btn btn-small', onclick: () => { regelFuerGebiet(g, wenn); redraw(); toast(tr`Regel „${label}“ angelegt`); } }, label);
    return [
        seg(a, 'art', GEBIET_MODI, { ch: evChanged, after: redraw }),
        a.art === 'takt' ? field(tr('Alle … Sekunden, solange ein Spieler im Bereich ist'), numInput(a, 'takt', { min: 1, step: 1, width: 90, ch: evChanged }),
            tr('Jeder Takt spawnt die nächste Welle (nach der letzten wieder Welle 1). Die Mobs davor müssen nicht tot sein.')) : [
            h('div', { class: 'hint explain-inline', style: 'margin:8px 0' }, tr('Was die Wellen startet, sagen Regeln (Runde → Regeln oder auf der Karte) oder ein Tag. Im Server-Panel gibt es außerdem den Knopf „Welle auslösen“.')),
            regeln.length ? h('ul', { class: 'regel-mini' }, regeln.map(r => h('li', null, h('b', null, regelName(r)), ' – ', wennText(r),
                h('button', { class: 'link-btn', style: 'margin-left:6px', onclick: () => openRegel(r.id) }, tr('bearbeiten'))))) : h('div', { class: 'hint', style: 'color:var(--gold)' }, tr('Noch keine Regel – das Gebiet startet nur per Knopf.')),
            h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:8px 0 14px' },
                h('span', { class: 'hint' }, tr('Neue Regel:')),
                neu('betritt', tr('Wer den Bereich betritt, startet sie')),
                neu('glocke', tr('Glocke im Bereich läuten')),
                neu('zeit', tr('Nach 5 Minuten')))
        ]
    ];
}

function gebietBody(g, redraw) {
    const a = g.ausloeser;
    const ch = evChanged;
    const tb = triggerBox(g);
    return [
        // Name, ID, Farbe, Dimension
        h('div', { class: 'grid-3' },
            field(tr('Name'), textInput(g, 'name', { ch: () => { ch(); }, placeholder: tr('z. B. Burg') })),
            field(tr('ID (Funktionen)'), h('input', { type: 'text', value: g.id, spellcheck: 'false',
                onchange: ev => {
                    const old = g.id;
                    g.id = uniqueId(state.welt.gebiete, ev.target.value || g.name, g);
                    gebietUmbenennen(old, g.id);
                    evUI.cur = g.id; saveEvUI();
                    redraw();
                } }), tr`/function ${dpNamespace()}:gebiete/${g.id}/ausloesen`),
            field(tr('Dimension'), selectInput(g, 'dimension', DIMENSIONS, { ch, after: redraw }))),
        field(tr('Farbe (Karte)'), h('input', { type: 'color', value: g.farbe, class: 'color-input', oninput: ev => { g.farbe = ev.target.value; ch(); } })),

        // Wo
        h('div', { class: 'section-label' }, tr('Wo erscheinen die Mobs?'), infoBtn(HELP_DP.wo, tr('Wo')),
            h('button', { class: 'btn btn-small', style: 'margin-left:auto;text-transform:none;letter-spacing:0', onclick: () => showGebietOnMap(g) }, tr('🗺 Auf der Karte zeigen'))),
        seg(g, 'art', [['punkte', tr('Feste Spawnpunkte')], ['rechteck', tr('Fläche: Rechteck')], ['kreis', tr('Fläche: Kreis')], ['raum', tr('Raum')]], { ch, after: redraw }),
        h('div', { style: 'margin:10px 0 14px' },
            g.art === 'punkte' ? pointsEditor(g, redraw) : null,
            g.art === 'rechteck' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Ecke 1 (X, Z)'), h('div', { class: 'range-input' }, numInput(g.rechteck, 'x1', { step: 1, width: 90, ch }), numInput(g.rechteck, 'z1', { step: 1, width: 90, ch }))),
                field(tr('Ecke 2 (X, Z)'), h('div', { class: 'range-input' }, numInput(g.rechteck, 'x2', { step: 1, width: 90, ch }), numInput(g.rechteck, 'z2', { step: 1, width: 90, ch })))) : null,
            g.art === 'kreis' ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Mitte (X, Z)'), h('div', { class: 'range-input' }, numInput(g.kreis, 'x', { step: 1, width: 90, ch }), numInput(g.kreis, 'z', { step: 1, width: 90, ch }))),
                field(tr('Radius'), numInput(g.kreis, 'r', { min: 1, step: 1, width: 80, ch }), tr('Blöcke'))) : null,
            g.art === 'raum' ? raumWahl(g, ch, redraw) : null,
            g.art === 'rechteck' || g.art === 'kreis' ? h('div', { class: 'hint explain-inline' }, tr('Mobs erscheinen an einer zufälligen Stelle auf der Oberfläche – nicht im Wasser und nicht zu nah an Spielern.')) : null),

        // Auslöse-Bereich
        h('div', { class: 'section-label' }, tr('Auslöse-Bereich'), infoBtn(HELP_DP.bereich, tr('Auslöse-Bereich'))),
        g.art === 'raum' ? h('div', { class: 'hint', style: 'margin-bottom:8px' }, tr('Der Auslöse-Bereich ist der Raum selbst: Wer drin ist, zählt.')) : h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
            field(tr('Rand um das Gebiet'), numInput(a, 'rand', { min: 0, step: 1, width: 80, ch }), tr('Blöcke (Vorgabe 8)')),
            field(tr('Höhe von … bis (optional)'), h('div', { class: 'range-input' }, numInput(a, 'yVon', { step: 1, width: 100, ch, placeholder: tr('ganz unten') }), h('span', null, tr('bis')), numInput(a, 'yBis', { step: 1, width: 100, ch, placeholder: tr('ganz oben') })),
                tr('Damit z. B. ein Dungeon unter der Erde nicht durch Spieler darüber ausgelöst wird'))),
        tb ? h('div', { class: 'hint', style: 'margin:-4px 0 12px' }, tr`Bereich: X ${tb.x1} … ${tb.x2}, Y ${tb.y1} … ${tb.y2}, Z ${tb.z1} … ${tb.z2}`) : null,

        // Wann
        h('div', { class: 'section-label' }, tr('Wann geht es los?'), infoBtn(HELP_DP.wann, tr('Wann geht es los?'))),
        gebietWann(g, redraw),

        // Wellen
        h('div', { class: 'section-label' }, tr('Wellen'), infoBtn(HELP_DP.wellen, tr('Wellen'))),
        g.wellen.length ? wellenZeitleiste(g, redraw) : null,
        g.wellen.map((w, k) => welleCard(g, w, k, redraw)),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
            h('button', { class: 'btn btn-small', onclick: () => { g.wellen.push(g.wellen.length ? clone(g.wellen[g.wellen.length - 1]) : newWelle()); evUI.fokus = g.wellen.length - 1; redraw(); } }, tr('+ Welle')),
            h('button', { class: 'btn btn-small btn-accent', title: tr('Aus Welle 1 mehrere, immer stärkere Wellen erzeugen'), onclick: () => openWaveGenerator(g) }, tr('⚡ Wellen erzeugen …')),
            infoBtn(HELP_DP.generator, tr('Wellen erzeugen'))),

        // Raid-Anzeige
        h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Raid-Anzeige'), infoBtn(HELP_DP.anzeige, tr('Raid-Anzeige'))),
        checkInput(g.anzeige, 'an', tr('Bossbar mit Welle und verbleibenden Mobs (für Spieler im Bereich)'), { ch, after: redraw }),
        g.anzeige.an ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:8px' },
            field(tr('Titel'), bilingual(g.anzeige.titel, { ch, de: g.name || tr('Name des Gebiets'), en: tr('leer = wie Deutsch') })),
            field(tr('Farbe'), selectInput(g.anzeige, 'farbe', BOSSBAR_COLORS, { ch, style: 'width:auto' })),
            field(tr('Aussehen'), selectInput(g.anzeige, 'stil', BOSSBAR_STYLES, { ch, style: 'width:auto' }))) : null,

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
    const ch = evChanged;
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
    const ch = evChanged;
    const last = k === g.wellen.length - 1;
    const takt = g.ausloeser.art === 'takt';
    const mobOpts = state.mobs.map(e => [e.id, mobEntryLabel(e)]);
    const an = w.ansage;
    return h('div', { class: 'welle-card' + (evUI.fokus === k ? ' fokus' : ''), id: `welle-${k}` },
        h('div', { class: 'welle-head' },
            h('b', null, tr`Welle ${k + 1}`),
            h('span', { class: 'hint' }, tr`${wellenMobCount(w)} Mobs`),
            h('span', { class: 'spacer' }),
            spawnDauer(w) ? h('span', { class: 'hint' }, tr`spawnt über ${fmtSec(spawnDauer(w))}`) : null,
            k > 0 ? h('button', { class: 'icon-btn', title: tr('Nach oben'), onclick: () => { g.wellen.splice(k - 1, 0, g.wellen.splice(k, 1)[0]); redraw(); } }, '↑') : null,
            h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: () => { g.wellen.splice(k + 1, 0, clone(w)); redraw(); } }, '⧉'),
            h('button', { class: 'icon-btn', title: tr('Welle entfernen'), onclick: () => { g.wellen.splice(k, 1); redraw(); } }, '🗑')),
        // Mobs × Anzahl – eigene Vorlagen und normale Minecraft-Mobs
        w.mobs.map((x, i) => mobRow(w, x, i, redraw)),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:10px' },
            mobOpts.length ? h('button', { class: 'btn btn-small', onclick: () => { w.mobs.push({ mob: state.currentMob || mobOpts[0][0], vanilla: '', variante: '', anzahl: 1 }); redraw(); } }, tr('+ Eigener Mob')) : null,
            h('button', { class: 'btn btn-small', onclick: () => { w.mobs.push({ mob: '', vanilla: 'zombie', variante: '', anzahl: 1 }); redraw(); } }, tr('+ Normaler Mob')),
            h('button', { class: 'btn btn-small btn-ghost', onclick: () => showView('mob') }, tr('Eigene Mobs bearbeiten →'))),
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
    const ch = evChanged;
    const kats = lootQuellen();
    const lt = b.lootTable;
    return h('div', null,
        field(null, selectInput(b, 'art', REWARDS, { ch, after: redraw, style: 'max-width:340px' })),
        b.art === 'kategorie' ? (kats.length
            ? field(tr('Tag||Etikett'), selectInput(b, 'kategorie', [['', tr('– wählen –')], ...kats.map(k => [k.id, k.name])], { ch }))
            : h('div', { class: 'hint' }, tr('Lege zuerst einen Tag an, der Loot verteilt.'))) : null,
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

/* ---------- Mob-Zeile: eigene Vorlage oder normaler Mob ---------- */
const vanillaMobOptions = () => MD.mobs.filter(m => mobAvailable(m)).sort((a, b) => ({ hostile: 0, boss: 1, neutral: 2 }[a.cat] ?? 3) - ({ hostile: 0, boss: 1, neutral: 2 }[b.cat] ?? 3) || mobName(a).localeCompare(mobName(b)))
    .map(m => [m.id, mobName(m)]);
function mobRow(w, x, i, redraw) {
    const ch = evChanged;
    const del = h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { w.mobs.splice(i, 1); redraw(); } }, '🗑');
    const count = [h('span', { class: 'hint' }, '×'), numInput(x, 'anzahl', { min: 1, step: 1, width: 70, ch: () => { ch(); refreshTimeline(); } })];
    if (x.vanilla) {
        const md = MOB_BY_ID.get(x.vanilla);
        return h('div', { class: 'list-row' },
            md ? icon(mobIconId(md)) : specialIcon('?'),
            h('select', { value: x.vanilla, style: 'flex:1;min-width:150px', onchange: ev => { x.vanilla = ev.target.value; redraw(); } },
                vanillaMobOptions().map(([id, l]) => h('option', { value: id }, l))),
            h('span', { class: 'badge', title: tr('Normaler Minecraft-Mob ohne eigene Einstellungen') }, tr('normal')),
            count, del);
    }
    const e = mobEntryById(x.mob);
    return h('div', { class: 'list-row' },
        e ? icon(mobIconId(MOB_BY_ID.get(e.mob.id) || MD.mobs[0])) : specialIcon('?'),
        h('select', { value: x.mob, style: 'flex:1;min-width:150px', onchange: ev => { x.mob = ev.target.value; x.variante = ''; redraw(); } },
            e ? null : h('option', { value: x.mob }, tr`(fehlt: ${x.mob})`),
            state.mobs.map(m => h('option', { value: m.id }, mobEntryLabel(m)))),
        e && e.varianten.length ? h('select', { value: x.variante || '', style: 'width:auto', onchange: ev => { x.variante = ev.target.value; ch(); } },
            h('option', { value: '' }, tr('normal')), e.varianten.map(v => h('option', { value: v.id }, v.name || v.id))) : h('span', { class: 'badge accent' }, tr('eigener')),
        count, del);
}

/* ---------- Zeitleiste der Wellen ----------
 * Jede Welle ist ein Balken: links die Verzögerung (dünne Linie), dann die Zeit, in der ihre Mobs erscheinen
 * (Anzahl × Abstand). Zwischen den Wellen steht, wann die nächste kommt. „Nach Zeit“ ist echte Zeit; „wenn alle
 * besiegt“ hängt vom Kampf ab und erscheint als Lücke ⏸. Balken ziehen verschiebt die Welle (bei „nach Zeit“ ändert
 * sich die Zeit, sonst die Verzögerung), am rechten Rand ziehen ändert den Abstand zwischen den Mobs. */
const spawnDauer = w => Math.max(0, wellenMobCount(w) - 1) * num(w.abstand, 0);
const fmtSec = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} min` : `${Math.round(s * 10) / 10} s`);
const TL_PAUSE = 8;   // so breit (in Sekunden) wird eine Lücke „wartet auf Kampf“ gezeichnet

function timelineLayout(g) {
    const takt = g.ausloeser.art === 'takt';
    let t = 0;
    return g.wellen.map((w, k) => {
        const delay = num(w.verzoegerung, 0), spawn = spawnDauer(w);
        const item = { k, w, start: t, delay, spawn, gap: null };
        if (k < g.wellen.length - 1) {
            const nx = w.naechste;
            if (takt) { item.gap = { art: 'takt', sec: Math.max(1, num(g.ausloeser.takt, 60)) }; t += item.gap.sec; }
            else if (nx.art === 'zeit') { item.gap = { art: 'zeit', sec: num(nx.wert, 0) }; t += item.gap.sec; }
            else { item.gap = { art: nx.art, sec: null }; t += delay + spawn + TL_PAUSE; }
        }
        return item;
    });
}

let tlHost = null;
function refreshTimeline() {
    const g = curGebiet();
    if (tlHost && tlHost.isConnected && g) tlHost.replaceWith(wellenZeitleiste(g, evRedraw));
}

function wellenZeitleiste(g, redraw) {
    const items = timelineLayout(g);
    const end = Math.max(10, ...items.map(it => it.start + it.delay + it.spawn)) + 4;
    const width = 760;
    const pxs = Math.max(3, Math.min(40, width / end));
    // Bahnen, damit sich überlappende Wellen nicht verdecken
    const lanes = [];
    items.forEach(it => {
        const a = it.start + it.delay, b = a + Math.max(it.spawn, 28 / pxs);
        let l = lanes.findIndex(e => e <= a);
        if (l < 0) { l = lanes.length; lanes.push(0); }
        lanes[l] = b + 2 / pxs;
        it.lane = l;
    });
    const H = 30, top = 22;
    const host = h('div', { class: 'timeline', style: `height:${top + lanes.length * (H + 8) + 26}px` });
    tlHost = h('div', { class: 'timeline-wrap' }, host,
        h('div', { class: 'hint' }, tr('Balken ziehen: Welle verschieben · rechten Rand ziehen: Abstand zwischen den Mobs · Klick auf ⏸/⏱: wann die nächste Welle kommt')));
    // Zeitachse
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * pxs >= 60) || 900;
    for (let s = 0; s <= end; s += step) host.append(h('div', { class: 'tl-tick', style: `left:${s * pxs}px` }, h('span', null, fmtSec(s))));
    const takt = g.ausloeser.art === 'takt';
    items.forEach(it => {
        const { k, w } = it;
        const n = wellenMobCount(w);
        const left = (it.start + it.delay) * pxs, wpx = Math.max(28, it.spawn * pxs);
        const y = top + it.lane * (H + 8);
        if (it.delay > 0) host.append(h('div', { class: 'tl-delay', style: `left:${it.start * pxs}px;width:${it.delay * pxs}px;top:${y + H / 2}px` }));
        const first = w.mobs.find(x => x.vanilla || mobEntryById(x.mob));
        const ic = first ? (first.vanilla ? MOB_BY_ID.get(first.vanilla) : MOB_BY_ID.get(mobEntryById(first.mob).mob.id)) : null;
        const bar = h('div', { class: 'tl-bar' + (evUI.fokus === k ? ' on' : ''), style: `left:${left}px;width:${wpx}px;top:${y}px;height:${H}px;--c:${g.farbe}`,
            title: tr`Welle ${k + 1}: ${n} Mobs · Verzögerung ${fmtSec(it.delay)} · erscheinen über ${fmtSec(it.spawn)}` },
            ic ? icon(mobIconId(ic)) : null, h('b', null, `${k + 1}`), h('span', null, `· ${n}`),
            n > 1 ? h('div', { class: 'tl-grip', title: tr('Ziehen: Abstand zwischen den Mobs') }) : null);
        host.append(bar);
        // Ziehen: verschieben bzw. Abstand ändern
        bar.addEventListener('pointerdown', ev => {
            const grip = ev.target.classList.contains('tl-grip');
            const x0 = ev.clientX;
            let moved = false;
            try { bar.setPointerCapture(ev.pointerId); } catch { /* egal */ }
            const move = e => {
                const dx = e.clientX - x0;
                if (Math.abs(dx) > 3) moved = true;
                if (grip) bar.style.width = Math.max(28, wpx + dx) + 'px';
                else bar.style.left = Math.max(0, left + dx) + 'px';
            };
            const up = e => {
                bar.removeEventListener('pointermove', move);
                bar.removeEventListener('pointerup', up);
                if (!moved) { evUI.fokus = k; redraw(); requestAnimationFrame(() => $('#welle-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'center' })); return; }
                const ds = (e.clientX - x0) / pxs;
                if (grip) w.abstand = Math.max(0, Math.round(((wpx + (e.clientX - x0)) / pxs) / Math.max(1, n - 1) * 2) / 2);
                else {
                    const prev = k > 0 ? g.wellen[k - 1] : null;
                    if (prev && !takt && prev.naechste.art === 'zeit') prev.naechste.wert = Math.max(0, Math.round(num(prev.naechste.wert, 0) + ds));
                    else w.verzoegerung = Math.max(0, Math.round((it.delay + ds) * 2) / 2);
                }
                redraw();
            };
            bar.addEventListener('pointermove', move);
            bar.addEventListener('pointerup', up);
        });
        // Übergang zur nächsten Welle
        if (it.gap && !takt) {
            const nx = w.naechste;
            const next = items[k + 1];
            const label = { alle_tot: tr('⏸ alle besiegt'), rest: tr`⏸ ≤ ${num(nx.wert, 0)} übrig`, zeit: tr`⏱ nach ${fmtSec(num(nx.wert, 0))}` }[nx.art];
            host.append(h('button', { type: 'button', class: 'tl-gap ' + nx.art, style: `left:${next.start * pxs}px;top:2px`,
                title: tr('Klick: wann die nächste Welle kommt (alle besiegt → nur noch X übrig → nach Zeit)'),
                onclick: () => {
                    nx.art = { alle_tot: 'rest', rest: 'zeit', zeit: 'alle_tot' }[nx.art];
                    if (nx.art === 'zeit' && !num(nx.wert, 0)) nx.wert = Math.max(10, Math.ceil(it.delay + it.spawn + 10));
                    redraw();
                } }, label));
            if (nx.art !== 'zeit') host.append(h('div', { class: 'tl-pause', style: `left:${(it.start + it.delay + it.spawn) * pxs}px;width:${TL_PAUSE * pxs}px;top:${top - 6}px;height:${lanes.length * (H + 8)}px` }));
        }
    });
    if (takt) host.append(h('div', { class: 'tl-note' }, tr`Takt: alle ${fmtSec(num(g.ausloeser.takt, 60))} die nächste Welle, solange Spieler im Bereich sind – nach der letzten wieder Welle 1.`));
    return tlHost;
}

// Gebiet auf der Karte zeigen (Dimension wechseln, hineinzoomen, auswählen)
function showGebietOnMap(g) {
    mapUI.dim = g.dimension;
    mapUI.sel = new Set(['g' + SEP + g.id]);
    const b = triggerBox(g) || spawnBox(g);
    mapUI.vb = b ? { x: b.x1 - 24, z: b.z1 - 24, w: b.x2 - b.x1 + 48, h: b.z2 - b.z1 + 48 } : null;
    if (!b) { mapUI.tool = g.art === 'punkte' ? 'punkt' : g.art; mapUI.punktAls = 'spawn'; mapUI.punktZiel = g.id; mapUI.als = 'gebiet'; }
    showView('map');
    if (!b) toast(g.art === 'punkte' ? tr('Setz die Spawnpunkte mit dem Punkt-Werkzeug.') : tr('Zeichne die Fläche auf der Karte – sie wird ein neues Gebiet. Oder trag die Ecken im Editor ein.'));
}

/* ---------- Bereich ---------- */
function renderEvents() {
    renderEventsList();
    renderEventsEditor();
    renderEventsOutput();
}

function newGebietNamed(name) {
    const list = state.welt.gebiete;
    const g = newGebiet(name || tr`Gebiet ${list.length + 1}`);
    g.id = uniqueId(list, g.name);
    g.farbe = AREA_COLORS[list.length % AREA_COLORS.length];
    return g;
}

function renderEventsList() {
    const el = $('#events-list');
    if (!el) return;
    const list = state.welt.gebiete;
    const cur = curGebiet();
    el.replaceChildren(
        h('div', { class: 'library' },
            h('div', { class: 'library-head' }, h('span', null, tr('Meine Ereignisse')), h('span', { class: 'badge' }, list.length), infoBtn(HELP_DP.gebiete, tr('Spawn-Gebiete'))),
            list.length ? h('div', { class: 'library-list' }, list.map((g, i) => h('div', { class: 'lib-item' + (g === cur ? ' on' : ''), onclick: () => { evUI.cur = g.id; evUI.fokus = -1; saveEvUI(); renderEvents(); } },
                h('span', { class: 'color-dot', style: `background:${g.farbe};margin:0 6px` }),
                h('div', { class: 'lib-text' }, h('div', { class: 'lib-name' }, g.name || g.id), h('div', { class: 'lib-sub' }, gebietSummary(g))),
                h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: ev => {
                    ev.stopPropagation();
                    const c = clone(g);
                    c.name = g.name + tr(' (Kopie)');
                    c.id = uniqueId(list, c.name);
                    list.splice(i + 1, 0, c);
                    evUI.cur = c.id; saveEvUI();
                    evRedraw();
                } }, '⧉'),
                h('button', { class: 'icon-btn', title: tr('Löschen'), onclick: ev => {
                    ev.stopPropagation();
                    const deps = gebietBenutzer(g).map(regelName);
                    const msg = deps.length ? tr`Gebiet „${g.name}“ löschen?\n\nDiese Regeln benutzen es und zeigen danach ins Leere:\n${deps.map(n => '• ' + n).join('\n')}` : tr`Gebiet „${g.name}“ löschen?`;
                    if (!confirm(msg)) return;
                    list.splice(i, 1);
                    evRedraw();
                } }, '🗑')))) : h('div', { class: 'empty-note' }, tr('Noch keine Ereignisse. Leg eins an – leer oder aus einer Vorlage.'))),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:10px 0 16px' },
            h('button', { class: 'btn btn-small btn-accent', onclick: openEventPresets }, tr('✨ Aus Vorlage …')),
            h('button', { class: 'btn btn-small', onclick: () => {
                const g = newGebietNamed();
                list.push(g);
                evUI.cur = g.id; saveEvUI();
                evRedraw();
            } }, tr('+ Leeres Gebiet'))),
        h('h2', null, tr('Für alle Gebiete')),
        field(tr('Höchstens Event-Mobs gleichzeitig (ganze Runde)'), numInput(state.welt, 'maxMobs', { min: 1, step: 1, width: 90, ch: evChanged }),
            tr('Vorgabe 60 – schützt den Server vor zu vielen Mobs'), HELP_DP.maxMobs));
}

function renderEventsEditor() {
    const el = $('#events-editor');
    if (!el) return;
    if (!datapackSupported()) {
        el.replaceChildren(explain(tr`Der Datapack-Teil (Tags, Runde und Bausteine) funktioniert ab Minecraft ${DP_MIN_VERSION}. Wähle in den Einstellungen (Menü oben links) eine neuere Version – Loot-Tables und Mobs gehen weiterhin für jede Version.`));
        return;
    }
    const g = curGebiet();
    if (!g) {
        el.replaceChildren(explain(tr('Ein Ereignis ist ein Ort, an dem Mobs erscheinen: eine Burg, die sich verteidigt, ein Dorf, das überfallen wird, ein Hinterhalt in der Mine. Du legst fest, wo, wann, welche Mobs in welchen Wellen kommen und was es als Belohnung gibt. Eigene Mobs aus dem Bereich Mobs und normale Minecraft-Mobs lassen sich mischen.')),
            h('div', { class: 'row', style: 'gap:8px' }, h('button', { class: 'btn btn-accent', onclick: openEventPresets }, tr('✨ Mit einer Vorlage anfangen'))));
        return;
    }
    evUI.cur = g.id;
    el.replaceChildren(
        h('div', { class: 'scene block-scene', style: `border-left:6px solid ${g.farbe}` },
            h('div', { class: 'scene-icon' }, icon('spawner', { eager: true, cls: 'big' })),
            h('div', { style: 'flex:1;min-width:0' }, h('h2', null, g.name || g.id), h('p', null, gebietSummary(g)))),
        h('div', { class: 'panel block-form' }, gebietBody(g, evRedraw)));
}

function renderEventsOutput() {
    const el = $('#events-output');
    if (!el) return;
    const g = curGebiet();
    if (!g) { el.replaceChildren(h('h2', null, tr('Prüfung')), h('div', { class: 'hint' }, tr('Noch kein Gebiet.'))); return; }
    const problems = [];
    checkGebiet(g, problems);
    const ns = dpNamespace();
    const total = g.wellen.reduce((s, w) => s + wellenMobCount(w), 0);
    const items = timelineLayout(g);
    const known = items.every(it => !it.gap || it.gap.sec != null);
    const last = items[items.length - 1];
    const dur = last ? last.start + last.delay + last.spawn : 0;
    el.replaceChildren(
        h('h2', null, tr('Prüfung')),
        h('ul', { class: 'warnings' }, (problems.length ? problems : [['ok', tr('Alles in Ordnung.')]]).map(([c, t]) => h('li', { class: c }, t.replace(/^[^:]+: /, '')))),
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Kurz zusammengefasst')),
        h('ul', { class: 'hint', style: 'padding-left:18px;margin:0' },
            h('li', null, tr`${g.wellen.length} Wellen, zusammen ${total} Mobs`),
            h('li', null, known ? tr`Alle Mobs sind nach etwa ${fmtSec(dur)} erschienen` : tr`Ohne Kampfzeit etwa ${fmtSec(dur)} – dazu kommt, wie lange die Spieler kämpfen`),
            h('li', null, tr`Höchstens ${num(g.grenzen.max, 8)} Mobs gleichzeitig`),
            g.anzeige.an ? h('li', null, tr('Bossbar zeigt Welle und verbleibende Mobs')) : null),
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Funktionen')),
        h('div', { class: 'cmd-list' }, [[tr('Auslösen (nächste Welle)'), `/function ${ns}:gebiete/${g.id}/ausloesen`], [tr('Zurücksetzen'), `/function ${ns}:gebiete/${g.id}/zuruecksetzen`]]
            .map(([l, c]) => h('div', null, h('div', { class: 'hint', style: 'margin-bottom:3px' }, l),
                h('div', { class: 'cmd' }, h('code', null, c), h('button', { class: 'icon-btn', title: tr('Kopieren'), onclick: () => copyText(c) }, '⧉'))))),
        h('div', { class: 'hint', style: 'margin-top:8px' }, tr('Die Wellen starten Regeln („Dann: Wellen starten“). Im Server-Panel erscheint außerdem „Welle auslösen“ als Knopf.')));
}

function initEvents() {
    viewRenderers.events = renderEvents;
}

