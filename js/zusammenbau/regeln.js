'use strict';

/* =====================================================================
 * Runde: Regeln der Runde (Oberfläche)
 *
 * Liste aller Regeln, gruppiert nach Zeit, Ereignissen und Orten; jede Regel klappt zum Editor auf.
 * regelEditor() wird auch auf der Karte benutzt (karte/regeln.js). Datenmodell und Datapack: datapack/regeln.js.
 * ===================================================================== */

const regelUI = { offen: new Set(), filter: 'alle' };
const regelRedraw = () => { saveState(); renderAsmMain(); renderAsmOutput(); };

// Regel in der Liste zeigen (von der Karte oder aus einem Gebiet)
function openRegel(id) {
    regelUI.offen.add(id);
    regelUI.filter = 'alle';
    rundeUI.seite = 'regeln';
    showView('assembly');
    setTimeout(() => document.getElementById('regel-' + id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
}

// Welche Gruppe? zeit · ereignis · ort
const regelGruppe = r => (['start', 'zeit', 'alle'].includes(r.wenn.art) ? 'zeit' : ['ereignis', 'knopf', 'tod', 'kill', 'benutzt', 'mobtot', 'ende'].includes(r.wenn.art) && r.ort.art === 'ueberall' ? 'ereignis' : 'ort');
const regelZeit = r => (r.wenn.art === 'start' ? 0 : r.wenn.art === 'zeit' ? num(r.wenn.zeit, 0) : num(r.wenn.ab, 0));

// ID ändern: Verweise in anderen Regeln mitnehmen
function regelUmbenennen(r, wunsch) {
    const old = r.id;
    r.id = uniqueId(state.regeln, wunsch || r.name || 'regel', r);
    if (r.id === old) return;
    for (const x of state.regeln) {
        for (const c of x.nur) if (c.regel === old) c.regel = r.id;
        if (x.wenn.art === 'ereignis' && x.wenn.ereignis === `regel_${old}`) x.wenn.ereignis = `regel_${r.id}`;
    }
    if (regelUI.offen.delete(old)) regelUI.offen.add(r.id);
}

/* ---------- Editor (Runde, Tags und Karte) ---------- */
const regelZeile = (label, ...inhalt) => h('div', { class: 'regel-zeile' }, h('div', { class: 'regel-key' }, label), h('div', { class: 'regel-val' }, inhalt));
const sekFeld = (obj, key, ch, extra = '') => h('span', { class: 'range-input' }, numInput(obj, key, { min: 0, step: 1, width: 80, ch }), h('span', null, tr('s') + extra));

function regelOrtEditor(r, ch, redraw) {
    const o = r.ort;
    const zonen = (state.welt.planung || []).filter(n => n.typ === 'zone');
    const yFelder = () => h('span', { class: 'range-input', title: tr('Nur Spieler in dieser Höhe zählen (leer = ganze Höhe)') },
        h('span', null, 'Y'), numInput(o, 'yVon', { step: 1, width: 70, ch, placeholder: tr('unten') }), h('span', null, '…'), numInput(o, 'yBis', { step: 1, width: 70, ch, placeholder: tr('oben') }));
    return [
        selectInput(o, 'art', REGEL_ORTE, { ch, after: redraw, style: 'width:auto' }),
        o.art === 'raum' ? ((state.welt.raeume || []).length
            ? selectInput(o, 'raum', [['', tr('– Raum –')], ...state.welt.raeume.map(x => [x.id, x.name || x.id])], { ch, after: redraw, style: 'width:auto;max-width:220px' })
            : h('span', { class: 'hint' }, tr('Noch keine Räume – Werkzeug „Raum“ auf der Karte.'))) : null,
        o.art === 'gebiet' ? selectInput(o, 'gebiet', [['', tr('– Gebiet –')], ...state.welt.gebiete.map(g => [g.id, g.name || g.id])], { ch, after: redraw, style: 'width:auto;max-width:220px' }) : null,
        o.art === 'zone' ? [zonen.length
            ? selectInput(o, 'zone', [['', tr('– Bereich –')], ...zonen.map(n => [n.id, n.text || tr`Bereich (${n.form === 'kreis' ? tr('Kreis') : tr('Rechteck')})`])], { ch, after: () => { o.dimension = zoneById(o.zone)?.dim || o.dimension; redraw(); }, style: 'width:auto;max-width:220px' })
            : h('span', { class: 'hint' }, tr('Noch keine Bereiche – zeichne einen auf der Karte.')), yFelder()] : null,
        o.art === 'biom' ? [state.welt.biome.length ? selectInput(o, 'biom', [['', tr('– Biom –')], ...state.welt.biome.map(b => [b.id, biomOrtName(b)])], { ch, after: () => { o.dimension = biomById(o.biom)?.dim || o.dimension; redraw(); }, style: 'width:auto;max-width:220px' }) : null,
            h('button', { type: 'button', class: 'btn btn-small', onclick: ev => menueAn(ev.currentTarget, biomWahl(x => { const b = state.welt.biome.find(q => !q.alle && q.biome.length === 1 && q.biome[0] === x) || biomAnlegen([x]); o.biom = b.id; o.dimension = b.dim; ch(); redraw(); })) }, tr('Biom wählen …'))] : null,
        o.art === 'punkt' ? [xyzInput(o.punkt, ch),
            h('span', { class: 'range-input' }, h('span', null, tr('Radius')), numInput(o, 'radius', { min: 1, step: 1, width: 64, ch })),
            selectInput(o, 'dimension', DIMENSIONS, { ch, style: 'width:auto' })] : null
    ];
}

function regelWennEditor(r, ch, redraw) {
    const w = r.wenn;
    const events = [...(r.ort.art === '#tag' ? [['#fertig', tr('Die Wellen dieses Tags sind besiegt')], ...[1, 2, 3, 4, 5].map(i => [`#w${i}`, tr`Welle ${i} dieses Tags ist besiegt`])] : []), ...regelEvents().filter(e => e[0] !== `regel_${r.id}`)];
    return [
        selectInput(w, 'art', REGEL_WENN.map(([k, l, ort]) => [k, ort && r.ort.art === 'ueberall' ? `${l} ${tr('(braucht einen Ort)')}` : l]), { ch, after: () => {
            // Tod, Kill und benutzte Items passieren vielen Spielern: von sich aus jedes Mal
            if (['tod', 'kill', 'benutzt', 'mobtot'].includes(w.art) && r.wieOft.art === 'einmal') r.wieOft = { ...r.wieOft, art: 'immer', abkuehlung: 0 };
            redraw();
        }, style: 'width:auto' }),
        w.art === 'zeit' ? [sekFeld(w, 'zeit', ch, tr(' nach Rundenstart')), h('span', { class: 'hint' }, `= ${fmtUhr(w.zeit)}`)] : null,
        w.art === 'alle' ? [h('span', { class: 'hint' }, tr('alle')), sekFeld(w, 'alle', ch), h('span', { class: 'hint' }, tr('ab')), sekFeld(w, 'ab', ch)] : null,
        w.art === 'ereignis' ? (events.length
            ? selectInput(w, 'ereignis', [['', tr('– Ereignis –')], ...events], { ch, after: redraw, style: 'width:auto;max-width:320px' })
            : h('span', { class: 'hint' }, tr('Noch keine Ereignisse – z. B. Wellen in Spawn-Gebieten oder ein Countdown.'))) : null,
        w.art === 'leer' ? [h('span', { class: 'hint' }, tr('seit')), sekFeld(w, 'leer', ch)] : null,
        w.art === 'da' ? [h('span', { class: 'hint' }, tr('alle')), sekFeld(w, 'da', ch)] : null,
        w.art === 'schalter' ? [h('span', { class: 'hint' }, tr('Block bei')), xyzInput(w.pos, ch)] : null,
        w.art === 'knopf' ? h('span', { class: 'hint' }, tr('Knopf im Server-Panel oder '), h('code', null, `/function ${dpNamespace()}:regeln/${r.id}/ausloesen`)) : null,
        w.art === 'glocke' ? h('span', { class: 'hint' }, tr('Rechtsklick auf eine Glocke')) : null,
        w.art === 'tod' ? seg(w, 'durch', REGEL_DURCH, { ch, after: redraw }) : null,
        w.art === 'benutzt' ? [
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => openItemPicker({ title: tr('Welches Item?'), onPick: id => { w.item = strip(id); ch(); redraw(); } }) }, icon(w.item || 'barrier'), ' ', w.item ? itemName(w.item) : tr('Item wählen …')),
            h('span', { class: 'range-input' }, h('span', null, tr('nur mit dem Namen')), textInput(w, 'itemName', { ch, placeholder: tr('egal'), style: 'width:160px' })),
            checkInput(w, 'verbrauchen', tr('danach verbraucht'), { ch })] : null,
        w.art === 'mobtot' ? [regelMobWahl(w, ch, redraw), h('span', { class: 'hint' }, tr('Es zählen nur Mobs, die das Datapack beschworen hat.'))] : null,
        w.art === 'ende' ? h('span', { class: 'hint' }, tr('Sieg, Zeitlimit oder „Runde stoppen“ – kurz bevor aufgeräumt wird')) : null
    ];
}

