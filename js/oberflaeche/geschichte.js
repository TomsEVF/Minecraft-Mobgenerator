'use strict';

/* =====================================================================
 * Seite „Geschichte“: Hintergrund schreiben, Ideen holen, Entwürfe ansehen, ändern und übernehmen
 * (was dahinter passiert, steht in geschichte/geschichte.js)
 *
 * Fragen laufen weiter, wenn man die Seite wechselt. Neu gezeichnet wird immer nur die Karte, die sich ändert,
 * damit man währenddessen an einer anderen weiterschreiben kann.
 * ===================================================================== */
// läuft gerade: { stop: AbortController, was: 'ideen' | 'entwurf', id, offen: [IDs], n, von, seit }
const geschUI = { auf: new Set(), lauf: null, meldung: '', fehler: {}, uhr: 0, leitung: null };
const geschDa = () => currentView() === 'story';
const geschCh = () => saveState();
const geschTypLabel = a => GESCH_ARTEN.find(x => x[0] === a)[1];

function initGeschichte() {
    geschUI.leitung = vorsLeitung(() => { if (geschDa()) geschSteuerung(); });
    viewRenderers.story = renderGeschichte;
}
function renderGeschichte() {
    const g = state.geschichte;
    if (!geschUI.leitung.st.gesucht || (geschUI.leitung.st.fehler && !geschUI.lauf)) geschUI.leitung.suchen();
    $('#geschichte').replaceChildren(
        h('h1', null, tr('Geschichte')),
        h('p', null, tr('Worum geht es in deiner Welt? Die Geschichte bleibt im Hintergrund: Sie steht nur im Projekt, nicht im Datapack, und sorgt dafür, dass Orte, Mobs, Loot und Ereignisse zusammenpassen.')),
        h('textarea', { class: 'gesch-text', rows: 9, 'aria-label': tr('Geschichte'), value: g.text, placeholder: tr('z. B. Die Burg gehörte einst Fürst Aldric. Seit dem Bergwerksunglück ist er verschwunden, und seine Wache ist nie abgezogen. Unter der Kapelle liegt noch immer, was die Bergleute gefunden haben …'), oninput: ev => { g.text = ev.target.value; geschCh(); geschZaehler(); geschKnopf(); } }),
        h('div', { class: 'hint', id: 'gesch-zaehler' }),
        h('h2', null, tr('Entwürfe daraus'), infoBtn(HELP_DP.geschichte, tr('Geschichte'))),
        h('p', null, tr('Erst kommen kurze Ideen. Du streichst und änderst, was nicht passt, und nur das Angehakte wird ausgearbeitet. Ins Projekt kommt ein Entwurf erst, wenn du ihn übernimmst.')),
        h('div', { id: 'gesch-steuerung' }), h('div', { id: 'gesch-ideen' }));
    geschZaehler();
    geschSteuerung();
    geschListe();
}
function geschZaehler() {
    const n = state.geschichte.text.trim().length, el = $('#gesch-zaehler');
    if (el) el.textContent = n > GESCH_TEXT_MAX ? tr`${nf(n)} Zeichen. An das Modell gehen nur die ersten ${nf(GESCH_TEXT_MAX)}.` : n ? tr`${nf(n)} Zeichen` : '';
}

