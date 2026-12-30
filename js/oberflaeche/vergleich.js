'use strict';

/* =====================================================================
 * Bibliothek → „Vergleich“: Kits, Loot, Drops und Wellen nebeneinander
 *
 * Zeigt, was vergleich/vergleich.js ausrechnet, in Unterseiten: Überblick (Stufen und Auffälliges), je eine Tabelle,
 * Beurteilung durch ein Sprachmodell (vergleich/ki.js) und der Maßstab (eigene Punkte und Einstellungen).
 * Gerechnet wird bei jedem Zeichnen neu, das dauert auch bei großen Projekten nur Sekundenbruchteile.
 * ===================================================================== */
const VGL_SEITEN = [['ueberblick', tr('Überblick')], ['kits', tr('Kits')], ['loot', tr('Loot')], ['drops', tr('Drops')], ['wellen', tr('Wellen')], ['ki', tr('Sprachmodell')], ['massstab', tr('Maßstab')]];
// lauf: { stop, seit, projekt } · ergebnis: Antwort aus vkLesen, dazu projekt
const vglUI = { seite: 'ueberblick', alle: false, suche: '', bereiche: VK_BEREICHE.map(x => x[0]), wunsch: '', leitung: null, lauf: null, uhr: 0, ergebnis: null, meldung: '', modellOffen: false };
const vglDa = () => currentView() === 'library' && bibUI.gruppe === 'vergleich';
const vglZahl = (x, n = 0) => (x === null || x === undefined ? '–' : Number(x.toFixed(n)).toLocaleString(LANG === 'en' ? 'en-GB' : 'de-DE', { maximumFractionDigits: n }));

function initVergleich() { vglUI.leitung = vorsLeitung(() => { if (vglDa() && vglUI.seite === 'ki') renderBibliothek(); }); }

function vglSeite(el, reiter) {
    syncMobEntry();
    const fokus = el.contains(document.activeElement) ? document.activeElement.dataset.fokus : null, r = vgRechnen();
    const seiten = { ueberblick: vglUeberblick, kits: vglKits, loot: vglLoot, drops: vglDrops, wellen: vglWellen, ki: vglKi, massstab: vglMassstab };
    el.replaceChildren(h('h1', null, tr('Bibliothek')), h('p', null, tr('Einzelteile, die Tags und Runde benutzen. Was hier steht, wirkt erst, wenn etwas es verwendet.')), reiter,
        h('div', { class: 'vgl-kopf' }, h('div', { class: 'seg', role: 'group', 'aria-label': tr('Vergleich') }, VGL_SEITEN.map(([k, l]) => h('button', { type: 'button', class: k === vglUI.seite ? 'on' : '', 'aria-pressed': String(k === vglUI.seite), onclick: () => { vglUI.seite = k; renderBibliothek(); } }, l, r.funde.some(f => f.regel === k) ? h('span', { class: 'vgl-n' }, r.funde.filter(f => f.regel === k).length) : null))), infoBtn(HELP_DP.vergleich, tr('Vergleich'))),
        ...[seiten[vglUI.seite](r)].flat().filter(Boolean));
    if (fokus) el.querySelector(`[data-fokus="${CSS.escape(fokus)}"]`)?.focus();
}
// Etwas am Vergleich ändern: ein Schritt für „Rückgängig“, dann neu zeichnen
function vglAendern(fn) { verlaufPunkt(); fn(); saveState(); renderBibliothek(); }

