'use strict';

/* =====================================================================
 * Bereich Tags: Liste (Reihenfolge = Vorrang), Wirkungen als Sätze, wer den Tag hat
 *
 * Datenmodell und Übersetzung ins Datapack: welt/tags.js. Wirkungen stehen als Satz da, dessen Wörter sich ändern
 * lassen. Rückgängig kommt von selbst: Jedes Speichern vergleicht den Stand (kern/verlauf.js).
 * ===================================================================== */

let offenerTag = '';
const aktTag = () => tagById(offenerTag) || state.welt.tags[0] || null;
// Beim Tippen nur speichern und die Zahlen nachziehen, sonst die Seite neu zeichnen
const tagTippen = debounce(() => { saveState(); tagsNeu(); tagGiltNeu(); }, 200);
const tagNeuZeichnen = () => { saveState(); tagsNeu(); renderTagSeite(); };

function oeffneTag(id) { offenerTag = id; showView('tags'); }
function tagNeuUndOeffnen(extra = {}) {
    const t = tagAnlegen('', extra);
    saveState();
    oeffneTag(t.id);
    const ein = $('#tag-name');
    ein?.focus();
    ein?.select();
}
const tagDinge = t => tagStand().dinge.filter(d => dingTags(d.key).some(x => x.tag === t));
function tagZeigen(t) {
    const l = tagDinge(t), orte = t.orte.map(ortVon).filter(Boolean);
    Object.assign(mapUI, { licht: t.id, liste: false, tool: 'auswahl' });
    const dim = l[0]?.dim || orte[0]?.dim;
    if (dim) mapUI.dim = dim;
    showView('map');
    const hier = l.filter(d => d.dim === mapUI.dim);
    if (hier.length) karteHinZu(hier); else if (orte[0] && !orte[0].weit) karteAusschnitt(orte[0].box.x1, orte[0].box.z1, orte[0].box.x2, orte[0].box.z2, 10);
}

/* ---------- Kontextmenü ---------- */
function tagMenue(X, Y, t) {
    const l = tagDinge(t), i = state.welt.tags.indexOf(t);
    const schieben = n => mapEdit(() => { const tags = state.welt.tags; tags.splice(i, 1); tags.splice(n, 0, t); tagsNeu(); });
    menue(X, Y, [
        currentView() === 'tags' && aktTag() === t ? null : { text: tr('Öffnen'), tun: () => oeffneTag(t.id) },
        { text: tr('Auf der Karte zeigen'), tun: () => tagZeigen(t) },
        { text: tr('Alle auswählen'), rechts: nf(l.length), aus: !l.length, tun: () => karteWaehlen(l.map(d => d.key)) },
        { text: tr('Auf der Karte ausblenden'), haken: t.versteckt, tun: () => mapEdit(() => { t.versteckt = !t.versteckt; }) },
        '-',
        { text: tr('Farbe'), unter: [h('div', { class: 'tags', style: 'margin:4px 8px 6px;max-width:150px' }, TAG_FARBEN.map(f => h('button', { type: 'button', 'aria-label': f, style: `width:22px;height:22px;border:0;border-radius:5px;cursor:pointer;background:${f}`, onclick: () => { menueZu(); mapEdit(() => { t.farbe = f; tagsNeu(); }); } })))] },
        i > 0 ? { text: tr('Nach oben (geht vor)'), tun: () => schieben(i - 1) } : null,
        i < state.welt.tags.length - 1 ? { text: tr('Nach unten'), tun: () => schieben(i + 1) } : null,
        { text: tr('Duplizieren'), titel: tr('Kopiert die Wirkungen und die automatische Zuordnung'), tun: () => {
            const c = clone(t);
            c.name = t.name + tr(' (Kopie)');
            c.id = uniqueId(state.welt.tags, c.name);
            c.orte = [];
            mapEdit(() => { state.welt.tags.splice(i + 1, 0, c); tagsNeu(); offenerTag = c.id; });
        } },
        '-',
        { text: tr('Tag löschen'), rot: true, tun: () => tagWeg(t) }
    ], [schild(t)]);
}
function tagWeg(t) {
    mapEdit(() => { if (mapUI.licht === t.id) mapUI.licht = null; tagLoeschen(t); });
    melde(tr`Tag „${t.name}“ gelöscht`);
}

