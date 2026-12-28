'use strict';

/* =====================================================================
 * Befehle prüfen (reine Logik, ohne Oberfläche)
 *
 * befehlPruefen(zeile) → null (in Ordnung) oder { pos, text } – so, wie Minecraft die Zeile beim Laden liest:
 * Der Befehlsbaum der gewählten Version steht in daten/befehle.js (aus dem Spiel ausgelesen), die Werte darin
 * (Selektoren, Koordinaten, SNBT, Items mit Komponenten, Pfade …) liest BefehlLeser. Eine Zeile, die Minecraft nicht
 * versteht, macht die ganze Funktion unbrauchbar – deshalb sind das Fehler und keine Hinweise.
 *
 * snbtPruefen(text)     → null oder { pos, text } (ein Wert in SNBT-Schreibweise)
 * nbtInhalt(text)       → „Eigenes NBT“ ohne die umschließende Klammer: { teile: [[Schlüssel, Rohtext]], fehler }
 * dateienPruefen(rt)    → alle Funktionen des Datapacks, trägt Fehler in rt.problems ein
 *
 * Nicht geprüft wird, was erst im Spiel feststeht: ob es ein Scoreboard, ein Team oder einen Spieler gibt.
 * ===================================================================== */

class BefehlFehler extends Error { constructor(pos, text) { super(text); this.pos = pos; } }

const BEFEHL_FARBEN = new Set(['black', 'dark_blue', 'dark_green', 'dark_aqua', 'dark_red', 'dark_purple', 'gold', 'gray', 'dark_gray', 'blue', 'green', 'aqua', 'red', 'light_purple', 'yellow', 'white', 'reset']);
const BEFEHL_SELEKTOR = new Set(['advancements', 'distance', 'dx', 'dy', 'dz', 'gamemode', 'level', 'limit', 'name', 'nbt', 'predicate', 'scores', 'sort', 'tag', 'team', 'type', 'x', 'x_rotation', 'y', 'y_rotation', 'z']);
const BEFEHL_MODI = ['survival', 'creative', 'adventure', 'spectator'];
const BEFEHL_TEXTTEILE = ['text', 'translate', 'keybind', 'score', 'selector', 'nbt', 'sprite', 'player', 'object', 'atlas'];
const BEFEHL_SLOT_RE = /^(armor\.(\*|head|chest|legs|feet|body)|container\.(\*|[1-4]?\d|5[0-3])|contents|enderchest\.(\*|1?\d|2[0-6])|horse\.(\*|chest|saddle|1?[0-4]|[5-9])|hotbar\.(\*|[0-8])|inventory\.(\*|1?\d|2[0-6])|mob\.inventory\.(\*|[0-7])|player\.(cursor|crafting\.(\*|[0-3]))|saddle|villager\.(\*|[0-7])|weapon(\.(\*|mainhand|offhand))?|piglin\.(\*|[0-7])|mount\..+)$/;

class BefehlLeser {
    constructor(text, pos = 0) { this.s = text; this.i = pos; }
    get da() { return this.i < this.s.length; }
    get c() { return this.s[this.i] || ''; }
    fehler(text, pos = this.i) { throw new BefehlFehler(pos, text); }
    ist(z) { return this.s.startsWith(z, this.i); }
    nimm(z) { if (this.ist(z)) { this.i += z.length; return true; } return false; }
    erwarte(z) { if (!this.nimm(z)) this.fehler(this.da ? tr`Hier fehlt „${z}“.` : tr`Am Ende fehlt „${z}“.`); }
    leer() { while (this.da && /\s/.test(this.c)) this.i++; }
    re(re) { re.lastIndex = this.i; const m = re.exec(this.s); if (!m) return null; this.i += m[0].length; return m[0]; }
    wort() { return this.re(/[^\s]*/y) || ''; }
    unquoted() { return this.re(/[0-9A-Za-z_\-.+]*/y) || ''; }