/* ---------- Bausteine ---------- */
function vglOeffnen(key) {
    const [art, id] = key.split('~');
    if (art === 'k') openRunde('kit');
    else if (art === 'l') { selectTable(id); showView('loot'); } else if (art === 'm') { selectMobEntry(id); showView('mob'); } else if (art === 'w') openGebietEditor(id);
    else if (art === 's') oeffneTag(id);
}
const vglName = x => h('button', { type: 'button', class: 'link-btn vgl-name', onclick: () => vglOeffnen(x.key) }, x.name);
const vglBalken = (wert, max, titel, text = vglZahl(wert)) => h('div', { class: 'vgl-balken', title: titel || null }, h('span', { class: 'vgl-bahn' }, h('i', { style: `width:${wert > 0 && max > 0 ? Math.max(2, Math.min(100, wert / max * 100)).toFixed(1) : 0}%` })), h('b', null, text));
const vglHinweise = (r, x) => r.funde.filter(f => f.key === x.key).map(f => h('div', { class: 'vgl-hinweis' + (f.ernst === 'warn' ? ' warn' : '') }, f.text));
// Stufe, für die etwas gedacht ist: von Hand, aus dem Namen oder berechnet
function vglStufe(x) {
    const hand = state.vergleich.stufen[x.key], ausName = !hand && x.soll ? x.soll.n : hand ? vgSollOhneHand(x) : null;
    return h('select', { class: 'vgl-stufe', 'data-fokus': 'st' + x.key, 'aria-label': tr`Gedacht für: ${x.name}`, onchange: ev => vglAendern(() => { if (ev.target.value) state.vergleich.stufen[x.key] = +ev.target.value; else delete state.vergleich.stufen[x.key]; }) },
        h('option', { value: '', selected: !hand }, ausName ? tr`${vgStufeName(ausName)} (aus dem Namen)` : x.ist ? tr`${vgStufeName(x.ist)} (berechnet)` : tr('keine')),
        VG_STUFEN.map(([n, l]) => h('option', { value: n, selected: hand === n }, l)));
}
const vglIst = x => h('span', { class: x.soll && x.ist && x.soll.n !== x.ist ? 'vgl-anders' : '' }, vgStufeName(x.ist));
// Zeilen nach Stufen gruppiert
function vglGruppen(liste, spalten, zeile) {
    const g = [1, 2, 3, 4, 5, null].map(n => [n, liste.filter(x => (x.stufe ?? null) === n)]).filter(x => x[1].length);
    return g.map(([n, l]) => h('tbody', null, h('tr', { class: 'vgl-gruppe' }, h('th', { colspan: spalten, scope: 'rowgroup' }, n ? vgStufeName(n) : tr('Ohne Stufe'), h('span', null, n && n < 5 ? VG_STUFEN[n - 1][2] : n ? tr('selbst mit Items der Stufe 3 kaum zu schaffen') : tr('nur Verbrauchbares, daran lässt sich keine Stufe erkennen')))), l.map(zeile)));
}
const vglTabelle = (kopf, ...koerper) => h('div', { class: 'vgl-rollt' }, h('table', { class: 'stats vgl' }, h('thead', null, h('tr', null, kopf.map(k => h('th', { scope: 'col' }, k)))), koerper));

