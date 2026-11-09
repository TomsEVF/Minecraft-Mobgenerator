'use strict';

/* =====================================================================
 * Einstellungsfenster (⚙ oben rechts)
 *
 *   Projekt       speichern, laden (Projektdatei oder einzelne Loot-Table-JSON)
 *   Importieren   Loot-Stellen (CSV), Kartenbild, Mob-Vorlage
 *   Oberfläche    Minecraft-Version, Sprache, Erklärtexte
 *   Darstellung   Farbschema (dunkel, hell, wie das System), kompakte Ansicht
 *
 * Die Bedienelemente für Projekt, Version, Sprache und Erklärungen stehen in index.html
 * (#settings-parts) und behalten ihre Logik aus loot/loot.js und mobs/mob.js – das Fenster
 * leiht sie sich beim Öffnen aus und legt sie beim Schließen zurück.
 * Darstellung wird nur in diesem Browser gespeichert (nicht in der Projektdatei).
 * ===================================================================== */

const UI_PREFS_KEY = 'lootbuilder.ui';
const uiPrefs = { theme: 'dunkel', kompakt: false };
try { Object.assign(uiPrefs, JSON.parse(localStorage.getItem(UI_PREFS_KEY) || '{}')); } catch { /* egal */ }
const systemLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

function applyUiPrefs() {
    const light = uiPrefs.theme === 'hell' || (uiPrefs.theme === 'system' && systemLight?.matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    document.documentElement.classList.toggle('compact', !!uiPrefs.kompakt);
}
function saveUiPrefs() {
    try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs)); } catch { /* egal */ }
    applyUiPrefs();
}
applyUiPrefs();
systemLight?.addEventListener?.('change', applyUiPrefs);

// Version am Knopf, damit man sie ohne Öffnen sieht
function updateSettingsBadge() {
    const b = $('#settings-version');
    if (b) b.textContent = state.version;
}

const SETTINGS_SECTIONS = [
    ['projekt', tr('Projekt')],
    ['import', tr('Importieren')],
    ['oberflaeche', tr('Oberfläche')],
    ['darstellung', tr('Darstellung')]
];

function openSettings(section = 'projekt') {
    const parts = $('#settings-parts');
    const borrowed = [];
    const borrow = sel => { const el = parts.querySelector(sel); if (el) borrowed.push(el); return el; };
    const sec = (key, title, ...content) => h('section', { class: 'set-sec', id: 'set-' + key },
        h('h4', null, title), ...content);
    const row = (label, control, hint) => h('div', { class: 'set-row' },
        h('div', { class: 'set-label' }, label, hint ? h('div', { class: 'hint' }, hint) : null),
        h('div', { class: 'set-control' }, control));

    const nav = h('nav', { class: 'set-nav' }, SETTINGS_SECTIONS.map(([k, l]) => h('button', {
        type: 'button', class: 'set-nav-btn', 'data-sec': k,
        onclick: () => { body.querySelector('#set-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); mark(k); }
    }, l)));
    const mark = k => nav.querySelectorAll('.set-nav-btn').forEach(b => b.classList.toggle('on', b.dataset.sec === k));

    const themeSeg = seg(uiPrefs, 'theme', [['dunkel', tr('Dunkel')], ['hell', tr('Hell')], ['system', tr('Wie das System')]], { ch: saveUiPrefs });
    const compact = h('label', { class: 'check' }, h('input', {
        type: 'checkbox', checked: uiPrefs.kompakt || undefined, onchange: e => { uiPrefs.kompakt = e.target.checked; saveUiPrefs(); }
    }), tr('Kompakte Ansicht (kleinere Schrift, engere Abstände)'));

    const body = h('div', { class: 'set-body' },
        sec('projekt', tr('Projekt'),
            explain(tr('Der Browser speichert deinen Stand automatisch. Als Datei sicherst du ihn zum Weiterarbeiten auf einem anderen Gerät oder zum Weitergeben.')),
            row(tr('Ganzes Projekt'), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, borrow('#btn-save'), borrow('#btn-load'), borrow('#file-load'), infoBtn(HELP.project, tr('Projekte'))),
                tr('Laden öffnet auch alte Projektdateien und einzelne Loot-Table-JSON-Dateien.')),
            row(tr('Neu oder Kopie'), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
                h('button', { class: 'btn', onclick: () => { m.close(); newProject(); } }, tr('Neues Projekt …')),
                h('button', { class: 'btn', onclick: () => saveProjectCopy() }, tr('Als Kopie speichern …'))),
                tr('Im Browser gibt es immer ein offenes Projekt. Eine Kopie bekommt einen eigenen Namen und Namespace, damit zwei Datapacks nebeneinander auf dem Server laufen können.'))),
        sec('import', tr('Importieren'),
            row(tr('Loot-Stellen (CSV)'), h('div', { class: 'row', style: 'gap:8px' },
                h('button', { class: 'btn', onclick: () => { m.close(); pickLootCsv(); } }, (state.welt.lootStellen || []).length ? tr('CSV erneut importieren (abgleichen)') : tr('CSV importieren')),
                infoBtn(HELP_DP.csv, tr('CSV-Import'))),
                tr('Aus dem Minecraft Server Panel oder aus tools/lootscan.py. Danach geht es im Zusammenbau weiter.')),
            row(tr('Karte'), h('button', { class: 'btn', onclick: () => { m.close(); pickMapImage(); } }, karteBild || Object.keys(state.welt.kartenExport || {}).length ? tr('Andere Karte …') : tr('Karte laden …')),
                tr('Den Karten-Export des Panels (die ZIP oder alle Dateien des entpackten Ordners) – oder ein anderes Bild deiner Welt, das du danach über zwei Punkte einpasst.')),
            row(tr('Mob-Vorlage'), borrow('#mob-load'), tr('Ein gespeicherter Mob (.mob.json) wird als neue Vorlage hinzugefügt.')),
            borrow('#mob-file')),
        sec('oberflaeche', tr('Oberfläche'),
            row(tr('Minecraft-Version'), borrow('.fmt-select:not(.lang-select)'), tr('Gilt für alle Bereiche: Items, Mobs und die Schreibweise der Befehle passen sich an.')),
            row(tr('Sprache'), borrow('.lang-select'), tr('Wechselt die Sprache der Oberfläche (die Seite lädt neu).')),
            row(tr('Erklärtexte'), borrow('#explain-wrap'))),
        sec('darstellung', tr('Darstellung'),
            row(tr('Farbschema'), themeSeg),
            row(tr('Dichte'), compact)));

    const m = openModal({
        title: tr('Einstellungen'), wide: true,
        body: h('div', { class: 'set-layout' }, nav, body),
        onClose: () => parts.append(...borrowed)   // ausgeliehene Bedienelemente zurücklegen
    });
    // Abschnitt beim Scrollen in der Navigation markieren
    body.addEventListener('scroll', () => {
        const top = body.getBoundingClientRect().top;
        let cur = SETTINGS_SECTIONS[0][0];
        body.querySelectorAll('.set-sec').forEach(s => { if (s.getBoundingClientRect().top - top < 60) cur = s.id.slice(4); });
        mark(cur);
    });
    mark(section);
    requestAnimationFrame(() => body.querySelector('#set-' + section)?.scrollIntoView({ block: 'start' }));
    return m;
}

function initSettings() {
    $('#btn-settings').addEventListener('click', () => openSettings());
    updateSettingsBadge();
    versionListeners.push(updateSettingsBadge);
}
