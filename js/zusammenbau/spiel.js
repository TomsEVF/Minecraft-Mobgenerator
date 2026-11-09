'use strict';

/* =====================================================================
 * Zusammenbau: Spiel-Einstellungen (Oberfläche)
 *
 * Ein Abschnitt mit einem Kasten je Thema. Spielmodus, Runde, Kit, Regeln und Sieg nutzen die Editoren aus
 * bausteine/bausteine.js (über blockCh); Datenmodell und Datapack-Funktionen stehen in datapack/spiel.js.
 * ===================================================================== */
const spielOpen = new Set(['modus']);
const spielRedraw = () => { saveState(); renderAsmMain(); renderAsmOutput(); };

function spielBox(key, title, status, help, content) {
    const d = h('details', { class: 'box spiel-box', open: spielOpen.has(key) || undefined },
        h('summary', null, h('b', null, title), help ? infoBtn(help, title) : null,
            status ? h('span', { class: 'badge' + (status.an ? ' green' : '') }, status.text) : null),
        h('div', { class: 'spiel-body' }, content));
    d.addEventListener('toggle', () => { d.open ? spielOpen.add(key) : spielOpen.delete(key); });
    return d;
}
const an = (on, text) => ({ an: on, text: text || (on ? tr('an') : tr('aus')) });

// Items einer Liste (Belohnungen): Bild, Anzahl, bearbeiten, entfernen
function itemList(list, redraw, title) {
    const ch = asmChanged;
    return h('div', null,
        list.map((x, i) => h('div', { class: 'list-row' },
            h('button', { class: 'slot kit-slot' + (isItemGlint(x.item) ? ' glint' : ''), title: tr('Bearbeiten'), onclick: () => openMobItemEditor(null, x.item, { onDone: redraw }) },
                icon(x.item.id), Number(x.item.count) > 1 ? h('span', { class: 'count' }, x.item.count) : null),
            h('div', { style: 'flex:1;min-width:120px' }, x.item.name.text || itemName(x.item.id)),
            h('input', { type: 'number', min: 1, max: 99, value: x.item.count, style: 'width:64px', title: tr('Anzahl'), oninput: ev => { x.item.count = +ev.target.value || 1; ch(); } }),
            h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { list.splice(i, 1); redraw(); } }, '🗑'))),
        h('button', { class: 'btn btn-small', onclick: () => openItemPicker({ title, onPick: id => { list.push({ slot: 'auto', item: newItem(id) }); redraw(); } }) }, tr('+ Item')));
}

// Lobby-Punkt: Dimension und X Y Z (leer = noch nicht gesetzt)
function lobbyPunktRow(lb, ch, redraw) {
    if (!lb.punkt) return h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'hint' }, tr('noch nicht gesetzt')),
        h('button', { class: 'btn btn-small', onclick: () => { lb.punkt = { dim: 'minecraft:overworld', x: 0, y: 64, z: 0 }; ch(); redraw(); } }, tr('Koordinaten eingeben')),
        h('button', { class: 'btn btn-small', onclick: () => { Object.assign(mapUI, { tool: 'punkt', punktAls: 'lobby' }); showView('map'); } }, tr('Auf der Karte setzen …')));
    const p = lb.punkt;
    return h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' },
        selectInput(p, 'dim', DIMENSIONS, { ch, style: 'width:auto' }),
        h('span', { class: 'range-input' }, ...['x', 'y', 'z'].flatMap(k => [h('span', null, k.toUpperCase()), numInput(p, k, { step: 1, width: 80, ch })])),
        h('button', { class: 'btn btn-small btn-ghost', onclick: () => { Object.assign(mapUI, { tool: 'punkt', punktAls: 'lobby', dim: p.dim }); showView('map'); } }, tr('Auf der Karte …')));
}

