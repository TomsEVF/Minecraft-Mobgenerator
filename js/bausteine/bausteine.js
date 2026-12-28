'use strict';

/* =====================================================================
 * Bereich Bausteine (Oberfläche)
 *
 * Alles, was eine PvP-Runde braucht, aber weder Loot noch Mob ist (Kit, Countdown,
 * Weltgrenze, Nachrichten …). Jeder Baustein wird einzeln gebaut und in Regeln
 * in Regeln als Aktion gewählt. Datenmodell und Datapack-Funktionen: datapack/bausteine.js.
 * ===================================================================== */

const blkChanged = debounce(() => { saveState(); renderBlockOutput(); renderBlockList(); }, 150);
// Die Editoren für Spielmodus, Runde, Kit, Regeln und Sieg nutzen auch die Spiel-Einstellungen (zusammenbau/spiel.js) – mit eigenem „geändert“
let blockCh = null;
const curBlock = () => blockById(state.currentBlock) || state.bausteine[0];

function renderBlocks() {
    renderBlockList();
    renderBlockEditor();
    renderBlockOutput();
}

/* ---------- Liste links ---------- */
function renderBlockList() {
    const el = $('#blocks-list');
    if (!el) return;
    const cur = curBlock();
    const used = blocksInRegeln();
    el.replaceChildren(
        h('div', { class: 'library' },
            h('div', { class: 'library-head' }, h('span', null, tr('Meine Bausteine')), h('span', { class: 'badge' }, state.bausteine.length), infoBtn(HELP_DP.bausteine, tr('Bausteine'))),
            state.bausteine.length ? h('div', { class: 'library-list' }, state.bausteine.map(b => {
                const t = BLOCK_BY_TYP.get(b.typ);
                return h('div', { class: 'lib-item' + (b === cur ? ' on' : ''), onclick: () => { state.currentBlock = b.id; saveState(); renderBlocks(); } },
                    icon(t.icon),
                    h('div', { class: 'lib-text' },
                        h('div', { class: 'lib-name' }, b.name || b.id),
                        h('div', { class: 'lib-sub' }, t.label),
                        used.has(b.id) ? h('div', { class: 'lib-link' }, tr('✓ in einer Regel')) : h('div', { class: 'lib-sub', style: 'color:var(--gold)' }, tr('noch in keiner Regel'))),
                    h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: ev => {
                        ev.stopPropagation();
                        const c = clone(b);
                        c.name = b.name + tr(' (Kopie)');
                        c.id = uniqueId(state.bausteine, c.name);
                        state.bausteine.splice(state.bausteine.indexOf(b) + 1, 0, c);
                        state.currentBlock = c.id;
                        saveState(); renderBlocks();
                    } }, '⧉'),
                    h('button', { class: 'icon-btn', title: tr('Löschen'), onclick: ev => { ev.stopPropagation(); removeBlock(b); } }, '🗑'));
            })) : h('div', { class: 'empty-note' }, tr('Noch keine Bausteine – wähle unten, was du bauen willst.'))),
        h('h2', null, tr('Neuer Baustein')),
        h('div', { class: 'type-grid block-types' }, BLOCK_TYPES.map(t => h('button', {
            type: 'button', class: 'type-card', title: t.desc, onclick: () => {
                const b = newBlock(t.typ);
                b.id = uniqueId(state.bausteine, t.typ);
                state.bausteine.push(b);
                state.currentBlock = b.id;
                saveState(); renderBlocks();
            }
        }, icon(t.icon, { eager: true }), t.label))));
}

function removeBlock(b) {
    const uses = (state.regeln || []).filter(r => r.dann.some(d => d.art === 'baustein' && d.baustein === b.id)).length;
    const refs = state.spiel?.sieg?.plattformen === b.id;
    let msg = tr`Baustein „${b.name}“ löschen?`;
    if (uses) msg += '\n\n' + tr`${uses} Regeln führen ihn aus – diese Aktionen werden entfernt.`;
    if (refs) msg += '\n\n' + tr('Die Siegbedingung (Spiel-Einstellungen) nutzt ihn für den Respawn.');
    if (!confirm(msg)) return;
    state.bausteine = state.bausteine.filter(x => x !== b);
    for (const r of state.regeln) r.dann = r.dann.filter(d => !(d.art === 'baustein' && d.baustein === b.id));
    saveState(); renderBlocks();
}