/* ---------- Ideen holen ---------- */
const geschBereit = () => !!state.geschichte.text.trim() && geschUI.leitung.bereit() && !geschUI.lauf;
function geschKnopf() {
    const k = $('#gesch-ideen-knopf');
    if (k) k.disabled = !geschBereit() || !state.geschichte.arten.length;
    for (const b of document.querySelectorAll('.gesch-braucht')) b.disabled = !geschBereit();
}
const geschZeit = () => { const l = geschUI.lauf; return l ? `${l.was === 'ideen' ? tr('Sucht Ideen …') : tr`Arbeitet aus: „${ideeById(l.id)?.name || ''}“ (${l.n} von ${l.von}) …`} ${Math.round((Date.now() - l.seit) / 1000)} s` : ''; };
function geschSteuerung() {
    const el = $('#gesch-steuerung'), g = state.geschichte, L = geschUI.leitung;
    if (!el) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input[type=text]') && geschUI.lauf) return;   // nicht unter den Fingern wegziehen
    const art = ([a, l, bild]) => h('label', { class: 'check gesch-art' }, h('input', { type: 'checkbox', checked: g.arten.includes(a), onchange: ev => { g.arten = GESCH_ARTEN.map(x => x[0]).filter(x => (x === a ? ev.target.checked : g.arten.includes(x))); geschCh(); geschKnopf(); } }), icon(bild), l);
    const offen = !L.bereit() && !L.st.sucht;
    el.replaceChildren(h('div', { class: 'gesch-kasten' },
        field(tr('Wofür?'), h('div', { class: 'row gesch-arten' }, GESCH_ARTEN.map(art))),
        g.arten.includes('ort') && !tagStand().orte.liste.length ? h('p', { class: 'hint' }, tr('Für Orte braucht die Karte zuerst Räume oder Bereiche. Entwürfe geben ihnen dann Namen und eine Beschreibung.')) : null,
        h('div', { class: 'grid-2' },
            field(tr('Wie viele?'), seg(g, 'menge', [['wenig', tr('Wenige')], ['mittel', tr('Einige')], ['viel', tr('Viele')]], { ch: geschCh })),
            field(tr('Besonderer Wunsch (freiwillig)'), textInput(g, 'wunsch', { ch: geschCh, placeholder: tr('z. B. nur für das Bergwerk, ein Boss am Ende') }))),
        h('details', { class: 'gesch-modell', open: offen || geschUI.modellOffen || null }, h('summary', { onclick: ev => { geschUI.modellOffen = !ev.target.closest('details').open; } }, tr`Sprachmodell: ${L.st.sucht ? tr('Sucht …') : offen ? tr('nicht eingerichtet') : L.name()}`), L.wahl(), ...L.felder()),
        h('p', { class: 'hint' }, tr`Gesendet werden die Geschichte und eine Übersicht des Projekts: Namen, Lage und Inhalt der Orte, Mobs, Loot-Tables, Wellen, Regeln und Tags. ${vors.mit === 'lokal' ? tr('Alles bleibt auf deinem Rechner.') : tr('Das geht an den Anbieter deines Programms.')}`, ' ',
            h('button', { class: 'link-btn', onclick: () => openModal({ title: tr('Das wird gesendet'), wide: true, body: h('pre', { class: 'gesch-frage' }, ideenFrage().system) }) }, tr('Ansehen'))),
        h('div', { class: 'row', style: 'gap:10px' },
            geschUI.lauf ? [h('span', { class: 'gesch-zeit', role: 'status' }, geschZeit()), h('button', { class: 'btn', onclick: geschAbbrechen }, tr('Abbrechen'))]
                : h('button', { class: 'btn btn-primary', id: 'gesch-ideen-knopf', onclick: geschIdeenHolen }, g.ideen.length ? tr('Weitere Ideen vorschlagen') : tr('Ideen vorschlagen')),
            !geschUI.lauf && !g.text.trim() ? h('span', { class: 'hint' }, tr('Schreib zuerst ein paar Sätze Geschichte.')) : null),
        geschUI.meldung ? h('p', { class: 'vors-meldung', role: 'alert' }, geschUI.meldung) : null));
    geschKnopf();
}
function geschAbbrechen() {
    const l = geschUI.lauf;
    if (!l) return;
    l.stop.abort();
    geschEnde();
}
function geschEnde() {
    const id = geschUI.lauf?.id;
    clearInterval(geschUI.uhr);
    geschUI.lauf = null;
    if (!geschDa()) return;
    geschSteuerung();
    if (id) geschKarteNeu(id);
    geschLeiste();
}
function geschAnfang(lauf) {
    // Der Stapel von „Rückgängig“ gehört zu genau einem Projekt: Ist es ein anderer, wurde inzwischen eines geöffnet
    geschUI.lauf = { stop: new AbortController(), seit: Date.now(), projekt: verlauf.zurueck, ...lauf };
    geschUI.meldung = '';
    geschUI.uhr = setInterval(() => { const z = $('.gesch-zeit'); if (z) z.textContent = geschZeit(); }, 1000);
    return geschUI.lauf;
}
const geschGilt = l => geschUI.lauf === l && l.projekt === verlauf.zurueck;
async function geschIdeenHolen() {
    if (!geschBereit()) return;
    const l = geschAnfang({ was: 'ideen' }), ctx = geschKontext(), frage = ideenFrage(ctx);
    geschSteuerung();
    try {
        const text = await vorsAnfrage(frage, geschUI.leitung.st.art, l.stop.signal);
        if (geschGilt(l)) {
            const neu = ideenLesen(text, ctx);
            verlaufPunkt();
            state.geschichte.ideen.push(...neu);
            saveState();
            toast(neu.length === 1 ? tr('1 neue Idee') : tr`${neu.length} neue Ideen`);
        }
    } catch (e) { if (!l.stop.signal.aborted) geschUI.meldung = vorsFehlerText(e); }
    if (geschUI.lauf !== l) return;
    geschEnde();
    if (geschDa()) geschListe();
}

