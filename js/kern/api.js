'use strict';

/* =====================================================================
 * Schnittstelle für Sprachmodelle (MCP) – das ganze Projekt lesen, ändern, prüfen
 *
 * Dieselben Werkzeuge laufen an zwei Stellen: im offenen Generator (oberflaeche/verbindung.js holt die Aufrufe vom
 * MCP-Server ab) und ohne Browser (tools/mcp/kopflos.mjs lädt die App in Node). Deshalb steht hier keine Oberfläche.
 *
 *   Api.werkzeuge()                 [{ name, beschreibung, eingabe (JSON-Schema), aendert }]
 *   Api.rufenJson(name, args)       Promise<JSON-Text> { ok, ergebnis } oder { ok: false, fehler }
 *   Api.nachher = (namen, ganz) => …  nach jeder Änderung: Namen des Geänderten; ganz: Welt oder Version sind neu
 *
 * Jede Änderung ist ein Schritt für „Rückgängig“ und gilt ganz oder gar nicht: Geht etwas schief, steht der alte Stand
 * wieder da. Danach läuft das Projekt durch dieselbe Aufbereitung wie beim Öffnen einer Datei (hydrateProject), so
 * bleiben fehlende Felder nie leer. Die Texte hier liest das Sprachmodell; sie werden nicht übersetzt.
 * ===================================================================== */