/* ---------- Editor Mitte ---------- */
function renderBlockEditor() {
    const el = $('#blocks-editor');
    if (!el) return;
    if (!datapackSupported()) {
        el.replaceChildren(explain(tr`Der Datapack-Teil (Tags, Runde und Bausteine) funktioniert ab Minecraft ${DP_MIN_VERSION}. Wähle in den Einstellungen (Menü oben links) eine neuere Version – Loot-Tables und Mobs gehen weiterhin für jede Version.`));
        return;
    }
    const b = curBlock();
    if (!b) {
        el.replaceChildren(explain(tr('Bausteine sind Dinge, die zu einem Zeitpunkt der Runde passieren: Startplattformen, Countdown, Weltgrenze, Nachrichten und Effekte. Leg links einen an und wähle ihn in einer Regel oder einem Tag als Aktion. Was für die ganze Runde gilt (Teams, Kit, Regeln, Sieg …), steht im Bereich „Runde“.')));
        return;
    }
    const t = BLOCK_BY_TYP.get(b.typ);
    const redraw = () => { saveState(); renderBlockEditor(); renderBlockOutput(); renderBlockList(); };
    el.replaceChildren(
        h('div', { class: 'scene block-scene' },
            h('div', { class: 'scene-icon' }, icon(t.icon, { eager: true, cls: 'big' })),
            h('div', { style: 'flex:1;min-width:0' }, h('h2', null, b.name || b.id, infoBtn(HELP_DP['b_' + b.typ] || t.desc, t.label)), h('p', null, `${t.label} · ${t.desc}`))),
        h('div', { class: 'panel block-form' },
            h('div', { class: 'grid-2' },
                field(tr('Name'), textInput(b, 'name', { ch: blkChanged })),
                field(tr('ID (Funktion)'), h('input', { type: 'text', value: b.id, spellcheck: 'false', onchange: ev => {
                    const old = b.id;
                    b.id = uniqueId(state.bausteine, ev.target.value || b.name, b);
                    for (const r of state.regeln) for (const d of r.dann) if (d.art === 'baustein' && d.baustein === old) d.baustein = b.id;
                    if (state.spiel?.sieg?.plattformen === old) state.spiel.sieg.plattformen = b.id;
                    state.currentBlock = b.id;
                    redraw();
                } }), `/function ${dpNamespace()}:bausteine/${b.id}`)),
            BLOCK_EDITORS[b.typ](b, redraw)));
}

const triSelect = (obj, key) => selectInput(obj, key, [['', tr('unverändert')], ['an', tr('an')], ['aus', tr('aus')]], { ch: blkChanged, style: 'width:auto' });
const teamOptions = (empty = tr('Alle Spieler')) => [['', empty], ...allTeams().map(({ t }) => [t.id, tr`Team ${pick(t.name) || t.id}`])];
const colorOptions = () => COLORS.filter(c => c[0]).map(c => [c[0], c[1]]);
const effectOptions = () => regOptions('mob_effect').map(([id, l]) => [id, l]).sort((a, b) => a[1].localeCompare(b[1], 'de'));