/* ---------- Überblick ---------- */
function vglUeberblick(r) {
    const zahl = (n, eins, viele) => (n === 1 ? eins : viele(n)), max = Math.max(...r.leiter.map(l => l.aus.summe), 1);
    const karte = ([n, titel, text]) => {
        const l = r.leiter[n - 1], in_ = liste => liste.filter(x => x.stufe === n).length, neu = n === 1 ? l.items : l.items.slice(r.leiter[n - 2].items.length);
        const bilder = [...new Set(neu.filter(i => ['nah', 'fern', 'schutz', 'stark'].includes(vgItem(i).art)).map(i => strip(i.id)))].slice(0, 7);
        return h('section', { class: 'vgl-karte' }, h('h3', null, titel), h('p', null, text),
            vglBalken(l.aus.summe, max, tr`Schaden je Sekunde ${vglZahl(l.aus.dps, 1)}, Schutz ${vglZahl(l.aus.schutz)} Punkte, Heilung ${vglZahl(l.aus.heil)} Lebenspunkte`, tr`${vglZahl(l.aus.summe)} Punkte`),
            h('div', { class: 'vgl-bilder', title: n === 1 ? tr`Kit „${r.basis.name}“` : tr('Das kommt im Mittel dazu') }, bilder.map(i => icon(i))),
            h('small', null, [zahl(in_(r.loot), tr('1 Loot-Table'), x => tr`${x} Loot-Tables`), zahl(in_(r.mobs), tr('1 Gegner'), x => tr`${x} Gegner`), zahl(in_(r.wellen), tr('1 Welle'), x => tr`${x} Wellen`)].join(' · ')));
    };
    const LABEL = Object.fromEntries(VK_BEREICHE), zeigen = vglUI.alle ? r.funde : r.funde.slice(0, 12), schwer = [...r.mobs, ...r.wellen].filter(x => x.ist === 5).length;
    return [
        h('h2', null, tr('Stufen')),
        h('p', null, tr('Wie stark ist ein Spieler im Mittel, wenn er in diese Stufe geht, und was gibt es dort?')),
        h('div', { class: 'vgl-karten' }, VG_STUFEN.map(karte)),
        h('h2', null, r.funde.length ? tr`Auffällig (${r.funde.length})` : tr('Auffällig')),
        !r.funde.length ? h('p', null, state.spiel.kits.length || r.loot.length || r.mobs.length || r.wellen.length ? tr('Nach den festen Regeln passt alles zusammen.') : tr('Noch gibt es nichts zu vergleichen. Leg Kits, Loot-Tables, Mobs oder Wellen an.'))
            : h('div', { class: 'vgl-funde' }, zeigen.map(f => h('div', { class: 'vgl-fund' + (f.ernst === 'warn' ? ' warn' : '') },
                h('span', { class: 'badge' }, f.ernst === 'warn' ? tr`${LABEL[f.regel]}: wichtig` : LABEL[f.regel]), h('div', null, h('b', null, f.name), ' ', f.text), f.key ? h('button', { type: 'button', class: 'btn btn-small', 'aria-label': tr`„${f.name}“ öffnen`, onclick: () => vglOeffnen(f.key) }, tr('Öffnen')) : null))),
        r.funde.length > zeigen.length ? h('button', { type: 'button', class: 'btn', onclick: () => { vglUI.alle = true; renderBibliothek(); } }, tr`Alle ${r.funde.length} zeigen`) : null,
        schwer && !r.funde.some(f => f.regel === 'wellen') ? h('p', { class: 'hint' }, tr`${schwer} Gegner oder Wellen sind berechnet kaum zu schaffen.`) : null,
        h('p', { class: 'hint vgl-fuss' }, tr('Das sind Schätzungen aus den Werten von Minecraft. Können, Gelände und Glück zählen nicht mit. Was nicht passt, änderst du unter „Maßstab“.'))
    ];
}