function regelNurEditor(r, ch, redraw) {
    const andere = state.regeln.filter(x => x !== r).map(x => [x.id, regelName(x)]);
    const teams = allTeams().map(x => [x.t.id, pick(x.t.name) || x.t.id]);
    const neu = { v: '' };
    return [
        r.nur.map((c, i) => h('div', { class: 'regel-item' },
            selectInput(c, 'art', REGEL_NUR, { ch, after: redraw, style: 'width:auto' }),
            c.art === 'spieler' ? numInput(c, 'min', { min: 1, step: 1, width: 64, ch }) : null,
            c.art === 'zeit' ? [sekFeld(c, 'von', ch), h('span', { class: 'hint' }, tr('bis')), h('span', { class: 'range-input' }, numInput(c, 'bis', { min: 0, step: 1, width: 80, ch, placeholder: tr('Ende') }), h('span', null, tr('s')))] : null,
            c.art === 'regel' || c.art === 'nicht_regel' ? selectInput(c, 'regel', [['', tr('– Regel –')], ...andere], { ch, style: 'width:auto;max-width:220px' }) : null,
            c.art === 'zufall' ? h('span', { class: 'range-input' }, numInput(c, 'prozent', { min: 0, max: 100, step: 1, width: 64, ch }), h('span', null, '%')) : null,
            c.art === 'team' ? (teams.length ? selectInput(c, 'team', [['', tr('– Team –')], ...teams], { ch, style: 'width:auto' }) : h('span', { class: 'hint' }, tr('Keine Teams (Spiel-Einstellungen)'))) : null,
            h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { r.nur.splice(i, 1); redraw(); } }, '🗑'))),
        h('select', { class: 'regel-add', style: 'width:auto', onchange: ev => { if (!ev.target.value) return; r.nur.push(newNur(ev.target.value)); redraw(); } },
            h('option', { value: '' }, tr('+ Bedingung …')), REGEL_NUR.map(([k, l]) => h('option', { value: k }, l)))
    ];
}