/* ---------- Sätze ---------- */
// Arten von Loot-Stellen: ein Wort, das ein Menü mit Haken öffnet
function artenWort(w, alle) {
    const text = w.arten.length ? w.arten.map(artLabel).join(', ') : alle;
    const vorhanden = new Set(tagStand().dinge.filter(d => d.k === 'loot').map(d => d.art));
    const arten = Object.keys(LOOT_ARTS).filter(a => vorhanden.has(a) || w.arten.includes(a) || !vorhanden.size);
    return h('button', { type: 'button', class: 'wort', 'aria-haspopup': 'menu', onclick: ev => menueAn(ev.currentTarget, [
        { text: alle, haken: !w.arten.length, tun: () => { w.arten = []; tagNeuZeichnen(); } }, '-',
        arten.map(a => h('label', { class: 'check m-arten' }, h('input', { type: 'checkbox', checked: w.arten.includes(a), onchange: e => { w.arten = e.target.checked ? [...w.arten, a] : w.arten.filter(x => x !== a); saveState(); tagsNeu(); } }), icon(LOOT_ARTS[a].icon), artLabel(a))),
        h('div', { style: 'padding:6px 9px' }, h('button', { type: 'button', class: 'btn btn-small', onclick: () => { menueZu(); renderTagSeite(); } }, tr('Fertig')))
    ]) }, text);
}
const zahlWort = (o, k, breite = 64, min = 1) => numInput(o, k, { min, step: 1, width: breite, ch: tagTippen });
const wahlWort = (o, k, opt) => selectInput(o, k, opt, { ch: () => {}, after: tagNeuZeichnen });

function lootSatz(w) {
    const lt = w.lootTable, n = w.nachfuellen, t = lt.mode === 'library' ? tableById(lt.value) : null;
    const nach = { v: !n.an ? '' : n.wiederholen ? 'immer' : 'einmal' };
    const behaelter = !w.arten.length || w.arten.includes('behaelter');
    return [
        h('div', { class: 'satz' }, artenWort(w, tr('Alle Loot-Stellen')), tr('bekommen'),
            h('select', { value: lt.mode === 'library' ? lt.value : '#custom', 'aria-label': tr('Loot-Table'), onchange: ev => {
                const v = ev.target.value;
                if (v === '#neu') { const neu = addTable(newTable(), false); lt.mode = 'library'; lt.value = neu?.id || state.tables[state.tables.length - 1].id; } else if (v === '#custom') lt.mode = 'custom'; else { lt.mode = 'library'; lt.value = v; }
                tagNeuZeichnen();
            } }, h('option', { value: '' }, tr('– Loot-Table wählen –')), state.tables.map(x => h('option', { value: x.id }, x.path || tableId(x))), h('option', { value: '#neu' }, tr('+ Neue Loot-Table')), h('option', { value: '#custom' }, tr('Eigene ID …'))),
            lt.mode === 'custom' ? textInput(lt, 'value', { ch: tagTippen, placeholder: 'minecraft:chests/simple_dungeon', style: 'width:250px' }) : null,
            wahlWort(w, 'wann', LOOT_WANN),
            w.wann === 'zeit' ? [zahlWort(w, 'zeit', 72), tr('Sekunden')] : null,
            w.wann === 'betritt' ? wahlWort(w, 'oft', [['einmal', tr('(einmal je Runde)')], ['immer', tr('(jedes Mal)')]]) : null,
            tr('und werden'),
            selectInput(nach, 'v', [['', tr('nicht nachgefüllt')], ['einmal', tr('einmal nachgefüllt, nach')], ['immer', tr('immer wieder nachgefüllt, alle')]], { ch: () => {}, after: () => { n.an = !!nach.v; n.wiederholen = nach.v === 'immer'; tagNeuZeichnen(); } }),
            n.an ? [zahlWort(n, 'nach', 72), tr('Sekunden')] : null),
        behaelter ? h('div', { class: 'satz' }, h('span', { style: 'color:var(--text-2)' }, tr('Truhen und Fässer')), wahlWort(w, 'befuellung', [['vanilla', tr('würfeln erst beim Öffnen (wie Vanilla)')], ['sofort', tr('werden sofort befüllt')]]), infoBtn(HELP_DP.befuellung, tr('Befüllung'))) : null,
        t ? h('div', null, h('button', { class: 'link-btn', onclick: () => { selectTable(t.id); showView('loot'); } }, tr`Loot-Table „${t.path || tableId(t)}“ bearbeiten`)) : null
    ];
}
const deckoSatz = w => h('div', { class: 'satz' }, artenWort(w, tr('Alle Loot-Stellen')), tr('sind nur Deko: nie befüllen, nicht als offen zählen'));
const MOB_SATZ = [['bleibt', tr('verschwinden nie')], ['neu', tr('erscheinen jede Runde neu')], ['ersetzen', tr('werden ersetzt durch')], ['entfernen', tr('werden entfernt')]];
const mobSatz = w => h('div', { class: 'satz' }, tr('Diese Mobs'), wahlWort(w, 'was', MOB_SATZ),
    w.was === 'ersetzen' ? regelMobWahl(w, tagTippen, tagNeuZeichnen) : null,
    w.was === 'bleibt' ? checkInput(w, 'zurueck', tr('und stehen zu Rundenbeginn wieder an ihrem Platz'), { ch: tagTippen }) : null,
    ['bleibt', 'neu'].includes(w.was) ? h('span', { class: 'range-input' }, h('span', null, tr('Team')), mobTeamWahl(w, tagTippen, tagNeuZeichnen), infoBtn(HELP_DP.mobTeam, tr('Team'))) : null);
