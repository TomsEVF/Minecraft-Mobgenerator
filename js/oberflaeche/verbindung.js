'use strict';

/* =====================================================================
 * Mit einem Sprachmodell verbinden (Projektmenü oben links)
 *
 * Auf dem eigenen Rechner läuft tools/mcp/server.mjs; das Sprachmodell startet ihn. Diese Seite fragt dort nach dem
 * nächsten Aufruf (die Anfrage wartet, bis einer da ist), führt ihn mit Api (kern/api.js) aus und schickt das Ergebnis
 * zurück. Jede Änderung erscheint sofort, mit Hinweis und „Rückgängig“. Ohne Verbindung läuft hier nichts.
 *
 * Gemerkt wird in diesem Browser: tools.mcp = { an, code, port }. Ein Link …/#verbinden=CODE verbindet direkt.
 * ===================================================================== */
const VERB_PORT = 8790;
const verb = { an: false, code: '', port: VERB_PORT, stand: 'aus', tab: '', aktiv: 0, lauf: 0, gedrueckt: false, live: false, zeichnen: null };
try { const s = JSON.parse(localStorage.getItem('tools.mcp') || '{}'); Object.assign(verb, { an: !!s.an, code: String(s.code || ''), port: +s.port || VERB_PORT }); } catch { /* egal */ }
// Kennung dieses Tabs; sie bleibt beim Neuladen, damit das Sprachmodell im selben Tab weiterarbeitet
try {
    const neuGeladen = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    verb.tab = (neuGeladen && sessionStorage.getItem('tools.mcp.tab')) || Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem('tools.mcp.tab', verb.tab);
} catch { verb.tab ||= Math.random().toString(36).slice(2) + Date.now().toString(36); }
const verbMerken = () => { try { localStorage.setItem('tools.mcp', JSON.stringify({ an: verb.an, code: verb.code, port: verb.port })); } catch { /* egal */ } };
const VERB_STAND = {
    aus: tr('Nicht verbunden'),
    sucht: tr('Wartet auf das Sprachmodell'),
    verbunden: tr('Verbunden'),
    falsch: tr('Der Code stimmt nicht')
};
function verbStand(s) {
    if (verb.stand === s) return;
    verb.stand = s;
    renderVerbindung();
    verb.zeichnen?.();
}
function renderVerbindung() {
    const el = $('#btn-verbindung');
    if (!el) return;
    el.hidden = !verb.an && verb.stand !== 'falsch';
    el.title = `${tr('Sprachmodell')}: ${VERB_STAND[verb.stand]}`;
    el.replaceChildren(h('span', { class: 'punkt-verb ' + verb.stand }), tr('Sprachmodell'));
}