/* ---------- Ausarbeiten ---------- */
async function geschAusarbeiten(ids) {
    if (!geschBereit()) return;
    const offen = ids.map(ideeById).filter(Boolean).sort((a, b) => GESCH_REIHE.indexOf(a.art) - GESCH_REIHE.indexOf(b.art)).map(i => i.id);
    const l = geschAnfang({ was: 'entwurf', von: offen.length, n: 0, id: '' });
    for (const id of offen) {
        const vorher = l.id;
        Object.assign(l, { id, n: l.n + 1, seit: Date.now() });
        delete geschUI.fehler[id];
        const i = ideeById(id);
        if (geschDa()) { geschSteuerung(); if (vorher) geschKarteNeu(vorher); geschKarteNeu(id); geschLeiste(); }
        if (!i || i.stand === 'drin') continue;
        try {
            const ctx = geschKontext(), text = await vorsAnfrage(entwurfFrage(i, ctx), geschUI.leitung.st.art, l.stop.signal);
            if (!geschGilt(l)) break;
            const ziel = ideeById(id);          // „Rückgängig“ tauscht die Objekte aus
            if (!ziel || ziel.stand === 'drin') continue;
            const entwurf = entwurfLesen(ziel, text, ctx);
            verlaufPunkt();
            Object.assign(ziel, { entwurf, stand: 'entwurf' });
            if (l.von === 1) geschUI.auf.add(id);       // mehrere: zugeklappt, sonst wird die Seite endlos
            saveState();
        } catch (e) {
            if (l.stop.signal.aborted) return;
            geschUI.fehler[id] = vorsFehlerText(e);
            if (e instanceof TypeError || e.bruecke) { geschUI.meldung = geschUI.fehler[id]; break; }   // Leitung weg: der Rest ginge auch nicht
        }
    }
    if (geschUI.lauf === l) geschEnde();
}
function geschNehmen(ids) {
    const drin = geschUebernehmen(ids);
    if (geschDa()) geschListe();
    melde(drin.length === 1 ? tr`„${drin[0].name}“ übernommen` : tr`${drin.length} Entwürfe übernommen`);
}