function wellenSatz(w) {
    const list = state.welt.gebiete, g = gebietById(w.gebiet);
    return [
        h('div', { class: 'satz' }, tr('An jedem Ort mit diesem Tag erscheinen die Wellen'),
            h('select', { value: w.gebiet, 'aria-label': tr('Wellen'), onchange: ev => {
                if (ev.target.value === '#neu') {
                    const n = newGebietNamed(tr`Wellen ${list.length + 1}`);
                    n.vorlage = true;
                    list.push(n);
                    w.gebiet = n.id;
                } else w.gebiet = ev.target.value;
                tagNeuZeichnen();
            } }, h('option', { value: '' }, tr('– wählen –')), list.map(x => h('option', { value: x.id }, x.name || x.id)), h('option', { value: '#neu' }, tr('+ Neue Vorlage'))),
            wahlWort(w, 'wenn', WELLEN_WENN), w.wenn === 'zeit' ? [zahlWort(w, 'zeit', 72), tr('Sekunden')] : null),
        g ? h('div', null, h('button', { class: 'link-btn', onclick: () => openGebietEditor(g.id) }, tr`Wellen „${g.name || g.id}“ bearbeiten`), h('span', { class: 'hint' }, ' · ' + gebietSummary(g).split(' · ').slice(0, 2).join(' · '))) : null
    ];
}
// Mob-Spawning: was erscheint wie oft, und wann?
function spawnSatz(w, t) {
    const orte = t.orte.map(ortVon).filter(Boolean), nurBiome = orte.length > 0 && orte.every(o => o.art === 'biom');
    const summe = w.mobs.reduce((a, x) => a + ganz(x.gewicht, 0), 0);
    const dazu = l => { w.mobs.push(...l); tagNeuZeichnen(); };
    const mischen = ev => menueAn(ev.currentTarget, SPAWN_MISCHUNGEN.map(([l, m]) => ({ text: l, titel: m.map(x => mobTypName(x[0])).join(', '), tun: () => dazu(spawnMischung(m)) })));
    const normal = state.spiel?.regeln, aus = normal?.an && normal.werte.mobSpawn === 'aus';
    return [
        w.mobs.length ? [
            h('div', { class: 'satz' }, tr('Dort erscheinen laufend Mobs, höchstens'), zahlWort(w, 'max', 56), wahlWort(w, 'je', SPAWN_JE), h('span', null, tr('auf einmal,')), tr('alle'), zahlWort(w, 'takt', 56), tr('Sekunden eine Gruppe,'), wahlWort(w, 'wann', SPAWN_WANN)),
            h('div', { class: 'satz' }, tr('Sie kommen'), wahlWort(w, 'zeit', SPAWN_ZEIT), wahlWort(w, 'licht', SPAWN_LICHT), wahlWort(w, 'wo', SPAWN_WO), nurBiome ? null : wahlWort(w, 'da', SPAWN_DA)),
            h('div', { class: 'satz' }, tr('mindestens'), zahlWort(w, 'abstand', 56, 0), w.da === 'immer' && !nurBiome ? tr('Blöcke von Spielern entfernt') : [tr('und höchstens'), zahlWort(w, 'weit', 56, 4), tr('Blöcke von einem Spieler entfernt')])]
            : h('div', { class: 'satz' }, tr('Hier erscheint nichts, auch wenn außen herum oder im Biom Mobs erscheinen.')),
        w.mobs.length ? h('table', { class: 'spawn-mobs' }, h('thead', null, h('tr', null, h('th', null, tr('Mob')), h('th', { title: tr('Je größer die Zahl im Vergleich zu den anderen, desto öfter kommt dieser Mob') }, tr('Häufigkeit')), h('th', null, tr('Gruppe')), h('th'))),
            h('tbody', null, w.mobs.map((x, i) => {
                const anteil = h('span', { class: 'hint' }, summe ? `${Math.round(ganz(x.gewicht, 0) / summe * 100)} %` : '');
                return h('tr', null, h('td', null, h('span', { class: 'item-cell' }, icon(mobTypVon(x) ? mobKurz(mobTypVon(x)) + '_spawn_egg' : 'barrier'), regelMobWahl(x, tagTippen, tagNeuZeichnen))),
                    h('td', null, numInput(x, 'gewicht', { min: 0, step: 1, width: 58, ch: () => { tagTippen(); const s = w.mobs.reduce((a, y) => a + ganz(y.gewicht, 0), 0); anteil.closest('tbody').querySelectorAll('td:nth-child(2) .hint').forEach((el, k) => { el.textContent = s ? `${Math.round(ganz(w.mobs[k].gewicht, 0) / s * 100)} %` : ''; }); } }), ' ', anteil),
                    h('td', null, h('span', { class: 'range-input' }, numInput(x, 'von', { min: 1, step: 1, width: 50, ch: tagTippen }), h('span', null, tr('bis')), numInput(x, 'bis', { min: 1, step: 1, width: 50, ch: tagTippen }))),
                    h('td', null, h('button', { type: 'button', class: 'x-knopf', title: tr('Entfernen'), 'aria-label': tr('Entfernen'), onclick: () => { w.mobs.splice(i, 1); tagNeuZeichnen(); } }, '×')));
            }))) : null,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:8px' },
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => dazu([newSpawnMob(state.mobs[0] && !w.mobs.length ? { mob: state.mobs[0].id } : { vanilla: 'zombie' })]) }, tr('+ Mob')),
            h('button', { type: 'button', class: 'btn btn-small', 'aria-haspopup': 'menu', onclick: mischen }, tr('Mischung einfügen'))),
        w.mobs.length && !aus ? h('div', { class: 'hint', style: 'margin-top:8px' }, tr('Dazu kommt, was Minecraft selbst spawnt. Das lässt sich nur für die ganze Welt abschalten, nicht je Ort oder Biom.'), ' ',
            h('button', { type: 'button', class: 'link-btn', onclick: () => { normal.an = true; normal.werte.mobSpawn = 'aus'; tagNeuZeichnen(); melde(tr('Minecrafts eigenes Mob-Spawnen ist in der Runde aus')); } }, tr('In der Runde ausschalten'))) : null
    ];
}
// Eine Regel ohne eigenen Ort: gilt an jedem Ort mit dem Tag. Die Editoren arbeiten direkt auf der Wirkung.
function regelSatz(w, t) {
    const r = { id: '', name: w.name, an: true, ort: { ...newRegel().ort, art: '#tag' }, wenn: w.wenn, nur: w.nur, dann: w.dann, wieOft: w.wieOft };
    return h('div', { class: 'regel-edit' },
        regelZeile(tr('Name'), textInput(w, 'name', { ch: tagTippen, placeholder: tr('z. B. Willkommen in der Burg'), style: 'width:260px' })),
        regelZeile(tr('Wenn'), regelWennEditor(r, tagTippen, tagNeuZeichnen)),
        regelZeile(tr('Nur wenn'), regelNurEditor(r, tagTippen, tagNeuZeichnen)),
        regelZeile(tr('Dann'), regelDannEditor(r, tagTippen, tagNeuZeichnen)),
        regelZeile(tr('Wie oft'), seg(w.wieOft, 'art', REGEL_WIE_OFT, { ch: tagTippen, after: tagNeuZeichnen }),
            w.wieOft.art === 'immer' ? [h('span', { class: 'hint' }, tr('frühestens wieder nach')), sekFeld(w.wieOft, 'abkuehlung', tagTippen)] : null));
}

