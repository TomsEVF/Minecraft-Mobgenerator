'use strict';

/* =====================================================================
 * Bausteine der Oberfläche: Kontextmenüs, Namensschilder der Tags, Meldungen mit „Rückgängig“
 *
 * menue(x, y, punkte, kopf)   Menü an einer Stelle; menueAn(el, punkte, kopf) unter einem Knopf
 *   punkte: { text | el, rechts, tun, unter: [punkte] | () => [punkte], rot, aus, haken } · '-' trennt · Node wird eingesetzt
 * kontext(fn)                 Attribute für h(): Rechtsklick (oder Menü-Taste) ruft fn(x, y) auf
 * schild(tag, weg)            Tag als Namensschild, mit weg() als ×
 * tagWahl(fn, opt)            Inhalt eines Menüs: Tag suchen oder neu anlegen, dann fn(tag, neu)
 * melde(text)                 Meldung mit „Rückgängig“ (kern/verlauf.js)
 * ===================================================================== */

const nf = n => Number(n).toLocaleString(LANG === 'en' ? 'en-GB' : 'de-DE');

/* ---------- Menüs ---------- */
const offeneMenues = [];
function menueZu(ab = 0) { offeneMenues.splice(ab).forEach(m => m.remove()); }
function menue(x, y, punkte, kopf = null, ebene = 0, linksVon = null) {
    menueZu(ebene);
    const m = h('div', { class: 'menue', role: 'menu' }, kopf ? h('div', { class: 'm-kopf' }, kopf) : null);
    const entmarkieren = () => m.querySelectorAll('.offen').forEach(o => o.classList.remove('offen'));
    let vorher = '-';
    for (const p of (typeof punkte === 'function' ? punkte() : punkte).flat()) {
        if (!p) continue;
        if (p === '-') { if (vorher !== '-') m.append(h('hr')); vorher = '-'; continue; }
        vorher = p;
        if (p instanceof Node) { m.append(p); continue; }
        const auf = () => {
            const r = b.getBoundingClientRect();
            entmarkieren();
            b.classList.add('offen');
            menue(r.right + 3, r.top - 5, p.unter, null, ebene + 1, r.left - 3);
        };
        const b = h('button', {
            type: 'button', class: 'm' + (p.rot ? ' rot' : ''), role: 'menuitem', 'aria-haspopup': p.unter ? 'menu' : null, disabled: p.aus ? true : null, title: p.titel || null,
            onclick: () => { if (p.unter) { auf(); offeneMenues[ebene + 1]?.querySelector('input,button')?.focus(); } else { menueZu(); p.tun?.(); } },
            onpointerenter: () => { if (p.unter) auf(); else { menueZu(ebene + 1); entmarkieren(); } }
        }, p.haken != null ? h('span', { class: 'm-haken' }, p.haken ? '✓' : '') : null, p.el || h('span', { class: 'm-text' }, p.text),
        p.unter ? h('span', { class: 'rechts' }, '›') : p.rechts != null ? h('span', { class: 'rechts zahl' }, p.rechts) : null);
        m.append(b);
    }
    if (m.lastChild?.tagName === 'HR') m.lastChild.remove();
    document.body.append(m);
    offeneMenues[ebene] = m;
    const r = m.getBoundingClientRect();
    if (x + r.width > innerWidth - 8) x = linksVon != null ? linksVon - r.width : x - r.width;
    if (y + r.height > innerHeight - 8) y = innerHeight - 8 - r.height;
    m.style.left = Math.max(8, x) + 'px';
    m.style.top = Math.max(8, y) + 'px';
    m.addEventListener('keydown', ev => {
        const l = [...m.querySelectorAll('button.m:not([disabled])')], i = l.indexOf(document.activeElement);
        if (ev.key === 'ArrowDown') { l[(i + 1) % l.length]?.focus(); ev.preventDefault(); }
        if (ev.key === 'ArrowUp') { l[(i - 1 + l.length) % l.length]?.focus(); ev.preventDefault(); }
        if (ev.key === 'ArrowRight' && l[i]?.getAttribute('aria-haspopup')) l[i].click();
        if (ev.key === 'ArrowLeft' && ebene && document.activeElement.tagName !== 'INPUT') { menueZu(ebene); offeneMenues[ebene - 1]?.querySelector('.offen')?.focus(); }
        if (ev.key === 'Escape') { menueZu(ebene); offeneMenues[ebene - 1]?.querySelector('.offen')?.focus(); ev.stopPropagation(); }
    });
    if (!ebene) m.querySelector('button.m:not([disabled]),input')?.focus({ preventScroll: true });
    return m;
}
function menueAn(el, punkte, kopf) {
    const r = el.getBoundingClientRect();
    const m = menue(r.left, r.bottom + 5, punkte, kopf);
    // kein Platz darunter: über den Knopf
    if (r.bottom + 5 + m.offsetHeight > innerHeight - 8) m.style.top = Math.max(8, r.top - 5 - m.offsetHeight) + 'px';
    m.querySelector('input')?.focus();
    return m;
}
document.addEventListener('pointerdown', ev => { if (!ev.target.closest?.('.menue')) menueZu(); }, true);
window.addEventListener('resize', () => menueZu());
window.addEventListener('blur', () => menueZu());

