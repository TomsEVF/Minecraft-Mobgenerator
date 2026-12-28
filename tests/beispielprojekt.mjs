/* =====================================================================
 * Beispielprojekt, das möglichst viel vom Datapack benutzt
 *
 * Läuft im Kontext der App (app.call(beispielProjekt, …)) – darum nur Funktionen der App,
 * keine Imports. Gebaut wird es mit den Konstruktoren der App (newGebiet, newBlock, newSpiel …),
 * so bleibt es bei Änderungen am Datenmodell aktuell.
 *
 * Inhalt: eine Loot-Table, Loot-Stellen aus einer CSV mit Kategorie, ein eigener Mob mit Variante,
 * alle Ereignis-Vorlagen als Spawn-Gebiete (eine Welle mit dem eigenen Mob, Belohnung),
 * alle Bausteine in Regeln, Regeln mit jedem Ort, Auslöser und jeder Aktion, Teams, zwei wählbare Kits, Lobby, Zeitlimit, Schutzzeit, Kills mit Kopfgeld, Kompass.
 * ===================================================================== */
export function beispielProjekt(version, sprache) {
    // Regeln: der frühere Ablauf, die Auslöser der Vorlagen und je Ort, Auslöser, Bedingung und Aktion mindestens ein Beispiel
    function regeln() {
        let n = 0;
        const R = (name, ort, wenn, dann, extra = {}) => {
            const r = hydrateRegel(newRegel({ ...extra }));
            Object.assign(r, { id: `r${++n}`, name });
            Object.assign(r.ort, ort);
            Object.assign(r.wenn, wenn);
            r.dann = dann.map(d => ({ ...newDann(d.art), ...d }));
            r.nur = (extra.nur || []).map(c => ({ ...newNur(c.art), ...c }));
            return r;
        };
        const B = (baustein, extra = {}) => ({ art: 'baustein', baustein, ...extra });
        return [
            R('Start', {}, { art: 'start' }, [B('plat'), B('cd')]),
            R('Loot', {}, { art: 'zeit', zeit: 5 }, [{ art: 'loot' }]),
            R('Grenze', {}, { art: 'zeit', zeit: 10 }, [B('wb', { phase: 'alle' })]),
            R('Effekte', {}, { art: 'zeit', zeit: 20 }, [B('fx')]),
            R('Arena', {}, { art: 'zeit', zeit: 60 }, [{ art: 'wellen', gebiet: 'arena' }]),
            R('Nach Countdown', {}, { art: 'ereignis', ereignis: 'countdown_cd' }, [B('msg')]),
            R('Leeren', {}, { art: 'zeit', zeit: 1700 }, [{ art: 'loot', modus: 'leeren' }]),
            R('Ende', {}, { art: 'zeit', zeit: 1800 }, [{ art: 'stop' }]),
            // Vorlagen: wer die Burg betritt, Glocke im Dorf, Hinterhalt nach Welle 1 der Burg
            R('Burg starten', { art: 'gebiet', gebiet: 'burg' }, { art: 'betritt' }, [{ art: 'wellen', gebiet: 'burg' }]),
            R('Raid starten', { art: 'gebiet', gebiet: 'raid' }, { art: 'glocke' }, [{ art: 'wellen', gebiet: 'raid' }], { wieOft: { art: 'immer', abkuehlung: 120 } }),
            R('Hinterhalt', {}, { art: 'ereignis', ereignis: 'burg_w1' }, [{ art: 'wellen', gebiet: 'hinterhalt' }]),
            // Knopf: Nachricht, Ton, Effekt an alle, eigener Befehl
            R('Alarm', {}, { art: 'knopf' }, [
                { art: 'nachricht', text: { de: 'Alarm!', en: 'Alarm!' }, form: 'titel', farbe: 'red' },
                { art: 'ton', ton: 'event.raid.horn' },
                { art: 'effekt', effekt: 'glowing', sekunden: 5, staerke: 1 },
                { art: 'befehl', befehl: '/time set midnight\nweather clear' }
            ], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            // Punkt: wer ihn betritt, bekommt Mobs (eigene Vorlage mit Variante und normale), nur mit Glück und genug Spielern
            R('Gruft', { art: 'punkt', punkt: { x: 30, y: 64, z: 30 }, radius: 6, dimension: 'minecraft:overworld' }, { art: 'betritt' }, [
                { art: 'mobs', mob: 'wache', variante: 'boss', anzahl: 1 },
                { art: 'mobs', vanilla: 'skeleton', anzahl: 2 }
            ], { nur: [{ art: 'zufall', prozent: 50 }, { art: 'spieler', min: 1 }] }),
            // Zone (Rechteck): solange jemand drin ist, alle 15 s eine Actionbar an die Spieler dort
            R('Hof', { art: 'zone', zone: 'hof' }, { art: 'da', da: 15 }, [{ art: 'nachricht', text: { de: 'Im Hof', en: 'In the yard' }, form: 'actionbar', wer: 'ort' }],
                { wieOft: { art: 'immer', abkuehlung: 0 }, nur: [{ art: 'zeit', von: 60, bis: 1200 }] }),
            // Zone (Kreis): wer sie verlässt; leerer Ort; Mobs im Kreis
            R('Teich verlassen', { art: 'zone', zone: 'teich' }, { art: 'verlaesst' }, [{ art: 'mobs', vanilla: 'drowned', anzahl: 2 }]),
            R('Burg leer', { art: 'gebiet', gebiet: 'burg' }, { art: 'leer', leer: 30 }, [{ art: 'nachricht', text: { de: 'Die Burg ist leer', en: 'The castle is empty' }, form: 'chat' }],
                { nur: [{ art: 'regel', regel: 'r9' }, { art: 'nicht_regel', regel: 'r12' }] }),
            // Schalter öffnet ein Tor; alle 60 s ab Minute 2 ein Befehl; Team im Ort; Reaktion auf eine andere Regel
            R('Torhebel', { art: 'punkt', punkt: { x: 0, y: 64, z: 220 }, radius: 4, dimension: 'minecraft:overworld' }, { art: 'schalter', pos: { x: 0, y: 64, z: 220 } },
                [{ art: 'block', pos: { x: 2, y: 64, z: 220 }, block: 'minecraft:air' }], { nur: [{ art: 'team', team: 'red' }] }),
            R('Takt', {}, { art: 'alle', alle: 60, ab: 120 }, [{ art: 'befehl', befehl: 'say tick' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Nach Alarm', {}, { art: 'ereignis', ereignis: 'regel_r12' }, [{ art: 'loot', kategorie: 'burg' }]),
            // Auslöser rund um Tod, Kill, Item, Mob und Rundenende; Ziele „Auslöser“ und „alle anderen“
            R('Tod durch Spieler', {}, { art: 'tod', durch: 'spieler' }, [
                { art: 'nachricht', text: { de: 'Du bist raus', en: 'You are out' }, wer: 'ausloeser' },
                { art: 'ton', ton: 'entity.wither.death', wer: 'andere' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Tod im Hof', { art: 'zone', zone: 'hof' }, { art: 'tod' }, [{ art: 'befehl', befehl: 'say @s im Hof' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Tod im Teich', { art: 'zone', zone: 'teich' }, { art: 'tod', durch: 'monster' }, [{ art: 'befehl', befehl: 'say @s im Teich' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Tod am Punkt', { art: 'punkt', punkt: { x: 0, y: 64, z: 220 }, radius: 6 }, { art: 'tod' }, [{ art: 'befehl', befehl: 'say @s am Punkt' }]),
            R('Kill', {}, { art: 'kill' }, [{ art: 'effekt', effekt: 'regeneration', sekunden: 5, staerke: 1, wer: 'ausloeser' }, { art: 'leben', lebenArt: 'geben', leben: 1, wer: 'ausloeser' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Späherhorn', {}, { art: 'benutzt', item: 'goat_horn', itemName: 'Späherhorn', verbrauchen: true }, [{ art: 'effekt', effekt: 'glowing', sekunden: 10, staerke: 1, wer: 'andere' }], { wieOft: { art: 'immer', abkuehlung: 30 } }),
            R('Perle im Hof', { art: 'zone', zone: 'hof' }, { art: 'benutzt', item: 'ender_pearl' }, [{ art: 'befehl', befehl: 'say Perle' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Boss tot', {}, { art: 'mobtot', mob: 'wache', variante: 'boss' }, [{ art: 'befehl', befehl: 'say Boss tot' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Husk im Hof tot', { art: 'zone', zone: 'hof' }, { art: 'mobtot', vanilla: 'husk' }, [{ art: 'nachricht', text: { de: 'Husk weg', en: 'Husk gone' } }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Halbes Leben', {}, { art: 'ereignis', ereignis: 'mob_wache_p50' }, [{ art: 'effekt', effekt: 'speed', sekunden: 30, staerke: 2, wer: 'ausloeser' }, { art: 'befehl', befehl: 'say Boss bei 50' }], { wieOft: { art: 'immer', abkuehlung: 0 } }),
            R('Ein Leben', {}, { art: 'zeit', zeit: 600 }, [{ art: 'leben', lebenArt: 'setzen', leben: 1 }]),
            R('Leben weg im Hof', { art: 'zone', zone: 'hof' }, { art: 'betritt' }, [{ art: 'leben', lebenArt: 'nehmen', leben: 1, wer: 'ausloeser' }]),
            R('Ende', {}, { art: 'ende' }, [{ art: 'befehl', befehl: 'say Runde vorbei' }])
        ];
    }

    const table = hydrate({
        id: 'tab_burg', path: 'chests/burg', type: 'chest', pools: [{
            rolls: { min: 2, max: 4 },
            entries: [{ ...newEntry('item', 'diamond'), count: { min: 1, max: 3 } }, newEntry('item', 'iron_sword')]
        }]
    });

    const csv = [
        'dimension;x;y;z;block;gruppe;plaetze;inhalt_jetzt;name;uuid;facing',
        'minecraft:overworld;10;64;10;minecraft:chest;behaelter;27;0;;;north',
        'minecraft:overworld;400;70;-300;minecraft:barrel;behaelter;27;3;Fass;;up',      // entfernter Chunk
        'minecraft:overworld;12;64;10;minecraft:decorated_pot;topf;1;0;;;'
    ].join('\n');
    const lootStellen = Csv.lootStellen(csv).stellen.map(s => ({ ...s, kategorie: 'burg' }));

    // alle Ereignis-Vorlagen als Gebiete (wie createFromPreset, ohne Oberfläche)
    const gebiete = EVENT_PRESETS.map((p, i) => {
        const g = newGebiet(p.label);
        g.id = p.id;
        g.art = p.form;
        if (p.form === 'kreis') g.kreis = { x: i * 100, z: 0, r: p.groesse };
        if (p.form === 'rechteck') g.rechteck = { x1: 0, z1: 200, x2: 39, z2: 239 };
        if (p.form === 'punkte') g.punkte = [{ x: 5, y: 64, z: 5 }, { x: 8, y: 64, z: 5 }];
        p.build(g);
        g.wellen = g.wellen.map(w => ({ ...newWelle(), ...w, ansage: { ...newWelle().ansage, ...(w.ansage || {}) } }));
        g.ausloeser.art = p.takt ? 'takt' : 'regel';
        return g;
    });
    gebiete[0].wellen[0].mobs.push({ mob: 'wache', vanilla: '', variante: 'boss', anzahl: 1 });
    gebiete[0].belohnung = { ...gebiete[0].belohnung, art: 'kategorie', kategorie: 'burg' };

    const block = (typ, id, extra = {}) => ({ ...newBlock(typ), id, ...extra });
    const kit = (de, en, item) => ({ ...newSpielKit(), waehlbar: true, titel: { de, en }, items: [{ slot: 'auto', item: newItem(item) }] });

    const spiel = newSpiel();
    spiel.modus.modus = 'teams';
    spiel.modus.teams = [newTeam(0), newTeam(1)];
    spiel.kits = [kit('Krieger', 'Warrior', 'iron_sword'), kit('Bogenschütze', 'Archer', 'bow')];
    spiel.lobby = { an: true, punkt: { dim: 'minecraft:overworld', x: 0, y: 100, z: 0 }, min: 2, countdown: 10 };
    spiel.zeitlimit.an = true;
    spiel.schutzzeit.an = true;
    spiel.kills.an = true;
    spiel.kills.kopfgeld = true;
    spiel.ortung.art = 'kompass';
    spiel.anzeige.seitenleiste = 'kills';
    Object.assign(spiel.sieg, { leben: 3, spielerTod: 'raus', kampfSek: 15 });
    Object.assign(spiel.regeln, { an: true, tageszeit: 'start', zeit: 0 });
    // Notpaket nur nach dem Respawn: Trank und Buch mit Text
    spiel.kits.push({ ...newSpielKit(), wann: 'respawn', leeren: false, items: [{ slot: 'auto', item: { ...newItem('splash_potion'), potion: 'healing' } },
        { slot: 'auto', item: { ...newItem('written_book'), title: 'Regeln', author: 'Team', pages: ['Seite "eins"\nzweite Zeile', 'Ende'] } }] });
    const wache = { ...newMobState('zombie'), schadenGesamt: true, attrs: [{ id: mobAttrOptions(MOB_BY_ID.get('zombie')).find(([id]) => shortAttr(id) === 'attack_damage')[0], base: 5 }], equip: { mainhand: newItem('netherite_sword') } };

    const json = {
        format: PROJECT_FORMAT, version, lootTables: [table], currentTable: table.id,
        datapack: { name: 'Testrunde', namespace: 'testpack', sprache },
        mobs: [{ id: 'wache', name: 'Wache', mob: wache, event: { team: 'Burg', boss: { schwellen: [50, 25] } }, varianten: [{ ...newVariant('Boss'), id: 'boss', leben: 80, boss: 'ja' }] }],
        spiel,
        bausteine: [
            block('plattformen', 'plat', { punkte: [{ x: 0, y: 80, z: 0, team: 'red' }, { x: 20, y: 80, z: 0, team: 'blue' }] }),
            block('countdown', 'cd'),
            block('weltgrenze', 'wb'),
            block('nachricht', 'msg', { titel: { de: 'Hallo', en: 'Hello' } }),
            block('effekte', 'fx')
        ],
        regeln: regeln(),
        welt: {
            kategorien: [{ ...newKategorie('Burg'), id: 'burg', lootTable: { mode: 'library', value: table.id } }],
            lootStellen, gebiete, ortsname: { an: true, form: 'stufe' },
            biome: [{ id: 'wald', name: 'Wald', biome: ['forest'], gefahr: 1 }],
            planung: [{ id: 'hof', typ: 'zone', form: 'rechteck', dim: 'minecraft:overworld', farbe: '#f2c14e', text: 'Hof', gefahr: 2, x1: -20, z1: -20, x2: -5, z2: -5 },
                { id: 'teich', typ: 'zone', form: 'kreis', dim: 'minecraft:overworld', farbe: '#f2c14e', text: 'Teich', gefahr: 5, x: 50, z: 50, r: 6 }]
        }
    };
    applyProject(json, false);
}