// Für wen gilt eine Wirkung gerade wirklich?
function giltText(t, w) {
    const st = tagStand();
    if (w.art === 'regel' && !tagRegelOrtsgebunden(w)) return tr('gilt einmal für die ganze Runde, ohne Ort');
    if (w.art === 'regel' || w.art === 'wellen' || w.art === 'spawn') {
        const o = t.orte.map(ortVon).filter(Boolean);
        return o.length ? tr`gilt an ${o.map(x => x.name).join(', ')} – jeder Ort für sich` : tr('wirkt erst, wenn dieser Tag an einem Ort klebt');
    }
    const feld = w.art === 'mob' ? 'mob' : w.art;
    const alle = tagDinge(t).filter(d => (w.art === 'mob' ? d.k === 'mob' : d.k === 'loot' && (!w.arten.length || w.arten.includes(d.art))));
    const gilt = alle.filter(d => dingFolge(d.key)[feld]?.wirkung === w).length;
    const wort = w.art === 'mob' ? tr('Mobs') : tr('Loot-Stellen');
    return alle.length ? tr`gilt für ${nf(gilt)} ${wort}` + (gilt < alle.length ? ' · ' + tr`${nf(alle.length - gilt)} regelt etwas Genaueres oder ein Tag weiter oben` : '') : tr`noch keine ${wort} mit diesem Tag`;
}
function tagGiltNeu() {
    const t = aktTag();
    if (currentView() !== 'tags' || !t) return;
    document.querySelectorAll('#tag-seite [data-wirkung]').forEach(el => { const w = t.tut.find(x => x.id === el.dataset.wirkung); if (w) el.textContent = giltText(t, w); });
}
function wirkungKarte(t, w, i) {
    const [, label, ic] = TAG_WIRKUNGEN.find(x => x[0] === w.art);
    const lt = w.art === 'loot' && w.lootTable.mode === 'library' ? tableById(w.lootTable.value) : null;
    const falsch = lt ? [...new Set(tagDinge(t).filter(d => d.k === 'loot' && dingFolge(d.key).loot?.wirkung === w).map(d => d.art))].filter(a => !tableFits(lt).includes(a)) : [];
    const weg = () => { t.tut.splice(i, 1); tagNeuZeichnen(); melde(tr`„${label}“ entfernt`); };
    return h('div', { class: 'karteik', ...kontext((X, Y) => menue(X, Y, [
        i > 0 ? { text: tr('Nach oben'), tun: () => { t.tut.splice(i, 1); t.tut.splice(i - 1, 0, w); tagNeuZeichnen(); } } : null,
        { text: tr('Duplizieren'), tun: () => { t.tut.splice(i + 1, 0, { ...clone(w), id: uid() }); tagNeuZeichnen(); } },
        { text: tr('In anderen Tag kopieren'), unter: () => tagWahl(z => { z.tut.push({ ...clone(w), id: uid() }); tagNeuZeichnen(); melde(tr`In „${z.name}“ kopiert`); }, { ohne: [t.id] }) }, '-',
        { text: tr('Entfernen'), rot: true, tun: weg }])) },
    icon(ic), h('div', null,
        { loot: () => lootSatz(w), deko: () => deckoSatz(w), mob: () => mobSatz(w), wellen: () => wellenSatz(w), spawn: () => spawnSatz(w, t), regel: () => regelSatz(w, t) }[w.art](),
        falsch.length ? h('div', { class: 'cond-warn' }, tr`Die Loot-Table passt zu ${tableFitsLabel(lt)} – nicht zu ${falsch.map(artLabel).join(', ')}.`) : null,
        h('div', { class: 'gilt', 'data-wirkung': w.id }, giltText(t, w))),
    h('button', { type: 'button', class: 'x-knopf', title: tr('Entfernen'), 'aria-label': tr('Entfernen'), onclick: weg }, '×'));
}
// Fertige Zusammenstellungen: [Name, Bild, Beschreibung, bauen()]
const WIRKUNG_VORLAGEN = [
    [tr('Begrüßung beim Betreten'), 'oak_sign', () => { const w = newWirkung('regel'); w.name = tr('Willkommen'); w.dann.push({ ...newDann('nachricht'), text: { de: 'Willkommen', en: 'Welcome' }, wer: 'ort' }); return w; }],
    [tr('Schutzzone'), 'shield', () => { const w = newWirkung('regel'); w.name = tr('Schutzzone'); Object.assign(w.wenn, { art: 'da', da: 1 }); w.wieOft = { art: 'immer', abkuehlung: 0 }; w.dann.push({ ...newDann('effekt'), effekt: 'resistance', sekunden: 2, staerke: 5, wer: 'ort' }); return w; }],
    [tr('Heilender Ort'), 'glistering_melon_slice', () => { const w = newWirkung('regel'); w.name = tr('Heilung'); Object.assign(w.wenn, { art: 'da', da: 2 }); w.wieOft = { art: 'immer', abkuehlung: 0 }; w.dann.push({ ...newDann('effekt'), effekt: 'regeneration', sekunden: 3, staerke: 1, wer: 'ort' }); return w; }]
];
function wirkungDazu(ev, t) {
    const dazu = w => { t.tut.push(w); tagNeuZeichnen(); };
    menueAn(ev.currentTarget, [
        TAG_WIRKUNGEN.map(([k, l, ic, desc]) => ({ el: h('span', { class: 'm-zwei' }, icon(ic), h('span', null, l, h('small', null, desc))), tun: () => dazu(newWirkung(k)) })), '-',
        WIRKUNG_VORLAGEN.map(([l, ic, bauen]) => ({ el: h('span', { class: 'm-zwei' }, icon(ic), h('span', null, l)), rechts: tr('Vorlage'), tun: () => dazu(bauen()) }))]);
}