const BLOCK_EDITORS = {
    modus(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            field(tr('Spielmodus'), seg(b, 'modus', [['ffa', tr('Jeder gegen jeden')], ['teams', tr('Teams')]], { ch, after: redraw })),
            b.modus === 'teams' ? h('div', null,
                h('div', { class: 'section-label' }, tr('Teams')),
                b.teams.map((t, i) => h('div', { class: 'list-row team-row' },
                    h('span', { class: 'color-dot', style: `background:${COLOR_HEX[t.farbe] || '#fff'}` }),
                    h('div', { style: 'flex:1;min-width:240px' }, bilingual(t.name, { ch })),
                    selectInput(t, 'farbe', colorOptions(), { ch, after: redraw, style: 'width:auto' }),
                    h('input', { type: 'text', value: t.id, title: tr('ID des Teams'), spellcheck: 'false', style: 'width:90px', onchange: ev => {
                        t.id = slugify(ev.target.value, 'team');
                        redraw();
                    } }),
                    b.teams.length > 2 ? h('button', { class: 'icon-btn', title: tr('Team entfernen'), onclick: () => { b.teams.splice(i, 1); redraw(); } }, '🗑') : null)),
                b.teams.length < 8 ? h('button', { class: 'btn btn-small', onclick: () => {
                    const free = TEAM_COLORS.find(c => !b.teams.some(t => t.id === c)) || 'white';
                    b.teams.push(newTeam(TEAM_COLORS.indexOf(free)));
                    redraw();
                } }, tr('+ Team')) : null,
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:12px' },
                    field(tr('Höchste Teamgröße'), numInput(b, 'maxGroesse', { min: 1, step: 1, width: 90, ch, placeholder: tr('unbegrenzt') }), tr('Wer keinen Platz mehr findet, schaut zu')),
                    h('div', { class: 'field' }, checkInput(b, 'freundbeschuss', tr('Freundbeschuss (Teammitglieder können sich schaden)'), { ch }))),
                field(tr('Aufteilung'), seg(b, 'aufteilung', [['zufall', tr('Zufällig')], ['befehl', tr('Per Befehl (Rest zufällig)')]], { ch, after: redraw }),
                    b.aufteilung === 'befehl' ? h('span', null, tr('Vor dem Start als Admin zuteilen, z. B. '), h('code', null, `/team join ${dpNamespace()}.${b.teams[0]?.id || 'red'} Spielername`), tr('. Wer kein Team hat, wird zufällig verteilt.')) : tr('Alle Spieler werden gleichmäßig verteilt.'))) : null);
    },

    runde(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            field(tr('Rundenmodus'), seg(b, 'modus', [['einzeln', tr('Einzelne Runde')], ['serie', tr('Serie')]], { ch, after: redraw })),
            b.modus === 'serie' ? h('div', null,
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                    field(tr('Anzahl Runden'), numInput(b, 'anzahl', { min: 1, step: 1, width: 80, ch })),
                    field(tr('Pause dazwischen'), numInput(b, 'pause', { min: 1, step: 1, width: 80, ch }), tr('Sekunden'))),
                h('div', { class: 'hint explain-inline', style: 'margin-bottom:10px' }, tr('Nach jeder Runde wird alles automatisch zurückgesetzt (Mobs, Loot, Grenze …) und die Regeln beginnen von vorn.')),
                h('div', { class: 'section-label' }, tr('Punkte über alle Runden')),
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                    field(tr('Rundensieg'), numInput(b.punkte, 'sieg', { min: 0, step: 1, width: 70, ch })),
                    field(tr('Je Kill'), numInput(b.punkte, 'kill', { min: 0, step: 1, width: 70, ch })),
                    field(tr('Überleben'), numInput(b.punkte, 'ueberleben', { min: 0, step: 1, width: 70, ch }), tr('je ausgeschiedenem Gegner'))),
                h('div', { class: 'hint' }, tr('0 = aus. Der Punktestand steht rechts am Bildschirm; am Ende wird der Gesamtsieger angesagt.'))) :
                h('div', { class: 'hint' }, tr('Die Runde wird von Hand gestartet und endet mit dem Sieg (oder einer Regel mit „Runde beenden“).')));
    },

    kit(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Für'), selectInput(b, 'fuer', teamOptions(), { ch, style: 'width:auto' }), allTeams().length ? tr('Pro Team ein eigenes Kit: mit „+ Kit“ ein weiteres anlegen und Team wählen') : null),
                h('div', { class: 'field gen-bool' }, checkInput(b, 'leeren', tr('Inventar vorher leeren'), { ch })),
                field(tr('Wann'), selectInput(b, 'wann', KIT_WANN, { ch, style: 'width:auto' }), b.waehlbar ? tr('Das gewählte Kit') : null, HELP_DP.kitRespawn)),
            h('div', { class: 'section-label' }, tr('Items')),
            b.items.map((x, i) => h('div', { class: 'list-row' },
                h('button', { class: 'slot kit-slot' + (isItemGlint(x.item) ? ' glint' : ''), title: tr('Bearbeiten'), onclick: () => openMobItemEditor(null, x.item, { onDone: redraw }) },
                    icon(x.item.id), Number(x.item.count) > 1 ? h('span', { class: 'count' }, x.item.count) : null),
                h('div', { style: 'flex:1;min-width:120px' }, h('div', null, x.item.name.text || itemName(x.item.id)), h('div', { class: 'hint' }, x.item.ench.length ? x.item.ench.map(e => `${enchName(e.id)} ${roman(e.lvl)}`).join(', ') : '')),
                selectInput(x, 'slot', KIT_SLOTS, { ch, style: 'width:auto' }),
                h('input', { type: 'number', min: 1, max: 99, value: x.item.count, style: 'width:64px', title: tr('Anzahl'), oninput: ev => { x.item.count = +ev.target.value || 1; ch(); } }),
                h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { b.items.splice(i, 1); redraw(); } }, '🗑'))),
            h('button', { class: 'btn btn-small', onclick: () => openItemPicker({ title: tr('Item fürs Kit'), onPick: id => {
                const slot = /_helmet$|_skull$|_head$|carved_pumpkin|turtle_helmet/.test(id) ? 'head' : /_chestplate$|elytra/.test(id) ? 'chest' : /_leggings$/.test(id) ? 'legs' : /_boots$/.test(id) ? 'feet' : /shield/.test(id) ? 'offhand' : 'auto';
                b.items.push({ slot, item: newItem(id) });
                redraw();
            } }) }, tr('+ Item')),
            h('div', { class: 'section-label', style: 'margin-top:14px' }, tr('Effekte beim Start')),
            effectRows(b.effekte, redraw));
    },

    plattformen(b, redraw) {
        const ch = blockCh || blkChanged;
        const paste = h('textarea', { rows: 3, spellcheck: 'false', placeholder: tr('Je Zeile „x y z“, z. B.\n120 64 -45\n124 64 -40') });
        const teams = allTeams();
        return h('div', null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Dimension'), selectInput(b, 'dimension', DIMENSIONS, { ch, style: 'width:auto' })),
                field(tr('Verteilung'), seg(b, 'verteilung', [['zufall', tr('Zufällig')], ['reihe', tr('Der Reihe nach')]], { ch }))),
            h('div', { class: 'hint explain-inline', style: 'margin-bottom:10px' }, teams.length
                ? tr('Bei Teams: Plattformen mit Team-Zuordnung bekommt nur dieses Team; Plattformen ohne Team stehen allen offen.')
                : tr('Jeder Spieler kommt auf eine eigene Plattform. Gibt es mehr Spieler als Plattformen, teilen sie sich welche.')),
            b.punkte.map((p, i) => h('div', { class: 'list-row' },
                h('span', { class: 'hint', style: 'width:22px' }, `${i + 1}.`),
                xyzInput(p, ch),
                teams.length ? selectInput(p, 'team', teamOptions(tr('jedes Team')), { ch, style: 'width:auto' }) : null,
                h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { b.punkte.splice(i, 1); redraw(); } }, '🗑'))),
            h('button', { class: 'btn btn-small', onclick: () => { const l = b.punkte[b.punkte.length - 1]; b.punkte.push(l ? { ...l } : { x: '', y: '', z: '', team: '' }); redraw(); } }, tr('+ Plattform')),
            h('details', { class: 'box' },
                h('summary', null, tr('Mehrere Plattformen auf einmal einfügen')),
                paste,
                h('button', { class: 'btn btn-small', style: 'margin-top:6px', onclick: () => {
                    const pts = parsePoints(paste.value);
                    if (!pts.length) { toast(tr('Keine Koordinaten erkannt – je Zeile „x y z“.')); return; }
                    b.punkte.push(...pts.map(p => ({ ...p, team: '' })));
                    redraw();
                } }, tr('Übernehmen'))));
    },

    countdown(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Sekunden'), numInput(b, 'sekunden', { min: 1, max: 600, step: 1, width: 80, ch })),
                field(tr('Anzeige'), seg(b, 'anzeige', [['titel', tr('Großer Titel')], ['actionbar', tr('Actionbar')]], { ch }))),
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                h('div', { class: 'field' }, checkInput(b, 'ton', tr('Ton bei jeder Sekunde'), { ch })),
                h('div', { class: 'field' }, checkInput(b, 'festhalten', tr('Spieler bis zum Ende festhalten'), { ch, help: HELP_DP.festhalten }))),
            field(tr('Text (optional, {s} = Sekunden)'), bilingual(b.text, { ch, de: tr('z. B. Start in {s}'), en: 'Starting in {s}' })),
            field(tr('Text am Ende'), bilingual(b.endtext, { ch })),
            h('div', { class: 'hint' }, tr('Eine Regel kann auf „Countdown fertig“ reagieren, z. B. dann die Weltgrenze starten.')));
    },

    weltgrenze(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Dimension'), selectInput(b, 'dim', DIMENSIONS, { ch, style: 'width:auto' }), tr('Ab Minecraft 26 hat jede Dimension ihre eigene Grenze.')),
                field(tr('Mitte (X, Z)'), h('div', { class: 'range-input' }, numInput(b.mitte, 'x', { step: 1, width: 90, ch }), numInput(b.mitte, 'z', { step: 1, width: 90, ch }))),
                field(tr('Startgröße'), numInput(b, 'start', { min: 1, step: 1, width: 90, ch }), tr('Blöcke Kantenlänge'))),
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Schaden'), numInput(b, 'schaden', { min: 0, step: 0.1, width: 80, ch }), tr('pro Block außerhalb und Sekunde')),
                field(tr('Sicherer Puffer'), numInput(b, 'puffer', { min: 0, step: 1, width: 80, ch }), tr('Blöcke ohne Schaden')),
                field(tr('Warnung ab'), numInput(b, 'warnBloecke', { min: 0, step: 1, width: 80, ch }), tr('Blöcke Abstand')),
                field(tr('Warnung vorher'), numInput(b, 'warnSekunden', { min: 0, step: 1, width: 80, ch }), tr('Sekunden'))),
            h('div', { class: 'section-label' }, tr('Phasen'), infoBtn(HELP_DP.phasen, tr('Phasen'))),
            b.phasen.map((p, i) => h('div', { class: 'list-row' },
                h('b', { style: 'width:70px' }, tr`Phase ${i + 1}`),
                h('span', { class: 'hint' }, tr('warten')), numInput(p, 'warten', { min: 0, step: 1, width: 70, ch }), h('span', { class: 'hint' }, tr('s, dann schrumpfen auf')),
                numInput(p, 'groesse', { min: 1, step: 1, width: 80, ch }), h('span', { class: 'hint' }, tr('Blöcke in')),
                numInput(p, 'dauer', { min: 1, step: 1, width: 70, ch }), h('span', { class: 'hint' }, 's'),
                h('button', { class: 'icon-btn', onclick: () => { b.phasen.splice(i, 1); redraw(); } }, '🗑'))),
            h('button', { class: 'btn btn-small', onclick: () => { const l = b.phasen[b.phasen.length - 1]; b.phasen.push({ warten: 120, groesse: Math.max(10, Math.round((l?.groesse || b.start) / 2)), dauer: 120 }); redraw(); } }, tr('+ Phase')),
            field(tr('Nach der Runde'), selectInput(b, 'nachher', [['start', tr('Zurück auf die Startgröße')], ['vorher', tr('Größe wie vor der Runde (Mitte bleibt)')], ['lassen', tr('So lassen')]], { ch, style: 'width:auto;margin-top:12px' })));
    },

    nachricht(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            field(tr('Anzeige'), seg(b, 'art', [['titel', tr('Titel')], ['chat', tr('Chat')], ['actionbar', tr('Actionbar')]], { ch, after: redraw })),
            field(b.art === 'titel' ? tr('Titel') : tr('Text'), bilingual(b.titel, { ch })),
            b.art === 'titel' ? field(tr('Untertitel (optional)'), bilingual(b.untertitel, { ch })) : null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Farbe'), selectInput(b, 'farbe', colorOptions(), { ch, style: 'width:auto' })),
                h('div', { class: 'field gen-bool' }, checkInput(b, 'fett', tr('fett'), { ch })),
                field(tr('Ton'), h('div', null, h('input', { type: 'text', list: 'dl-sounds-b', value: b.ton, placeholder: 'event.raid.horn', spellcheck: 'false', oninput: ev => { b.ton = ev.target.value.trim(); ch(); } }),
                    h('datalist', { id: 'dl-sounds-b' }, SOUNDS.map(s => h('option', { value: s })))), tr('leer = kein Ton')),
                field(tr('An'), selectInput(b, 'an', teamOptions(), { ch, style: 'width:auto' }))),
            h('div', { class: 'hint' }, tr`Geschrieben wird in der Sprache aus den Datapack-Einstellungen (zurzeit ${state.datapack.sprache === 'en' ? 'English' : 'Deutsch'}).`));
    },

    regeln(b, redraw) {
        const ch = blockCh || blkChanged;
        return h('div', null,
            h('div', { class: 'rules-grid' }, Object.entries(GAMERULES).map(([key, r]) => h('div', { class: 'rule-row' },
                h('span', null, r.label, r.ab && !vAtLeast(r.ab) ? h('small', { class: 'muted' }, tr` (erst ab ${r.ab})`) : null),
                triSelect(b.werte, key)))),
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:12px' },
                field(tr('Tageszeit'), h('div', { class: 'row' }, selectInput(b, 'tageszeit', [['', tr('unverändert')], ['start', tr('zum Start auf')], ['fest', tr('fest auf')]], { ch, after: redraw, style: 'width:auto' }),
                    b.tageszeit ? numInput(b, 'zeit', { min: 0, max: 24000, step: 1000, width: 90, ch }) : null),
                    b.tageszeit === 'start' ? tr('0 = Morgen, 6000 = Mittag, 18000 = Mitternacht. Danach läuft der Tag weiter.') : b.tageszeit ? tr('0 = Morgen, 6000 = Mittag, 18000 = Mitternacht. Die Zeit bleibt stehen.') : null),
                field(tr('Wetter'), selectInput(b, 'wetter', [['', tr('unverändert')], ['klar', tr('immer klar')]], { ch, style: 'width:auto' })),
                field(tr('Spielmodus in der Runde'), selectInput(b, 'spielmodus', [['', tr('unverändert')], ['survival', tr('Überleben')], ['adventure', tr('Abenteuer')]], { ch, style: 'width:auto' }), tr('Abenteuer: keine Blöcke abbauen oder setzen'))),
            h('div', { class: 'field' }, checkInput(b, 'spielerReset', tr('Spieler beim Start zurücksetzen (heilen, satt, Effekte weg, Zuschauer wieder im Spiel)'), { ch })),
            h('div', { class: 'field' }, checkInput(b, 'zuruecksetzen', tr('Nach der Runde die Regeln wie vorher'), { ch })),
            h('div', { class: 'hint' }, tr`Die Namen der Spielregeln passen sich der Version an (in ${versionLabel()}: ${vAtLeast('1.21.11') ? 'spawn_mobs, advance_time …' : 'doMobSpawning, doDaylightCycle …'}).`));
    },

    effekte(b, redraw) {
        const ch = blockCh || blkChanged;
        const gebiete = state.welt.gebiete || [];
        return h('div', null,
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Effekt'), selectInput(b, 'effekt', effectOptions(), { ch, style: 'width:auto;min-width:200px' })),
                field(tr('Stufe'), numInput(b, 'stufe', { min: 1, max: 255, step: 1, width: 70, ch })),
                field(tr('Dauer'), h('div', { class: 'row' }, b.unendlich ? null : numInput(b, 'sekunden', { min: 1, step: 1, width: 80, ch }), b.unendlich ? null : h('span', { class: 'hint' }, tr('s')),
                    checkInput(b, 'unendlich', tr('bis Rundenende'), { ch, after: redraw }))),
                h('div', { class: 'field gen-bool' }, checkInput(b, 'partikel', tr('Partikel zeigen'), { ch }))),
            field(tr('Für'), seg(b, 'ziel', [['alle', tr('Alle Spieler')], ['gebiet', tr('Nur in einem Gebiet')]], { ch, after: redraw })),
            b.ziel === 'gebiet' ? (gebiete.length
                ? field(tr('Gebiet'), selectInput(b, 'gebiet', [['', tr('– wählen –')], ...gebiete.map(g => [g.id, g.name || g.id])], { ch, style: 'width:auto' }), tr('Wirkt auf alle Spieler im Auslöse-Bereich des Gebiets, solange die Dauer läuft.'))
                : h('div', { class: 'hint' }, tr('Zeichne zuerst ein Spawn-Gebiet auf der Karte.'))) : null);
    },

    sieg(b, redraw) {
        const ch = blockCh || blkChanged;
        const plats = state.bausteine.filter(x => x.typ === 'plattformen');
        return h('div', null,
            field(tr('Wer gewinnt?'), seg(b, 'art', [['spieler', tr('Letzter Spieler')], ['team', tr('Letztes Team')]], { ch, after: redraw })),
            h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                field(tr('Leben pro Spieler'), numInput(b, 'leben', { min: 1, max: 99, step: 1, width: 70, ch }), tr('1 = beim ersten Tod raus; wer keine Leben mehr hat, schaut zu')),
                field(tr('Respawn (mit Leben übrig)'), selectInput(b, 'respawn', [['welt', tr('Weltspawn / Bett')], ['plattform', tr('Zufällige Startplattform')], ['team', tr('Plattform des eigenen Teams')]], { ch, after: redraw, style: 'width:auto' }))),
            field(tr('Von einem Spieler getötet'), h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
                seg(b, 'spielerTod', [['leben', tr('kostet ein Leben')], ['raus', tr('sofort raus')]], { ch, after: redraw }),
                b.spielerTod === 'raus' ? h('span', { class: 'range-input' }, h('span', null, tr('Kampf-Frist')), numInput(b, 'kampfSek', { min: 0, max: 600, step: 1, width: 70, ch }), h('span', null, tr('Sekunden'))) : null),
                b.spielerTod === 'raus' ? tr('Monster, Sturz, Lava und andere Unfälle kosten nur ein Leben. Kampf-Frist: Stirbt jemand so kurz nach dem Treffer eines Spielers, egal woran, zählt das als Kill dieses Spielers (0 = nur, was Minecraft selbst anrechnet, etwa 5 Sekunden).') : null, HELP_DP.spielerTod),
            b.respawn !== 'welt' ? field(tr('Startplattformen'), selectInput(b, 'plattformen', [['', tr('– Baustein wählen –')], ...plats.map(p => [p.id, p.name])], { ch, style: 'width:auto' }),
                plats.length ? null : tr('Lege zuerst einen Baustein „Startplattformen“ an.')) : null,
            field(tr('Wer während der Runde dazukommt'), seg(b, 'nachzuegler', [['zuschauer', tr('schaut zu')], ['mitspielen', tr('spielt mit (Team, Plattform, Kit)')]], { ch })),
            field(tr('Ansage ({sieger} = Name)'), bilingual(b.ansage, { ch })),
            field(tr('Danach'), h('div', { class: 'range-input' }, numInput(b, 'feiern', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Sekunden feiern, dann Runde beenden (bei einer Serie: nächste Runde)')))),
            h('div', { class: 'hint' }, tr('Die Prüfung läuft ab Rundenstart. Sie braucht mindestens zwei Spieler bzw. Teams.')));
    }
};