/* ---------- Tabellen ---------- */
function vglKits(r) {
    if (!r.kits.length) return [h('p', null, BIB.kits.leer)];
    const T = [['angriff', tr('Angriff')], ['schutz', tr('Schutz')], ['heilung', tr('Heilung')], ['nutzen', tr('Nutzen')]], max = Math.max(...r.kits.map(k => k.aus.summe), 1), je = Math.max(...r.kits.flatMap(k => T.map(([t]) => k.aus.punkte[t])), 1), gegner = r.wellen.length;
    return [
        h('p', { class: 'vgl-text' }, tr('Je länger der Balken, desto stärker. 10 Punkte mehr heißt etwa 1,3-mal so stark, 40 Punkte mehr etwa 2,7-mal.')),
        vglTabelle([tr('Kit'), tr('Gesamt'), ...T.map(t => t[1]), tr('Gegen das mittlere'), ...(gegner ? [tr('Schafft Wellen')] : [])], h('tbody', null, [...r.kits].sort((a, b) => b.aus.summe - a.aus.summe).map(k => h('tr', null,
            h('td', null, vglName(k), k.start ? null : h('span', { class: 'hint' }, ' ', tr('nur nach dem Respawn')), vglHinweise(r, k)),
            h('td', null, vglBalken(k.aus.summe, max, tr`Schaden je Sekunde ${vglZahl(k.aus.dps, 1)}, Schutz ${vglZahl(k.aus.schutz)} Punkte, Heilung ${vglZahl(k.aus.heil)} Lebenspunkte`)),
            T.map(([t]) => h('td', null, vglBalken(k.aus.punkte[t], je))),
            h('td', { class: 'num' }, Math.abs(k.mal - 1) < .005 ? tr('gleich') : `${k.mal > 1 ? '+' : '−'}${vglZahl(Math.abs(k.mal - 1) * 100)} %`),
            gegner ? h('td', { class: 'num' }, tr`${k.schafft} von ${gegner}`) : null))))
    ];
}
function vglLoot(r) {
    if (!r.loot.length) return [h('p', null, BIB.loot.leer)];
    const max = Math.max(...r.loot.filter(l => !l.frei).map(l => l.wert), 1);
    return [
        h('p', { class: 'vgl-text' }, tr`Wert je Fundstelle: wie viele Punkte ihr Inhalt einen Spieler mit dem mittleren Kit („${r.basis.name || tr('ohne Kit')}“) im Mittel stärker macht. Die Stufe richtet sich danach, wie gut Waffen und Rüstung darin sind.`),
        vglTabelle([tr('Loot-Table'), tr('Gedacht für'), tr('Berechnet'), tr('Wert je Fundstelle'), tr('Plätze')], vglGruppen([...r.loot].sort((a, b) => b.wert - a.wert), 5, l => h('tr', null,
            h('td', null, vglName(l), vglHinweise(r, l)), h('td', null, vglStufe(l)), h('td', null, vglIst(l)), h('td', null, vglBalken(l.wert, max, '', vglZahl(l.wert, 1))), h('td', { class: 'num' }, nf(l.orte)))))
    ];
}
function vglDrops(r) {
    if (!r.mobs.length) return [h('p', null, tr('Noch kein eigener Mob, der angreift.'))];
    const max = Math.max(...r.mobs.map(m => m.w.punkte), 1), dmax = Math.max(...r.mobs.map(m => m.wert || 0), 1);
    return [
        h('p', { class: 'vgl-text' }, tr('Stärkere Gegner sollten mehr fallen lassen. Normale Minecraft-Drops kennt der Generator nicht, verglichen werden eigene Loot-Tables und die Ausrüstung.')),
        vglTabelle([tr('Mob'), tr('Gedacht für'), tr('Berechnet'), tr('Stärke'), tr('Wert der Drops')], vglGruppen([...r.mobs].sort((a, b) => b.w.punkte - a.w.punkte), 5, m => h('tr', null,
            h('td', null, vglName(m), vglHinweise(r, m)), h('td', null, vglStufe(m)), h('td', null, vglIst(m)),
            h('td', null, vglBalken(m.w.punkte, max, tr`Leben samt Schutz ${vglZahl(m.w.hp)}, Schaden je Sekunde ${vglZahl(m.w.dps, 1)}`)),
            h('td', null, m.wert === null ? h('span', { class: 'hint' }, tr('wie in Minecraft')) : vglBalken(m.wert, dmax, '', vglZahl(m.wert, 1))))))
    ];
}
function vglWellen(r) {
    if (!r.wellen.length) return [h('p', null, tr('Noch keine Wellen und keine Spawn-Regeln mit Gegnern.'))];
    const gut = state.vergleich.regeln.gut, max = Math.max(...r.wellen.map(w => w.wert || 0), 1);
    const last = (x, i) => { const [cls, zeichen, text] = x <= 1 ? ['ok', '✓', tr('schaffbar')] : x <= gut ? ['knapp', '~', tr('nur mit gutem Spielen')] : ['nein', '✕', tr('zu schwer')]; return h('span', { class: 'vgl-last ' + cls, title: `${vgStufeName(i + 1)}: ${text}` }, h('i', { 'aria-hidden': 'true' }, zeichen), `${x > 9.99 ? '>999' : vglZahl(x * 100)} %`); };
    return [
        h('p', { class: 'vgl-text' }, tr('Wie viel von dem, was ein Spieler aushält, nehmen ihm die Gegner? Von links nach rechts mit der Ausrüstung, mit der man in Stufe 1, 2, 3 und 4 geht.')),
        h('div', { class: 'vgl-legende' }, h('span', { class: 'vgl-last ok' }, h('i', null, '✓'), tr('schaffbar')), h('span', { class: 'vgl-last knapp' }, h('i', null, '~'), tr('nur mit gutem Spielen')), h('span', { class: 'vgl-last nein' }, h('i', null, '✕'), tr('zu schwer'))),
        vglTabelle([tr('Wellen'), tr('Gedacht für'), tr('Berechnet'), tr('Belastung in Stufe 1 bis 4'), tr('Belohnung und Drops')], vglGruppen([...r.wellen].sort((a, b) => b.lasten[0] - a.lasten[0]), 5, w => h('tr', null,
            h('td', null, vglName(w), w.spawn ? h('span', { class: 'hint' }, ' ', tr('erscheinen laufend')) : null, vglHinweise(r, w)), h('td', null, vglStufe(w)), h('td', null, vglIst(w)),
            h('td', null, h('div', { class: 'vgl-lasten' }, w.lasten.map(last))),
            h('td', null, w.wert === null ? '–' : vglBalken(w.wert, max, '', vglZahl(w.wert, 1))))))
    ];
}