/* ---------- Wer hat diesen Tag? ---------- */
function tagWer(t) {
    const st = tagStand(), hand = [], ohne = [];
    for (const d of st.dinge) {
        if (dingTags(d.key).some(x => x.tag === t && x.weg === 'hand')) hand.push(d);
        const o = d.k === 'mob' ? state.welt.mobTags[d.obj.uuid]?.ohne : d.obj.ohneTags;
        if (o?.includes(t.id)) ohne.push(d);
    }
    const x = (titel, tun) => h('button', { type: 'button', class: 'x-knopf', title: titel, 'aria-label': titel, onclick: tun }, '×');
    const orte = st.orte.liste.filter(o => !t.orte.includes(o.key));
    return [
        t.auto.map((f, i) => h('div', { class: 'w-zeile' }, h('span', null, h('span', { style: 'color:var(--text-2)' }, tr('Automatisch: ')), h('button', { type: 'button', class: 'wort', onclick: () => filterFenster(tr('Wer bekommt den Tag von selbst?'), f, neu => { t.auto[i] = neu; tagNeuZeichnen(); }, { tags: false, ausschnitt: false }) }, filterText(f) || tr('alles'))),
            h('span', { class: 'zahl' }, nf(filterTreffer(f, null, { tags: false }).length)), x(tr('Zuordnung entfernen'), () => { t.auto.splice(i, 1); tagNeuZeichnen(); }))),
        t.orte.map(ortVon).filter(Boolean).map(o => h('div', { class: 'w-zeile' }, h('span', { class: 'farbe', style: `--c:${o.farbe}` }), h('button', { type: 'button', class: 'link-btn', onclick: () => ortZeigenVon(o.key) }, tr`Alles in ${o.name}`), h('span', { class: 'hint' }, [ORT_ART[o.art], ortHoeheText(o)].filter(Boolean).join(' · ')),
            h('span', { class: 'zahl' }, o.daten === false ? '' : nf(ortDinge(o).length)), x(tr('Ort entfernen'), () => { ortTagSetzen(o.key, t.id, false); tagNeuZeichnen(); }))),
        hand.length ? h('div', { class: 'w-zeile' }, h('span', null, tr('Von Hand auf der Karte')), h('span', { class: 'zahl' }, nf(hand.length)), h('button', { type: 'button', class: 'btn btn-small', onclick: () => karteWaehlen(hand.map(d => d.key)) }, tr('Zeigen'))) : null,
        ohne.length ? h('div', { class: 'w-zeile' }, h('span', null, tr('Von Hand ausgenommen')), h('span', { class: 'zahl' }, nf(ohne.length)), h('button', { type: 'button', class: 'btn btn-small', onclick: () => karteWaehlen(ohne.map(d => d.key)) }, tr('Zeigen')),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => {
                for (const d of ohne) {
                    if (d.k === 'loot') { d.obj.ohneTags = d.obj.ohneTags.filter(id => id !== t.id); if (!d.obj.ohneTags.length) delete d.obj.ohneTags; } else { const e = state.welt.mobTags[d.obj.uuid]; e.ohne = e.ohne.filter(id => id !== t.id); if (!e.ohne.length && !e.mit.length) delete state.welt.mobTags[d.obj.uuid]; }
                }
                tagNeuZeichnen();
            } }, tr('Zurücknehmen'))) : null,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:12px' },
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => filterFenster(tr('Wer bekommt den Tag von selbst?'), newFilter(), f => { t.auto.push(f); tagNeuZeichnen(); }, { tags: false, ausschnitt: false }) }, tr('+ Automatisch zuordnen')),
            h('button', { type: 'button', class: 'btn btn-small', onclick: ev => menueAn(ev.currentTarget, [
                h('div', { class: 'm-rollt' }, orte.sort((a, b) => a.name.localeCompare(b.name)).map(o => h('button', { type: 'button', class: 'm', onclick: () => { menueZu(); ortTagSetzen(o.key, t.id, true); tagNeuZeichnen(); } }, h('span', { class: 'farbe', style: `--c:${o.farbe}` }), o.name, h('span', { class: 'rechts' }, ortHoeheText(o) || ORT_ART[o.art])))),
                orte.length ? '-' : null,
                { text: tr('Biom'), unter: () => biomWahl(b => { const da = state.welt.biome.find(q => !q.alle && q.biome.length === 1 && q.biome[0] === b) || biomAnlegen([b]); ortTagSetzen('b~' + da.id, t.id, true); tagNeuZeichnen(); }) },
                { text: tr('Neuen Ort zeichnen'), tun: () => { mapUI.als = 'zone'; setMapTool('rechteck'); } }]) }, tr('+ Ort')),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => showView('map') }, tr('Auf der Karte vergeben')))
    ];
}
const ortZeigenVon = key => { showView('map'); ortZeigen(key); };