function effectRows(list, redraw) {
    const ch = blockCh || blkChanged;
    return h('div', null,
        list.map((e, i) => h('div', { class: 'list-row' },
            selectInput(e, 'id', effectOptions(), { ch, style: 'width:auto;min-width:180px' }),
            h('span', { class: 'hint' }, tr('Stufe')), numInput(e, 'stufe', { min: 1, max: 255, step: 1, width: 64, ch }),
            e.unendlich ? null : numInput(e, 'sekunden', { min: 1, step: 1, width: 70, ch }), e.unendlich ? null : h('span', { class: 'hint' }, 's'),
            checkInput(e, 'unendlich', tr('unendlich'), { ch, after: redraw }),
            h('button', { class: 'icon-btn', onclick: () => { list.splice(i, 1); redraw(); } }, '🗑'))),
        h('button', { class: 'btn btn-small', onclick: () => { list.push({ id: 'speed', stufe: 1, sekunden: 30, unendlich: false }); redraw(); } }, tr('+ Effekt')));
}

/* ---------- Ausgabe rechts ---------- */
function renderBlockOutput() {
    const el = $('#blocks-output');
    if (!el) return;
    const b = curBlock();
    if (!b || !datapackSupported()) { el.replaceChildren(); return; }
    const { files, problems } = buildDatapack();
    const prefix = `data/${dpNamespace()}/function/bausteine/${b.id}`;
    const mine = files.filter(([p]) => p === prefix + '.mcfunction' || p.startsWith(prefix + '/'));
    const myProblems = problems.filter(([c, m]) => c !== 'ok' && m.includes(`„${b.name || b.id}“`));
    const inAblauf = blocksInRegeln().has(b.id);
    el.replaceChildren(
        h('div', { class: 'output-head' },
            h('h2', null, h('span', { class: 'step-no' }, '3'), tr('Im Datapack'), infoBtn(HELP_DP.blockOutput, tr('Im Datapack'))),
            h('div', { class: 'output-actions' }, inAblauf
                ? h('button', { class: 'btn btn-small', onclick: () => showView('assembly') }, tr('Zu den Regeln →'))
                : h('button', { class: 'btn btn-small btn-primary', onclick: () => {
                    const r = regelAnlegen({ wenn: { ...newRegel().wenn, art: 'start' }, dann: [{ ...newDann('baustein'), baustein: b.id, phase: b.typ === 'weltgrenze' && b.phasen.length ? 'alle' : '' }] }, b.name);
                    saveState(); renderBlocks();
                    toast(tr`Neue Regel „${regelName(r)}“: führt „${b.name}“ beim Rundenstart aus – unter „Runde → Regeln“ kannst du den Zeitpunkt ändern.`);
                } }, tr('Als Regel anlegen')))),
        h('div', { class: 'hint', style: 'margin-bottom:8px' }, tr('Aufruf: '), h('code', null, `/function ${dpNamespace()}:bausteine/${b.id}`)),
        h('ul', { class: 'warnings' }, (myProblems.length ? myProblems : [['ok', inAblauf ? tr('Alles in Ordnung.') : tr('Noch in keiner Regel – leg eine an (Knopf oben) oder wähle ihn unter „Runde → Regeln“ als Aktion.')]]).map(([c, t]) => h('li', { class: inAblauf || c !== 'ok' ? c : 'warn' }, t))),
        mine.map(([p, text]) => h('details', { class: 'box', open: p === prefix + '.mcfunction' || undefined },
            h('summary', null, p.replace(`data/${dpNamespace()}/function/`, '')),
            h('pre', { class: 'json cmd-out' }, highlightCmd(text)))));
}

function initBlocks() {
    viewRenderers.blocks = renderBlocks;
}