// Mob-Auswahl einer Aktion „Mobs spawnen“: eigene Vorlage (m:<id>) oder normaler Mob (v:<id>)
function regelMobWahl(d, ch, redraw) {
    const wert = d.vanilla ? 'v:' + d.vanilla : d.mob ? 'm:' + d.mob : '';
    const e = !d.vanilla && mobEntryById(d.mob);
    return [
        h('select', { value: wert, style: 'width:auto;max-width:220px', onchange: ev => {
            const v = ev.target.value;
            d.vanilla = v.startsWith('v:') ? v.slice(2) : '';
            d.mob = v.startsWith('m:') ? v.slice(2) : '';
            d.variante = '';
            ch(); redraw();
        } },
            h('option', { value: '' }, tr('– Mob –')),
            state.mobs.length ? h('optgroup', { label: tr('Eigene Vorlagen') }, state.mobs.map(x => h('option', { value: 'm:' + x.id }, mobEntryLabel(x)))) : null,
            h('optgroup', { label: tr('Normale Mobs') }, vanillaMobOptions().map(([id, l]) => h('option', { value: 'v:' + id }, l)))),
        e && e.varianten.length ? selectInput(d, 'variante', [['', tr('Grundform')], ...e.varianten.map(v => [v.id, v.name])], { ch, style: 'width:auto' }) : null
    ];
}