/* ---------- Kleine Karte ---------- */
function miniMalen(c, t) {
    const W = c.clientWidth, H = c.clientHeight, q = devicePixelRatio || 1;
    if (!W) return;
    c.width = W * q; c.height = H * q;
    const g = c.getContext('2d');
    g.scale(q, q);
    const dinge = tagDinge(t), orte = t.orte.map(ortVon).filter(x => x && !x.weit), dim = dinge[0]?.dim || orte[0]?.dim || OVERWORLD;
    const l = dinge.filter(d => d.dim === dim), o = orte.filter(x => x.dim === dim), welt = weltModell && dim === OVERWORLD ? weltModell : null;
    let x1 = Infinity, x2 = -Infinity, z1 = Infinity, z2 = -Infinity;
    const dazu = (a, b, e, f) => { x1 = Math.min(x1, a); x2 = Math.max(x2, b); z1 = Math.min(z1, e); z2 = Math.max(z2, f); };
    l.forEach(d => dazu(d.x, d.x, d.z, d.z));
    o.forEach(x => dazu(x.box.x1, x.box.x2, x.box.z1, x.box.z2));
    if (x1 === Infinity) { if (!welt) return; dazu(welt.x1, welt.x2, welt.z1, welt.z2); }
    x1 -= 30; x2 += 30; z1 -= 18; z2 += 18;
    const s = Math.min(W / (x2 - x1), H / (z2 - z1)), ox = W / 2 - (x1 + x2) / 2 * s, oz = H / 2 - (z1 + z2) / 2 * s;
    if (welt) {
        const b = wmBildCache(welt, null, 16), bild = document.createElement('canvas');
        bild.width = b.W; bild.height = b.H;
        bild.getContext('2d').putImageData(new ImageData(b.px, b.W, b.H), 0, 0);
        g.drawImage(bild, welt.x1 * s + ox, welt.z1 * s + oz, b.W * s, b.H * s);
        g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--welt-schleier');
        g.fillRect(0, 0, W, H);
    }
    g.lineWidth = 1.5;
    g.save();
    g.setTransform(q * s, 0, 0, q * s, q * ox, q * oz);
    for (const x of o) if (x.art === 'biom') biomMalen(g, x.obj, 0.5);
    g.restore();
    for (const x of o) if (x.art !== 'biom') { g.strokeStyle = x.farbe; g.strokeRect(x.box.x1 * s + ox, x.box.z1 * s + oz, (x.box.x2 - x.box.x1 + 1) * s, (x.box.z2 - x.box.z1 + 1) * s); }
    g.fillStyle = t.farbe;
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.lineWidth = 1;
    for (const d of l) { g.beginPath(); g.arc(d.x * s + ox, d.z * s + oz, 2.6, 0, 7); g.fill(); g.stroke(); }
}