/* ---------- Liste ---------- */
function geschListe() {
    const el = $('#gesch-ideen'), g = state.geschichte;
    if (!el) return;
    el.replaceChildren(
        h('div', { id: 'gesch-leiste' }),
        ...GESCH_ARTEN.map(([a, titel, bild]) => {
            const l = g.ideen.filter(i => i.art === a);
            return h('section', { class: 'gesch-gruppe' },
                h('div', { class: 'gesch-gkopf' }, icon(bild), h('h3', null, titel), h('span', { class: 'hint' }, l.length || ''), h('span', { class: 'spacer' }),
                    h('button', { class: 'btn btn-small', onclick: () => { const i = newIdee({ art: a }); g.ideen.push(i); saveState(); geschListe(); $(`#idee-${i.id} input[type=text]`)?.focus(); } }, tr('+ Eigene Idee'))),
                l.map(geschKarte));
        }));
    geschLeiste();
}
function geschLeiste() {
    const el = $('#gesch-leiste'), g = state.geschichte;
    if (!el) return;
    const an = g.ideen.filter(i => i.an && i.stand === 'idee' && i.name.trim()), fertig = g.ideen.filter(i => i.stand === 'entwurf' && !entwurfFehlt(i));
    el.className = 'gesch-leiste';
    el.replaceChildren(...(g.ideen.length ? [
        h('button', { class: 'btn gesch-braucht' + (an.length ? ' btn-primary' : ''), hidden: !an.length || null, onclick: () => geschAusarbeiten(an.map(i => i.id)) }, an.length === 1 ? tr('1 Idee ausarbeiten') : tr`${an.length} Ideen ausarbeiten`),
        h('button', { class: 'btn', hidden: fertig.length < 2 || null, onclick: () => geschNehmen(fertig.map(i => i.id)) }, tr`Alle ${fertig.length} Entwürfe übernehmen`),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-small', hidden: !g.ideen.some(i => !i.an && i.stand === 'idee') || null, onclick: () => geschWeg(g.ideen.filter(i => !i.an && i.stand === 'idee')) }, tr('Nicht angehakte entfernen'))] : []));
    geschKnopf();
}
function geschWeg(liste) {
    verlaufPunkt();
    const weg = new Set(liste.map(i => i.id));
    state.geschichte.ideen = state.geschichte.ideen.filter(i => !weg.has(i.id));
    saveState();
    geschListe();
    melde(liste.length === 1 ? tr`„${liste[0].name || tr('Idee')}“ entfernt` : tr`${liste.length} Ideen entfernt`);
}
function geschKarteNeu(id) {
    const el = $('#idee-' + id), i = ideeById(id);
    if (el && i) el.replaceWith(geschKarte(i));
}
const geschOrtWahl = (i, ch) => {
    const l = [...tagStand().orte.liste].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    return h('select', { value: i.ort, 'aria-label': tr('Ort'), onchange: ev => { i.ort = ev.target.value; geschCh(); ch?.(); } },
        h('option', { value: '' }, i.art === 'ort' ? tr('Ort wählen …') : tr('kein Ort')), i.ort && !l.some(o => o.key === i.ort) ? h('option', { value: i.ort }, tr('Ort gelöscht')) : null, l.map(o => h('option', { value: o.key }, `${o.name} · ${ORT_ART[o.art]}`)));
};
function geschKarte(i) {
    const laeuft = geschUI.lauf?.id === i.id, neu = () => geschKarteNeu(i.id), fehler = geschUI.fehler[i.id];
    if (i.stand === 'drin') return h('div', { class: 'gesch-idee drin', id: 'idee-' + i.id },
        h('div', { class: 'gesch-zeile' }, h('span', { class: 'gesch-haken' }, '✓'), h('b', null, i.name), h('span', { class: 'hint' }, tr('Im Projekt')), h('span', { class: 'spacer' }),
            geschZiel(i) ? h('button', { class: 'btn btn-small', onclick: geschZiel(i) }, tr('Öffnen')) : null,
            h('button', { class: 'x-knopf', title: tr('Aus dieser Liste entfernen'), 'aria-label': tr`„${i.name}“ entfernen`, onclick: () => geschWeg([i]) }, '×')));
    const fehlt = i.stand === 'entwurf' ? entwurfFehlt(i) : '', mit = i.stand === 'entwurf' ? entwurfBraucht(i).filter(x => x.stand === 'entwurf') : [];
    return h('div', { class: 'gesch-idee' + (laeuft ? ' laeuft' : ''), id: 'idee-' + i.id },
        h('div', { class: 'gesch-zeile' },
            i.stand === 'idee' ? h('input', { type: 'checkbox', checked: i.an, 'aria-label': tr`„${i.name}“ ausarbeiten`, onchange: ev => { i.an = ev.target.checked; geschCh(); geschLeiste(); } }) : h('span', { class: 'badge green' }, tr('Entwurf')),
            textInput(i, 'name', { ch: () => { geschCh(); geschLeiste(); }, placeholder: tr('Name'), style: 'max-width:260px' }),
            i.art === 'mob' ? null : [geschOrtWahl(i, () => { neu(); geschLeiste(); }), ortVon(i.ort) ? h('button', { class: 'btn btn-small', title: tr('Den Ort auf der Karte zeigen'), onclick: () => ortZeigen(i.ort) }, tr('Zeigen')) : null],
            i.art === 'loot' && i.stand === 'idee' ? selectInput(i, 'fuer', [['truhe', tr('für Truhen')], ['mob', tr('Beute eines Mobs')]], { ch: geschCh, style: 'width:auto' }) : null,
            h('span', { class: 'spacer' }),
            laeuft ? h('span', { class: 'hint' }, tr('wird ausgearbeitet …')) : h('button', { class: 'x-knopf', title: tr('Idee entfernen'), 'aria-label': tr`„${i.name}“ entfernen`, onclick: () => geschWeg([i]) }, '×')),
        h('textarea', { rows: 1, class: 'gesch-satz', value: i.text, 'aria-label': tr('Worum geht es?'), placeholder: tr('Worum geht es? Ein Satz genügt.'), oninput: ev => { i.text = ev.target.value; geschCh(); } }),
        fehler ? h('p', { class: 'vors-meldung' }, fehler) : null,
        i.stand === 'entwurf' ? h('div', { class: 'gesch-entwurf' },
            h('details', { open: geschUI.auf.has(i.id) || null, ontoggle: ev => { if (ev.target.open) geschUI.auf.add(i.id); else geschUI.auf.delete(i.id); } },
                h('summary', null, geschKurz(i, i.entwurf)),
                { ort: geschOrt, mob: geschMob, loot: geschLoot, ereignis: geschEreignis }[i.art](i, i.entwurf, neu),
                i.entwurf.warum ? h('p', { class: 'hint' }, i.entwurf.warum) : null),
            i.entwurf.weg.length ? h('p', { class: 'hint' }, tr`Weggelassen: ${i.entwurf.weg.join(' · ')}`) : null,
            h('div', { class: 'row gesch-knoepfe' },
                h('button', { class: 'btn btn-primary btn-small', disabled: !!fehlt || null, onclick: () => geschNehmen([i.id]) }, tr('Übernehmen')),
                h('button', { class: 'btn btn-small gesch-braucht', disabled: !geschBereit() || null, onclick: () => geschAusarbeiten([i.id]) }, tr('Neu ausarbeiten')),
                h('button', { class: 'btn btn-small', onclick: () => { verlaufPunkt(); Object.assign(i, { stand: 'idee', entwurf: null, an: false }); saveState(); neu(); geschLeiste(); } }, tr('Verwerfen')),
                fehlt ? h('span', { class: 'hint' }, fehlt) : mit.length ? h('span', { class: 'hint' }, tr`Kommt mit: ${mit.map(x => `„${x.name}“`).join(', ')}`) : null)) : null);
}
// Wohin „Öffnen“ führt (null: gibt es nicht mehr)
function geschZiel(i) {
    const [art, id] = i.ziel.split(':');
    switch (i.art) {
        case 'ort': return ortVon(i.ziel) ? () => ortZeigen(i.ziel) : null;
        case 'loot': return tableById(i.ziel) ? () => { selectTable(i.ziel); showView('loot'); } : null;
        case 'mob': return mobEntryById(i.ziel) ? () => { state.currentMob = i.ziel; setMobFromEntry(); showView('mob'); } : null;
        case 'ereignis': return art === 'tag' ? (tagById(id) ? () => oeffneTag(id) : null) : regelById(id) ? () => openRegel(id) : null;
    }
    return null;
}

/* ---------- Entwürfe je Art ---------- */
// Ein Entwurf in einer Zeile (zugeklappt)
function geschKurz(i, e) {
    const mobs = l => l.map(x => `${x.anzahl}× ${x.mob.startsWith('minecraft:') ? mobName(MOB_BY_ID.get(x.mob.slice(10)) || { de: x.mob }) : x.mob.startsWith('idee:') ? ideeById(x.mob.slice(5))?.name || '?' : mobEntryLabel(mobEntryById(x.mob) || { id: '?' })}`);
    switch (i.art) {
        case 'ort': return `${e.name}: ${vorsZeile(e.info, 110)}${e.info.length > 110 ? ' …' : ''}`;
        case 'mob': return [mobName(MOB_BY_ID.get(e.mob.id)), e.mob.health ? tr`${e.mob.health} Leben` : '', ...Object.values(e.mob.equip).filter(Boolean).slice(0, 4).map(x => x.name.text || itemName(x.id))].filter(Boolean).join(' · ');
        case 'loot': { const l = e.table.pools.flatMap(p => p.entries).filter(x => x.kind === 'item'), eigen = l.filter(x => x.customName.text); return [tr`${l.length} Gegenstände`, ...[...eigen, ...l.filter(x => !x.customName.text)].slice(0, 5).map(entryTitle)].join(' · '); }
        case 'ereignis': return `${GESCH_WENN.find(w => w[0] === e.wenn)[1]}${['zeit', 'alle'].includes(e.wenn) ? ` (${fmtUhr(e.sekunden)})` : ''} → ${[...e.texte.map(t => `„${t.text}“`), ...mobs(e.mobs), ...e.wellen.map((w, k) => `${tr`Welle ${k + 1}`}: ${mobs(w.mobs).join(', ')}`)].join(' · ') || e.ton}`;
    }
    return '';
}
const geschZahlFeld = (o, k, extra) => numInput(o, k, { ch: geschCh, step: 1, width: 70, ...extra });
const geschX = (titel, tun) => h('button', { type: 'button', class: 'x-knopf', title: titel, 'aria-label': titel, onclick: () => { tun(); saveState(); } }, '×');

function geschOrt(i, e) {
    const o = ortVon(i.ort);
    return h('div', null,
        field(tr('Neuer Name'), textInput(e, 'name', { ch: geschCh, style: 'max-width:320px' }), o ? tr`Heißt bisher „${o.name}“` : null),
        field(tr('Beschreibung'), h('textarea', { rows: 3, value: e.info, oninput: ev => { e.info = ev.target.value; geschCh(); } }), tr('Notiz am Ort, im Spiel steht sie nicht.')),
        o?.obj.info ? h('p', { class: 'hint' }, tr`Ersetzt die bisherige Beschreibung: ${o.obj.info}`) : null);
}
function geschMob(i, e, neu) {
    const m = e.mob, md = MOB_BY_ID.get(m.id), attr = k => m.attrs.find(a => shortAttr(a.id) === k);
    const attrFeld = (k, titel, extra) => { const id = mobAttrOptions(md).find(([x]) => shortAttr(x) === k)?.[0]; return id ? field(titel, h('input', { type: 'number', step: 'any', style: 'width:90px', value: attr(k)?.base ?? '', placeholder: attrDefault(md, k) != null ? fmtNum(attrDefault(md, k)) : '', ...extra, oninput: ev => { m.attrs = m.attrs.filter(a => a.id !== id); if (ev.target.value !== '') m.attrs.push({ id, base: +ev.target.value }); geschCh(); } })) : null; };
    const beute = [['', tr('Normale Beute')], ...state.tables.filter(t => t.type === 'entity' || t.id === e.beute).map(t => [t.id, t.path]), ...state.geschichte.ideen.filter(x => x.art === 'loot' && x.fuer === 'mob' && x.stand !== 'drin').map(x => ['idee:' + x.id, tr`Entwurf „${x.name}“`])];
    const ref = geschRef(e.beute) || e.beute;
    return h('div', null,
        h('div', { class: 'gesch-felder' },
            field(tr('Name über dem Kopf'), textInput(m.name, 'text', { ch: geschCh })),
            field(tr('Farbe'), selectInput(m.name, 'color', [...GESCH_FARBEN, ...(GESCH_FARBEN.some(f => f[0] === m.name.color) ? [] : [[m.name.color, m.name.color]])], { ch: geschCh })),
            field(tr('Mob'), h('div', { class: 'item-cell gesch-mobart' }, icon(mobIconId(md)), mobName(md))),
            field(tr('Lebenspunkte'), geschZahlFeld(m, 'health', { min: 1, max: 1024, width: 90, placeholder: attrDefault(md, 'max_health') != null ? fmtNum(attrDefault(md, 'max_health')) : '' })),
            attrFeld('attack_damage', tr('Schaden')), attrFeld('movement_speed', tr('Tempo')), attrFeld('scale', tr('Größe')),
            field(tr('Beute'), h('select', { value: ref, onchange: ev => { e.beute = ev.target.value; saveState(); neu(); geschLeiste(); } }, beute.map(([v, l]) => h('option', { value: v }, l))))),
        slotsOf(md).length ? h('div', { class: 'gesch-zeilen' }, slotsOf(md).map(([platz, l]) => {
            const it = m.equip[platz], wahl = () => openItemPicker({ title: tr`${l}: Item wählen`, onPick: id => { m.equip[platz] = newItem(id); saveState(); neu(); } });
            return h('div', { class: 'w-zeile' }, h('span', { class: 'gesch-platz' }, l), it ? [icon(it.id), h('div', null, h('span', null, it.name.text || itemName(it.id), it.name.text ? h('span', { class: 'hint' }, ` · ${itemName(it.id)}`) : null, it.ench.length ? h('span', { class: 'hint' }, ' · ' + it.ench.map(x => `${enchName(x.id)} ${roman(x.lvl)}`).join(', ')) : null), it.lore.map(z => h('div', { class: 'vors-lore' }, z.text)))] : h('span', { class: 'hint' }, tr('leer')),
                h('span', { class: 'spacer' }), h('button', { class: 'btn btn-small', onclick: wahl }, it ? tr('Ändern') : tr('Wählen')), it ? geschX(tr`${l} leeren`, () => { delete m.equip[platz]; neu(); }) : null);
        })) : null,
        m.effects.length ? h('div', { class: 'tags gesch-effekte' }, m.effects.map((x, k) => h('span', { class: 'chip' }, `${effectOptions().find(o => o[0] === x.id)?.[1] || x.id} ${roman(x.level)}`, h('button', { type: 'button', title: tr('Entfernen'), 'aria-label': tr('Entfernen'), onclick: () => { m.effects.splice(k, 1); saveState(); neu(); } }, '×')))) : null,
        h('p', { class: 'hint' }, tr('Alles Weitere stellst du nach dem Übernehmen im Mob-Editor ein.')));
}
function geschLoot(i, e, neu) {
    const t = e.table, frei = ortLeereTruhen(i.ort), stellen = ortLootStellen(i.ort).length;
    return h('div', null,
        t.pools.map((p, k) => h('div', { class: 'vors-pool' },
            h('div', { class: 'row', style: 'gap:6px' }, h('span', { class: 'section-label' }, tr`Pool ${k + 1}`), geschZahlFeld(p.rolls, 'min', { min: 0, max: 27, width: 58 }), h('span', null, tr('bis')), geschZahlFeld(p.rolls, 'max', { min: 1, max: 27, width: 58 }), h('span', { class: 'hint' }, tr('× würfeln'))),
            h('table', { class: 'stats' }, h('tbody', null, p.entries.map(x => h('tr', { class: x.kind === 'empty' ? 'muted' : '' },
                h('td', null, h('div', { class: 'item-cell' }, entryIcon(x), h('div', null, h('span', null, entryTitle(x), x.potion ? ` (${POTIONS.get(x.potion)})` : '', vorsEnch(x) ? h('span', { class: 'hint' }, ' · ' + vorsEnch(x)) : null, x.customName.text ? h('span', { class: 'hint' }, ` · ${itemName(x.name)}`) : null),
                    x.lore.map((z, n) => h('div', { class: 'vors-lore' }, z.text, geschX(tr('Zeile entfernen'), () => { x.lore.splice(n, 1); neu(); })))))),
                h('td', { class: 'num' }, x.kind === 'empty' ? '' : countLabel(x) || '1'),
                h('td', { class: 'num' }, h('label', { class: 'gesch-gewicht', title: tr('Gewicht: Je höher, desto öfter') }, h('input', { type: 'number', min: 1, max: 1000, step: 1, value: x.weight, 'aria-label': tr('Gewicht'), onchange: ev => { x.weight = Math.max(1, Math.round(num(ev.target.value, 1))); saveState(); neu(); } }), fmtPct(vorsChance(p, x)))),
                h('td', null, geschX(tr('Eintrag entfernen'), () => { p.entries = p.entries.filter(y => y !== x); t.pools = t.pools.filter(y => y.entries.some(z => z.kind !== 'empty')); neu(); geschLeiste(); })))))))),
        !t.pools.length ? h('p', { class: 'hint' }, tr('Die Loot-Table ist leer.')) : null,
        t.type !== 'entity' && stellen ? checkInput(e, 'fuellen', tr`Die Truhen in „${ortVon(i.ort).name}“ damit füllen (neuer Tag, ${frei} von ${stellen} bekommen bisher nichts)`, { ch: geschCh }) : null);
}
function geschEreignis(i, e, neu) {
    const neuAlles = () => { saveState(); neu(); geschLeiste(); };
    const mobOpt = [...state.mobs.map(m => [m.id, mobEntryLabel(m)]), ...state.geschichte.ideen.filter(x => x.art === 'mob' && x.stand !== 'drin').map(x => ['idee:' + x.id, tr`Entwurf „${x.name}“`]), ...geschMobListe().map(m => ['minecraft:' + m.id, mobName(m)])];
    const mobZeile = (liste, x) => h('span', { class: 'satz gesch-mobzeile' }, geschZahlFeld(x, 'anzahl', { min: 1, max: 50, width: 54 }), '×',
        h('select', { value: x.mob.startsWith('idee:') ? geschRef(x.mob) || x.mob : x.mob, 'aria-label': tr('Mob'), onchange: ev => { x.mob = ev.target.value; neuAlles(); } }, mobOpt.map(([v, l]) => h('option', { value: v }, l))), geschX(tr('Mob entfernen'), () => { liste.splice(liste.indexOf(x), 1); e.wellen = e.wellen.filter(w => w.mobs.length); neuAlles(); }));
    const plus = liste => h('button', { class: 'btn btn-small', onclick: () => { liste.push({ mob: 'minecraft:zombie', anzahl: 2 }); neuAlles(); } }, tr('+ Mob'));
    const ohneOrt = !ortVon(i.ort) && geschBrauchtOrt(e);
    return h('div', null,
        field(tr('Name'), textInput(e, 'name', { ch: geschCh, style: 'max-width:320px' })),
        h('div', { class: 'satz' }, h('b', null, tr('Wenn')), selectInput(e, 'wenn', GESCH_WENN, { ch: () => {}, after: neuAlles }),
            ['zeit', 'alle'].includes(e.wenn) ? [geschZahlFeld(e, 'sekunden', { min: 1, max: 7200, width: 80 }), tr('Sekunden')] : null,
            checkInput(e, 'einmal', tr('nur einmal je Runde'), { ch: geschCh })),
        h('div', { class: 'gesch-zeilen' },
            e.texte.map(t => h('div', { class: 'w-zeile' }, selectInput(t, 'form', REGEL_FORM, { ch: geschCh, style: 'width:auto' }), textInput(t, 'text', { ch: geschCh, style: 'flex:1;min-width:160px' }), selectInput(t, 'wer', REGEL_WER, { ch: geschCh, style: 'width:auto' }), geschX(tr('Text entfernen'), () => { e.texte.splice(e.texte.indexOf(t), 1); neuAlles(); }))),
            e.ton ? h('div', { class: 'w-zeile' }, h('span', { class: 'gesch-platz' }, tr('Ton||Geräusch')), h('code', null, e.ton), h('span', { class: 'spacer' }), geschX(tr('Ton entfernen'), () => { e.ton = ''; neu(); })) : null,
            e.wellen.length ? null : h('div', { class: 'w-zeile gesch-mobs' }, h('span', { class: 'gesch-platz' }, tr('Mobs')), e.mobs.map(x => mobZeile(e.mobs, x)), plus(e.mobs)),
            e.wellen.map((w, k) => h('div', { class: 'w-zeile gesch-mobs' }, h('span', { class: 'gesch-platz' }, tr`Welle ${k + 1}`), textInput(w, 'titel', { ch: geschCh, placeholder: tr('Ansage (freiwillig)'), style: 'width:190px' }), w.mobs.map(x => mobZeile(w.mobs, x)), plus(w.mobs)))),
        h('div', { class: 'row', style: 'gap:6px' }, h('button', { class: 'btn btn-small', onclick: () => { e.texte.push({ text: '', form: 'titel', wer: 'alle' }); neuAlles(); } }, tr('+ Text')),
            h('button', { class: 'btn btn-small', onclick: () => { if (!e.wellen.length && e.mobs.length) { e.wellen.push({ titel: '', mobs: e.mobs }); e.mobs = []; } e.wellen.push({ titel: '', mobs: [{ mob: 'minecraft:zombie', anzahl: 3 }] }); neuAlles(); } }, tr('+ Welle'))),
        h('p', { class: 'hint' }, ohneOrt ? tr('Es fehlt ein Ort. Du kannst trotzdem übernehmen: Dann entsteht ein Tag, den du später an einen Ort klebst.') : e.wellen.length ? tr('Wird ein Tag am Ort, der die Wellen startet.') : tr('Wird eine Regel.')));
}