function regelDannEditor(r, ch, redraw) {
    const kats = lootQuellen(), imTag = r.ort.art === '#tag';
    // Ort und Auslöser nur anbieten, wenn es sie bei dieser Regel gibt
    const ausl = regelAusloeser(r);
    const wer = d => {
        const l = REGEL_WER.filter(([k]) => k === 'alle' || k === d.wer || (k === 'ort' ? r.ort.art !== 'ueberall' : ausl === 'spieler' || (ausl === 'mob' && k === 'ausloeser' && ['effekt', 'ton'].includes(d.art))));
        return l.length > 1 ? seg(d, 'wer', l, { ch }) : null;
    };
    const zeile = (d, i) => {
        const ic = REGEL_DANN.find(x => x[0] === d.art)?.[2] || 'barrier';
        let teile = null;
        switch (d.art) {
            case 'wellen': teile = selectInput(d, 'gebiet', [['', tr('– Gebiet –')], ...(imTag ? [['#hier', tr('die Wellen dieses Tags')]] : []), ...state.welt.gebiete.filter(g => !g.vorlage).map(g => [g.id, g.name || g.id])], { ch, after: redraw, style: 'width:auto;max-width:220px' }); break;
            case 'mobs': teile = [regelMobWahl(d, ch, redraw), h('span', { class: 'hint' }, '×'), numInput(d, 'anzahl', { min: 1, step: 1, width: 64, ch }),
                r.ort.art === 'ueberall' ? h('span', { class: 'hint', style: 'color:var(--danger)' }, tr('braucht einen Ort')) : null]; break;
            case 'loot': teile = [seg(d, 'modus', [['fuellen', tr('befüllen')], ['leeren', tr('leeren')]], { ch }),
                selectInput(d, 'kategorie', [['', tr('allen Loot')], ...kats.map(k => [k.id, k.name])], { ch, style: 'width:auto' })]; break;
            case 'baustein': {
                const b = blockById(d.baustein);
                teile = [selectInput(d, 'baustein', [['', tr('– Baustein –')], ...state.bausteine.map(x => [x.id, x.name || x.id])], { ch, after: () => {
                    const nb = blockById(d.baustein);
                    d.phase = nb?.typ === 'weltgrenze' && nb.phasen.length ? 'alle' : '';
                    redraw();
                }, style: 'width:auto;max-width:220px' }),
                b?.typ === 'weltgrenze' ? selectInput(d, 'phase', borderPhases(b), { ch, style: 'width:auto;max-width:260px' }) : null];
                break;
            }
            case 'nachricht': teile = [bilingual(d.text, { ch }), seg(d, 'form', REGEL_FORM, { ch }), selectInput(d, 'farbe', colorOptions(), { ch, style: 'width:auto' }), wer(d)]; break;
            case 'ton': teile = [h('input', { type: 'text', value: d.ton, list: 'regel-toene', spellcheck: 'false', style: 'width:220px', oninput: ev => { d.ton = ev.target.value.trim(); ch(); } }),
                h('datalist', { id: 'regel-toene' }, SOUNDS.map(s => h('option', { value: s }))), wer(d)]; break;
            case 'effekt': teile = [selectInput(d, 'effekt', effectOptions(), { ch, style: 'width:auto;max-width:200px' }),
                sekFeld(d, 'sekunden', ch), h('span', { class: 'range-input' }, h('span', null, tr('Stufe')), numInput(d, 'staerke', { min: 1, max: 255, step: 1, width: 56, ch })), wer(d)]; break;
            case 'leben': teile = [seg(d, 'lebenArt', REGEL_LEBEN, { ch }), h('span', { class: 'range-input' }, numInput(d, 'leben', { min: 1, max: 99, step: 1, width: 56, ch }), h('span', null, tr('Leben'))), wer(d),
                state.spiel.sieg.an ? null : h('span', { class: 'hint', style: 'color:var(--danger)' }, tr('braucht die Siegbedingung („Leben, Respawn & Sieg“)'))]; break;
            case 'block': teile = [xyzInput(d.pos, ch), textInput(d, 'block', { ch, placeholder: 'minecraft:air', style: 'width:220px' }),
                h('span', { class: 'hint' }, tr('z. B. minecraft:air (Tor weg) oder minecraft:iron_bars'))]; break;
            case 'befehl': teile = h('textarea', { rows: 2, spellcheck: 'false', class: 'mono', style: 'width:100%', placeholder: ausl === 'spieler' ? tr('ein Befehl je Zeile, ohne / – @s ist der Auslöser') : tr('ein Befehl je Zeile, ohne /'), oninput: ev => { d.befehl = ev.target.value; ch(); } }, d.befehl); break;
            case 'stop': teile = h('span', { class: 'hint' }, tr('Beendet die Runde (bei einer Serie folgt die nächste).')); break;
        }
        return h('div', { class: 'regel-item' },
            icon(ic), h('b', { class: 'regel-art' }, REGEL_DANN.find(x => x[0] === d.art)?.[1] || d.art),
            h('div', { class: 'regel-item-body' }, teile),
            h('span', { class: 'regel-item-btns' },
                i > 0 ? h('button', { class: 'icon-btn', title: tr('Nach oben'), onclick: () => { [r.dann[i - 1], r.dann[i]] = [r.dann[i], r.dann[i - 1]]; redraw(); } }, '↑') : null,
                h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { r.dann.splice(i, 1); redraw(); } }, '🗑')));
    };
    return [
        r.dann.map(zeile),
        h('select', { class: 'regel-add', style: 'width:auto', onchange: ev => {
            const art = ev.target.value;
            if (!art) return;
            const d = newDann(art);
            if (art === 'wellen') d.gebiet = imTag ? '#hier' : (r.ort.art === 'gebiet' && r.ort.gebiet) || state.welt.gebiete[0]?.id || '';
            if (art === 'baustein') { const b = state.bausteine[0]; d.baustein = b?.id || ''; d.phase = b?.typ === 'weltgrenze' && b.phasen.length ? 'alle' : ''; }
            if (art === 'mobs') { if (state.mobs[0]) d.mob = state.mobs[0].id; else d.vanilla = 'zombie'; }
            if (r.ort.art !== 'ueberall') d.wer = 'ort';
            else if (ausl === 'spieler' && ['nachricht', 'ton', 'effekt'].includes(art)) d.wer = 'ausloeser';
            r.dann.push(d);
            redraw();
        } }, h('option', { value: '' }, tr('+ Aktion …')), REGEL_DANN.map(([k, l]) => h('option', { value: k }, l)))
    ];
}