/* ---------- Maßstab ---------- */
// Alles, was im Projekt vorkommt: [Schlüssel, Item]
function vglItems() {
    const m = new Map(), dazu = it => { if (it?.id && ITEMS.has(strip(it.id))) { const k = vgSchluessel(it); if (!m.has(k)) m.set(k, it); } };
    state.spiel.kits.forEach(k => vgKitItems(k).forEach(dazu));
    state.tables.forEach(t => vgFunde(t).forEach(f => dazu(f.it)));
    state.mobs.forEach(e => Object.values(e.mob.equip).forEach(dazu));
    for (const k of Object.keys(state.vergleich.werte)) if (!m.has(k)) { const [id, potion] = k.split(':'); dazu({ id, potion: potion || '' }); }
    return [...m].sort((a, b) => vgSchluesselName(a[0]).localeCompare(vgSchluesselName(b[0]), LANG));
}
function vglMassstab(r) {
    const v = state.vergleich, R = v.regeln, q = vglUI.suche.trim().toLowerCase();
    const zahl = (k, label, hint, step = 1) => field(label, h('input', { type: 'number', 'data-fokus': 'r' + k, value: R[k], min: VG_GRENZEN[k][0], max: VG_GRENZEN[k][1], step, onchange: ev => vglAendern(() => { R[k] = vgGrenze(k, ev.target.value); }) }), hint);
    const punkte = (karte, key, name, bild, berechnet) => {
        const eigen = karte[key];
        return h('label', { class: 'vgl-wert' + (eigen !== undefined ? ' eigen' : '') }, icon(bild), h('span', null, name), h('input', { type: 'number', min: 0, max: 400, step: 'any', 'data-fokus': 'p' + key, value: eigen ?? '', placeholder: vglZahl(berechnet, 1), title: tr`Berechnet: ${vglZahl(berechnet, 1)}`, onchange: ev => vglAendern(() => { const x = ev.target.value; if (x === '' || !Number.isFinite(+x)) delete karte[key]; else karte[key] = Math.max(0, Math.min(400, +x)); }) }));
    };
    const items = vglItems().filter(([k]) => !q || (vgSchluesselName(k) + ' ' + k).toLowerCase().includes(q)), mobs = r.mobs.filter(m => !q || (m.name + ' ' + m.e.mob.id).toLowerCase().includes(q)), eigene = Object.keys(v.werte).length + Object.keys(v.mobWerte).length;
    return [
        h('h2', null, tr('Regeln')),
        h('div', { class: 'gesch-kasten' },
            h('div', { class: 'row gesch-arten' }, [['kits', tr('Kits gleich stark')], ['loot', tr('Loot passt zu Kits und Stufen')], ['drops', tr('Drops passen zur Stärke des Mobs')], ['wellen', tr('Wellen passen zu Kits und Stufen')]].map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-fokus': 'r' + k, checked: R[k], onchange: ev => vglAendern(() => { R[k] = ev.target.checked; }) }), l))),
            h('div', { class: 'gesch-felder', style: 'margin-top:12px' },
                zahl('toleranz', tr('Kits dürfen abweichen um (%)')),
                zahl('truhen', tr('Fundstellen je Stufe'), tr('So viele leert ein Spieler, bevor er weitergeht.')),
                zahl('gegner', tr('Besiegte Gegner je Stufe'), tr('Ihre Drops zählen mit.')),
                zahl('spieler', tr('Spieler gemeinsam'), tr('gegen Wellen und Bosse')),
                zahl('gut', tr('Gutes Spielen'), tr('So viel mal mehr hält ein guter Spieler aus (Stufe 4).'), .1))),
        h('h2', null, tr('Punkte')),
        h('p', null, tr('Grau steht der berechnete Wert. Trag eine Zahl ein, wenn du etwas anders bewertest, oder leer das Feld wieder. Verzauberungen kommen dazu.')),
        h('div', { class: 'bib-leiste', style: 'margin-top:12px' }, h('input', { type: 'text', value: vglUI.suche, 'data-fokus': 'suche', placeholder: tr('Suchen'), 'aria-label': tr('Suchen'), spellcheck: 'false', oninput: ev => { vglUI.suche = ev.target.value; renderBibliothek(); const s = $('#bibliothek [data-fokus="suche"]'); s?.setSelectionRange(s.value.length, s.value.length); } }), h('span', { class: 'spacer' }),
            eigene ? h('button', { type: 'button', class: 'btn', onclick: () => { vglAendern(() => { v.werte = {}; v.mobWerte = {}; }); melde(tr('Alle Punkte wieder berechnet')); } }, tr`Eigene Punkte verwerfen (${eigene})`) : null),
        items.length ? h('div', { class: 'section-label' }, tr('Items im Projekt')) : null,
        h('div', { class: 'vgl-werte' }, items.map(([k, it]) => punkte(v.werte, k, vgSchluesselName(k), strip(it.id), vgGrund(it).punkte))),
        mobs.length ? h('div', { class: 'section-label', style: 'margin-top:18px' }, tr('Gegner im Projekt')) : null,
        h('div', { class: 'vgl-werte' }, mobs.map(m => punkte(v.mobWerte, m.e.id, m.name, mobBild(m.e.mob.id), m.w.roh)))
    ];
}

/* ---------- Sprachmodell ---------- */
const vglBereit = () => vglUI.bereiche.length && vglUI.leitung.bereit() && !vglUI.lauf;
const vglZeit = () => tr`Denkt nach … ${Math.round((Date.now() - vglUI.lauf.seit) / 1000)} s`;
function vglKi(r) {
    const L = vglUI.leitung, u = vglUI;
    if (!L.st.gesucht || (L.st.fehler && !u.lauf && !L.st.sucht && !u.versucht)) { u.versucht = true; queueMicrotask(() => L.suchen()); }
    if (u.ergebnis && u.ergebnis.projekt !== verlauf.zurueck) u.ergebnis = null;
    const offen = !L.bereit() && !L.st.sucht, frage = () => vkFrage(u.bereiche, u.wunsch, vkKontext(u.bereiche, r));
    return [
        h('p', { class: 'vgl-text' }, tr('Ein Sprachmodell schaut sich an, was die festen Regeln gefunden haben, beurteilt das Ganze und schlägt Änderungen vor. Ins Projekt kommt nur, was du übernimmst.')),
        h('div', { class: 'gesch-kasten' },
            field(tr('Was soll es vergleichen?'), h('div', { class: 'row gesch-arten' }, VK_BEREICHE.map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-fokus': 'b' + k, checked: u.bereiche.includes(k), disabled: !!u.lauf, onchange: ev => { u.bereiche = VK_BEREICHE.map(x => x[0]).filter(x => (x === k ? ev.target.checked : u.bereiche.includes(x))); renderBibliothek(); } }), l)))),
            field(tr('Besonderer Wunsch (freiwillig)'), h('input', { type: 'text', 'data-fokus': 'wunsch', value: u.wunsch, placeholder: tr('z. B. der Boss am Ende soll nur zu zweit zu schaffen sein'), oninput: ev => { u.wunsch = ev.target.value; } })),
            h('details', { class: 'gesch-modell', open: offen || u.modellOffen || null }, h('summary', { onclick: ev => { u.modellOffen = !ev.target.closest('details').open; } }, tr`Sprachmodell: ${L.st.sucht ? tr('Sucht …') : offen ? tr('nicht eingerichtet') : L.name()}`), L.wahl(), ...L.felder()),
            h('p', { class: 'hint' }, tr`Gesendet werden Kits, Loot-Tables, Mobs und Wellen mit ihren Punkten. ${vors.mit === 'lokal' ? tr('Alles bleibt auf deinem Rechner.') : tr('Das geht an den Anbieter deines Programms.')}`, ' ',
                h('button', { type: 'button', class: 'link-btn', onclick: () => { const f = frage(); openModal({ title: tr('Das wird gesendet'), wide: true, body: h('pre', { class: 'gesch-frage' }, f.system + '\n\n' + f.frage) }); } }, tr('Ansehen'))),
            h('div', { class: 'row', style: 'gap:10px' }, u.lauf ? [h('span', { class: 'vgl-zeit', role: 'status' }, vglZeit()), h('button', { type: 'button', class: 'btn', onclick: () => { u.lauf.stop.abort(); vglEnde(); } }, tr('Abbrechen'))]
                : h('button', { type: 'button', class: 'btn btn-primary', disabled: !vglBereit(), onclick: vglFragen }, u.ergebnis ? tr('Noch einmal beurteilen') : tr('Beurteilen lassen'))),
            u.meldung ? h('p', { class: 'vors-meldung', role: 'alert' }, u.meldung) : null),
        u.ergebnis ? vglErgebnis(r) : null
    ].flat();
}
function vglEnde() { clearInterval(vglUI.uhr); vglUI.lauf = null; if (vglDa()) renderBibliothek(); }
async function vglFragen() {
    if (!vglBereit()) return;
    const u = vglUI, l = u.lauf = { stop: new AbortController(), seit: Date.now(), projekt: verlauf.zurueck }, ctx = vkKontext(u.bereiche);
    u.meldung = '';
    u.uhr = setInterval(() => { const z = $('.vgl-zeit'); if (z && u.lauf) z.textContent = vglZeit(); }, 1000);
    renderBibliothek();
    try {
        const text = await vorsAnfrage(vkFrage(u.bereiche, u.wunsch, ctx), u.leitung.st.art, l.stop.signal);
        // Wurde inzwischen ein anderes Projekt geöffnet, passt die Antwort nicht mehr
        if (u.lauf === l && l.projekt === verlauf.zurueck) u.ergebnis = { ...vkLesen(text, ctx), ausgelassen: ctx.ausgelassen, projekt: l.projekt };
    } catch (e) { if (u.lauf === l && !l.stop.signal.aborted) u.meldung = vorsFehlerText(e); }
    if (u.lauf === l) vglEnde();
}
// Steht eine übernommene Änderung noch im Projekt, oder wurde sie rückgängig gemacht? (vorher: Stand davor im Verlauf)
const vglDrin = a => !!a.vorher && (verlauf.zurueck.includes(a.vorher) || (a.drin && verlauf.zurueck.length >= VERLAUF_MAX));
function vglErgebnis(r) {
    const e = vglUI.ergebnis;
    for (const a of e.aenderungen) a.drin = vglDrin(a);
    const da = e.aenderungen.filter(a => !a.drin && vkFinden(a.v)), an = da.filter(a => a.an);
    // Was die festen Regeln dazu sagen: vorher und nachher
    const text = f => f.name + ' ' + f.text, nach = an.length ? vkProbe(an).funde : null, vorher = new Set(r.funde.map(text)), danach = nach && new Set(nach.map(text));
    const weg = nach ? r.funde.filter(f => !danach.has(text(f))) : [], neu = nach ? nach.filter(f => !vorher.has(text(f))) : [];
    return [
        h('h2', null, tr('Beurteilung')),
        e.urteil ? h('p', { class: 'vgl-urteil' }, e.urteil) : null,
        e.hinweise.length ? h('ul', { class: 'vgl-urteil' }, e.hinweise.map(x => h('li', null, x))) : null,
        e.ausgelassen ? h('p', { class: 'hint' }, tr`${e.ausgelassen} Einträge gingen nur gekürzt oder gar nicht mit, weil der Platz für das Modell nicht reicht. Wähl weniger aus, um sie genauer beurteilen zu lassen.`) : null,
        h('h2', null, tr('Vorgeschlagene Änderungen')),
        !e.aenderungen.length ? h('p', null, tr('Keine. Das Modell würde nichts ändern.')) : h('div', { class: 'vgl-funde' }, e.aenderungen.map(a => {
            const geht = da.includes(a);
            return h('label', { class: 'vgl-fund vgl-vorschlag' + (geht ? '' : ' aus') }, a.drin ? h('span', { class: 'gesch-haken' }, '✓') : h('input', { type: 'checkbox', checked: a.an && geht, disabled: !geht, 'data-fokus': 'a' + e.aenderungen.indexOf(a), onchange: ev => { a.an = ev.target.checked; renderBibliothek(); } }),
                h('div', null, h('b', null, a.text), a.grund ? h('div', { class: 'hint' }, a.grund) : null, a.drin ? h('div', { class: 'hint' }, tr('Im Projekt')) : geht ? null : h('div', { class: 'hint' }, tr('Das Ziel hat sich inzwischen geändert.'))));
        })),
        nach ? h('div', { class: 'explain vgl-wirkung', role: 'status' }, h('div', null,
            h('b', null, tr`Auffälliges nach den festen Regeln: vorher ${r.funde.length}, mit den angehakten Änderungen ${nach.length}`),
            weg.length ? h('div', null, tr('Erledigt oder verändert: '), [...new Set(weg.map(f => f.name))].join(', ')) : null,
            neu.map(f => h('div', null, tr('Neu: '), h('b', null, f.name), ' ', f.text)))) : null,
        da.length ? h('div', { class: 'row vors-knoepfe' }, h('button', { type: 'button', class: 'btn btn-primary', disabled: !an.length, onclick: () => {
            const n = vkUebernehmen(an);
            for (const a of an) Object.assign(a, { drin: true, vorher: verlauf.zurueck.at(-1) });
            renderBibliothek();
            melde(n === 1 ? tr('1 Änderung übernommen') : tr`${n} Änderungen übernommen`);
        } }, an.length === 1 ? tr('1 Änderung übernehmen') : tr`${an.length} Änderungen übernehmen`)) : null,
        e.weg.length ? h('details', { class: 'gesch-modell' }, h('summary', null, e.weg.length === 1 ? tr('1 Vorschlag ging nicht') : tr`${e.weg.length} Vorschläge gingen nicht`), h('ul', null, e.weg.map(x => h('li', null, x)))) : null
    ];
}