    // Zeichenkette in Anführungszeichen. SNBT kennt mehr Fluchtzeichen als die übrigen Befehlsteile
    quoted(snbt = false) {
        const a = this.i, q = this.c;
        this.i++;
        let out = '';
        while (this.da) {
            const z = this.s[this.i++];
            if (z === q) return out;
            if (z !== '\\') { out += z; continue; }
            const n = this.s[this.i++];
            if (n === '\\' || n === q || (snbt && (n === '"' || n === "'"))) out += n;
            else if (snbt && 'nstbfr'.includes(n || '?')) out += { n: '\n', s: ' ', t: '\t', b: '\b', f: '\f', r: '\r' }[n];
            else if (snbt && 'xuU'.includes(n || '?')) {
                const hex = this.re(new RegExp(`[0-9a-fA-F]{${{ x: 2, u: 4, U: 8 }[n]}}`, 'y'));
                if (!hex) this.fehler(tr`Nach „\\${n}“ fehlen Hex-Ziffern.`, this.i - 2);
                out += String.fromCodePoint(Math.min(0x10FFFF, parseInt(hex, 16)));
            } else if (snbt && n === 'N') { if (!this.re(/\{[^}]+\}/y)) this.fehler(tr('Nach „\\N“ fehlt der Name des Zeichens in { }.'), this.i - 2); out += '?'; }
            else this.fehler(tr`„\\${n || ''}“ ist kein gültiges Fluchtzeichen.`, this.i - 2);
        }
        this.fehler(tr('Das Anführungszeichen wird nicht geschlossen.'), a);
    }
    text() { return this.c === '"' || this.c === "'" ? this.quoted() : this.unquoted(); }

    zahl(ganz, { min = -Infinity, max = Infinity } = {}) {
        const a = this.i, t = this.re(/[-0-9.]+/y);
        if (!t) this.fehler(ganz ? tr('Hier fehlt eine ganze Zahl.') : tr('Hier fehlt eine Zahl.'), a);
        if (!(ganz ? /^-?\d+$/ : /^-?(\d+\.?\d*|\.\d+)$/).test(t)) this.fehler(ganz ? tr`„${t}“ ist keine ganze Zahl.` : tr`„${t}“ ist keine Zahl.`, a);
        const n = Number(t);
        if (n < min) this.fehler(tr`${t} ist zu klein – mindestens ${min}.`, a);
        if (n > max) this.fehler(tr`${t} ist zu groß – höchstens ${max}.`, a);
        return n;
    }

    // ID wie minecraft:stone; tag: „#“ erlaubt; liste: bekannte IDs ({ was, da(id) })
    id({ tag = false, liste = null } = {}) {
        const a = this.i, mitTag = tag && this.nimm('#');
        const t = this.re(/[0-9a-z_\-./:]*/y);
        if (!t) this.fehler(/[A-Z]/.test(this.c) ? tr('IDs bestehen nur aus Kleinbuchstaben, Ziffern und _ - . /') : tr('Hier fehlt eine ID.'), a);
        if (/[A-Z]/.test(this.c)) this.fehler(tr('IDs bestehen nur aus Kleinbuchstaben, Ziffern und _ - . /'));
        if ((t.match(/:/g) || []).length > 1 || t.split(':')[0].includes('/') && t.includes(':')) this.fehler(tr`„${t}“ ist keine gültige ID.`, a);
        if (liste && !mitTag) {
            const [ns, name] = t.includes(':') ? t.split(':') : ['minecraft', t];
            if (ns === 'minecraft' && !liste.da(name)) this.fehler(tr`${liste.was} „${name}“ gibt es in ${versionLabel()} nicht.`, a);
        }
        return (mitTag ? '#' : '') + t;
    }

    /* ---------- SNBT ---------- */
    snbt() {
        this.leer();
        const a = this.i, c = this.c;
        if (!c) this.fehler(tr('Hier fehlt ein Wert.'));
        if (c === '{') return this.snbtCompound();
        if (c === '[') {
            this.i++;
            const art = this.re(/[BIL];/y);
            const out = [];
            this.leer();
            while (!this.nimm(']')) {
                const b = this.i, v = this.snbt();
                if (art && typeof v !== 'number' && typeof v !== 'boolean') this.fehler(tr`In „[${art}“ dürfen nur Zahlen stehen.`, b);
                out.push(v);
                this.leer();
                if (this.nimm(',')) { this.leer(); continue; }
                if (this.c !== ']') this.fehler(this.da ? tr('In der Liste fehlt „,“ oder „]“.') : tr('Die eckige Klammer „[“ wird nicht geschlossen.'), this.da ? this.i : a);
            }
            return out;
        }
        if (c === '"' || c === "'") return this.quoted(true);
        const t = this.unquoted();
        if (!t) this.fehler(tr`„${c}“ passt hier nicht – erwartet wird ein Wert.`);
        if (this.c === '(' && (t === 'bool' || t === 'uuid')) {
            this.i++; this.snbt(); this.leer(); this.erwarte(')');
            return t === 'bool' ? true : [];
        }
        if (t === 'true' || t === 'false') return t === 'true';
        if (/^[-+]?(0x[0-9a-f_]+|0b[01_]+|(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(e[-+]?\d+)?)([us]?[bsilfd])?$/i.test(t)) return parseFloat(t.replace(/_/g, '')) || 0;
        if (/^[-+.\d]/.test(t)) this.fehler(tr`„${t}“ ist keine Zahl. Texte, die mit einer Ziffer beginnen, brauchen Anführungszeichen.`, a);
        return t;
    }
    snbtCompound() {
        const a = this.i, out = {};
        this.i++;
        this.leer();
        while (!this.nimm('}')) {
            if (!this.da) this.fehler(tr('Die geschweifte Klammer „{“ wird nicht geschlossen.'), a);
            const k = this.c === '"' || this.c === "'" ? this.quoted(true) : this.unquoted();
            if (!k) this.fehler(tr`„${this.c}“ passt hier nicht – erwartet wird ein Name wie Motion:`);
            this.leer();
            if (!this.nimm(':')) this.fehler(tr`Nach „${k}“ fehlt „:“ mit einem Wert.`);
            out[k] = this.snbt();
            this.leer();
            if (this.nimm(',')) { this.leer(); continue; }
            if (this.c !== '}') this.fehler(this.da ? tr`Nach dem Wert von „${k}“ fehlt „,“ oder „}“.` : tr('Die geschweifte Klammer „{“ wird nicht geschlossen.'), this.da ? this.i : a);
        }
        return out;
    }
    textKomponente() {
        const a = this.i, v = this.snbt();
        const gut = x => typeof x === 'string' || typeof x === 'boolean' || typeof x === 'number' || (Array.isArray(x) ? x.length > 0 && x.every(gut)
            : BEFEHL_TEXTTEILE.some(k => k in x) && (!Array.isArray(x.extra) || (x.extra.length > 0 && x.extra.every(gut))));
        if (!gut(v)) this.fehler(tr('Das ist kein gültiger Text – es fehlt z. B. text:"…".'), a);
        return v;
    }

    /* ---------- Koordinaten ---------- */
    koordinaten(n, { ganz = false, dach = true } = {}) {
        const a = this.i;
        let art = '';
        for (let k = 0; k < n; k++) {
            if (k) { if (!this.nimm(' ')) this.fehler(n === 2 ? tr('Hier fehlen Koordinaten: zwei Zahlen (x z).') : tr('Hier fehlen Koordinaten: drei Zahlen (x y z).'), this.da ? this.i : a); }
            const b = this.i, z = this.c;
            if (z === '^' || z === '~') {
                if (z === '^' && !dach) this.fehler(tr('„^“ geht hier nicht.'));
                this.i++;
                if (this.da && this.c !== ' ') this.zahl(false);
            } else this.zahl(ganz);
            const neu = z === '^' ? '^' : 'welt';
            if (art && art !== neu) this.fehler(tr('„^“ lässt sich nicht mit „~“ oder festen Zahlen mischen.'), b);
            art = neu;
        }
    }
    bereich(ganz) {
        const a = this.i, t = this.re(/[-0-9.]+/y) || '';
        const z = ganz ? '-?\\d+' : '-?(\\d+\\.?\\d*?|\\.\\d+)';
        if (!new RegExp(`^(${z}|${z}\\.\\.|\\.\\.${z}|${z}\\.\\.${z})$`).test(t)) this.fehler(tr`„${t}“ ist kein Bereich. Richtig ist z. B. 5, 1.., ..10 oder 1..10.`, a);
        const [von, bis] = t.split('..').map(x => (x === '' || x == null ? null : +x));
        if (t.includes('..') && von != null && bis != null && von > bis) this.fehler(tr`Im Bereich ${t} ist der Anfang größer als das Ende.`, a);
    }

    /* ---------- Spieler und Entities ---------- */
    selektor({ einzeln = false, spieler = false } = {}) {
        const a = this.i;
        this.i++;
        const art = this.s[this.i++] || '';
        if (!'pareSsn'.replace('S', '').includes(art) || !art) this.fehler(tr`„@${art}“ gibt es nicht. Möglich sind @p, @a, @r, @s, @e und @n.`, a);
        let eins = 'prsn'.includes(art), nurSpieler = 'par'.includes(art) || art === 's';
        if (this.nimm('[')) {
            this.leer();
            while (!this.nimm(']')) {
                if (!this.da) this.fehler(tr('Die eckige Klammer „[“ wird nicht geschlossen.'), a);
                const b = this.i, k = this.text();
                if (!BEFEHL_SELEKTOR.has(k)) this.fehler(k ? tr`Die Auswahl „${k}“ gibt es nicht.` : tr`„${this.c}“ passt hier nicht.`, b);
                this.leer(); this.erwarte('='); this.leer();
                const w = this.i, nicht = ['gamemode', 'name', 'nbt', 'predicate', 'tag', 'team', 'type'].includes(k) && this.nimm('!');
                if (nicht) this.leer();
                switch (k) {
                    case 'limit': if (this.zahl(true, { min: 1 }) === 1) eins = true; else eins = false; break;
                    case 'x': case 'y': case 'z': case 'dx': case 'dy': case 'dz': this.zahl(false); break;
                    case 'distance': case 'x_rotation': case 'y_rotation': this.bereich(false); break;
                    case 'level': this.bereich(true); break;
                    case 'sort': { const t = this.unquoted(); if (!['nearest', 'furthest', 'random', 'arbitrary'].includes(t)) this.fehler(tr`sort=${t} gibt es nicht (nearest, furthest, random, arbitrary).`, w); break; }
                    case 'gamemode': { const t = this.unquoted(); if (!BEFEHL_MODI.includes(t)) this.fehler(tr`Den Spielmodus „${t}“ gibt es nicht.`, w); break; }
                    case 'type': { const t = this.id({ tag: true, liste: BEFEHL_LISTEN.entity_type() }); if (!nicht && /^(minecraft:)?player$/.test(t)) nurSpieler = true; break; }
                    case 'nbt': if (this.c !== '{') this.fehler(tr('nbt= braucht einen Block in { }.')); this.snbtCompound(); break;
                    case 'predicate': this.id(); break;
                    case 'scores': case 'advancements': {
                        this.erwarte('{');
                        this.leer();
                        while (!this.nimm('}')) {
                            if (!this.da) this.fehler(tr('Die geschweifte Klammer „{“ wird nicht geschlossen.'), w);
                            const o = k === 'scores' ? this.unquoted() : this.id();
                            if (!o) this.fehler(tr('Hier fehlt der Name eines Scoreboards.'));
                            this.leer(); this.erwarte('='); this.leer();
                            if (k === 'scores') this.bereich(true);
                            else if (this.c === '{') { if (!this.re(/\{[^{}]*\}/y)) this.fehler(tr('Die geschweifte Klammer „{“ wird nicht geschlossen.')); }
                            else if (!this.re(/true|false/y)) this.fehler(tr('Hier fehlt true oder false.'));
                            this.leer();
                            if (this.nimm(',')) this.leer(); else if (this.c !== '}') this.fehler(tr('Hier fehlt „,“ oder „}“.'));
                        }
                        break;
                    }
                    default: this.text();       // name, tag, team: auch leer erlaubt
                }
                this.leer();
                if (this.nimm(',')) { this.leer(); continue; }
                if (this.c !== ']') this.fehler(this.da ? tr('Hier fehlt „,“ oder „]“.') : tr('Die eckige Klammer „[“ wird nicht geschlossen.'), this.da ? this.i : a);
            }
        }
        if (einzeln && !eins) this.fehler(tr`${this.s.slice(a, this.i)} kann mehrere treffen, hier ist nur einer erlaubt – ergänze limit=1.`, a);
        if (spieler && !nurSpieler) this.fehler(tr('Hier sind nur Spieler erlaubt – nimm @a, @p, @r, @s oder ergänze type=player.'), a);
    }
    wer(p) {
        if (this.c === '@') { this.selektor({ einzeln: p?.amount === 'single', spieler: p?.type === 'players' }); return; }
        const a = this.i, t = this.c === '"' ? this.quoted() : this.wort();
        if (!t || t.length > 16 && !/^[0-9a-f-]{36}$/i.test(t)) this.fehler(tr`„${t}“ ist kein Spielername und kein Selektor.`, a);
    }

    /* ---------- Blöcke und Items ---------- */
    block(pruefen) {
        this.id({ tag: pruefen, liste: BEFEHL_LISTEN.block() });
        if (this.nimm('[')) {
            this.leer();
            while (!this.nimm(']')) {
                const k = this.text(); if (!k) this.fehler(tr('Hier fehlt eine Block-Eigenschaft wie facing=north.'));
                this.leer(); this.erwarte('='); this.leer(); if (!this.text()) this.fehler(tr`Nach „${k}=“ fehlt der Wert.`); this.leer();
                if (this.nimm(',')) this.leer(); else if (this.c !== ']') this.fehler(tr('Hier fehlt „,“ oder „]“.'));
            }
        }
        if (this.c === '{') this.snbtCompound();
    }
    item(pruefen) {
        if (!(pruefen && this.nimm('*'))) this.id({ tag: pruefen, liste: BEFEHL_LISTEN.item() });
        if (!this.nimm('[')) return;
        this.leer();
        while (!this.nimm(']')) {
            if (!this.da) this.fehler(tr('Die eckige Klammer „[“ wird nicht geschlossen.'));
            const weg = this.nimm('!');
            this.leer();
            this.id();
            this.leer();
            if (this.nimm('=') || (pruefen && this.nimm('~'))) { this.snbt(); this.leer(); }
            else if (!weg && !pruefen) this.fehler(tr('Nach der Item-Komponente fehlt „=“ mit einem Wert.'));
            if (this.nimm(',') || (pruefen && this.nimm('|'))) { this.leer(); continue; }
            if (this.c !== ']') this.fehler(this.da ? tr('Hier fehlt „,“ oder „]“.') : tr('Die eckige Klammer „[“ wird nicht geschlossen.'));
        }
    }
    nbtPfad() {
        const a = this.i;
        let teile = 0;
        while (this.da && this.c !== ' ') {
            if (this.c === '.') { this.i++; if (!teile || !this.da || this.c === ' ' || this.c === '[' ) this.fehler(tr('Der NBT-Pfad ist unvollständig.')); }
            if (this.c === '[') {
                this.i++;
                if (this.c === '{') this.snbtCompound(); else if (this.c !== ']') this.zahl(true);
                this.erwarte(']');
            } else {
                if (this.c === '"' || this.c === "'") this.quoted();
                else if (this.c !== '{') { if (!this.re(/[^\s"'[\].{}]+/y)) this.fehler(tr`„${this.c}“ passt nicht in einen NBT-Pfad.`); }
                if (this.c === '{') this.snbtCompound();
            }
            teile++;
        }
        if (!teile) this.fehler(tr('Hier fehlt ein NBT-Pfad.'), a);
    }
    auswahl(was, werte) {
        const a = this.i, t = this.wort();
        if (!werte.includes(t)) this.fehler(tr`${was} „${t}“ gibt es nicht.`, a);
    }
    // ID oder der Inhalt direkt als SNBT (Loot-Tables, Dialoge, Prädikate)
    idOderInhalt(opt) { if (this.c === '{' || this.c === '[') this.snbt(); else this.id(opt); }
}

// IDs eines Registers in der gewählten Version (daten/befehle.js)
const BEFEHL_REGISTER = new Map();
function befehlRegister(reg) {
    const key = state.version + ' ' + reg;
    if (!BEFEHL_REGISTER.has(key)) {
        const B = window.MC_BEFEHLE, n = Object.keys(B.v).indexOf(state.version), ids = new Set();
        for (const [von, l] of Object.entries(B.r[reg])) { const [a, b] = von.split('-').map(Number); if (a <= n && n <= b) l.split(' ').forEach(id => ids.add(id)); }
        BEFEHL_REGISTER.set(key, ids);
    }
    return BEFEHL_REGISTER.get(key);
}
// Bekannte IDs der gewählten Version
const BEFEHL_LISTEN = {
    entity_type: () => ({ was: tr('Das Entity'), da: id => (id === 'player' || !ENTITIES.size ? true : ENTITIES.has(id) && availIn('entities', id)) }),
    item: () => ({ was: tr('Das Item'), da: id => id === 'air' || (ITEMS.has(id) && availIn('items', id)) }),
    block: () => ({ was: tr('Den Block'), da: id => befehlRegister('block').has(id) }),
    'worldgen/biome': () => ({ was: tr('Das Biom'), da: id => befehlRegister('worldgen/biome').has(id) }),
    particle_type: () => ({ was: tr('Die Partikel'), da: id => befehlRegister('particle_type').has(id) }),
    damage_type: () => ({ was: tr('Die Schadensart'), da: id => befehlRegister('damage_type').has(id) }),
    mob_effect: () => ({ was: tr('Den Effekt'), da: id => (regOptions('mob_effect') || []).some(([x]) => x === id) }),
    attribute: () => ({ was: tr('Das Attribut'), da: id => (regOptions('attribute') || []).some(([x]) => x === id) }),
    enchantment: () => ({ was: tr('Die Verzauberung'), da: id => ENCH.has(id) && availIn('enchantments', id) })
};

// Leser je Parser des Befehlsbaums: fn(leser, eigenschaften)
const BEFEHL_PARSER = {
    'brigadier:bool': r => { const a = r.i, t = r.unquoted(); if (t !== 'true' && t !== 'false') r.fehler(tr`Hier muss true oder false stehen, nicht „${t}“.`, a); },
    'brigadier:integer': (r, p) => r.zahl(true, { min: -2147483648, max: 2147483647, ...p }),
    'brigadier:long': r => r.zahl(true),
    'brigadier:float': (r, p) => r.zahl(false, p || {}),
    'brigadier:double': (r, p) => r.zahl(false, p || {}),
    'brigadier:string': (r, p) => { if (p.type === 'greedy') r.i = r.s.length; else { const a = r.i, t = p.type === 'word' ? r.unquoted() : r.text(); if (!t && r.i === a) r.fehler(tr('Hier fehlt ein Text.')); } },
    'minecraft:entity': (r, p) => r.wer(p),
    'minecraft:score_holder': (r, p) => { if (r.c === '@') r.selektor({ einzeln: p?.amount === 'single' }); else { const t = r.wort(); if (t === '*' && p?.amount === 'single') r.fehler(tr('„*“ geht hier nicht – es braucht genau einen Namen.'), r.i - 1); } },
    'minecraft:game_profile': r => { if (r.c === '@') r.selektor({ spieler: true }); else r.wort(); },
    'minecraft:block_pos': r => r.koordinaten(3, { ganz: true }),
    'minecraft:column_pos': r => r.koordinaten(2, { ganz: true }),
    'minecraft:vec3': r => r.koordinaten(3),
    'minecraft:vec2': r => r.koordinaten(2, { dach: false }),
    'minecraft:rotation': r => r.koordinaten(2, { dach: false }),
    'minecraft:angle': r => { r.nimm('~'); if (r.da && r.c !== ' ') r.zahl(false); },
    'minecraft:block_state': r => r.block(false),
    'minecraft:block_predicate': r => r.block(true),
    'minecraft:item_stack': r => r.item(false),
    'minecraft:item_predicate': r => r.item(true),
    'minecraft:component': r => r.textKomponente(),
    'minecraft:style': r => { if (r.c !== '{') r.fehler(tr('Hier fehlt ein Block in { }.')); r.snbtCompound(); },
    'minecraft:message': r => {
        // Selektoren im Text werden ersetzt – ein kaputter macht den Befehl ungültig, ein einzelnes @ nicht
        for (let m; (m = r.re(/[^@]*/y)) != null && r.da;) { if (/@[parsen](\[|$|[^\w])/.test(r.s.slice(r.i, r.i + 3).padEnd(3, ' '))) r.selektor(); else r.i++; }
    },
    'minecraft:nbt_compound_tag': r => { if (r.c !== '{') r.fehler(tr('Hier fehlt ein Block in { }.')); r.snbtCompound(); },
    'minecraft:nbt_tag': r => { if (r.c === ' ') r.fehler(tr('Hier fehlt ein Wert.')); r.snbt(); },
    'minecraft:nbt_path': r => r.nbtPfad(),
    'minecraft:particle': r => { r.id({ liste: BEFEHL_LISTEN.particle_type() }); if (r.c === '{') r.snbtCompound(); },
    'minecraft:int_range': r => r.bereich(true),
    'minecraft:float_range': r => r.bereich(false),
    'minecraft:objective': r => { if (!r.unquoted()) r.fehler(tr('Hier fehlt der Name eines Scoreboards.')); },
    'minecraft:objective_criteria': r => {
        const a = r.i, t = r.wort();
        if (!/^(dummy|trigger|deathCount|playerKillCount|totalKillCount|health|food|air|armor|xp|level|(teamkill|killedByTeam)\.[a-z_]+|[a-z_.]+:[a-z0-9_./-]+(\.[a-z0-9_-]+)*:?[a-z0-9_./-]*)$/.test(t)) r.fehler(tr`„${t}“ kann ein Scoreboard nicht zählen.`, a);
    },
    'minecraft:scoreboard_slot': r => { const a = r.i, t = r.wort(); if (!/^(list|sidebar|below_name|sidebar\.team\.[a-z_]+)$/.test(t)) r.fehler(tr`Den Platz „${t}“ gibt es nicht (list, sidebar, below_name).`, a); },
    'minecraft:operation': r => r.auswahl(tr('Die Rechenart'), ['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><']),
    'minecraft:swizzle': r => { const a = r.i, t = r.wort(); if (!/^[xyz]{1,3}$/.test(t) || new Set(t).size !== t.length) r.fehler(tr`Hier müssen Achsen stehen, z. B. xyz – nicht „${t}“.`, a); },
    'minecraft:team': r => { if (!r.unquoted()) r.fehler(tr('Hier fehlt der Name eines Teams.')); },
    'minecraft:time': (r, p) => { const a = r.i; r.zahl(false, { min: p?.min }); if (r.da && r.c !== ' ') { if (!r.re(/[dst](?![^\s])/y)) r.fehler(tr('Zeitangaben enden auf t (Ticks), s (Sekunden) oder d (Tage).'), a); } },
    'minecraft:uuid': r => { const a = r.i; if (!/^([0-9a-f]+-){4}[0-9a-f]+$/i.test(r.wort())) r.fehler(tr('Das ist keine UUID.'), a); },
    'minecraft:color': r => { const a = r.i, t = r.wort(); if (!BEFEHL_FARBEN.has(t)) r.fehler(tr`Die Farbe „${t}“ gibt es nicht.`, a); },
    'minecraft:team_color': r => { const a = r.i, t = r.wort(); if (!BEFEHL_FARBEN.has(t)) r.fehler(tr`Die Farbe „${t}“ gibt es nicht.`, a); },
    'minecraft:hex_color': r => { const a = r.i; if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(r.wort())) r.fehler(tr('Das ist keine Farbe wie FF8800.'), a); },
    'minecraft:gamemode': r => r.auswahl(tr('Den Spielmodus'), BEFEHL_MODI),
    'minecraft:entity_anchor': r => r.auswahl(tr('Den Punkt'), ['eyes', 'feet']),
    'minecraft:heightmap': r => r.auswahl(tr('Die Höhenkarte'), ['world_surface', 'motion_blocking', 'motion_blocking_no_leaves', 'ocean_floor']),
    'minecraft:template_mirror': r => r.auswahl(tr('Die Spiegelung'), ['none', 'front_back', 'left_right']),
    'minecraft:template_rotation': r => r.auswahl(tr('Die Drehung'), ['none', 'clockwise_90', '180', 'counterclockwise_90']),
    'minecraft:item_slot': r => { const a = r.i, t = r.wort(); if (!BEFEHL_SLOT_RE.test(t) || t.includes('*')) r.fehler(tr`Den Platz „${t}“ gibt es nicht (z. B. weapon.mainhand, armor.head, container.0).`, a); },
    'minecraft:item_slots': r => { const a = r.i, t = r.wort(); if (!BEFEHL_SLOT_RE.test(t)) r.fehler(tr`Den Platz „${t}“ gibt es nicht (z. B. weapon.*, armor.*, container.*).`, a); },
    'minecraft:function': r => r.id({ tag: true }),
    'minecraft:dimension': r => r.id(),
    'minecraft:resource_location': r => r.id(),
    'minecraft:resource_key': r => r.id(),
    'minecraft:resource': (r, p) => r.id({ liste: BEFEHL_LISTEN[p.registry.replace('minecraft:', '')]?.() }),
    'minecraft:resource_or_tag': (r, p) => r.id({ tag: true, liste: BEFEHL_LISTEN[p?.registry?.replace('minecraft:', '')]?.() }),
    'minecraft:resource_or_tag_key': r => r.id({ tag: true }),
    'minecraft:loot_table': r => r.idOderInhalt(),
    'minecraft:loot_predicate': r => r.idOderInhalt(),
    'minecraft:loot_modifier': r => r.idOderInhalt(),
    // ab 26.3: Platz wie bisher (weapon.*) oder eine Slot-Quelle (ID oder { … })
    'minecraft:slot_source': r => { const a = r.i; if (r.c !== '{' && r.c !== '[') { const t = r.wort(); if (BEFEHL_SLOT_RE.test(t)) return; if (/^(weapon|armor|container|hotbar|inventory|enderchest|horse|villager)\./.test(t)) r.fehler(tr`Den Platz „${t}“ gibt es nicht (z. B. weapon.*, armor.*, container.*).`, a); r.i = a; } r.idOderInhalt(); },
    'minecraft:feature': r => r.idOderInhalt(),
    'minecraft:dialog': r => r.idOderInhalt()
};

const BEFEHL_VERSIONEN = () => window.MC_BEFEHLE?.v || {};
const befehlePruefbar = () => state.version in BEFEHL_VERSIONEN();

/* So liest Minecraft: Passt das nächste Wort auf ein festes Wort, zählt nur dieses, sonst werden die Werte probiert.
 * Bei mehreren Möglichkeiten zählt für die Meldung der Weg, der am weitesten kommt. */
function befehlLesen(text) {
    const B = window.MC_BEFEHLE, wurzel = B.v[state.version];
    const ziel = w => (w === '/' ? wurzel : w.split(' ').reduce((i, k) => B.n[i][4][k], wurzel));
    let weit = null;
    const merke = e => { if (!weit || e.pos > weit.pos) weit = e; };
    const gehe = (i, pos) => {
        let [, , , weiter, kinder] = B.n[i];
        if (weiter) kinder = B.n[ziel(weiter)][4];
        const wort = /^[^\s]*/.exec(text.slice(pos))[0];
        const liste = Object.entries(kinder);
        const fest = liste.filter(([k, c]) => !B.n[c][0] && k === wort);
        for (const [k, c] of fest.length ? fest : liste.filter(([, x]) => B.n[x][0])) {
            const n = B.n[c];
            let ende = pos + k.length;
            if (n[0]) {
                const r = new BefehlLeser(text, pos);
                try {
                    // Unbekannte Werte einer neuen Version: bis zum nächsten Leerzeichen, Klammern im Ganzen
                    const lesen = BEFEHL_PARSER[n[0]] || (x => { if ('{['.includes(x.c)) x.snbt(); else x.wort(); });
                    lesen(r, n[1] || null);
                    if (r.da && r.c !== ' ') r.fehler(tr`„${r.wort().slice(0, 20)}“ passt hier nicht.`, r.i);
                } catch (e) {
                    if (!(e instanceof BefehlFehler)) throw e;
                    merke({ pos: e.pos, text: e.message });
                    continue;
                }
                ende = r.i;
            }
            if (ende >= text.length) {
                if (n[2]) return true;
                merke({ pos: text.length, text: tr`Der Befehl ist unvollständig – es fehlt: ${befehlErwartet(c, ziel)}.` });
                continue;
            }
            if (!Object.keys(n[4]).length && !n[3]) { merke({ pos: ende, text: tr`„${text.slice(ende + 1, ende + 25)}“ ist zu viel.` }); continue; }
            if (gehe(c, ende + 1)) return true;
        }
        if (!fest.length && !liste.some(([, x]) => B.n[x][0])) {
            merke({ pos, text: wort ? tr`„${wort}“ passt hier nicht – möglich: ${befehlErwartet(i, ziel)}.` : tr`Der Befehl ist unvollständig – es fehlt: ${befehlErwartet(i, ziel)}.` });
        }
        return false;
    };
    return gehe(wurzel, 0) ? null : weit;
}
function befehlErwartet(i, ziel) {
    const B = window.MC_BEFEHLE, n = B.n[i], kinder = n[3] ? B.n[ziel(n[3])][4] : n[4];
    const l = Object.entries(kinder).map(([k, c]) => (B.n[c][0] ? `<${k}>` : k));
    return l.slice(0, 8).join(', ') + (l.length > 8 ? ' …' : '');
}

function befehlPruefen(zeile) {
    const t = String(zeile).trim();
    if (!t || t.startsWith('#') || !befehlePruefbar()) return null;
    if (t.startsWith('/')) return befehlPruefen(t.slice(1));
    // Makro-Zeilen: Die Werte in $(…) stehen erst beim Aufruf fest
    if (t.startsWith('$')) {
        if (!/\$\([A-Za-z0-9_]+\)/.test(t)) return { pos: 0, text: tr('Eine Zeile mit „$“ am Anfang braucht mindestens eine Variable wie $(name).') };
        const name = t.slice(1).trim().split(/\s/)[0];
        return name.includes('$(') || befehlWurzel()[name] != null ? null : { pos: 1, text: tr`Den Befehl „${name}“ gibt es in ${versionLabel()} nicht.` };
    }
    const name = t.split(/\s/)[0];
    if (befehlWurzel()[name] == null) return { pos: 0, text: tr`Den Befehl „${name}“ gibt es in ${versionLabel()} nicht.` };
    const stufe = window.MC_BEFEHLE.p[name] || 0;
    if (stufe >= 3) return { pos: 0, text: tr`„${name}“ darf ein Datapack nicht ausführen (nur die Konsole oder ein Admin).` };
    return befehlLesen(t);
}
const befehlWurzel = () => { const B = window.MC_BEFEHLE; return B.n[B.v[state.version]][4]; };
// Meldung mit der Stelle im Befehl
function befehlFehlerText(zeile, e) {
    const t = String(zeile).trim().replace(/^\//, '');
    const vor = t.slice(Math.max(0, e.pos - 18), e.pos), nach = t.slice(e.pos, e.pos + 14);
    return `${e.text} (${e.pos > 18 ? '…' : ''}${vor}▸${nach}${e.pos + 14 < t.length ? '…' : ''})`;
}

/* ---------- SNBT allein ---------- */
function snbtPruefen(text, compound = false) {
    const r = new BefehlLeser(String(text).trim());
    try {
        if (compound && r.c !== '{') r.fehler(tr('Hier fehlt ein Block in { }.'));
        r.snbt();
        r.leer();
        if (r.da) r.fehler(tr`„${r.s.slice(r.i, r.i + 12)}“ ist zu viel.`);
        return null;
    } catch (e) {
        if (!(e instanceof BefehlFehler)) throw e;
        return { pos: e.pos, text: e.message };
    }
}
/* „Eigenes NBT“: Einträge mit oder ohne die umschließende Klammer. Abgenommen wird sie nur, wenn die erste Klammer
 * wirklich erst am Ende schließt – sonst gehört die letzte zu einem Wert (Brain:{memories:{}}). */
function nbtInhalt(text) {
    let t = String(text || '').trim();
    if (t.startsWith('{')) {
        const r = new BefehlLeser(t);
        try { r.snbtCompound(); r.leer(); if (!r.da) t = t.slice(1, -1); } catch (e) { if (!(e instanceof BefehlFehler)) throw e; }
    }
    t = t.trim().replace(/,\s*$/, '');
    if (!t) return { text: '', teile: [], fehler: null };
    const e = snbtPruefen(`{${t}}`, true);
    return { text: t, teile: e ? [] : snbtTeile(`{${t}}`) || [], fehler: e ? { pos: Math.max(0, e.pos - 1), text: e.text } : null };
}

/* ---------- Alle Funktionen des Datapacks ---------- */
const BEFEHL_GEMERKT = { version: '', erg: new Map() };
function befehlGemerkt(zeile) {
    const m = BEFEHL_GEMERKT;
    if (m.version !== state.version || m.erg.size > 60000) { m.version = state.version; m.erg = new Map(); }
    if (!m.erg.has(zeile)) m.erg.set(zeile, befehlPruefen(zeile));
    return m.erg.get(zeile);
}
/* Zum Schluss über alles: Was hier noch auffällt, kommt aus Feldern mit freiem Text (eigenes NBT, eigene IDs …) oder ist
 * ein Fehler des Generators. Eigene Befehle in Regeln meldet schon checkRegel – mit dem Namen der Regel. */
function dateienPruefen(files, problems, bekannt = new Set()) {
    if (!befehlePruefbar()) return;
    const gemeldet = new Set();
    let mehr = 0;
    for (const [pfad, inhalt] of files) {
        const m = pfad.match(/^data\/([^/]+)\/function\/(.+)\.mcfunction$/);
        if (!m) continue;
        inhalt.split('\n').forEach((z, i) => {
            const e = z && z[0] !== '#' && !bekannt.has(z.trim()) && befehlGemerkt(z);
            if (!e) return;
            const text = befehlFehlerText(z, e);
            if (gemeldet.has(text)) return;
            gemeldet.add(text);
            if (gemeldet.size > 12) { mehr++; return; }
            problems.push(['err', tr`Kaputter Befehl in ${m[1]}:${m[2]}, Zeile ${i + 1}: ${text}`]);
        });
    }
    if (mehr) problems.push(['err', tr`… und ${mehr} weitere kaputte Befehle.`]);
}