function regelEditor(r, ch, redraw) {
    const w = r.wieOft;
    return h('div', { class: 'regel-edit' },
        h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;margin-bottom:8px' },
            field(tr('Name'), textInput(r, 'name', { ch, placeholder: tr('z. B. Krypta erwacht') })),
            field(tr('ID'), h('input', { type: 'text', value: r.id, spellcheck: 'false', style: 'width:150px', onchange: ev => { regelUmbenennen(r, ev.target.value); redraw(); } })),
            checkInput(r, 'an', tr('aktiv'), { ch, after: redraw, title: tr('Ausgeschaltete Regeln kommen nicht ins Datapack') })),
        regelZeile(tr('Ort'), regelOrtEditor(r, ch, redraw)),
        regelZeile(tr('Wenn'), regelWennEditor(r, ch, redraw)),
        regelZeile(tr('Nur wenn'), regelNurEditor(r, ch, redraw)),
        regelZeile(tr('Dann'), regelDannEditor(r, ch, redraw)),
        regelZeile(tr('Wie oft'), seg(w, 'art', REGEL_WIE_OFT, { ch, after: redraw }),
            w.art === 'immer' ? [h('span', { class: 'hint' }, tr('frühestens wieder nach')), sekFeld(w, 'abkuehlung', ch)] : null),
        testAn() && r.an ? regelZeile(tr('Testen'), h('span', { class: 'hint' }, tr('Jetzt auslösen, ohne Bedingungen: '), h('code', null, `/function ${fnId(`test/regel/${r.id}`)}`))) : null);
}

/* ---------- Liste ---------- */
function regelKarte(r) {
    const offen = regelUI.offen.has(r.id);
    const toggle = () => { offen ? regelUI.offen.delete(r.id) : regelUI.offen.add(r.id); renderAsmMain(); };
    const gr = regelGruppe(r);
    return h('div', { class: 'regel-card' + (r.an ? '' : ' aus') + (offen ? ' offen' : ''), id: 'regel-' + r.id },
        h('div', { class: 'regel-head', onclick: ev => { if (!ev.target.closest('button,input,label')) toggle(); } },
            h('span', { class: 'regel-ic' }, gr === 'zeit' ? '⏱' : gr === 'ereignis' ? '⚡' : '📍'),
            h('div', { class: 'regel-titel' }, h('b', null, regelName(r)),
                h('div', { class: 'hint' }, (r.ort.art !== 'ueberall' && !wennText(r).includes(ortText(r.ort)) ? ortText(r.ort) + ' · ' : '') + regelSummary(r))),
            r.ort.art !== 'ueberall' && regelAnker(r) ? h('button', { class: 'icon-btn', title: tr('Auf der Karte zeigen'), onclick: () => {
                const a = regelAnker(r);
                mapUI.dim = regelOrtDim(r.ort);
                mapUI.sel = new Set(['e' + SEP + r.id]);
                mapUI.layers.regeln = true;
                mapUI.vb = { x: a.x - 48, z: a.z - 48, w: 96, h: 96 };
                showView('map');
            } }, '🗺') : null,
            h('button', { class: 'icon-btn', title: tr('Duplizieren'), onclick: () => {
                const c = hydrateRegel(clone(r));
                c.name = (r.name || r.id) + tr(' (Kopie)');
                c.id = uniqueId(state.regeln, c.name);
                state.regeln.splice(state.regeln.indexOf(r) + 1, 0, c);
                regelUI.offen.add(c.id);
                regelRedraw();
            } }, '⧉'),
            h('button', { class: 'icon-btn', title: tr('Löschen'), onclick: () => {
                const nutzer = state.regeln.filter(x => x.nur.some(c => c.regel === r.id) || x.wenn.ereignis === `regel_${r.id}`).map(regelName);
                if (!confirm(nutzer.length ? tr`Regel „${regelName(r)}“ löschen?\n\nDiese Regeln beziehen sich auf sie: ${nutzer.join(', ')}` : tr`Regel „${regelName(r)}“ löschen?`)) return;
                state.regeln = state.regeln.filter(x => x !== r);
                regelRedraw();
            } }, '🗑'),
            h('span', { class: 'regel-pfeil' }, offen ? '▾' : '▸')),
        offen ? regelEditor(r, asmChanged, regelRedraw) : null);
}

