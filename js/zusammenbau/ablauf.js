'use strict';

/* =====================================================================
 * Zusammenbau: Ablauf der Runde (Zeitleiste, Oberfläche)
 * Bausteine und Aktionen werden aus der Palette auf einen Zeitpunkt oder ein Ereignis
 * gezogen (oder angeklickt). Datenmodell und Funktionen: datapack/ablauf.js.
 * ===================================================================== */

const fmtClock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let ablaufDrag = null;   // was gerade gezogen wird: { kind: 'baustein' | 'aktion' | 'eintrag', … }

function ablaufRedraw() { saveState(); renderAsmMain(); renderAsmOutput(); }

// Neuen Eintrag aus der Palette an einer Stelle anlegen (where = { wann, bei, ereignis })
function ablaufAdd(item, where) {
    const extra = { wann: where.wann, bei: where.bei ?? 0, ereignis: where.ereignis || '' };
    let e;
    if (item.kind === 'baustein') {
        const b = blockById(item.id);
        e = newAblaufEntry('baustein', { ...extra, baustein: item.id, phase: b?.typ === 'weltgrenze' && b.phasen.length ? 'alle' : '' });
    } else {
        e = newAblaufEntry(item.aktion, extra);
        if (item.aktion === 'gebiet') e.gebiet = state.welt.gebiete[0]?.id || '';
    }
    state.ablauf.push(e);
    ablaufRedraw();
}

function dropZone(where, label) {
    const z = h('div', { class: 'drop-zone' }, label);
    z.addEventListener('dragover', ev => { ev.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', ev => {
        ev.preventDefault();
        z.classList.remove('over');
        const d = ablaufDrag;
        ablaufDrag = null;
        if (!d) return;
        if (d.kind === 'eintrag') {
            const e = state.ablauf.find(x => x.id === d.id);
            if (!e) return;
            Object.assign(e, { wann: where.wann, bei: where.bei ?? e.bei, ereignis: where.ereignis || '' });
            // ans Ende dieser Gruppe
            state.ablauf = [...state.ablauf.filter(x => x !== e), e];
            ablaufRedraw();
        } else ablaufAdd(d, where);
    });
    return z;
}

function paletteChip(item, iconId, label, sub) {
    const chip = h('button', { class: 'pal-chip', draggable: 'true', title: tr('Auf die Zeitleiste ziehen – oder anklicken, um ihn ans Ende zu setzen'),
        onclick: () => {
            const last = Math.max(0, ...state.ablauf.filter(a => a.wann === 'zeit').map(a => num(a.bei, 0)));
            ablaufAdd(item, { wann: 'zeit', bei: last });
        } }, icon(iconId), h('span', null, label, sub ? h('small', null, sub) : null));
    chip.addEventListener('dragstart', ev => { ablaufDrag = item; ev.dataTransfer.setData('text/plain', label); ev.dataTransfer.effectAllowed = 'copy'; });
    chip.addEventListener('dragend', () => { ablaufDrag = null; });
    return chip;
}

