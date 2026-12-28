#!/usr/bin/env python3
"""Erzeugt js/daten/befehle.js: den Befehlsbaum von Minecraft je Version (für die Prüfung in js/datapack/befehle.js).

Quelle: misode/mcmeta (<version>-summary, commands/data.min.json – der Bericht, den der Server selbst erzeugt).
Gleiche Teilbäume stehen nur einmal in der Datei, auch über Versionen hinweg.

Neue Minecraft-Version? In gen_data.py unter VERSIONS ergänzen und danach auch dieses Skript ausführen.

  v  { version: Knoten der Wurzel }
  n  Knoten [Parser oder 0, Eigenschaften oder 0, ausführbar, Weiterleitung oder 0, { Name: Knoten }]
  r  { Register: { 'erste-letzte Version (Nummern)': 'id id id' } } für Blöcke, Biome, Partikel und Schadensarten
  p  { Befehl: Rechte-Stufe }, nur Stufe 3 und 4 – solche Befehle lehnt der Server in Funktionen ab
"""
import json
import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'js', 'daten')
CACHE = os.path.join(tempfile.gettempdir(), 'mc-tools-cache', 'befehle')
AB = '1.21.5'       # ab hier erzeugt der Generator Datapacks
REGISTER = ['block', 'worldgen/biome', 'particle_type', 'damage_type']
STUFEN = {'moderators': 1, 'gamemasters': 2, 'admins': 3, 'owners': 4}


def versionen_lesen():
    """VERSIONS aus gen_data.py – nur gelesen, denn ein Import würde dort alles neu erzeugen."""
    with open(os.path.join(HERE, 'gen_data.py'), encoding='utf-8') as f:
        liste = re.search(r'^VERSIONS = \[(.*?)\]', f.read(), re.S | re.M).group(1)
    return re.findall(r"'([^']+)'", liste)


def fetch(url, name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        subprocess.run(['curl', '-sfL', '--retry', '3', '-o', path + '.part', url], check=True)
        os.replace(path + '.part', path)
    return path


def stufe(node):
    if 'required_level' in node:
        return node['required_level']
    level = ((node.get('permissions') or {}).get('permission') or {}).get('level')
    return STUFEN.get(level, level if isinstance(level, int) else 0)


def register_lesen(v, reg):
    """IDs eines Registers – aus dem Zwischenspeicher von gen_data.py, sonst einzeln geladen."""
    path = os.path.join(os.path.dirname(CACHE), f'{v}-registries', f'mcmeta-{v}-registries', *reg.split('/'), 'data.json')
    if not os.path.exists(path):
        path = fetch(f'https://raw.githubusercontent.com/misode/mcmeta/{v}-registries/{reg}/data.json', f'{v}-{reg.replace("/", "_")}.json')
    with open(path, encoding='utf-8') as f:
        return set(json.load(f))


def register(versionen):
    out = {}
    for reg in REGISTER:
        je = [register_lesen(v, reg) for v in versionen]
        gruppen = {}
        for id_ in sorted(set().union(*je)):
            da = [i for i, ids in enumerate(je) if id_ in ids]
            assert da == list(range(da[0], da[-1] + 1)), f'{reg}: {id_} fehlt zwischendurch'
            gruppen.setdefault(f'{da[0]}-{da[-1]}', []).append(id_)
        out[reg] = {k: ' '.join(ids) for k, ids in gruppen.items()}
    return out


def main():
    os.makedirs(CACHE, exist_ok=True)
    versionen = versionen_lesen()
    versionen = versionen[versionen.index(AB):]

    def laden(v):
        path = fetch(f'https://raw.githubusercontent.com/misode/mcmeta/{v}-summary/commands/data.min.json', f'{v}.json')
        with open(path, encoding='utf-8') as f:
            return json.load(f)

    with ThreadPoolExecutor(6) as pool:
        baeume = dict(zip(versionen, pool.map(laden, versionen)))

    index, knoten, rechte = {}, [], {}

    def dazu(n):
        kinder = {k: dazu(c) for k, c in sorted((n.get('children') or {}).items())}
        eintrag = [n.get('parser', 0), n.get('properties') or 0, 1 if n.get('executable') else 0, ' '.join(n.get('redirect') or []) or 0, kinder]
        # „execute run“ und „return run“ leiten auf die Wurzel weiter – im Bericht steht dort einfach nichts
        if not kinder and not eintrag[2] and not eintrag[3]:
            eintrag[3] = '/'
        key = json.dumps(eintrag, separators=(',', ':'), sort_keys=True)
        if key not in index:
            index[key] = len(knoten)
            knoten.append(eintrag)
        return index[key]

    wurzeln = {}
    for v, baum in baeume.items():
        wurzeln[v] = dazu(baum)
        for name, n in baum['children'].items():
            if stufe(n) >= 3:
                rechte[name] = stufe(n)

    text = json.dumps({'v': wurzeln, 'p': rechte, 'r': register(versionen), 'n': knoten}, separators=(',', ':'), ensure_ascii=False)
    with open(os.path.join(OUT, 'befehle.js'), 'w', encoding='utf-8') as f:
        f.write(f'// Befehlsbaum {versionen[0]} – {versionen[-1]} (je Version, gleiche Teile nur einmal)\n'
                '// Automatisch erzeugt von tools/daten/gen_befehle.py – nicht von Hand bearbeiten.\n'
                f'window.MC_BEFEHLE = {text};\n')
    print(f'befehle.js: {len(knoten)} Knoten, {len(text) // 1024} KB, Rechte ab Stufe 3: {", ".join(sorted(rechte))}')


if __name__ == '__main__':
    main()