const kontext = fn => ({
    oncontextmenu: ev => {
        ev.preventDefault();
        ev.stopPropagation();
        const r = ev.currentTarget.getBoundingClientRect();
        fn(ev.clientX || r.left + 20, ev.clientY || r.bottom);
    }
});

/* ---------- Tags ---------- */
function schild(t, weg = null, text = '') {
    const s = h('span', { class: 'tag', title: t.name }, h('b', null, text || t.name),
        weg ? h('button', { type: 'button', 'aria-label': tr`Tag „${t.name}“ entfernen`, title: tr('Tag entfernen'), onclick: ev => { ev.stopPropagation(); weg(); } }, '×') : null);
    s.style.setProperty('--c', t.farbe);
    return s;
}
// Suchfeld und Liste der Tags für ein Menü. ohne = IDs, die schon da sind
function tagWahl(fn, { ohne = [] } = {}) {
    const box = h('div');
    const ein = h('input', { type: 'text', placeholder: tr('Tag suchen oder neu anlegen'), 'aria-label': tr('Tag suchen oder neu anlegen'), spellcheck: 'false' });
    const fertig = (t, neu) => { menueZu(); fn(t, neu); };
    const malen = () => {
        const q = ein.value.trim(), tags = state.welt.tags;
        const l = tags.filter(t => !ohne.includes(t.id) && t.name.toLowerCase().includes(q.toLowerCase()));
        box.replaceChildren(...l.map(t => h('button', { type: 'button', class: 'm', role: 'menuitem', onclick: () => fertig(t, false) }, schild(t),
            tags.indexOf(t) < 9 ? h('span', { class: 'rechts' }, tags.indexOf(t) + 1) : null)),
        q && !tags.some(t => t.name.toLowerCase() === q.toLowerCase())
            ? h('button', { type: 'button', class: 'm', role: 'menuitem', onclick: () => fertig(tagAnlegen(q), true) }, tr`„${q}“ neu anlegen`) : '',
        !l.length && !q ? h('div', { class: 'm-hinweis' }, tr('Noch kein Tag. Schreib einen Namen und drück Enter.')) : '');
    };
    ein.addEventListener('input', malen);
    ein.addEventListener('keydown', ev => { if (ev.key === 'Enter') box.querySelector('button')?.click(); });
    malen();
    return [ein, h('div', { class: 'm-rollt' }, box)];
}

/* ---------- Meldung mit „Rückgängig“ ---------- */
function melde(text) {
    const t = $('#toast');
    toast(text);
    t.append(h('button', { type: 'button', onclick: () => { t.classList.remove('show'); verlaufZurueck(); } }, tr('Rückgängig')));
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 5000);
}