function ablaufRow(e) {
    const ch = asmChanged;
    const b = e.aktion === 'baustein' ? blockById(e.baustein) : null;
    const ico = b ? BLOCK_BY_TYP.get(b.typ)?.icon : (ABLAUF_AKTIONEN.find(a => a[0] === e.aktion)?.[2] || 'barrier');
    const events = ablaufEvents();
    const row = h('div', { class: 'ablauf-row' + (e.aktion === 'baustein' && !b ? ' bad' : ''), draggable: 'true' },
        h('span', { class: 'drag-handle', title: tr('Ziehen, um den Zeitpunkt zu ändern') }, '⋮⋮'),
        icon(ico || 'barrier'),
        h('span', { class: 'ablauf-label' }, b ? b.name : ablaufLabel(e)),
        b?.typ === 'weltgrenze' ? selectInput(e, 'phase', borderPhases(b), { ch, after: ablaufRedraw, style: 'width:auto;max-width:260px' }) : null,
        e.aktion === 'gebiet' ? selectInput(e, 'gebiet', [['', tr('– Gebiet –')], ...state.welt.gebiete.map(g => [g.id, g.name || g.id])], { ch, style: 'width:auto' }) : null,
        h('span', { class: 'spacer' }),
        e.wann === 'zeit'
            ? h('span', { class: 'range-input' }, h('input', { type: 'number', min: 0, step: 1, value: e.bei, style: 'width:80px', title: tr('Sekunden nach Rundenstart'),
                onchange: ev => { e.bei = Math.max(0, Math.round(+ev.target.value || 0)); ablaufRedraw(); } }), h('span', null, 's'))
            : null,   // das Ereignis steht in der Überschrift der Gruppe; zum Wechseln in eine andere Gruppe ziehen
        h('button', { class: 'icon-btn', title: e.wann === 'zeit' ? tr('Stattdessen bei einem Ereignis') : tr('Stattdessen zu einem Zeitpunkt'), onclick: () => {
            if (e.wann === 'zeit') {
                if (!events.length) { toast(tr('Es gibt noch keine Ereignisse – z. B. Wellen in Spawn-Gebieten oder einen Countdown.')); return; }
                e.wann = 'ereignis'; e.ereignis = e.ereignis || events[0][0];
            } else e.wann = 'zeit';
            ablaufRedraw();
        } }, e.wann === 'zeit' ? '⚡' : '⏱'),
        h('button', { class: 'icon-btn', title: tr('Eine Zeile nach oben (Reihenfolge zum selben Zeitpunkt)'), onclick: () => {
            const same = state.ablauf.filter(x => x.wann === e.wann && (e.wann === 'zeit' ? num(x.bei) === num(e.bei) : x.ereignis === e.ereignis));
            const i = same.indexOf(e);
            if (i <= 0) return;
            const a = state.ablauf.indexOf(same[i - 1]), c = state.ablauf.indexOf(e);
            [state.ablauf[a], state.ablauf[c]] = [state.ablauf[c], state.ablauf[a]];
            ablaufRedraw();
        } }, '↑'),
        h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { state.ablauf = state.ablauf.filter(x => x !== e); ablaufRedraw(); } }, '🗑'));
    row.addEventListener('dragstart', ev => { ablaufDrag = { kind: 'eintrag', id: e.id }; ev.dataTransfer.setData('text/plain', e.id); ev.dataTransfer.effectAllowed = 'move'; });
    row.addEventListener('dragend', () => { ablaufDrag = null; });
    return row;
}

