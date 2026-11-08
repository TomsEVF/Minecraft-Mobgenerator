#!/usr/bin/env python3
"""Unbenutzte Übersetzungen aus js/sprache/en.js und en-datapack.js entfernen.
Aufruf: node tools/sprache/i18n_missing.mjs --unbenutzt > alt.json && python3 tools/sprache/i18n_prune.py alt.json"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = [os.path.join(HERE, '..', '..', 'js', 'sprache', f) for f in ('en.js', 'en-datapack.js')]
# Objekt-Literal der Datei (window.I18N_EN = {…}; bzw. Object.assign(window.I18N_EN, {…});)
OBJ = re.compile(r'(window\.I18N_EN = |Object\.assign\(window\.I18N_EN, )(\{.*\})(\)?;\s*)$', re.S)

weg = set(json.load(open(sys.argv[1], encoding='utf-8')))
total = 0
for path in FILES:
    src = open(path, encoding='utf-8').read()
    m = OBJ.search(src)
    cur = json.loads(m.group(2))
    keep = {k: v for k, v in cur.items() if k not in weg}
    n = len(cur) - len(keep)
    if n:
        body = json.dumps(keep, ensure_ascii=False, indent=1)
        open(path, 'w', encoding='utf-8').write(src[:m.start(2)] + body + src[m.end(2):])
    print(f'{os.path.basename(path)}: {n} entfernt')
    total += n
print(f'{total} von {len(weg)} entfernt')
