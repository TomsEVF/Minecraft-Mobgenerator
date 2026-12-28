/* CSV der Loot-Stellen lesen und mit einer früheren Liste abgleichen (kern/csv.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladeApp } from './app.mjs';

const app = ladeApp();
const parse = text => app.call(t => Csv.parse(t), text);
const lesen = text => app.call(t => Csv.lootStellen(t), text);
const abgleich = (alt, neu) => app.call((a, n) => Csv.merge(a, n, s => 'vorgabe_' + s.block.split(':')[1]), alt, neu);

const KOPF = 'dimension;x;y;z;block;gruppe;plaetze;inhalt_jetzt;name;uuid;facing';

test('Trennzeichen wird an der Kopfzeile erkannt', () => {
    assert.equal(parse('a;b;c\n1;2;3').sep, ';');
    assert.equal(parse('a,b,c\n1,2,3').sep, ',');
});

test('BOM, Windows-Zeilenenden, Leerzeilen und Anführungszeichen', () => {
    const { rows } = parse('﻿a;b\r\n"x;y";"sagt ""hallo"""\r\n\r\n;\r\n1;2');
    assert.deepEqual(rows, [['a', 'b'], ['x;y', 'sagt "hallo"'], ['1', '2']]);
});

test('Zeilenumbruch innerhalb von Anführungszeichen bleibt im Feld', () => {
    assert.deepEqual(parse('a;b\n"zwei\nZeilen";2').rows, [['a', 'b'], ['zwei\nZeilen', '2']]);
});

test('Loot-Stellen: Spalten, Standardwerte und Blickrichtung', () => {
    const { stellen, fehler } = lesen([
        KOPF,
        'overworld;10.7;64;-3.2;chest;behaelter;27;5;Schatz;;NORTH',
        'minecraft:the_nether;1;2;3;;;;;;;sideways',
        'minecraft:overworld;x;64;0;chest;;;;;;'          // keine Zahl → übersprungen
    ].join('\n'));
    assert.equal(fehler, null);
    assert.equal(stellen.length, 2);
    assert.deepEqual(stellen[0], {
        dimension: 'minecraft:overworld', x: 10, y: 64, z: -4, block: 'minecraft:chest', gruppe: 'behaelter',
        plaetze: 27, inhalt: '5', name: 'Schatz', uuid: '', facing: 'north', kategorie: '', status: ''
    });
    assert.equal(stellen[1].block, 'minecraft:chest', 'ohne Block: Truhe');
    assert.equal(stellen[1].plaetze, '', 'ohne Angabe bleibt plaetze leer');
    assert.equal(stellen[1].facing, '', 'unbekannte Blickrichtung wird verworfen');
});

test('Loot-Stellen: Spalten in anderer Reihenfolge und mit Komma', () => {
    const { stellen } = lesen('z,y,x,block\n3,2,1,minecraft:barrel');
    assert.equal(stellen.length, 1);
    assert.deepEqual([stellen[0].x, stellen[0].y, stellen[0].z, stellen[0].block], [1, 2, 3, 'minecraft:barrel']);
});

test('Loot-Stellen: verständliche Fehler', () => {
    assert.match(lesen('').fehler, /leer/);
    assert.match(lesen('dimension;block\nminecraft:overworld;chest').fehler, /x, y und z/);
    assert.match(lesen('x;y;z\na;b;c').fehler, /gültigen Koordinaten/);
});

test('Abgleich: Kategorie bleibt, Neues und Verschwundenes wird markiert', () => {
    const s = (x, extra = {}) => ({ dimension: 'minecraft:overworld', x, y: 64, z: 0, block: 'minecraft:chest', uuid: '', kategorie: '', status: '', ...extra });
    const alt = [
        s(1, { kategorie: 'burg' }),
        s(2, { kategorie: 'mine', ausgeblendet: true }),
        s(3, { kategorie: 'weg' }),
        s(4, { kategorie: 'hand', manuell: true })          // auf der Karte gesetzt, steht nicht in der CSV
    ];
    const neu = [s(1), s(2), s(5, { block: 'minecraft:barrel' })];
    const r = abgleich(alt, neu);
    assert.deepEqual([r.neu, r.bekannt, r.weg], [1, 2, 1]);
    const bei = x => r.stellen.find(st => st.x === x);
    assert.equal(bei(1).kategorie, 'burg');
    assert.equal(bei(2).ausgeblendet, true, 'ausgeblendet bleibt beim erneuten Import');
    assert.equal(bei(5).status, 'neu');
    assert.equal(bei(5).kategorie, 'vorgabe_barrel', 'neue Stellen bekommen die Vorgabe');
    assert.equal(bei(3).status, 'weg');
    assert.equal(bei(4).status, '', 'von Hand gesetzte Stellen bleiben unverändert');
});

test('Abgleich: erster Import markiert nichts als neu', () => {
    const r = abgleich([], [{ dimension: 'minecraft:overworld', x: 1, y: 2, z: 3, block: 'minecraft:chest', uuid: '' }]);
    assert.equal(r.stellen[0].status, '');
});

test('Abgleich: Item-Rahmen am selben Ort unterscheiden sich über die UUID', () => {
    const rahmen = (uuid, kategorie = '') => ({ dimension: 'minecraft:overworld', x: 0, y: 64, z: 0, block: 'minecraft:item_frame', uuid, kategorie });
    const r = abgleich([rahmen('a', 'eins'), rahmen('b', 'zwei')], [rahmen('b'), rahmen('a')]);
    assert.deepEqual(r.stellen.map(st => [st.uuid, st.kategorie]), [['b', 'zwei'], ['a', 'eins']]);
});