function renderAblaufSection() {
    const list = state.ablauf;
    const times = [...new Set([0, ...list.filter(a => a.wann === 'zeit').map(a => Math.max(0, Math.round(num(a.bei, 0))))])].sort((a, b) => a - b);
    const events = ablaufEvents();
    const usedEvents = [...new Set(list.filter(a => a.wann === 'ereignis').map(a => a.ereignis))];
    const nextTime = (times[times.length - 1] || 0) + 60;
    const newTime = h('input', { type: 'number', min: 0, step: 1, value: nextTime, style: 'width:80px' });

    const palette = h('div', { class: 'ablauf-palette' },
        h('div', { class: 'section-label' }, tr('Bausteine')),
        state.bausteine.length ? state.bausteine.map(b => paletteChip({ kind: 'baustein', id: b.id }, BLOCK_BY_TYP.get(b.typ).icon, b.name, b.name === BLOCK_BY_TYP.get(b.typ).label ? null : BLOCK_BY_TYP.get(b.typ).label))
            : h('div', { class: 'hint' }, tr('Noch keine – lege sie im Bereich Bausteine an.')),
        h('button', { class: 'btn btn-small btn-ghost', onclick: () => showView('blocks') }, tr('Bausteine bearbeiten →')),
        h('div', { class: 'section-label', style: 'margin-top:12px' }, tr('Aktionen')),
        ABLAUF_AKTIONEN.map(([k, l, ic]) => paletteChip({ kind: 'aktion', aktion: k }, ic, l)));

    const group = (title, sub, where, entries, cls = '') => h('div', { class: 'ablauf-group ' + cls },
        h('div', { class: 'ablauf-time' }, h('b', null, title), sub ? h('span', { class: 'hint' }, sub) : null),
        entries.map(ablaufRow),
        dropZone(where, entries.length ? tr('+ hierher ziehen') : tr('Baustein hierher ziehen')));

    const timeline = h('div', { class: 'ablauf-timeline' },
        times.map(t => group(t === 0 ? tr('▶ Rundenstart') : tr`nach ${fmtClock(t)}`, t === 0 ? tr('0 s – direkt nach dem Start, in dieser Reihenfolge') : `${t} s`,
            { wann: 'zeit', bei: t }, list.filter(a => a.wann === 'zeit' && Math.round(num(a.bei, 0)) === t), t === 0 ? 'start' : '')),
        h('div', { class: 'ablauf-group new' },
            h('div', { class: 'ablauf-time' }, h('b', null, tr('Neuer Zeitpunkt')), h('span', { class: 'range-input' }, newTime, h('span', null, tr('s nach Start')))),
            (() => {
                const z = h('div', { class: 'drop-zone' }, tr('Baustein hierher ziehen'));
                z.addEventListener('dragover', ev => { ev.preventDefault(); z.classList.add('over'); });
                z.addEventListener('dragleave', () => z.classList.remove('over'));
                z.addEventListener('drop', ev => {
                    ev.preventDefault();
                    const d = ablaufDrag; ablaufDrag = null;
                    if (!d) return;
                    const where = { wann: 'zeit', bei: Math.max(0, Math.round(+newTime.value || 0)) };
                    if (d.kind === 'eintrag') { const e = state.ablauf.find(x => x.id === d.id); if (e) { Object.assign(e, where); ablaufRedraw(); } }
                    else ablaufAdd(d, where);
                });
                return z;
            })()),
        usedEvents.map(k => group(tr`⚡ ${(events.find(e => e[0] === k) || ['', tr`(fehlt: ${k})`])[1]}`, tr('bei Ereignis'), { wann: 'ereignis', ereignis: k }, list.filter(a => a.wann === 'ereignis' && a.ereignis === k), 'event')),
        events.length ? h('div', { class: 'ablauf-group new' },
            h('div', { class: 'ablauf-time' }, h('b', null, tr('Bei einem Ereignis')),
                (() => {
                    const sel = h('select', { style: 'width:auto;max-width:260px' }, events.filter(e => !usedEvents.includes(e[0])).map(([k, l]) => h('option', { value: k }, l)));
                    const z = h('div', { class: 'drop-zone' }, tr('Baustein hierher ziehen'));
                    z.addEventListener('dragover', ev => { ev.preventDefault(); z.classList.add('over'); });
                    z.addEventListener('dragleave', () => z.classList.remove('over'));
                    z.addEventListener('drop', ev => {
                        ev.preventDefault();
                        const d = ablaufDrag; ablaufDrag = null;
                        if (!d || !sel.value) return;
                        const where = { wann: 'ereignis', ereignis: sel.value };
                        if (d.kind === 'eintrag') { const e = state.ablauf.find(x => x.id === d.id); if (e) { Object.assign(e, where); ablaufRedraw(); } }
                        else ablaufAdd(d, where);
                    });
                    return [sel, z];
                })())) : null,
        h('div', { class: 'ablauf-group end' }, h('div', { class: 'ablauf-time' }, h('b', null, tr('■ Rundenende')),
            h('span', { class: 'hint' }, tr('durch die Siegbedingung, den Eintrag „Runde beenden“ oder von Hand: '), h('code', null, `/function ${dpNamespace()}:stop`)))));

    const body = h('div', null,
        explain(tr('Zieh Bausteine und Aktionen auf einen Zeitpunkt (Sekunden nach dem Start) oder auf ein Ereignis, z. B. „Welle 3 besiegt“. Zum selben Zeitpunkt läuft alles in der angezeigten Reihenfolge.')),
        h('div', { class: 'ablauf-grid' }, palette, timeline));
    return asmSection('ablauf', tr('Ablauf der Runde'), list.length ? tr`${list.length} Einträge` : null, body, HELP_DP.ablauf);
}

ASSEMBLY_SECTIONS.push({ key: 'ablauf', order: 3, render: renderAblaufSection });