/* ---------- Leitung ---------- */
const verbSenden = (pfad, daten, extra = {}) => fetch(`http://127.0.0.1:${verb.port}/bruecke/${pfad}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Code': verb.code }, body: JSON.stringify({ tab: verb.tab, ...daten }), ...extra
});
const pause = ms => new Promise(f => setTimeout(f, ms));
async function verbSchleife() {
    const lauf = ++verb.lauf;
    let warte = 1000;
    verbStand('sucht');
    while (verb.an && lauf === verb.lauf) {
        try {
            // erste Anfrage kommt sofort zurück: so steht gleich fest, ob der Code stimmt
            const r = await verbSenden('holen', { name: state.datapack.name, welt: state.welt.modell?.welt || '', aktiv: verb.aktiv, sofort: verb.stand !== 'verbunden' });
            if (lauf !== verb.lauf) return;
            if (r.status === 401) { verb.an = false; verbMerken(); verbStand('falsch'); return; }
            if (!r.ok) throw new Error(r.status);
            verbStand('verbunden');
            warte = 1000;
            if (r.status !== 200) continue;
            const a = await r.json();
            const antwort = await verbAusfuehren(a.name, a.args);
            await verbSenden('antwort', { id: a.id, antwort: JSON.parse(antwort) });
        } catch {
            if (lauf !== verb.lauf) return;
            verbStand('sucht');
            await pause(warte);
            warte = Math.min(4000, warte * 1.6);
        }
    }
}
async function verbAusfuehren(name, args) {
    const nein = fehler => JSON.stringify({ ok: false, fehler });
    if (name === '_welt' || Api.werkzeuge().find(w => w.name === name)?.aendert) {
        // Nicht mitten in eine Bewegung auf der Karte hinein; ein offenes Fenster (außer Anleitung und diesem Dialog) arbeitet noch mit dem alten Stand
        for (let i = 0; i < 50 && verb.gedrueckt; i++) await pause(100);
        if ([...$('#modal-root').children].some(m => !m.querySelector('.verb-dialog, .guide-content'))) return nein('Im Generator ist gerade ein Fenster offen. Bitte den Menschen, es zu schließen, und versuche es dann noch einmal.');
        const a = document.activeElement;
        if (a?.matches?.('input, textarea, select') && !a.closest('.modal')) a.blur();   // Getipptes übernehmen
    }
    return Api.rufenJson(name, args);
}
function verbinden(code, port = verb.port) {
    Object.assign(verb, { an: true, code: String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''), port: +port || VERB_PORT });
    verbMerken();
    verbSchleife();
}
function verbTrennen() {
    if (verb.stand === 'verbunden') verbSenden('ende', {}).catch(() => {});
    verb.an = false;
    verb.lauf++;
    verbMerken();
    verbStand('aus');
}

/* ---------- Fenster ---------- */
const verbBefehl = () => {
    // aus einer Datei geöffnet: der Pfad steht in der Adresse
    let ordner = tr('/Pfad/zum/Mobgenerator');
    if (location.protocol === 'file:') ordner = decodeURIComponent(location.pathname).replace(/\/[^/]*$/, '').replace(/^\/([A-Za-z]:)/, '$1');
    return `claude mcp add --scope user mobgenerator -- node "${ordner}/tools/mcp/server.mjs"`;
};
function openVerbindung() {
    const wert = { code: verb.code.replace(/(.{4})(?=.)/g, '$1-'), port: verb.port };
    const body = h('div', { class: 'verb-dialog' });
    const malen = () => {
        const an = verb.an;
        const los = () => { if (wert.code.trim()) verbinden(wert.code, wert.port); };
        const ein = h('input', { type: 'text', class: 'mono', value: wert.code, placeholder: 'XXXX-XXXX-XXXX', spellcheck: 'false', autocomplete: 'off', disabled: an || undefined, oninput: e => { wert.code = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') los(); } });
        body.replaceChildren(
            h('p', null, tr('Ein Sprachmodell wie Claude kann dieses Projekt lesen und ändern: Orte anlegen, Tags vergeben, Loot, Mobs und Regeln bauen. Du siehst jede Änderung sofort und kannst sie rückgängig machen.')),
            h('div', { class: 'verb-stand' }, h('span', { class: 'punkt-verb ' + verb.stand }), h('b', null, VERB_STAND[verb.stand]),
                verb.stand === 'sucht' ? h('span', { class: 'hint' }, tr('Der Server startet mit dem Sprachmodell. Sobald er läuft, verbindet sich die Seite von selbst.')) : null),
            field(tr('Verbindungscode'), h('div', { class: 'row', style: 'gap:8px' }, ein,
                an ? h('button', { class: 'btn', onclick: verbTrennen }, tr('Trennen')) : h('button', { class: 'btn btn-primary', onclick: los }, tr('Verbinden'))),
                tr('Frag das Sprachmodell nach dem Code, zum Beispiel: „Verbinde dich mit meinem Generator.“')),
            h('details', { class: 'verb-mehr' }, h('summary', null, tr('Zum ersten Mal einrichten')),
                h('p', null, tr('Auf deinem Rechner muss Node (ab Version 22) installiert sein. Für Claude Code gibst du im Terminal einmal diesen Befehl ein:')),
                h('div', { class: 'cmd' }, h('code', null, verbBefehl()), h('button', { class: 'icon-btn', title: tr('Kopieren'), onclick: () => copyText(verbBefehl()) }, '⧉')),
                h('p', { class: 'hint' }, tr('Safari blockiert die Verbindung von einer Internetseite zu deinem Rechner. Öffne dann den Link, den dir das Sprachmodell nennt: Er zeigt den Generator direkt von deinem Rechner. Dein Projekt nimmst du als Datei mit.')),
                field(tr('Port'), numInput(wert, 'port', { min: 1024, max: 65535, step: 1, width: 100 }), tr('Nur ändern, wenn der Server auf einem anderen Port läuft.'))));
    };
    const m = openModal({ title: tr('Mit Sprachmodell verbinden'), body, onClose: () => { verb.zeichnen = null; } });
    verb.zeichnen = () => { const auf = body.querySelector('details')?.open; malen(); if (auf) body.querySelector('details').open = true; };
    malen();
    return m;
}

/* ---------- Nur im offenen Generator ---------- */
Api.dazu('zeigen', {
    b: 'Dem Menschen im offenen Generator etwas zeigen: einen Ort, Dinge, eine Koordinate oder die Seite eines Objekts. Ändert nichts am Projekt.',
    e: { type: 'object', additionalProperties: false, properties: {
        ort: { type: 'string', description: 'Schlüssel eines Orts, z. B. b~wueste' },
        dinge: { type: 'array', items: { type: 'string' }, description: 'Schlüssel aus dinge_suchen' },
        x: { type: 'number' }, z: { type: 'number' },
        art: { type: 'string', enum: ['tag', 'loot_table', 'mob', 'gebiet', 'baustein', 'regel', 'spiel'] }, id: { type: 'string', description: 'ID zu art' }
    } },
    fn: a => {
        const nein = t => { throw new Error(t); };
        if (!verb.live) nein('Zeigen geht nur im offenen Generator (Modus „live“).');
        if ($('#modal-root').children.length) nein('Im Generator ist gerade ein Fenster offen.');
        if (a.ort) { if (!ortVon(a.ort)) nein(`Den Ort „${a.ort}“ gibt es nicht.`); showView('map'); ortZeigen(a.ort); return { gezeigt: a.ort }; }
        if (a.dinge?.length) { showView('map'); karteWaehlen(a.dinge); return { gezeigt: `${a.dinge.length} Dinge` }; }
        if (Number.isFinite(a.x) && Number.isFinite(a.z)) { showView('map'); karteHin(a.x, a.z); return { gezeigt: `${a.x} / ${a.z}` }; }
        const liste = { tag: state.welt.tags, loot_table: state.tables, mob: state.mobs, gebiet: state.welt.gebiete, baustein: state.bausteine, regel: state.regeln }[a.art];
        if (a.art !== 'spiel' && !liste?.some(o => o.id === a.id)) nein('Bitte ort, dinge, x und z oder art und id angeben (IDs stehen in uebersicht).');
        ({
            tag: () => oeffneTag(a.id), loot_table: () => { selectTable(a.id); showView('loot'); }, mob: () => { state.currentMob = a.id; setMobFromEntry(); showView('mob'); },
            gebiet: () => openGebietEditor(a.id), baustein: () => { state.currentBlock = a.id; showView('blocks'); }, regel: () => openRegel(a.id), spiel: () => showView('assembly')
        })[a.art]();
        return { gezeigt: `${a.art} ${a.id || ''}`.trim() };
    }
});

function initVerbindung() {
    verb.live = true;
    verb.aktiv = document.hasFocus() ? Date.now() : 0;
    window.addEventListener('focus', () => { verb.aktiv = Date.now(); });
    for (const [e, an] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) window.addEventListener(e, () => { verb.gedrueckt = an; }, true);
    window.addEventListener('pagehide', () => { if (verb.stand === 'verbunden') verbSenden('ende', {}, { keepalive: true }).catch(() => {}); });
    window.addEventListener('pageshow', ev => { if (ev.persisted && verb.an) verbSchleife(); });
    $('#btn-verbindung').addEventListener('click', openVerbindung);
    // Nach jeder Änderung durch das Sprachmodell: neu zeichnen und sagen, was war
    Api.nachher = (namen, ganz) => {
        syncVersionSelect();
        if (ganz) weltDaNeuZeichnen();
        renderAllViews();
        const n = [...new Set(namen || [])];
        const text = !n.length ? tr('Das Sprachmodell hat das Projekt geändert') : n.length > 3 ? tr`Das Sprachmodell hat ${n.length} Dinge geändert` : tr`Das Sprachmodell hat geändert: ${n.join(', ')}`;
        if (ganz) toast(text); else melde(text);
    };
    const m = location.hash.match(/^#verbinden=([A-Za-z0-9-]{12,16})$/);
    if (m) { history.replaceState(null, '', location.pathname + location.search); verbinden(m[1], location.hostname === '127.0.0.1' && location.port ? location.port : verb.port); } else if (verb.an) verbSchleife();
    renderVerbindung();
}