function neueRegel(art) {
    const vorlagen = {
        start: { wenn: { ...newRegel().wenn, art: 'start' } },
        zeit: { wenn: { ...newRegel().wenn, art: 'zeit', zeit: 300 } },
        ereignis: { wenn: { ...newRegel().wenn, art: 'ereignis', ereignis: regelEvents()[0]?.[0] || '' } },
        knopf: { wenn: { ...newRegel().wenn, art: 'knopf' } }
    };
    const r = regelAnlegen(vorlagen[art], { start: tr('Rundenstart'), zeit: tr('Nach 5 Minuten'), ereignis: tr('Bei Ereignis'), knopf: tr('Knopf') }[art]);
    regelUI.offen.add(r.id);
    regelRedraw();
}

function renderRegeln() {
    const list = state.regeln;
    const f = regelUI.filter;
    const zeige = r => f === 'alle' || regelGruppe(r) === f;
    const gruppe = (key, titel, regeln) => (regeln.length ? h('div', { class: 'regel-gruppe' }, h('div', { class: 'section-label' }, titel, h('span', { class: 'badge' }, regeln.length)), regeln.map(regelKarte)) : null);
    const zeit = list.filter(r => regelGruppe(r) === 'zeit' && zeige(r)).sort((a, b) => regelZeit(a) - regelZeit(b));
    return h('div', null,
        h('p', { style: 'margin-bottom:12px' }, tr('Eine Regel sagt: an diesem Ort, wenn etwas passiert, dann das. Soll dasselbe an mehreren Orten gelten, nimm einen Tag.'), infoBtn(HELP_DP.regeln, tr('Regeln'))),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:10px' },
            h('button', { class: 'btn btn-small btn-primary', onclick: () => neueRegel('start') }, tr('+ Beim Rundenstart')),
            h('button', { class: 'btn btn-small', onclick: () => neueRegel('zeit') }, tr('+ Zu einem Zeitpunkt')),
            h('button', { class: 'btn btn-small', onclick: () => neueRegel('ereignis') }, tr('+ Bei einem Ereignis')),
            h('button', { class: 'btn btn-small', onclick: () => neueRegel('knopf') }, tr('+ Per Knopf')),
            h('button', { class: 'btn btn-small btn-accent', onclick: () => { mapUI.layers.regeln = true; setMapTool('regel'); } }, tr('+ An einem Ort (Karte)')),
            h('span', { class: 'spacer' }),
            seg(regelUI, 'filter', [['alle', tr('Alle')], ['zeit', tr('Zeit')], ['ereignis', tr('Ereignisse')], ['ort', tr('Orte')]], { ch: () => {}, after: renderAsmMain })),
        list.length ? [
            gruppe('zeit', tr('Zeitleiste'), zeit),
            gruppe('ereignis', tr('Ereignisse und Knöpfe'), list.filter(r => regelGruppe(r) === 'ereignis' && zeige(r))),
            gruppe('ort', tr('An Orten'), list.filter(r => regelGruppe(r) === 'ort' && zeige(r)))
        ] : h('div', { class: 'empty-note' }, tr('Noch keine Regeln. Fang mit „Beim Rundenstart“ an, z. B. Loot befüllen und einen Countdown.')),
        h('div', { class: 'hint', style: 'margin-top:10px' }, tr('Die Runde endet durch die Siegbedingung, eine Regel mit „Runde beenden“ oder von Hand: '), h('code', null, `/function ${dpNamespace()}:stop`)));
}
