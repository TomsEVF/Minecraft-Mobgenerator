/* Ein kleiner Welt-Export (32 × 32 Blöcke, Boden bei Y 63) mit zwei Biomen: Wüste im Westen, Ebene im Osten,
 * unter Y 32 überall „deep_dark“. Aufbau wie in docs/PANEL-SCHNITTSTELLE.md. */
const le = zahlen => Buffer.from(Uint16Array.from(zahlen).buffer);

export function kleineWelt(app, { biome = true } = {}) {
    const info = { app: 'test', format: 1, art: 'weltmodell', welt: 'klein', dimension: 'minecraft:overworld', x1: 0, z1: 0, x2: 32, z2: 32, y_min: 0, y_max: 128, kachel: 128, kacheln: ['0_0'], chunks: 4, fehlend: 0, loot: 1, entities: 0, weltgrenze: null, erstellt: 1 };
    const saeulen = [], zellen = [];
    for (let z = 0; z < 128; z++) for (let x = 0; x < 128; x++) saeulen.push(...(x < 32 && z < 32 ? [2, 64, 1, 64, 0] : [0]));
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) zellen.push(...(x < 8 && z < 8 ? [2, 8, 2, 24, x < 4 ? 0 : 1] : [0]));
    const dateien = [
        ['modell.json', JSON.stringify(info)],
        ['palette.json', JSON.stringify([{ id: 'minecraft:air', klasse: 'luft', farbe: [0, 0, 0] }, { id: 'minecraft:stone', klasse: 'fest', farbe: [120, 120, 120] }])],
        ['kacheln/0_0.bin', le(saeulen)],
        ['loot.csv', 'dimension;x;y;z;block;gruppe;plaetze;inhalt;name;uuid;kategorie\nminecraft:overworld;5;64;5;minecraft:chest;behaelter;27;0;;;\n'],
        ['entities.json', '[]'],
        ...(biome ? [['biome.json', JSON.stringify({ zelle: 4, palette: ['minecraft:desert', 'minecraft:plains', 'minecraft:deep_dark'] })], ['biome/0_0.bin', le(zellen)]] : [])
    ];
    app.ctx.__dateien = dateien;
    return Buffer.from(app.run('Zip.bytes(__dateien)')).toString('base64');
}