function renderSpielSection() {
    const sp = state.spiel;
    if (!sp) return null;
    const redraw = spielRedraw;
    const ch = asmChanged;
    const prev = blockCh;
    blockCh = asmChanged;
    try {
        const M = sp.modus, S = sp.sieg, Z = sp.zeitlimit, A = sp.anzeige, K = sp.kills, O = sp.ortung, G = sp.regeln;
        const body = h('div', null,
            explain(tr('Was hier steht, gilt für die ganze Runde und ist ab dem Start aktiv – ohne Eintrag im Ablauf. Bausteine im Ablauf sind für Dinge zu bestimmten Zeitpunkten (Countdown, Nachrichten, Weltgrenze schrumpfen …).')),

            spielBox('modus', tr('Spielmodus & Teams'), { an: true, text: M.modus === 'teams' ? tr`${M.teams.length} Teams` : tr('Jeder gegen jeden') }, HELP_DP.b_modus, [
                BLOCK_EDITORS.modus(M, redraw),
                M.modus === 'teams' ? h('div', null,
                    h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Team-Optionen')),
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                        field(tr('Namensschilder sichtbar'), selectInput(M, 'namensschild', NAMETAG_OPTIONS, { ch, style: 'width:auto' })),
                        field(tr('Spieler schieben sich'), selectInput(M, 'kollision', COLLISION_OPTIONS, { ch, style: 'width:auto' }))),
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                        checkInput(M, 'unsichtbareSehen', tr('Unsichtbare Mitspieler halb sichtbar'), { ch }),
                        checkInput(M, 'praefix', tr('Teamname vor dem Spielernamen (Chat, Liste)'), { ch }))) : null
            ]),

            spielBox('runde', tr('Rundenmodus'), an(sp.runde.modus === 'serie', sp.runde.modus === 'serie' ? tr`Serie, ${sp.runde.anzahl} Runden` : tr('eine Runde')), HELP_DP.b_runde,
                BLOCK_EDITORS.runde(sp.runde, redraw)),

            spielBox('kit', tr('Startausrüstung (Kit)'), an(sp.kits.length > 0, sp.kits.length ? tr`${sp.kits.length} Kits` : tr('keins')), HELP_DP.b_kit, [
                sp.kits.map((k, i) => h('div', { class: 'welle-card' },
                    h('div', { class: 'welle-head' }, h('b', null, pick(k.titel) || tr`Kit ${i + 1}`), h('span', { class: 'hint' }, k.fuer ? tr`für Team ${k.fuer}` : tr('für alle')),
                        sp.lobby.an && k.waehlbar ? h('span', { class: 'badge gold' }, tr('wählbar')) : null, h('span', { class: 'spacer' }),
                        h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: () => { sp.kits.splice(i + 1, 0, clone(k)); redraw(); } }, '⧉'),
                        h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { sp.kits.splice(i, 1); redraw(); } }, '🗑')),
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;align-items:flex-end' },
                        field(tr('Name'), bilingual(k.titel, { ch, de: tr('z. B. Krieger'), en: 'e.g. Warrior' })),
                        sp.lobby.an ? h('div', { class: 'field' }, checkInput(k, 'waehlbar', tr('in der Lobby wählbar'), { ch, after: redraw })) : null),
                    BLOCK_EDITORS.kit(k, redraw))),
                h('button', { class: 'btn btn-small', onclick: () => { sp.kits.push(newSpielKit()); spielOpen.add('kit'); redraw(); } }, tr('+ Kit')),
                sp.lobby.an && sp.kits.some(k => k.waehlbar) ? h('div', { class: 'hint' }, tr('Von den wählbaren Kits bekommt jeder Spieler nur das, das er in der Lobby gewählt hat (ohne Wahl das erste). Kits ohne den Haken bekommen alle.')) : null
            ]),

            spielBox('regeln', tr('Spielregeln & Schwierigkeit'), an(G.an), HELP_DP.b_regeln, [
                checkInput(G, 'an', tr('Spielregeln für die Runde setzen'), { ch, after: redraw }),
                G.an ? [
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin:8px 0' },
                        field(tr('Schwierigkeit'), selectInput(G, 'schwierigkeit', DIFFICULTIES, { ch, style: 'width:auto' }), tr('Nach der Runde wie vorher')),
                        h('div', { class: 'field gen-bool' }, checkInput(G, 'hunger', tr('Hunger'), { ch, help: HELP_DP.hunger }))),
                    BLOCK_EDITORS.regeln(G, redraw)
                ] : null
            ]),

            spielBox('sieg', tr('Leben, Respawn & Sieg'), an(S.an, S.an ? (Math.round(num(S.leben, 1)) > 1 ? tr`${S.leben} Leben` : tr('1 Leben')) : null), HELP_DP.b_sieg, [
                checkInput(S, 'an', tr('Siegbedingung (wer übrig bleibt, gewinnt)'), { ch, after: redraw }),
                S.an ? [
                    BLOCK_EDITORS.sieg(S, redraw),
                    field(tr('Schutz nach dem Respawn'), h('div', { class: 'range-input' }, numInput(S, 'schutzRespawn', { min: 0, step: 1, width: 70, ch }), h('span', null, tr('Sekunden (0 = aus)'))),
                        tr('So lange kein Schaden und leuchtend – gegen Spawn-Camping')),
                    field(tr('Wer die Runde verlässt'), h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
                        seg(S, 'offline', [['raus', tr('scheidet aus nach')], ['frei', tr('Platz bleibt frei')]], { ch, after: redraw }),
                        S.offline !== 'frei' ? h('span', { class: 'range-input' }, numInput(S, 'offlineSek', { min: 1, step: 10, width: 70, ch }), h('span', null, tr('Sekunden offline'))) : null),
                        S.offline === 'frei'
                            ? tr('Wer offline geht, zählt weiter als im Spiel – die Runde wartet, bis er zurückkommt oder sie anders endet (Zeitlimit, „Runde stoppen“).')
                            : tr('Bis dahin zählt er noch mit und kann zurückkommen. Kommt er später, schaut er zu.'), HELP_DP.offline)
                ] : h('div', { class: 'hint' }, tr('Ohne Siegbedingung endet die Runde über das Zeitlimit, „Runde beenden“ im Ablauf oder „Runde stoppen“.'))
            ]),

            spielBox('schutzzeit', tr('Schutzzeit'), an(sp.schutzzeit.an, sp.schutzzeit.an ? tr`${sp.schutzzeit.sekunden} s` : null), HELP_DP.schutzzeit, [
                checkInput(sp.schutzzeit, 'an', tr('Am Anfang kein PvP'), { ch, after: redraw }),
                sp.schutzzeit.an ? field(tr('Dauer'), h('div', { class: 'range-input' }, numInput(sp.schutzzeit, 'sekunden', { min: 1, step: 10, width: 80, ch }), h('span', null, tr('Sekunden ab Rundenstart'))),
                    vAtLeast('1.21.9') ? tr('Danach wird PvP eingeschaltet (Spielregel „pvp“).') : tr`In ${versionLabel()} gibt es die Spielregel „pvp“ noch nicht – stattdessen schützt Widerstand V vor jedem Schaden.`) : null
            ]),

            spielBox('zeitlimit', tr('Zeitlimit & Sudden Death'), an(Z.an, Z.an ? tr`${Z.minuten} Min.` : null), HELP_DP.zeitlimit, [
                checkInput(Z, 'an', tr('Die Runde hat ein Zeitlimit'), { ch, after: redraw }),
                Z.an ? [
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:8px' },
                        field(tr('Nach'), h('div', { class: 'range-input' }, numInput(Z, 'minuten', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Minuten')))),
                        field(tr('Dann'), seg(Z, 'ende', [['suddendeath', tr('Sudden Death')], ['kills', tr('Sieger nach Kills')], ['unentschieden', tr('Unentschieden')]], { ch, after: redraw }))),
                    Z.ende === 'suddendeath' ? h('div', null,
                        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                            checkInput(Z, 'leuchten', tr('Alle leuchten'), { ch }),
                            checkInput(Z, 'keineRegen', tr('Keine natürliche Heilung'), { ch }),
                            checkInput(Z, 'grenze', tr('Weltgrenze schrumpft'), { ch, after: redraw })),
                        Z.grenze ? h('div', { class: 'range-input', style: 'margin-top:6px' }, h('span', null, tr('auf')), numInput(Z, 'groesse', { min: 1, step: 1, width: 80, ch }),
                            h('span', null, tr('Blöcke in')), numInput(Z, 'dauer', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Sekunden')),
                            selectInput(Z, 'grenzeDim', [['', tr('Dimension wie Baustein „Weltgrenze“')], ...DIMENSIONS], { ch, style: 'width:auto' })) : null,
                        h('div', { class: 'hint' }, tr('Die Runde läuft weiter, bis die Siegbedingung greift.'))) : null,
                    Z.ende === 'kills' ? h('div', { class: 'hint' }, tr('Wer in dieser Runde die meisten Kills hat, gewinnt – bei Teams das Team mit den meisten Kills zusammen.')) : null,
                    checkInput(A, 'bossbarZeit', tr('Restzeit als Bossbar oben anzeigen'), { ch })
                ] : null
            ]),

            spielBox('anzeige', tr('Anzeige'), an(!!(A.seitenleiste || A.liste)), HELP_DP.anzeigeSpiel, [
                h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                    field(tr('Seitenleiste (rechts)'), selectInput(A, 'seitenleiste', ANZEIGE_WERTE, { ch, style: 'width:auto' })),
                    field(tr('Spielerliste (Tab)'), selectInput(A, 'liste', ANZEIGE_WERTE.filter(([k]) => k !== 'uebrig'), { ch, style: 'width:auto' }))),
                h('div', { class: 'hint' }, tr('Die Restzeit-Bossbar stellst du beim Zeitlimit ein, die Raid-Bossbar bei jedem Ereignis.'))
            ]),

            spielBox('kills', tr('Belohnung für Kills'), an(K.an), HELP_DP.killBelohnung, [
                checkInput(K, 'an', tr('Wer einen Spieler tötet, bekommt eine Belohnung'), { ch, after: redraw }),
                K.an ? [
                    h('div', { class: 'field', style: 'margin-top:8px' }, checkInput(K, 'heilen', tr('Heilen (etwa 4 Herzen) und satt machen'), { ch })),
                    h('div', { class: 'section-label' }, tr('Items')), itemList(K.items, redraw, tr('Belohnung für einen Kill')),
                    h('div', { class: 'section-label', style: 'margin-top:10px' }, tr('Effekte')), effectRows(K.effekte, redraw),
                    h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Kopfgeld')),
                    checkInput(K, 'kopfgeld', tr('Kopfgeld auf den Spieler mit den meisten Kills'), { ch, after: redraw }),
                    K.kopfgeld ? h('div', null,
                        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:6px' },
                            field(tr('Ab'), h('div', { class: 'range-input' }, numInput(K, 'kopfgeldAb', { min: 1, step: 1, width: 60, ch }), h('span', null, tr('Kills')))),
                            h('div', { class: 'field gen-bool' }, checkInput(K, 'kopfgeldLeuchten', tr('Gesuchter leuchtet'), { ch }))),
                        h('div', { class: 'hint' }, tr('Wer den Gesuchten tötet, bekommt zusätzlich:')),
                        itemList(K.kopfgeldItems, redraw, tr('Kopfgeld'))) : null
                ] : null
            ]),

            spielBox('ortung', tr('Ortung von Gegnern'), an(!!O.art, { leuchten: tr('Leuchten'), kompass: tr('Kompass') }[O.art]), HELP_DP.ortung, [
                seg(O, 'art', [['', tr('Aus')], ['leuchten', tr('Alle leuchten kurz')], ['kompass', tr('Kompass zum nächsten Gegner')]], { ch, after: redraw }),
                O.art ? h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px;margin-top:8px' },
                    field(tr('Ab Minute'), numInput(O, 'ab', { min: 0, step: 1, width: 70, ch }), tr('nach Rundenstart')),
                    O.art === 'leuchten' ? [
                        field(tr('Alle'), h('div', { class: 'range-input' }, numInput(O, 'alle', { min: 5, step: 5, width: 70, ch }), h('span', null, tr('Sekunden')))),
                        field(tr('Für'), h('div', { class: 'range-input' }, numInput(O, 'dauer', { min: 1, step: 1, width: 60, ch }), h('span', null, tr('Sekunden'))))
                    ] : h('div', { class: 'hint', style: 'align-self:center' }, tr('Der Kompass liegt in Schnellleisten-Platz 9 und zeigt immer auf den nächsten Gegner.'))) : null
            ]),

            spielBox('lobby', tr('Lobby'), an(sp.lobby.an, sp.lobby.an ? tr`ab ${sp.lobby.min} Spielern` : null), HELP_DP.lobby, [
                checkInput(sp.lobby, 'an', tr('Lobby, solange keine Runde läuft'), { ch, after: redraw }),
                sp.lobby.an ? [
                    field(tr('Lobby-Punkt'), lobbyPunktRow(sp.lobby, ch, redraw), tr('Dorthin kommen die Spieler, im Abenteuermodus ohne Schaden und Hunger. Auf der Karte setzt du ihn mit dem Punkt-Werkzeug.')),
                    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:14px' },
                        field(tr('Start ab'), h('div', { class: 'range-input' }, numInput(sp.lobby, 'min', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Spielern, wenn alle bereit sind')))),
                        field(tr('Countdown'), h('div', { class: 'range-input' }, numInput(sp.lobby, 'countdown', { min: 1, step: 1, width: 70, ch }), h('span', null, tr('Sekunden'))))),
                    h('div', { class: 'hint' }, sp.kits.some(k => k.waehlbar)
                        ? tr`Im Chat klicken die Spieler auf „Bereit“ und wählen ein Kit (${sp.kits.filter(k => k.waehlbar).length} wählbar).`
                        : tr('Im Chat klicken die Spieler auf „Bereit“. Kits zum Auswählen markierst du oben unter „Startausrüstung“.'))
                ] : h('div', { class: 'hint' }, tr('Ohne Lobby startet die Runde über den Panel-Knopf oder /function … :start.'))
            ]),

            spielBox('verboten', tr('Verbotene Items'), an(sp.verboten.items.length > 0, sp.verboten.items.length ? tr`${sp.verboten.items.length} Items` : tr('keine')), HELP_DP.verboten, [
                h('div', { class: 'chips' }, sp.verboten.items.map((id, i) => h('span', { class: 'chip' }, icon(id), itemName(id),
                    h('button', { class: 'chip-x', title: tr('Entfernen'), onclick: () => { sp.verboten.items.splice(i, 1); redraw(); } }, '×')))),
                h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:6px' },
                    h('button', { class: 'btn btn-small', onclick: () => openItemPicker({ title: tr('Verbotene Items'), multi: true, onPick: ids => {
                        for (const id of [].concat(ids)) if (!sp.verboten.items.includes(id)) sp.verboten.items.push(id);
                        redraw();
                    } }) }, tr('+ Items')),
                    [['ender_pearl', tr('Enderperlen')], ['totem_of_undying', tr('Totems')], ['elytra', tr('Elytren')], ['enchanted_golden_apple', tr('Verzauberte Goldäpfel')]]
                        .filter(([id]) => !sp.verboten.items.includes(id))
                        .map(([id, l]) => h('button', { class: 'btn btn-small btn-ghost', onclick: () => { sp.verboten.items.push(id); redraw(); } }, '+ ' + l))),
                h('div', { class: 'hint' }, tr('Werden Spielern während der Runde abgenommen und liegen gelassene gelöscht.'))
            ]));
        const on = [M.modus === 'teams', sp.runde.modus === 'serie', sp.kits.length, G.an, S.an, sp.schutzzeit.an, Z.an, A.seitenleiste || A.liste, K.an, O.art, sp.verboten.items.length, sp.lobby.an].filter(Boolean).length;
        return asmSection('spiel', tr('Spiel-Einstellungen'), tr`${on} von 12 aktiv`, body, HELP_DP.spiel);
    } finally {
        blockCh = prev;
    }
}

ASSEMBLY_SECTIONS.push({ key: 'spiel', order: 0.5, render: renderSpielSection });