const Api = (() => {
    const fehler = t => { throw new Error(t); };
    const kurz = (s, n = 200) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + ' …' : s; };
    const ids = l => l.map(x => x[0]);

    /* ---------- Was es gibt ---------- */
    // standard: frisches Objekt · liste: wo es liegt · name: Feld mit dem Namen
    const ARTEN = {
        tag: { was: 'Etikett für Truhen, Mobs und Orte; tut[] sagt, was mit allem passiert, woran es klebt', name: 'name', liste: () => state.welt.tags, standard: () => newTag('') },
        bereich: { was: 'gezeichneter Ort auf der Karte (Rechteck x1/z1/x2/z2 oder form „kreis“ mit x/z/r), Höhe yVon/yBis leer = ganze Höhe', name: 'text', liste: () => zonen('zone'),
            standard: () => ({ typ: 'zone', form: 'rechteck', text: '', farbe: '#f2c14e', dim: OVERWORLD, x1: '', z1: '', x2: '', z2: '', x: '', z: '', r: '', yVon: '', yBis: '', info: '', gefahr: '', ohneName: false, plaetzeZahl: '' }) },
        notiz: { was: 'Notiz auf der Karte (x, z, text), ohne Wirkung im Spiel', name: 'text', liste: () => zonen('notiz'), standard: () => ({ typ: 'notiz', text: '', farbe: '#ffffff', dim: OVERWORLD, x: '', z: '' }) },
        weg: { was: 'gezeichneter Weg auf der Karte (punkte: [{ x, z }, …]), ohne Wirkung im Spiel', name: 'text', liste: () => zonen('weg'), standard: () => ({ typ: 'weg', text: '', farbe: '#57b3e6', dim: OVERWORLD, punkte: [] }) },
        raum: { was: 'Raum aus Quadern (Füße-Höhe y1–y2); besser mit raum_erkennen anlegen', name: 'name', liste: () => state.welt.raeume, standard: () => newRaum('') },
        biom: { was: 'ganzes Biom (oder mehrere, oder alle: true = ganze Dimension) als Ort; an der Welt ändert sich nichts', name: 'name', liste: () => state.welt.biome, standard: () => newBiomOrt() },
        gebiet: { was: 'Spawn-Gebiet mit Wellen; vorlage: true = Wellen ohne festen Ort, für die Tag-Wirkung „wellen“', name: 'name', liste: () => state.welt.gebiete, standard: () => ({ ...newGebiet(''), vorlage: false }) },
        loot_table: { was: 'Loot-Table mit pools[].entries[]', name: 'path', liste: () => state.tables, standard: () => newTable() },
        mob: { was: 'eigene Mob-Vorlage (Ausrüstung, Leben, Effekte, Drops …)', name: 'name', liste: () => state.mobs, standard: () => newMobEntry(newMobState('zombie')) },
        regel: { was: 'Regel der Runde: ort · wenn · nur · dann · wieOft', name: 'name', liste: () => state.regeln, standard: () => newRegel() },
        baustein: { was: 'Baustein für Zeitpunkte; Feld typ: ' + BLOCK_TYPES.map(b => b.typ).join(', '), name: 'name', liste: () => state.bausteine, standard: t => newBlock(BLOCK_BY_TYP.has(t) ? t : 'nachricht') },
        filter: { was: 'gespeicherter Filter der Karte', name: 'name', liste: () => state.welt.filter, standard: () => ({ id: '', name: '', f: newFilter() }) },
        neuer_mob: { was: 'einzelner neuer Mob an einer Stelle der Karte (wann: runde | einmal)', name: 'name', liste: () => mobplan().wunsch, standard: () => newWunschMob() },
        loot_stelle: { was: 'Truhe, Fass, Rahmen … (Schlüssel wie in dinge_suchen, ohne „l~“). Neu nur mit x, y, z und gruppe; aus der Welt gelesene lassen sich nur benennen, ausblenden und taggen. Fehlt ein Rahmen, Rüstungsständer oder Fahrzeug seit dem letzten Welt-Export: loeschen, wenn das gewollt ist, sonst aufstellen: true, dann stellt das Datapack es beim Rundenstart wieder auf', name: 'name', liste: () => state.welt.lootStellen, standard: () => ({ x: '', y: '', z: '', gruppe: 'behaelter', name: '', dimension: OVERWORLD, block: '', facing: '', tags: [], ohneTags: [], ausgeblendet: false }) },
        mob_in_welt: { was: 'Mob, der schon in der Welt steht (UUID): daten { art: "" | bleibt | neu | ersetzen | entfernen, mob/vanilla/variante, zurueck, team (nur bei bleibt und neu) }', name: 'name', liste: () => mobEintraege(), standard: () => ({ art: '', mob: '', vanilla: '', variante: '', zurueck: false }) },
        spiel: { was: 'Einstellungen der Runde: Teams, Kits, Spielregeln, Sieg, Schutzzeit, Zeitlimit, Lobby, Startpaket …', einzeln: true, objekt: () => state.spiel, standard: () => newSpiel() },
        datapack: { was: 'Name, Namespace, Beschreibung, Sprache der Ansagen', einzeln: true, objekt: () => state.datapack, standard: () => newDatapackSettings() },
        geschichte: { was: 'Hintergrundgeschichte (text): das Konzept, zu dem Namen, Mobs, Loot und Ereignisse passen sollen. Steht nicht im Datapack. ideen: Vorschläge auf der Seite „Geschichte“ [{ art: ort | mob | loot | ereignis, name, text, ort: Schlüssel oder "" }]', einzeln: true, objekt: () => state.geschichte, standard: () => newGeschichte() },
        karte: { was: 'maxMobs (Höchstzahl der Mobs einer Runde), raumAnzeige und ortsname { an, form: stufe | schaedel | farbe } (Name und Gefahr beim Betreten; gefahr 1–5 und ohneName stehen am Ort selbst), aufstellenImmer (Rahmen, Rüstungsständer und Fahrzeuge mit Loot-Tag bei jedem Rundenstart wieder aufstellen, falls sie fehlen)', einzeln: true, objekt: () => ({ maxMobs: state.welt.maxMobs, raumAnzeige: state.welt.raumAnzeige, ortsname: state.welt.ortsname, aufstellenImmer: state.welt.aufstellenImmer }), standard: () => ({ maxMobs: 60, raumAnzeige: false, ortsname: newOrtsname(), aufstellenImmer: false }) },
        vergleich: { was: 'Einstellungen des Vergleichs (Werkzeug „vergleichen“): werte { Item-ID: Punkte } und mobWerte { Mob-ID: Punkte } überschreiben die berechneten Punkte, stufen { Schlüssel: 1–4 } legt fest, für welche Stufe etwas gedacht ist, regeln { kits, loot, drops, wellen: an/aus, toleranz: erlaubte Abweichung der Kits in %, truhen, gegner: je Stufe und Spieler, spieler: gemeinsam gegen eine Welle, gut: so viel mehr halten gute Spieler aus }. Steht nicht im Datapack', einzeln: true, objekt: () => state.vergleich, standard: () => newVergleich() }
    };
    const GEZEICHNET = ['bereich', 'notiz', 'weg'];
    const zonen = typ => state.welt.planung.filter(n => n.typ === typ);
    const idVon = (art, o) => (art === 'loot_stelle' ? Csv.key(o) : art === 'mob_in_welt' ? o.uuid : o.id);
    const nameVon = (art, o) => (art === 'mob' ? mobEntryLabel(o) : art === 'loot_table' ? tableId(o) : art === 'bereich' ? zoneName(o) : art === 'biom' ? biomOrtName(o) : art === 'regel' ? regelName(o) : o[ARTEN[art].name] || idVon(art, o));
    function artInfo(art) { return Object.hasOwn(ARTEN, art) ? ARTEN[art] : fehler(`„${art}“ gibt es nicht. Möglich: ${Object.keys(ARTEN).join(', ')}`); }
    // Objekt über ID, Pfad oder Namen finden
    function finden(art, id, muss = true) {
        const a = artInfo(art);
        if (a.einzeln) return a.objekt();
        const l = a.liste(), s = String(id ?? '').replace(/^[a-z]{1,2}~/, '');
        const klein = s.toLowerCase();
        const o = l.find(x => idVon(art, x) === s) || (klein && (l.find(x => nameVon(art, x).toLowerCase() === klein) || (art === 'loot_table' && l.find(x => x.path === s))));
        if (!o && muss) fehler(`${art} „${id}“ gibt es nicht. Vorhanden: ${kurz(l.slice(0, 40).map(x => idVon(art, x)).join(', ') || 'keine', 900)}`);
        return o || null;
    }

    /* ---------- Erlaubte Werte ---------- */
    const REGEL_WERTE = () => ({ 'wenn.art': ids(REGEL_WENN), 'nur[].art': ids(REGEL_NUR), 'dann[].art': ids(REGEL_DANN), 'dann[].wer': ids(REGEL_WER), 'dann[].form': ids(REGEL_FORM), 'dann[].modus': ['fuellen', 'leeren'], 'dann[].lebenArt': ids(REGEL_LEBEN), 'wenn.durch': ids(REGEL_DURCH), 'wieOft.art': ids(REGEL_WIE_OFT) });
    const WIRKUNG_WERTE = {
        loot: () => ({ wann: ids(LOOT_WANN), befuellung: ['vanilla', 'sofort'], oft: ['einmal', 'immer'], 'arten[]': Object.keys(LOOT_ARTS), 'lootTable.mode': ['library', 'custom'] }),
        deko: () => ({ 'arten[]': Object.keys(LOOT_ARTS) }),
        mob: () => ({ was: ids(MOB_SATZ_WERTE()) }),
        wellen: () => ({ wenn: ids(WELLEN_WENN) }),
        spawn: () => ({ je: ids(SPAWN_JE), zeit: ids(SPAWN_ZEIT), licht: ids(SPAWN_LICHT), wo: ids(SPAWN_WO), da: ids(SPAWN_DA), wann: ids(SPAWN_WANN) }),
        regel: REGEL_WERTE
    };
    const MOB_SATZ_WERTE = () => MOB_ENTSCHEIDUNGEN.filter(x => x[0]);
    const DIMS = () => ids(DIMENSIONS);
    function werte(art) {
        switch (art) {
            case 'tag': return { 'tut[].art': ids(TAG_WIRKUNGEN) };
            case 'bereich': return { form: ['rechteck', 'kreis'], dim: DIMS() };
            case 'biom': case 'notiz': case 'weg': return { dim: DIMS() };
            case 'raum': return { art: ['raum', 'gang', 'hoehle'], quelle: ['erkannt', 'hand'] };
            case 'gebiet': return { art: ['punkte', 'rechteck', 'kreis', 'raum'], dimension: DIMS(), 'ausloeser.art': ['regel', 'takt'], 'wellen[].naechste.art': ['alle_tot', 'zeit', 'rest'] };
            case 'loot_table': return { type: TABLE_TYPES.map(t => t.id), 'pools[].entries[].kind': ['item', 'tag', 'loot_table', 'empty'], 'pools[].entries[].conditions[].type': COND_DEFS.map(c => c.type), 'pools[].conditions[].type': COND_DEFS.map(c => c.type) };
            case 'regel': return { 'ort.art': ids(REGEL_ORTE), 'ort.dimension': DIMS(), ...REGEL_WERTE() };
            case 'baustein': return { typ: BLOCK_TYPES.map(b => b.typ) };
            case 'spiel': return { 'sieg.spielerTod': ['leben', 'raus'], 'kits[].wann': ids(KIT_WANN), 'regeln.tageszeit': ['', 'fest', 'start'], ...Object.fromEntries(Object.keys(GAMERULES).map(k => [`regeln.werte.${k}`, ['', 'an', 'aus']])) };
            case 'karte': return { 'ortsname.form': ids(ORTSNAME_FORMEN) };
            case 'neuer_mob': return { wann: ['runde', 'einmal'] };
            case 'mob_in_welt': return { art: ids(MOB_ENTSCHEIDUNGEN) };
            case 'loot_stelle': return { gruppe: Object.keys(LOOT_ARTS) };
            case 'datapack': return { sprache: ['de', 'en'] };
        }
        return {};
    }
    // Werte an einem Pfad wie „dann[].art“
    function amPfad(o, pfad) {
        let l = [o];
        for (const teil of pfad.split('.')) {
            const feld = teil.replace('[]', '');
            l = l.map(x => x?.[feld]).filter(x => x !== undefined && x !== null);
            if (teil.endsWith('[]')) l = l.flatMap(x => (Array.isArray(x) ? x : fehler(`„${feld}“ muss eine Liste sein`)));
        }
        return l;
    }
    function wertePruefen(art, o) {
        const pruefe = (erlaubt, x, wo) => { for (const [p, l] of Object.entries(erlaubt)) for (const v of amPfad(x, p)) if (!l.includes(v)) fehler(`${wo}${p}: „${kurz(v, 60)}“ gibt es nicht. Möglich: ${l.map(y => (y === '' ? '""' : y)).join(', ')}`); };
        pruefe(werte(art), o, '');
        if (art === 'tag') (o.tut || []).forEach((w, i) => pruefe(WIRKUNG_WERTE[w.art](), w, `tut[${i}] (${w.art}) `));
        if (o.farbe && !/^(#[0-9a-f]{6}|[a-z_]+)$/i.test(o.farbe)) fehler(`farbe: „${kurz(o.farbe, 30)}“ ist keine Farbe (#rrggbb)`);
    }

    /* ---------- Zusammenführen ---------- */
    // Muster für Einträge in Listen, um unbekannte Felder zu melden
    const muster = (feld, e, oben) => {
        switch (feld) {
            case 'tut': return newWirkung(e.art);
            case 'dann': return newDann(e.art);
            case 'nur': return newNur(e.art);
            case 'wellen': return newWelle();
            case 'auto': return newFilter();
            case 'pools': return newPool();
            case 'entries': return newEntry(e.kind);
            case 'mobs': return 'gewicht' in e || oben?.art === 'spawn' ? newSpawnMob() : { mob: '', vanilla: '', variante: '', anzahl: 1 };
            case 'kits': return newSpielKit();
        }
        return null;
    };
    // daten in ziel einarbeiten: Objekte feldweise, Listen und Werte ganz; null = zurück auf den Standard
    function mischen(ziel, daten, std, wo, unbekannt) {
        for (const [k, v] of Object.entries(daten)) {
            if (['__proto__', 'constructor', 'prototype'].includes(k)) continue;
            const s = std?.[k], bekannt = !std || !Object.keys(std).length || k in std || k in ziel || (wo === 'regeln.werte.' && Object.hasOwn(GAMERULES, k));
            if (!bekannt) { unbekannt.add(wo + k); continue; }
            if (v === null) { if (s === undefined) delete ziel[k]; else ziel[k] = clone(s); } else if (typeof v === 'object' && !Array.isArray(v)) {
                if (s !== undefined && s !== null && (typeof s !== 'object' || Array.isArray(s))) fehler(`${wo}${k}: erwartet ${Array.isArray(s) ? 'eine Liste' : 'einen Wert'}, kein Objekt`);
                if (!ziel[k] || typeof ziel[k] !== 'object' || Array.isArray(ziel[k])) ziel[k] = s && typeof s === 'object' ? clone(s) : {};
                mischen(ziel[k], v, s, `${wo}${k}.`, unbekannt);
            } else {
                if (Array.isArray(s) !== Array.isArray(v) && s !== undefined && s !== null) fehler(`${wo}${k}: erwartet ${Array.isArray(s) ? 'eine Liste' : typeof s === 'object' ? 'ein Objekt' : 'einen einzelnen Wert'}`);
                ziel[k] = clone(v);
                if (Array.isArray(v)) listePruefen(k, ziel[k], ziel, wo, unbekannt);
            }
        }
        return ziel;
    }
    function listePruefen(feld, l, oben, wo, unbekannt) {
        l.forEach((e, i) => {
            if (!e || typeof e !== 'object' || Array.isArray(e)) return;
            const m = muster(feld, e, oben);
            if (m) for (const [k, v] of Object.entries(e)) {
                if (!(k in m)) { unbekannt.add(`${wo}${feld}[${i}].${k}`); delete e[k]; continue; }
                if (Array.isArray(v)) listePruefen(k, v, e, `${wo}${feld}[${i}].`, unbekannt);
            }
        });
    }
    // Verweise in den Daten auflösen: Pfad oder Name → ID; Unbekanntes ist ein Fehler
    const VERWEIS = { gebiet: 'gebiet', raum: 'raum', zone: 'bereich', biom: 'biom', kategorie: 'tag', baustein: 'baustein', mob: 'mob' };
    function verweise(o) {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) { o.forEach(verweise); return; }
        for (const [k, v] of Object.entries(o)) {
            if (k === 'lootTable' || k === 'loot' || k === 'chest') { if (v && typeof v === 'object' && v.value && (v.mode || 'library') === 'library') v.value = finden('loot_table', v.value).id; } else if (typeof v === 'string' && v && VERWEIS[k] && !v.startsWith('#') && !(k === 'raum' && !Array.isArray(state.welt.raeume))) o[k] = idVon(VERWEIS[k], finden(VERWEIS[k], v));
            else if (k === 'tags' && Array.isArray(v) && (('arten' in o) || ('orte' in o))) o[k] = v.map(t => finden('tag', t).id);
            else if (k === 'orte' && Array.isArray(v)) o[k] = v.map(x => ortFinden(x).key);
            else if (k === 'vanilla' && typeof v === 'string' && v) { const m = mobKurz(v); if (!MOB_BY_ID.has(m)) fehler(`Den Mob „${v}“ gibt es nicht (nachschlagen: mobs).`); o[k] = m; } else if (k === 'biome' && Array.isArray(v)) o[k] = v.map(b => { const x = biomKurz(b); return BIOMES.has(x) || x.includes(':') || x.startsWith('#') ? x : [...BIOMES].find(([, n]) => n.toLowerCase() === x.toLowerCase())?.[0] || fehler(`Das Biom „${b}“ gibt es nicht (nachschlagen: biome).`); });
            else verweise(v);
        }
    }
    function ortFinden(x) {
        const st = tagStand(true).orte, s = String(x || ''), l = st.liste;
        const da = st.idx.get(s) || l.filter(o => o.name.toLowerCase() === s.toLowerCase() || o.obj.id === s);
        if (Array.isArray(da)) {
            if (da.length > 1) fehler(`„${s}“ ist nicht eindeutig: ${da.map(o => `${o.key} (${o.name})`).join(', ')}`);
            if (!da.length) fehler(`Den Ort „${s}“ gibt es nicht. Vorhanden: ${kurz(l.map(o => `${o.key} (${o.name})`).join(', ') || 'keine', 900)}`);
            return da[0];
        }
        return da;
    }

    /* ---------- Teile auffüllen ---------- */
    // Sprachmodelle schreiben gern knapp: "iron_sword" statt des ganzen Items, { id: "speed" } statt des ganzen Effekts
    function trank(id, wo) {
        const t = strip(String(id || ''));
        if (t && !POTIONS.has(t)) fehler(`${wo}: Den Trank „${kurz(id, 60)}“ gibt es nicht (nachschlagen: traenke).`);
        return t;
    }
    function item(x, wo) {
        if (!x) return x;
        const roh = typeof x === 'string' ? { id: x } : x, id = strip(roh.id || '');
        if (!ITEMS.has(id)) fehler(`${wo}: Das Item „${kurz(roh.id, 60)}“ gibt es nicht (nachschlagen: items).`);
        const it = withDefaults(newItem(id), { ...roh, id, ...(typeof roh.name === 'string' ? { name: { text: roh.name } } : {}) });
        it.potion = trank(it.potion, wo);
        it.lore = it.lore.map(l => ({ text: '', color: 'gray', italic: false, ...(typeof l === 'string' ? { text: l } : l) }));
        it.ench = it.ench.map(e => {
            const en = ENCH.get(strip(typeof e === 'string' ? e : e.id)) || fehler(`${wo}: Die Verzauberung „${kurz(e.id || e, 60)}“ gibt es nicht (nachschlagen: verzauberungen).`);
            return { lvl: en.max, ...(typeof e === 'string' ? {} : e), id: en.id };
        });
        return it;
    }
    const itemListe = (l, wo) => l.map((x, i) => (x && x.item ? { slot: 'auto', ...x, item: item(x.item, `${wo}[${i}]`) } : { slot: x?.slot || 'auto', item: item(x, `${wo}[${i}]`) }));
    const effekt = (std, wo) => e => {
        const x = { ...std, ...(typeof e === 'string' ? { id: e } : e) };
        x.id = strip(x.id || '');
        if (!effectOptions().some(([id]) => id === x.id)) fehler(`${wo}: Den Effekt „${kurz(x.id, 60)}“ gibt es nicht (nachschlagen: effekte).`);
        return x;
    };
    const ausruestung = (o, wo) => { for (const [k, v] of Object.entries(o || {})) { if (!EQUIP_PLAETZE.includes(k)) fehler(`${wo}.${k} gibt es nicht. Möglich: ${EQUIP_PLAETZE.join(', ')}`); if (v) o[k] = item(v, `${wo}.${k}`); else delete o[k]; } };
    const EQUIP_PLAETZE = ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet', 'body', 'saddle'];
    const MOB_EFFEKT = { id: '', level: 1, seconds: 60, infinite: true, particles: true, ambient: false };
    const KIT_EFFEKT = { id: '', stufe: 1, sekunden: 30, unendlich: false };
    function auffuellen(art, o) {
        if (art === 'mob') {
            const m = o.mob;
            ausruestung(m.equip, 'mob.equip');
            m.effects = m.effects.map(effekt(MOB_EFFEKT, 'mob.effects'));
            m.attrs = m.attrs.filter(a => a && a.id).map(a => ({ base: '', ...a }));
            m.trades = m.trades.map((t, i) => ({ maxUses: 12, xp: 5, rewardExp: true, priceMultiplier: 0.05, ...t, buy: item(t.buy || 'emerald', `mob.trades[${i}].buy`), buyB: item(t.buyB || null, `mob.trades[${i}].buyB`), sell: item(t.sell || fehler(`mob.trades[${i}] braucht sell`), `mob.trades[${i}].sell`) }));
            m.passengers = m.passengers.map(p => ({ id: 'skeleton', name: '', baby: false, ...(typeof p === 'string' ? { id: p } : p) }));
            const da = [];
            o.varianten = o.varianten.map(v => { const n = withDefaults(newVariant(v.name || ''), v); n.id = uniqueId(da, v.id || n.name || 'variante'); da.push(n); ausruestung(n.equip, 'varianten[].equip'); return n; });
        }
        if (art === 'spiel') {
            o.kits = o.kits.map(k => withDefaults(newSpielKit(), k));
            o.kits.forEach((k, i) => { k.items = itemListe(k.items, `kits[${i}].items`); k.effekte = k.effekte.map(effekt(KIT_EFFEKT, `kits[${i}].effekte`)); });
            for (const k of ['items', 'kopfgeldItems']) o.kills[k] = itemListe(o.kills[k], 'kills.' + k);
            o.kills.effekte = o.kills.effekte.map(effekt(KIT_EFFEKT, 'kills.effekte'));
            o.modus.teams = o.modus.teams.map((t, i) => ({ ...newTeam(i), ...t }));
        }
        if (art === 'loot_table') o.pools = hydrate(o).pools;
        if (art === 'loot_table') for (const p of o.pools) for (const e of p.entries) {
            if (!['item', 'tag', 'loot_table', 'empty'].includes(e.kind)) continue;
            if (e.kind === 'item' && !ITEMS.has(strip(e.name))) fehler(`Das Item „${kurz(e.name, 60)}“ gibt es nicht (nachschlagen: items).`);
            if (e.potion) e.potion = trank(e.potion, e.name);
            if (e.ench.list.some(x => !ENCH.has(strip(x.id)))) fehler(`${e.name}: unbekannte Verzauberung (nachschlagen: verzauberungen).`);
        }
    }

    /* ---------- Ändern ---------- */
    // Wie nach dem Öffnen einer Datei: fehlende Felder auffüllen, kaputte Einträge weg
    function aufbereiten() {
        const j = clone(Object.fromEntries(['datapack', 'mobs', 'currentMob', 'spiel', 'bausteine', 'currentBlock', 'welt', 'regeln', 'geschichte', 'vergleich'].map(k => [k, state[k]])));
        state.tables = clone(state.tables).map(hydrate);
        hydrateProject(state, j);
        if (!state.tables.some(t => t.id === state.current)) state.current = state.tables[0]?.id;
        frisch();
    }
    function frisch() {
        setMobFromEntry();
        tagsNeu();
        mapUI.spotIdx = null;
        mapUI.sel = new Set([...mapUI.sel].filter(r => resolveRef(r)));
    }
    function aendern(fn) {
        syncMobEntry();
        verlaufPunkt();
        const alt = verlaufStand();
        let r;
        try { r = fn(); aufbereiten(); } catch (e) {
            Object.assign(state, JSON.parse(alt));
            frisch();
            throw e;
        }
        verlaufPunkt();
        saveState();
        Api.nachher?.([].concat(r ?? []).map(x => x?.name || x?.art).filter(Boolean));
        return r;
    }
    const probleme = () => { const p = buildDatapack().problems; return { fehler: p.filter(x => x[0] === 'err').map(x => x[1]), warnungen: p.filter(x => x[0] === 'warn').map(x => x[1]) }; };
    function kurzPruefung() {
        if (!datapackSupported()) return `Datapacks gibt es erst ab Minecraft ${DP_MIN_VERSION}`;
        const p = probleme();
        return { fehler: p.fehler.slice(0, 10), ...(p.fehler.length > 10 ? { weitere_fehler: p.fehler.length - 10 } : {}), warnungen: p.warnungen.length };
    }

    function eineSchreiben(c, unbekannt) {
        const art = c.art, a = artInfo(art), daten = clone(c.daten || {}), an = clone(c.anhaengen || {});
        if (typeof daten !== 'object' || Array.isArray(daten)) fehler('daten muss ein Objekt sein');
        if (GEZEICHNET.includes(art) && daten.name !== undefined) { daten.text = daten.name; delete daten.name; }
        const typ = daten.typ;
        if (art === 'mob' && typ !== undefined) { daten.mob = { ...daten.mob, id: mobKurz(typ) }; delete daten.typ; }
        const mobDaten = art === 'mob' ? daten.mob : null;
        verweise(art === 'mob' ? { ...daten, ...daten.mob } : daten); verweise(an);
        if (mobDaten && mobDaten.id && !MOB_BY_ID.has(mobKurz(mobDaten.id))) fehler(`Den Mob „${mobDaten.id}“ gibt es nicht (nachschlagen: mobs).`);

        let o = c.id != null && c.id !== '' || a.einzeln ? finden(art, c.id, false) : null, neu = false;
        const wunsch = daten.id || (!o && c.id) || '';
        delete daten.id;
        if (art === 'mob_in_welt') {
            if (!o) fehler('mob_in_welt braucht die UUID eines gescannten Mobs (dinge_suchen mit was: "mob").');
            const d = { mob: '', vanilla: '', variante: '', zurueck: false, team: '', ...mobplan().entscheid[o.uuid], ...daten };
            wertePruefen(art, { art: d.art || '' });
            setMobEntscheid(o, d.art || '', d.art === 'ersetzen' ? { mob: d.vanilla ? '' : d.mob, vanilla: d.vanilla, variante: d.variante } : d.art === 'bleibt' ? { zurueck: !!d.zurueck, team: d.team || '' } : d.art === 'neu' ? { team: d.team || '' } : {});
            return { art, id: o.uuid, name: o.name || mobTypName(o.typ), neu: false };
        }
        if (art === 'loot_stelle' && o && !o.manuell) {
            // Fehlt ein Rahmen, Rüstungsständer oder Fahrzeug in der Welt: wieder aufstellen oder nicht (zusammenbau/fehlend.js)
            if ('aufstellen' in daten) {
                if (typeof daten.aufstellen !== 'boolean') fehler('aufstellen ist true oder false.');
                if (!istFehlend(o)) fehler('aufstellen geht nur bei einem Rahmen, Rüstungsständer oder Fahrzeug, das in der Welt fehlt.');
                if (daten.aufstellen && !aufstellbar(o)) fehler('Von diesem Rahmen ist die Richtung unbekannt, das Datapack kann ihn nicht aufstellen.');
                aufstellenSetzen(o, daten.aufstellen);
                delete daten.aufstellen;
            }
            const darf = ['name', 'ausgeblendet', 'tags', 'ohneTags'], nicht = Object.keys(daten).filter(k => !darf.includes(k));
            if (nicht.length) fehler(`Diese Loot-Stelle steht so in der Welt; ändern lassen sich nur ${darf.join(', ')} (nicht ${nicht.join(', ')}).`);
        }
        if (!o) {
            if (c.id != null && c.id !== '' && c.neu !== true) finden(art, c.id);      // meldet, was es gibt
            neu = true;
            const l = GEZEICHNET.includes(art) ? state.welt.planung : art === 'neuer_mob' ? mobplan().wunsch : a.liste();
            const name = daten[a.name] || wunsch;
            o = a.standard(typ);
            if (art === 'loot_stelle') {
                if (![daten.x, daten.y, daten.z].every(isNum)) fehler('Eine neue loot_stelle braucht x, y und z.');
                const g = daten.gruppe || 'behaelter';
                if (!ART_BLOCK[g]) fehler(`gruppe „${g}“ lässt sich nicht von Hand setzen. Möglich: ${Object.keys(ART_BLOCK).join(', ')}`);
                Object.assign(o, { block: daten.block || ART_BLOCK[g], plaetze: '', inhalt: '', uuid: '', kategorie: '', status: '', manuell: true });
                for (const k of ['x', 'y', 'z']) daten[k] = Math.floor(N(daten[k]));
                if (spotByKey(Csv.key({ dimension: OVERWORLD, uuid: '', ...daten }))) fehler('Dort gibt es schon eine Loot-Stelle.');
            } else if (art === 'loot_table') { if (!daten.path) fehler('Eine Loot-Table braucht path, z. B. "chests/burg".'); o.pools = []; } else {
                o.id = uniqueId(l, wunsch || (art === 'mob' && (name || mobDaten?.id)) || name || (art === 'biom' && !daten.alle ? (daten.biome || []).join('_') : '') || art);
                if (art === 'mob') o.mob = newMobState(mobKurz(mobDaten?.id || 'zombie'));
                if (art === 'tag' && !daten.farbe) o.farbe = TAG_FARBEN[l.length % TAG_FARBEN.length];
                if (art === 'biom') { if (!daten.dim && daten.biome?.length) o.dim = biomDim(daten.biome[0]); if (!daten.farbe) o.farbe = TAG_FARBEN[(l.length + 6) % TAG_FARBEN.length]; }
                if (art === 'raum') { o.quelle = 'hand'; o.farbe = RAUM_FARBEN[l.length % RAUM_FARBEN.length]; }
            }
            l.push(o);
        }
        if (art === 'loot_stelle' && neu) for (const k of ['facing', 'tags', 'ohneTags', 'ausgeblendet']) delete o[k];
        const vorher = clone(o), std = art === 'baustein' ? newBlock(o.typ) : a.standard();
        if (art === 'baustein' && !neu && typ && typ !== o.typ) fehler('Den Typ eines Bausteins kann man nicht ändern. Leg einen neuen an.');
        if (art === 'mob' && !neu && mobDaten?.id && mobKurz(mobDaten.id) !== o.mob.id) o.mob = { ...newMobState(mobKurz(mobDaten.id)), ...o.mob, id: mobKurz(mobDaten.id) };
        const umbenannt = art === 'tag' && !neu && daten.name && daten.name !== o.name ? daten.name : null;
        if (umbenannt) delete daten.name;
        mischen(o, daten, std, '', unbekannt);
        for (const [pfad, l] of Object.entries(an)) {
            const teile = pfad.split('.');
            let ziel = o;
            for (const t of teile.slice(0, -1)) ziel = ziel?.[t];
            const k = teile[teile.length - 1];
            if (!Array.isArray(ziel?.[k])) fehler(`anhaengen: „${pfad}“ ist keine Liste`);
            const dazu = Array.isArray(l) ? l : [l];
            listePruefen(k, dazu, ziel, '', unbekannt);
            ziel[k].push(...dazu);
        }
        if (art !== 'loot_table') wertePruefen(art, o);
        auffuellen(art, o);
        if (art === 'loot_table') wertePruefen(art, o);
        if (umbenannt) tagUmbenennen(o, umbenannt);
        if (a.einzeln) { if (art === 'karte') Object.assign(state.welt, { maxMobs: o.maxMobs, raumAnzeige: !!o.raumAnzeige, ortsname: o.ortsname, aufstellenImmer: !!o.aufstellenImmer }); if (art === 'datapack' && !NS_RE.test(o.namespace)) fehler('namespace: nur a–z, 0–9, _ . -'); return { art }; }
        const lage = (...k) => neu || k.some(x => JSON.stringify(vorher[x]) !== JSON.stringify(o[x]));
        if (art === 'bereich') {
            if (!zoneBox(o)) fehler(o.form === 'kreis' ? 'Ein Kreis braucht x, z und r.' : 'Ein Rechteck braucht x1, z1, x2 und z2.');
            if (lage('x1', 'z1', 'x2', 'z2', 'x', 'z', 'r', 'form', 'yVon', 'yBis', 'plaetzeZahl')) zonePlaetzeNeu(o);
        }
        if (art === 'raum') { if (!raumBox(o)) fehler('Ein Raum braucht quader: [{ x1, y1, z1, x2, y2, z2 }] (y = Höhe der Füße).'); if (weltModell && lage('quader', 'plaetzeZahl') && !daten.plaetze) raumPlaetzeNeu(weltModell, o); }
        if (art === 'biom' && !o.alle && !o.biome.length) fehler('Ein Biom-Ort braucht biome: ["forest", …] oder alle: true.');
        if (art === 'loot_table' && state.tables.some(t => t !== o && tableId(t) === tableId(o))) fehler(`Die Loot-Table ${tableId(o)} gibt es schon.`);
        tagsNeu();
        const key = { bereich: 'n~', raum: 'r~', biom: 'b~', gebiet: o.vorlage || o.art === 'raum' ? '' : 'g~' }[art];
        return { art, id: idVon(art, o), ...(key ? { ort: key + o.id } : {}), name: nameVon(art, o), neu };
    }
    const ORT_KEY = { bereich: 'n~', raum: 'r~', biom: 'b~', gebiet: 'g~' };
    const benutzer = (art, o) => {
        // ein Ort wird auch von den Tags gebraucht, die an ihm kleben: Mit ihm wäre weg, was dort gilt
        const tags = ORT_KEY[art] ? state.welt.tags.filter(t => t.orte.includes(ORT_KEY[art] + o.id)).map(t => `Tag „${t.name}“`) : [];
        return [...new Set([...benutzerVon(art, o), ...tags])];
    };
    const benutzerVon = (art, o) => {
        switch (art) {
            case 'mob': return mobUsage(o.id);
            case 'loot_table': return lootTableUsage(o.id);
            case 'raum': return raumBenutzer(o);
            case 'gebiet': return [...gebietBenutzer(o).map(r => `Regel „${regelName(r)}“`), ...state.welt.tags.filter(t => t.tut.some(w => w.art === 'wellen' && w.gebiet === o.id)).map(t => `Tag „${t.name}“`)];
            case 'bereich': case 'biom': return [...state.regeln.filter(r => (art === 'biom' ? r.ort.art === 'biom' && r.ort.biom === o.id : r.ort.art === 'zone' && r.ort.zone === o.id)).map(r => `Regel „${regelName(r)}“`)];
            case 'baustein': return state.regeln.filter(r => r.dann.some(d => d.baustein === o.id)).map(r => `Regel „${regelName(r)}“`);
            case 'regel': return state.regeln.filter(x => x.nur.some(n => n.regel === o.id) || x.wenn.ereignis === `regel_${o.id}`).map(r => `Regel „${regelName(r)}“`);
        }
        return [];
    };
    function eineLoeschen({ art, id }, trotzdem) {
        const a = artInfo(art);
        if (a.einzeln) fehler(`„${art}“ kann man nicht löschen.`);
        const o = finden(art, id), name = nameVon(art, o), wer = benutzer(art, o);
        if (wer.length && !trotzdem) fehler(`„${name}“ wird noch gebraucht von: ${wer.join(', ')}. Mit trotzdem: true wird es dennoch gelöscht.`);
        const w = state.welt, ohne = l => l.filter(x => x !== o);
        switch (art) {
            case 'tag': tagLoeschen(o); break;
            case 'bereich': case 'notiz': case 'weg': w.planung = ohne(w.planung); ortVerweise(new Set(['n~' + o.id])); break;
            case 'raum': w.raeume = ohne(w.raeume); ortVerweise(new Set(['r~' + o.id])); break;
            case 'biom': w.biome = ohne(w.biome); ortVerweise(new Set(['b~' + o.id])); break;
            case 'gebiet': w.gebiete = ohne(w.gebiete); ortVerweise(new Set(['g~' + o.id])); break;
            case 'loot_table': if (state.tables.length < 2) fehler('Die letzte Loot-Table kann nicht gelöscht werden.'); state.tables = ohne(state.tables); break;
            case 'mob': if (state.mobs.length < 2) fehler('Die letzte Mob-Vorlage kann nicht gelöscht werden.');
                mobStellen((l, _, einzeln) => { if (einzeln) l.forEach(x => { if (x.mob === o.id) Object.assign(x, { mob: '', variante: '' }); }); else for (let i = l.length - 1; i >= 0; i--) if (l[i].mob === o.id) l.splice(i, 1); });
                state.mobs = ohne(state.mobs); break;
            case 'regel': state.regeln = ohne(state.regeln); break;
            case 'baustein': state.bausteine = ohne(state.bausteine); break;
            case 'filter': w.filter = ohne(w.filter); break;
            case 'neuer_mob': mobplan().wunsch = ohne(mobplan().wunsch); break;
            case 'mob_in_welt': setMobEntscheid(o, ''); break;
            case 'loot_stelle': if (o.manuell || istFehlend(o)) w.lootStellen = ohne(w.lootStellen); else setSpotHidden(o, true); break;
        }
        tagsNeu();
        return { art, id, name, ...(art === 'loot_stelle' && !o.manuell && !istFehlend(o) ? { hinweis: 'stammt aus der Welt und wurde deshalb nur ausgeblendet' } : {}) };
    }

    /* ---------- Suchen ---------- */
    const SUCHE = {
        was: { type: 'string', enum: ['loot', 'mob'], description: 'nur Loot-Stellen oder nur Mobs der Welt' },
        arten: { type: 'array', items: { type: 'string' }, description: `Arten: ${Object.keys(LOOT_ARTS).join(', ')}; Mobs: ${MOB_GRUPPEN.map(g => 'mob:' + g[0]).join(', ')}` },
        typ: { type: 'string', description: 'Mob-Art, z. B. zombie' },
        text: { type: 'string', description: 'alle Wörter müssen in Name, Block oder Mob-Art vorkommen' },
        ort: { type: 'string', description: 'nur in diesem Ort (Schlüssel oder Name)' },
        tag: { type: 'string', description: 'nur mit diesem Tag' },
        ohne_tag: { type: 'boolean' }, ohne_loot: { type: 'boolean', description: 'nur Loot-Stellen, die bisher nichts bekommen' },
        scan: { type: 'string', enum: ['leer', 'voll'], description: 'beim Scan der Welt leer oder voll' },
        y_von: { type: 'number' }, y_bis: { type: 'number' },
        umkreis: { type: 'object', description: '{ x, z, r }', properties: { x: { type: 'number' }, z: { type: 'number' }, r: { type: 'number' } }, required: ['x', 'z', 'r'] },
        rechteck: { type: 'object', description: '{ x1, z1, x2, z2 }', properties: { x1: { type: 'number' }, z1: { type: 'number' }, x2: { type: 'number' }, z2: { type: 'number' } }, required: ['x1', 'z1', 'x2', 'z2'] },
        dimension: { type: 'string' }, ausgeblendete: { type: 'boolean', description: 'auch ausgeblendete zeigen' }
    };
    function suchen(a = {}) {
        for (const k of Object.keys(a)) if (!SUCHE[k]) fehler(`Suche: „${k}“ gibt es nicht. Möglich: ${Object.keys(SUCHE).join(', ')}`);
        const f = newFilter({ arten: a.arten?.length ? a.arten : a.was ? [a.was] : [], text: a.text || '', orte: a.ort ? [ortFinden(a.ort).key] : [], tags: a.tag ? [finden('tag', a.tag).id] : [], ohneTag: !!a.ohne_tag, scan: a.scan || '', yVon: a.y_von ?? '', yBis: a.y_bis ?? '' });
        const st = tagStand(), k = { orte: st.orte.idx, tags: d => dingTags(d.key).map(x => x.tag.id) }, r = a.rechteck, u = a.umkreis;
        return st.dinge.filter(d => filterPasst(d, f, k) && (!a.was || d.k === a.was) && (!a.typ || (d.k === 'mob' && mobKurz(d.obj.typ) === mobKurz(a.typ))) && (!a.dimension || d.dim === a.dimension)
            && (!r || (d.x >= Math.min(r.x1, r.x2) && d.x <= Math.max(r.x1, r.x2) && d.z >= Math.min(r.z1, r.z2) && d.z <= Math.max(r.z1, r.z2)))
            && (!u || Math.hypot(d.x - u.x, d.z - u.z) <= u.r) && (!a.ohne_loot || (d.k === 'loot' && !dingFolge(d.key).loot && !dingFolge(d.key).deko))
            && (a.ausgeblendete || !dingVersteckt(d)));
    }
    const dingZeile = d => ({ key: d.key, art: d.art, name: dingName(d), x: d.x, y: d.y, z: d.z, ...(d.dim !== OVERWORLD ? { dim: d.dim } : {}), tags: dingTags(d.key).map(x => x.tag.id), folge: folgeText(d) });
    const zaehlen = l => { const m = {}; for (const x of l) m[x] = (m[x] || 0) + 1; return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1])); };
    const ortZeile = o => ({ key: o.key, art: o.art, name: o.name, dim: o.dim, ...(o.art === 'biom' ? { biome: o.obj.alle ? 'alle' : o.obj.biome, ...(ortHoeheText(o) ? { hoehe: ortHoeheText(o) } : {}), ...(o.daten ? {} : { hinweis: 'Lage unbekannt, der Welt-Export enthält keine Biome; im Spiel wirkt es' }) } : { box: o.box }), ...(o.eltern ? { liegt_in: o.eltern } : {}), ...(o.obj.info ? { info: o.obj.info } : {}), tags: ortTags(o.key).map(t => t.id) });
    const wirkungKurz = w => {
        const mobs = l => l.map(x => spawnMobName(x)).join(', ');
        switch (w.art) {
            case 'spawn': return w.mobs.length ? `spawn: ${mobs(w.mobs)}; höchstens ${w.max} ${w.je === 'ort' ? 'insgesamt' : 'je Spieler'}, alle ${w.takt} s, ${w.wann === 'immer' ? 'immer' : 'in der Runde'}` : 'spawn: hier erscheint nichts';
            case 'wellen': return `wellen: ${w.gebiet || '?'} (${w.wenn})`;
            case 'regel': return `regel: ${wennText({ ...newRegel(), wenn: w.wenn, ort: { ...newRegel().ort, art: '#tag' } })} → ${w.dann.map(d => dannText(d)).join('; ')}`;
            case 'mob': return `mob: ${w.was}${w.was === 'ersetzen' ? ' durch ' + spawnMobName(w) : ''}`;
        }
        return `${w.art}${w.arten?.length ? ` (nur ${w.arten.join(', ')})` : ''}${w.art === 'loot' ? ': ' + (w.lootTable.mode === 'library' ? (tableById(w.lootTable.value) ? tableId(tableById(w.lootTable.value)) : 'keine Loot-Table') : w.lootTable.value) + `, ${w.wann}` : ''}`;
    };

    /* ---------- Karte als Bild ---------- */
    function karteBild(a) {
        const dim = a.ort ? ortFinden(a.ort).dim : a.dimension || OVERWORLD, m = dim === OVERWORLD ? weltModell : null, st = tagStand();
        let b = a.ort && !ortFinden(a.ort).weit ? { ...ortFinden(a.ort).box } : isNum(a.x1) ? { x1: Math.min(a.x1, a.x2), x2: Math.max(a.x1, a.x2), z1: Math.min(a.z1, a.z2), z2: Math.max(a.z1, a.z2) } : null;
        if (b && a.ort) { const r = Math.max(8, Math.round((b.x2 - b.x1) * 0.1)); b = { x1: b.x1 - r, x2: b.x2 + r, z1: b.z1 - r, z2: b.z2 + r }; }
        const orte = st.orte.liste.filter(o => o.dim === dim && o.art !== 'biom'), dinge = st.dinge.filter(d => d.dim === dim && !dingVersteckt(d));
        if (!b) {
            if (m) b = { x1: m.x1, x2: m.x2 - 1, z1: m.z1, z2: m.z2 - 1 }; else {
                const xs = [...orte.flatMap(o => [o.box.x1, o.box.x2]), ...dinge.map(d => d.x)], zs = [...orte.flatMap(o => [o.box.z1, o.box.z2]), ...dinge.map(d => d.z)];
                if (!xs.length) fehler('Auf der Karte ist noch nichts.');
                b = { x1: xs.reduce((p, q) => Math.min(p, q)) - 10, x2: xs.reduce((p, q) => Math.max(p, q)) + 10, z1: zs.reduce((p, q) => Math.min(p, q)) - 10, z2: zs.reduce((p, q) => Math.max(p, q)) + 10 };
            }
        }
        const bw = b.x2 - b.x1 + 1, bh = b.z2 - b.z1 + 1, s = Math.min(8, 900 / Math.max(bw, bh)), W = Math.max(1, Math.round(bw * s)), H = Math.max(1, Math.round(bh * s));
        const px = new Uint8Array(W * H * 3).fill(26);
        const y = isNum(a.hoehe) ? N(a.hoehe) : null, src = m && wmBildCache(m, y, 16);
        const biom = biomDaten(dim), farben = new Map(st.orte.liste.filter(o => o.art === 'biom' && o.dim === dim && !o.obj.alle).flatMap(o => o.obj.biome.map(x => [x, o.farbe])));
        const rgb = f => [1, 3, 5].map(i => parseInt(f.slice(i, i + 2), 16) || 0);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
            const x = Math.floor(b.x1 + (i + 0.5) / s), z = Math.floor(b.z1 + (j + 0.5) / s), p = (j * W + i) * 3;
            if (src && x >= m.x1 && x < m.x2 && z >= m.z1 && z < m.z2) { const q = ((z - m.z1) * src.W + x - m.x1) * 4; if (src.px[q + 3]) for (let c = 0; c < 3; c++) px[p + c] = src.px[q + c]; }
            if (biom && farben.size && a.biome !== false) { const f = farben.get(biom.palette[biom.index(x, y ?? biom.oben(x - ((x % 4) + 4) % 4, z - ((z % 4) + 4) % 4) ?? 64, z)]); if (f) rgb(f).forEach((v, c) => { px[p + c] = px[p + c] * 0.65 + v * 0.35; }); }
        }
        const punkt = (i, j, f) => { if (i >= 0 && j >= 0 && i < W && j < H) for (let c = 0; c < 3; c++) px[(j * W + i) * 3 + c] = f[c]; };
        const X = x => Math.round((x - b.x1) * s), Z = z => Math.round((z - b.z1) * s);
        const legende = [];
        const passt = (y1, y2) => y == null || (y1 <= y && y2 >= y - 16);
        for (const o of orte) {
            if (o.box.x2 < b.x1 || o.box.x1 > b.x2 || o.box.z2 < b.z1 || o.box.z1 > b.z2 || !passt(o.box.y1, o.box.y2)) continue;
            const f = rgb(o.farbe), r = o.obj.form === 'kreis' ? o.obj : o.art === 'gebiet' && o.obj.art === 'kreis' ? o.obj.kreis : null;
            const i1 = X(o.box.x1), i2 = X(o.box.x2 + 1) - 1, j1 = Z(o.box.z1), j2 = Z(o.box.z2 + 1) - 1;
            if (r) for (let w = 0; w < 720; w++) for (const d of [0, 1]) punkt(Math.round(X(N(r.x) + 0.5) + Math.cos(w / 114.6) * (N(r.r) * s - d)), Math.round(Z(N(r.z) + 0.5) + Math.sin(w / 114.6) * (N(r.r) * s - d)), f);
            else for (const d of [0, 1]) { for (let i = i1; i <= i2; i++) { punkt(i, j1 + d, f); punkt(i, j2 - d, f); } for (let j = j1; j <= j2; j++) { punkt(i1 + d, j, f); punkt(i2 - d, j, f); } }
            legende.push({ key: o.key, name: o.name, farbe: o.farbe, bild: [i1, j1, i2, j2] });
        }
        let gezeigt = 0;
        if (a.dinge !== false) for (const d of dinge) {
            if (d.x < b.x1 || d.x > b.x2 || d.z < b.z1 || d.z > b.z2 || !passt(d.y, d.y)) continue;
            const i = X(d.x + 0.5), j = Z(d.z + 0.5), f = rgb(dingTag(d.key)?.farbe || '#cfd3da'), g = s >= 3 ? 3 : 2;
            for (let v = -g; v <= g; v++) for (let u = -g; u <= g; u++) { const e = u * u + v * v; if (e <= g * g) punkt(i + u, j + v, e > (g - 1) * (g - 1) ? [0, 0, 0] : f); }
            gezeigt++;
        }
        let bin = '';
        for (let i = 0; i < px.length; i += 0x8000) bin += String.fromCharCode.apply(null, px.subarray(i, i + 0x8000));
        return { bild: { W, H, rgb: btoa(bin) }, ausschnitt: b, pixel_je_block: +s.toFixed(3), norden: 'oben', ...(m ? {} : { hinweis: 'Kein Welt-Export geladen, deshalb ohne Gelände.' }), ...(y != null ? { schnitt: `Höhe Y ${y}, bis 16 Blöcke darunter` } : {}), punkte: `${gezeigt} Loot-Stellen und Mobs in der Farbe ihres Tags (grau = ohne)`, orte: legende.slice(0, 60),
            ...(farben.size && biom ? { biome: st.orte.liste.filter(o => o.art === 'biom' && o.dim === dim).map(o => ({ key: o.key, name: o.name, farbe: o.farbe })) } : {}) };
    }

    /* ---------- Werkzeuge ---------- */
    const S = (properties = {}, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false });
    const T = d => ({ type: 'string', description: d }), Z = d => ({ type: 'number', description: d }), B = d => ({ type: 'boolean', description: d });
    const ART = { type: 'string', enum: Object.keys(ARTEN), description: 'Art des Objekts' };
    const WERKZEUGE = {
        uebersicht: { b: 'Was im Projekt steckt: Einstellungen, Welt, Orte (mit Schlüsseln), Tags und was sie bewirken, Loot-Tables, Mobs, Wellen, Bausteine, Regeln, offene Punkte. Immer zuerst aufrufen.', e: S(), fn: () => {
            const w = state.welt, st = tagStand(), m = w.modell, bd = biomDaten();
            const flaeche = bd && [...bd.flaechen()].sort((a, b) => b[1].n - a[1].n), alle = flaeche?.reduce((a, x) => a + x[1].n, 0);
            return {
                projekt: { name: state.datapack.name, namespace: dpNamespace(), minecraft: state.version, sprache_der_ansagen: state.datapack.sprache },
                ...(state.geschichte.text.trim() ? { geschichte: state.geschichte.text } : {}),
                welt: m ? { name: m.welt, x: [m.x1, m.x2], z: [m.z1, m.z2], y: [m.y_min, m.y_max], gelaende_geladen: !!weltModell, ...(flaeche ? { biome: Object.fromEntries(flaeche.map(([id, e]) => [id, `${Math.round(e.n / alle * 1000) / 10} %`])) } : { biome: 'nicht im Welt-Export; Biome als Orte wirken im Spiel trotzdem' }) } : 'kein Welt-Export geladen',
                dinge: { loot_stellen: zaehlen(st.dinge.filter(d => d.k === 'loot').map(d => d.art)), mobs: zaehlen(st.dinge.filter(d => d.k === 'mob').map(d => d.art)) },
                orte: st.orte.liste.map(ortZeile),
                tags: w.tags.map(t => ({ id: t.id, name: t.name, dinge: st.zahl[t.id] || 0, orte: t.orte, automatisch: t.auto.map(filterText), bewirkt: t.tut.map(wirkungKurz) })),
                loot_tables: state.tables.map(t => ({ id: t.id, path: tableId(t), type: t.type, pools: t.pools.length, eintraege: t.pools.reduce((a, p) => a + p.entries.length, 0) })),
                mobs: state.mobs.map(e => ({ id: e.id, name: mobEntryLabel(e), typ: e.mob.id, varianten: e.varianten.map(v => v.id) })),
                wellen: w.gebiete.map(g => ({ id: g.id, name: g.name, ...(g.vorlage ? { vorlage: true } : { art: g.art }), was: gebietSummary(g) })),
                bausteine: state.bausteine.map(b => ({ id: b.id, typ: b.typ, name: b.name })),
                regeln: state.regeln.map(r => ({ id: r.id, name: regelName(r), an: r.an, was: regelSummary(r) })),
                neue_mobs: mobplan().wunsch.map(x => ({ id: x.id, name: wunschName(x), x: x.x, y: x.y, z: x.z })),
                offen: hinweisListe().map(x => x.text)
            };
        } },
        dinge_suchen: { b: 'Loot-Stellen (Truhen, Fässer, Rahmen …) und Mobs der Welt suchen. Liefert Anzahl je Art und eine Liste mit Schlüsseln, Lage, Tags und dem, was gerade gilt.', e: S({ ...SUCHE, ab: Z('ab dem wievielten Treffer (Standard 0)'), anzahl: Z('höchstens so viele (Standard 50, bis 500)') }), fn: ({ ab = 0, anzahl = 50, ...f }) => {
            const l = suchen(f);
            return { treffer: l.length, arten: zaehlen(l.map(d => d.art)), liste: l.slice(ab, ab + Math.min(500, anzahl)).map(dingZeile), ...(l.length > ab + anzahl ? { mehr: `weiter mit ab: ${ab + Math.min(500, anzahl)}` } : {}) };
        } },
        lesen: { b: 'Ein Objekt vollständig lesen (alle Felder), so wie „schreiben“ es annimmt.', e: S({ art: ART, id: T('ID, Schlüssel, Pfad oder Name; bei spiel, datapack und karte weglassen') }, ['art']), fn: ({ art, id }) => {
            const o = finden(art, id);
            if (art === 'mob_in_welt') { const d = mapDingZu('m~' + o.uuid); return { mob: { ...o, snbt: kurz(o.snbt, 1500) }, entscheidung: mobplan().entscheid[o.uuid] || null, ...(d ? { gilt: folgeText(d) } : {}) }; }
            const out = clone(o);
            if (out.plaetze?.length > 20) { out.plaetze_anzahl = out.plaetze.length; delete out.plaetze; }
            const wer = ARTEN[art].einzeln ? [] : benutzer(art, o);
            return { art, daten: out, ...(wer.length ? { benutzt_von: wer } : {}) };
        } },
        vorlage: { b: 'Alle Felder einer Art mit Standardwerten und erlaubten Werten. Vor dem ersten „schreiben“ einer Art aufrufen. Für tag, regel und loot_table kommen die Teile (Wirkungen, Aktionen, Einträge, Bedingungen) dazu.', e: S({ art: ART, typ: T('bei baustein: der Typ; bei mob: die Mob-Art, dann mit den Feldern, die sie kennt') }, ['art']), fn: ({ art, typ }) => {
            const a = artInfo(art), out = { art, bedeutung: a.was, standard: a.standard(typ), erlaubt: werte(art) };
            if (art === 'mob' && typ) { if (!MOB_BY_ID.has(mobKurz(typ))) fehler(`Den Mob „${typ}“ gibt es nicht.`); out.standard = newMobEntry(newMobState(mobKurz(typ))); }
            const teile = (l, neu) => Object.fromEntries(l.map(([k, text]) => [k, { bedeutung: text, standard: neu(k) }]));
            if (art === 'tag') {
                out.wirkungen = Object.fromEntries(TAG_WIRKUNGEN.map(([k, l, , d]) => [k, { bedeutung: `${l}: ${d}`, standard: newWirkung(k), erlaubt: WIRKUNG_WERTE[k]() }]));
                out.wirkungen.spawn.mobs_eintrag = newSpawnMob();
                out.wirkungen.spawn.hinweis = 'mobs: je Eintrag vanilla (normale Mob-Art) oder mob (ID einer Vorlage); gewicht = Häufigkeit, von/bis = Gruppe. Leere Liste = hier erscheint nichts. Der genauere Ort geht vor. Bei einem Biom ist je: "spieler" sinnvoll.';
                out.wirkungen.loot.hinweis = 'lootTable.value: ID oder Pfad einer Loot-Table des Projekts (mode library), sonst mode custom mit z. B. minecraft:chests/simple_dungeon';
                out.hinweis = 'orte: Schlüssel wie n~…, r~…, g~…, b~…; auto: Filter, die den Tag von selbst vergeben. Einzelne Dinge taggt man mit tag_zuordnen. Bei mehreren Tags gewinnt der innere Ort, dann der obere Tag.';
            }
            if (art === 'regel' || art === 'tag') {
                out.dann = Object.fromEntries(REGEL_DANN.map(([k, l]) => [k, l]));
                out.dann_standard = newDann();
                out.nur = Object.fromEntries(REGEL_NUR.map(([k, l]) => [k, l]));
                out.nur_standard = newNur();
                out.wenn = Object.fromEntries(REGEL_WENN.map(([k, l, o]) => [k, l + (o ? ' (braucht einen Ort)' : '')]));
                out.ereignisse = regelEvents().slice(0, 60);
                out.felder = 'dann: wellen→gebiet · mobs→mob|vanilla, anzahl · loot→modus, kategorie (Tag-ID, leer = alle) · baustein→baustein · nachricht→text{de,en}, form, farbe, wer · ton→ton, wer · effekt→effekt, sekunden, staerke, wer · leben→lebenArt (setzen, geben, nehmen), leben, wer · block→pos, block · befehl→befehl. Zeiten in Sekunden. wenn: tod→durch · benutzt→item, itemName, verbrauchen · mobtot→mob|vanilla, variante. wer "ausloeser" = wer gestorben ist, getötet, benutzt oder den Ort betreten hat. ereignis eines Bosses: siehe ereignisse (Schwellen in event.boss der Mob-Vorlage).';
            }
            if (art === 'loot_table') {
                out.pool = newPool(); out.eintrag = newEntry('item', 'diamond');
                out.bedingungen = Object.fromEntries(COND_DEFS.map(c => [c.type, { bedeutung: c.label, p: c.def() }]));
                out.typen = Object.fromEntries(TABLE_TYPES.map(t => [t.id, t.desc]));
                out.hinweis = 'entries[]: kind + name (item: diamond_sword · tag: swords · loot_table: minecraft:chests/… · empty), weight = Häufigkeit im Pool, count {min,max}. pools[].rolls = wie oft gewürfelt wird. Bedingung: { type, invert, p }.';
            }
            if (art === 'gebiet') { out.welle = newWelle(); out.welle_mob = { mob: '', vanilla: 'zombie', variante: '', anzahl: 3 }; out.belohnung = Object.fromEntries(BELOHNUNGEN()); }
            if (art === 'mob') { const e = out.standard.mob; out.item = newItem('iron_sword'); out.hinweis = `Kurzform beim Anlegen: { typ: "${e.id}", name, mob: { health, equip: { mainhand: item }, … } }. equip: mainhand, offhand, head, chest, legs, feet, body, saddle; ein Item darf auch nur seine ID sein. effects: { id, level, seconds, infinite }. varianten: { name, leben, schaden, groesse … }. loot { mode: "library", value: Loot-Table } für eigene Drops. Item: potion (Trank-ID), bei written_book title, author, pages[]. schadenGesamt: true = das Attribut attack_damage ist der Schaden samt Waffe. event: { team: Mobs im selben Team greifen sich nicht an, boss: { an, farbe, stil, radius, schwellen: [50] } = Lebensleiste und Ereignisse bei X % Leben }.`; }
            if (art === 'baustein') out.standard_je_typ = Object.fromEntries(BLOCK_TYPES.map(b => [b.typ, newBlock(b.typ)]));
            if (art === 'spiel') { out.kit = newSpielKit(); out.kit_item = { slot: 'auto', item: newItem('iron_sword') }; out.slots = KIT_SLOTS.map(x => x[0]); out.kit_effekt = KIT_EFFEKT; out.hinweis = 'sieg.spielerTod "raus": wer durch einen Spieler stirbt, scheidet sofort aus, Monster und Unfälle kosten ein Leben; kampfSek: so lange nach einem Treffer zählt jeder Tod als Kill des Angreifers. kits[].wann "respawn" = nur Notpaket. regeln.tageszeit "start": Uhrzeit zeit nur beim Start setzen, dann läuft der Tag weiter; "fest" hält sie an.'; }
            if (art === 'mob') out.variante = newVariant('');
            return out;
        } },
        schreiben: { b: 'Objekte anlegen oder ändern, mehrere auf einmal (ganz oder gar nicht, ein Schritt für Rückgängig). Ohne id entsteht ein neues Objekt. Nur die Felder angeben, die sich ändern: Objekte werden feldweise ergänzt, Listen ganz ersetzt, null = Standard. „anhaengen“ hängt an Listen an. Verweise gehen über ID, Pfad oder Name.', a: true, e: S({
            aenderungen: { type: 'array', minItems: 1, items: S({ art: ART, id: T('vorhandenes Objekt; weglassen für ein neues'), daten: { type: 'object', description: 'Felder wie in „vorlage“ (bei neuen Objekten ist daten.id die gewünschte ID)' }, anhaengen: { type: 'object', description: 'Einträge für Listen, z. B. { "tut": [ … ] } oder { "pools.0.entries": [ … ] }' } }, ['art']) }
        }, ['aenderungen']), fn: ({ aenderungen }) => {
            if (!Array.isArray(aenderungen) || !aenderungen.length) fehler('aenderungen muss eine Liste mit mindestens einem Eintrag sein.');
            const unbekannt = new Set();
            const r = aendern(() => aenderungen.map((c, i) => { try { return eineSchreiben(c, unbekannt); } catch (e) { fehler(`Änderung ${i + 1} (${c?.art}): ${e.message.replace(/([^.!?])$/, '$1.')} Nichts wurde geändert.`); } }));
            return { geschrieben: r, ...(unbekannt.size ? { unbekannte_felder: [...unbekannt], hinweis: 'Diese Felder kennt der Generator nicht, sie wurden weggelassen. Siehe „vorlage“.' } : {}), pruefung: kurzPruefung() };
        } },
        loeschen: { b: 'Objekte löschen. Was noch gebraucht wird, wird nur mit trotzdem: true gelöscht. Lässt sich rückgängig machen.', a: true, z: true, e: S({ objekte: { type: 'array', minItems: 1, items: S({ art: ART, id: T('ID, Schlüssel oder Name') }, ['art', 'id']) }, trotzdem: B('auch löschen, wenn es noch gebraucht wird') }, ['objekte']), fn: ({ objekte, trotzdem }) => ({ geloescht: aendern(() => objekte.map(o => eineLoeschen(o, trotzdem))), pruefung: kurzPruefung() }) },
        tag_zuordnen: { b: 'Einen Tag an Orte, einzelne Dinge oder alle Treffer einer Suche kleben oder davon entfernen.', a: true, e: S({ tag: T('Tag (ID oder Name)'), orte: { type: 'array', items: { type: 'string' }, description: 'Schlüssel oder Namen von Orten: gilt für alles darin' }, dinge: { type: 'array', items: { type: 'string' }, description: 'Schlüssel aus dinge_suchen (l~… oder m~…)' }, suche: S(SUCHE), entfernen: B('Tag wegnehmen statt vergeben') }, ['tag']), fn: ({ tag, orte = [], dinge = [], suche, entfernen }) => {
            const t = finden('tag', tag), st = tagStand(), idx = new Map(st.dinge.map(d => [d.key, d]));
            const l = [...dinge.map(k => idx.get(k) || fehler(`Das Ding „${k}“ gibt es nicht.`)), ...(suche ? suchen(suche) : [])], o = orte.map(ortFinden);
            if (!l.length && !o.length) fehler('Nichts gefunden, woran der Tag kleben könnte.');
            const id = t.id;
            aendern(() => { o.forEach(x => ortTagSetzen(x.key, id, !entfernen)); l.forEach(d => dingTagSetzen(d, id, !entfernen)); return { name: t.name }; });
            return { tag: id, orte: o.map(x => x.name), dinge: l.length, tag_haben_jetzt: tagStand().zahl[id] || 0 };
        } },
        raum_erkennen: { b: 'Einen Innenraum an einer Stelle aus dem Welt-Export erkennen und als Ort anlegen (mit Spawnplätzen), immer nur auf einer Etage.', a: true, e: S({ x: Z('Stelle im Raum'), y: Z('Höhe der Füße im Raum'), z: Z(''), name: T('Name des Raums') }, ['x', 'y', 'z']), fn: ({ x, y, z, name }) => {
            if (!weltModell) fehler('Räume erkennen geht nur mit geladenem Welt-Export.');
            const steh = wmStehY(weltModell, x, z, y), da = steh != null && raumAmOrt(Math.floor(x), steh, Math.floor(z));
            if (da) fehler(`Die Stelle gehört schon zum Raum „${da.name}“ (r~${da.id}).`);
            const e = raumFuellen(weltModell, x, z, y, { vergeben: raumVergeben });
            if (e.fehler) fehler(e.fehler);
            const r = neuerRaum(name || naechsterRaumName(0, e.zellen.art), raumAusZellen(e.Z, e.zellen, 1));
            aendern(() => { state.welt.raeume.push(r); return r; });
            return { ort: 'r~' + r.id, name: r.name, was: RAUM_ART[r.art], box: raumBox(r), flaeche: r.zellen, spawnplaetze: r.plaetze.length };
        } },
        stelle: { b: 'Was ist an einer Stelle der Welt? Alle Böden (auch in Höhlen und Häusern) mit Block und freier Höhe, Biom, Orte und Dinge in der Nähe.', e: S({ x: Z(''), z: Z(''), umkreis: Z('Dinge in diesem Umkreis (Standard 8)') }, ['x', 'z']), fn: ({ x, z, umkreis = 8 }) => {
            x = Math.floor(x); z = Math.floor(z);
            const m = weltModell, boeden = [], st = tagStand();
            if (m && m.saeule(x, z)) for (let y = m.yMax - 2; y > m.yMin && boeden.length < 12; y--) {
                if (m.frei(m.block(x, y - 1, z)) || !m.frei(m.block(x, y, z)) || !m.frei(m.block(x, y + 1, z))) continue;
                let frei = 2;
                while (frei < 40 && y + frei < m.yMax && m.frei(m.block(x, y + frei, z))) frei++;
                boeden.push({ y, block: m.palette[m.block(x, y - 1, z)]?.id || '', frei: frei >= 40 ? '40+' : frei, ...(m.biome ? { biom: m.biome.an(x, y, z) } : {}), orte: st.orte.liste.filter(o => o.dim === OVERWORLD && o.enthaelt(x, y, z)).map(o => o.key) });
            }
            return { x, z, ...(m ? { boeden } : { hinweis: 'Kein Welt-Export geladen.' }), dinge: suchen({ umkreis: { x, z, r: umkreis } }).slice(0, 30).map(dingZeile) };
        } },
        karte_bild: { b: 'Die Karte als Bild von oben: Gelände, Umrisse der Orte, Loot-Stellen und Mobs als Punkte in der Farbe ihres Tags. Ohne Angaben die ganze Welt; mit hoehe ein Schnitt für Räume und Höhlen.', e: S({ ort: T('auf diesen Ort'), x1: Z(''), z1: Z(''), x2: Z(''), z2: Z(''), hoehe: Z('Schnitt in dieser Höhe (Y)'), dinge: B('Punkte zeigen (Standard ja)'), biome: B('Biom-Orte einfärben (Standard ja)'), dimension: T('') }), fn: karteBild },
        pruefen: { b: 'Prüft alles wie vor dem Export: Fehler (blockieren den Export), Warnungen, Probleme auf der Karte (Mob in der Wand …) und offene Punkte.', e: S(), fn: () => {
            const p = probleme(), karte = DIMS().flatMap(d => kartenPruefung(d)).filter(e => e.stufe !== 'info');
            return { ...p, karte: karte.slice(0, 60).map(e => ({ stufe: e.stufe, wo: e.ref, x: Math.floor(e.x), y: e.y, z: Math.floor(e.z), text: e.text })), ...(karte.length > 60 ? { weitere: karte.length - 60 } : {}), offen: hinweisListe().map(x => x.text) };
        } },
        vergleichen: { b: 'Kits, Loot-Tables, Drops und Wellen nach festen Regeln vergleichen: Stärke in Punkten (40 mehr = 2,7-mal so stark), Stufe 1–4 (1 = mit dem Start-Kit schaffbar, 2 = mit zusätzlich gefundenen Items, 3 = mit Items der Stufe 2, 4 = schwierig, mit gutem Spielen) und was unausgeglichen ist. Es sind Schätzungen. Vorschläge dem Menschen zeigen, bevor du etwas mit „schreiben“ änderst.', e: S({ was: { type: 'array', items: { type: 'string', enum: ['kits', 'loot', 'drops', 'wellen'] }, description: 'nur diese Teile (Standard: alle)' } }), fn: ({ was }) => vgKurz(was) },
        datapack_lesen: { b: 'Die Dateien, die der Generator gerade erzeugen würde: ohne pfad die Liste, mit pfad der Inhalt (Anfang des Pfads reicht für mehrere).', e: S({ pfad: T('z. B. data/pvp_event/function/spawn/') }), fn: ({ pfad }) => {
            const { files } = buildDatapack();
            if (!pfad) return { dateien: files.length, liste: files.map(([p, t]) => `${p} (${t.length})`) };
            const l = files.filter(([p]) => p === pfad || p.startsWith(pfad));
            if (!l.length) fehler(`Keine Datei beginnt mit „${pfad}“.`);
            const out = {}; let n = 0;
            for (const [p, t] of l) { if (n > 60000) { out['…'] = `${l.length - Object.keys(out).length} weitere Dateien, Pfad genauer angeben`; break; } out[p] = kurz(t, 40000); n += t.length; }
            return out;
        } },
        nachschlagen: { b: 'IDs und Namen von Minecraft-Dingen in der Version des Projekts suchen.', e: S({ was: { type: 'string', enum: ['mobs', 'items', 'biome', 'effekte', 'verzauberungen', 'traenke', 'strukturen', 'toene'] }, text: T('Teil der ID oder des Namens; leer = alles (höchstens 200)') }, ['was']), fn: ({ was, text = '' }) => {
            const q = text.toLowerCase().trim();
            const l = { mobs: () => MD.mobs.filter(m => mobAvailable(m)).map(m => [m.id, mobName(m), m.cat]), items: () => [...ITEMS.values()].filter(i => availIn('items', i.id)).map(i => [i.id, itemName(i.id)]), biome: () => inVersion('biomes', BIOMES).map(([id, n]) => [id, n, biomDim(id)]), effekte: () => effectOptions(),
                verzauberungen: () => ENCH_LIST.filter(e => availIn('enchantments', e.id)).map(e => [e.id, enchName(e.id), `bis Stufe ${e.max}`]), traenke: () => inVersion('potions', POTIONS), strukturen: () => inVersion('structures', STRUCTURES), toene: () => SOUNDS.map(s => [s]) }[was];
            if (!l) fehler(`„${was}“ lässt sich nicht nachschlagen.`);
            const r = l().filter(x => !q || x.some(y => String(y).toLowerCase().includes(q)));
            return { minecraft: state.version, treffer: r.length, liste: r.slice(0, 200).map(x => x.join(' · ')) };
        } },
        minecraft_version: { b: 'Die Minecraft-Version des Projekts ändern. Danach pruefen: Nicht jeder Mob und jedes Item gibt es überall.', a: true, e: S({ version: { type: 'string', enum: VERSIONS.map(v => v.id) } }, ['version']), fn: ({ version }) => {
            if (!VERSIONS.some(v => v.id === version)) fehler(`Möglich: ${VERSIONS.map(v => v.id).join(', ')}`);
            setVersion(version); saveState();
            Api.nachher?.(null, true);
            return { minecraft: state.version, pruefung: kurzPruefung() };
        } },
        rueckgaengig: { b: 'Den letzten Schritt rückgängig machen (auch einen des Menschen) oder wiederholen.', a: true, e: S({ wiederholen: B('statt rückgängig: wiederholen') }), fn: ({ wiederholen }) => {
            verlaufPunkt();
            if (!(wiederholen ? verlauf.vor : verlauf.zurueck).length) return { hinweis: wiederholen ? 'Nichts zum Wiederholen' : 'Nichts zum Rückgängigmachen' };
            verlaufZurueck(!!wiederholen);
            return { ok: wiederholen ? 'wiederholt' : 'rückgängig gemacht', noch: verlauf.zurueck.length };
        } }
    };
    const mapDingZu = key => tagStand().dinge.find(d => d.key === key);
    const BELOHNUNGEN = () => REWARDS;

    // Nur für den Server: nicht in der Liste der Werkzeuge
    const INTERN = {
        _projekt: () => { syncMobEntry(); return { name: projectFileName(), json: JSON.stringify(projectJson(), null, 2) }; },
        _datapack: () => {
            const { files, problems } = buildDatapack(), err = problems.filter(p => p[0] === 'err').map(p => p[1]);
            if (err.length) fehler('Das Datapack hat noch Fehler und wird nicht erzeugt:\n' + err.map(x => '• ' + x).join('\n'));
            mobsMerken(); saveState();
            const b = Zip.bytes(files);
            let s = '';
            for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
            return { name: datapackFileName(), dateien: files.length, warnungen: problems.filter(p => p[0] === 'warn').map(p => p[1]), zip: btoa(s) };
        },
        _welt: async ({ name, zip }) => {
            const bytes = wmVonBase64(zip), g = await wmLesen(bytes);
            let loot;
            verlaufPunkt();
            loot = wmUebernehmen(bytes, g, name);
            await WeltStore.set('zip', bytes);
            zonenPlaetzeAlle(true);
            tagsNeu(); mapUI.spotIdx = null; verlaufPunkt(); saveState();
            Api.nachher?.(null, true);
            const m = state.welt.modell;
            const offen = loot ? fehlendeOffen() : [];
            return { ...(offen.length ? { fehlende_dinge: { anzahl: offen.length,
                frage: 'Diese Rahmen, Rüstungsständer oder Fahrzeuge waren in der alten Welt und fehlen in der neuen. Frag den Menschen, ob das gewollt ist. Gewollt: loeschen { objekte: [{ art: "loot_stelle", id }] }. Nicht beabsichtigt: schreiben { aenderungen: [{ art: "loot_stelle", id, daten: { aufstellen: true } }] }, dann stellt das Datapack sie beim Rundenstart wieder auf.',
                liste: offen.slice(0, 100).map(s => ({ id: Csv.key(s), name: s.name || itemName(spotItem(s)), ort: spotOrt(s), x: s.x, y: s.y, z: s.z })) } } : {}), welt: m.welt, x: [m.x1, m.x2], z: [m.z1, m.z2], mobs: weltEntities.length, ...(loot ? { loot_stellen: { bekannt: loot.bekannt, neu: loot.neu, verschwunden: loot.weg } } : {}), biome: !!weltModell.biome };
        }
    };
    const Api = {
        nachher: null,
        werkzeuge: () => Object.entries(WERKZEUGE).map(([name, w]) => ({ name, beschreibung: w.b, eingabe: w.e, aendert: !!w.a, zerstoert: !!w.z })),
        // Zusätzliche Werkzeuge, die nur mit Oberfläche gehen (oberflaeche/verbindung.js)
        dazu: (name, w) => { WERKZEUGE[name] = w; },
        async rufenJson(name, args) {
            try {
                const w = Object.hasOwn(WERKZEUGE, name) ? WERKZEUGE[name].fn : Object.hasOwn(INTERN, name) ? INTERN[name] : fehler(`Das Werkzeug „${name}“ gibt es nicht.`);
                return JSON.stringify({ ok: true, ergebnis: await w(args || {}) });
            } catch (e) { return JSON.stringify({ ok: false, fehler: String(e?.message || e) }); }
        }
    };
    return Api;
})();