/* ---------- Seite ---------- */
function renderTagSeite() {
    const el = $('#tag-seite');
    if (!el) return;
    const tags = state.welt.tags, t = aktTag(), st = tagStand();
    const alt = el.querySelector('.inhalt'), rollt = alt && el.dataset.tag === (t?.id || '') ? alt.scrollTop : 0;
    el.dataset.tag = t?.id || '';
    const zeilen = tags.map((x, i) => {
        const b = h('div', { class: 'zeile zieh' + (x === t ? ' an' : ''), draggable: 'true', role: 'button', tabindex: 0,
            onclick: () => { offenerTag = x.id; renderTagSeite(); }, onkeydown: ev => { if (ev.key === 'Enter') { offenerTag = x.id; renderTagSeite(); } }, ...kontext((X, Y) => tagMenue(X, Y, x)),
            ondragstart: ev => ev.dataTransfer.setData('text/plain', String(i)), ondragover: ev => { ev.preventDefault(); b.classList.add('ziel'); }, ondragleave: () => b.classList.remove('ziel'),
            ondrop: ev => {
                ev.preventDefault();
                const v = Number(ev.dataTransfer.getData('text/plain'));
                b.classList.remove('ziel');
                if (v === i || !tags[v]) return;
                const [m] = tags.splice(v, 1);
                tags.splice(v < i ? i - 1 : i, 0, m);
                tagNeuZeichnen();
                melde(tr('Reihenfolge geändert'));
            } }, schild(x), h('span', { class: 'zahl' }, nf(st.zahl[x.id] || 0)));
        return b;
    });
    const inhalt = h('div', { class: 'inhalt' });
    el.replaceChildren(h('div', { class: 'liste' },
        h('div', { class: 'ab-kopf' }, tr('Tags'), h('button', { type: 'button', class: 'rechts', title: tr('Neuer Tag'), 'aria-label': tr('Neuer Tag'), onclick: () => tagNeuUndOeffnen() }, '+')),
        tags.length > 1 ? h('p', null, tr('Hat etwas mehrere Tags, gewinnt der obere. Zum Umsortieren ziehen.')) : null, zeilen), inhalt);
    if (!t) {
        inhalt.append(h('div', { class: 'leer-seite' }, h('h2', { style: 'margin-top:0' }, tr('Ein Tag sagt, was mit den Dingen passiert')),
            h('p', null, tr('Du klebst ihn auf der Karte an Truhen, Mobs und ganze Orte. Hier legst du fest, was er bewirkt: welcher Loot hineinkommt, ob Mobs jede Runde neu erscheinen, was beim Betreten passiert.')),
            h('div', { class: 'row', style: 'gap:8px;margin-top:16px' }, h('button', { class: 'btn btn-primary', onclick: () => tagNeuUndOeffnen() }, tr('Ersten Tag anlegen')), h('button', { class: 'btn', onclick: () => showView('map') }, tr('Zur Karte')))));
        return;
    }
    const n = st.zahl[t.id] || 0;
    const mini = h('canvas', { class: 'mini-karte', title: tr('Auf der Karte zeigen'), onclick: () => tagZeigen(t) });
    inhalt.append(
        h('div', { class: 't-kopf' },
            h('span', { class: 'tag gross', style: `--c:${t.farbe}` }, h('input', { type: 'text', id: 'tag-name', value: t.name, 'aria-label': tr('Name des Tags'), title: tr('Klick zum Umbenennen'), spellcheck: 'false',
                onkeydown: ev => { if (ev.key === 'Enter') ev.target.blur(); }, onchange: ev => { const neu = ev.target.value.trim(); if (neu) { tagUmbenennen(t, neu); offenerTag = t.id; } tagNeuZeichnen(); } })),
            h('input', { type: 'color', class: 'color-input', value: t.farbe, 'aria-label': tr('Farbe'), title: tr('Farbe'), onchange: ev => { t.farbe = ev.target.value; tagNeuZeichnen(); } }),
            h('span', { class: 'spacer' }), h('button', { class: 'btn', onclick: () => tagZeigen(t) }, tr('Auf der Karte zeigen')),
            h('button', { class: 'btn', 'aria-label': tr('Mehr'), title: tr('Mehr'), onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); tagMenue(r.left, r.bottom + 5, t); } }, '···')),
        h('h2', null, tr('Was passiert damit?')),
        h('p', null, t.tut.length ? tr('Die hervorgehobenen Wörter kannst du ändern.') : tr('Noch nichts. Füge hinzu, was mit allem passieren soll, das diesen Tag hat.')),
        ...t.tut.map((w, i) => wirkungKarte(t, w, i)),
        h('button', { type: 'button', class: 'btn', style: 'margin-top:12px', onclick: ev => wirkungDazu(ev, t) }, tr('+ Etwas hinzufügen')),
        h('h2', null, tr('Wer hat diesen Tag?')),
        h('p', null, tr`${nf(n)} Dinge` + (t.orte.length ? ' · ' + (t.orte.length === 1 ? tr('1 Ort') : tr`${t.orte.length} Orte`) : '') + '. ' + tr('Automatisch gilt auch für alles, was mit dem nächsten Welt-Export dazukommt.')),
        h('div', null, tagWer(t)),
        n || t.orte.length ? mini : '',
        t.tut.some(w => w.art === 'loot') ? h('p', { class: 'hint', style: 'margin-top:12px' }, tr('Von Hand befüllen: '), h('code', null, `/function ${dpNamespace()}:loot/kategorie/${t.id}`)) : '');
    inhalt.scrollTop = rollt;
    if (mini.isConnected) requestAnimationFrame(() => miniMalen(mini, t));
}

function initTagSeite() { viewRenderers.tags = renderTagSeite; }
