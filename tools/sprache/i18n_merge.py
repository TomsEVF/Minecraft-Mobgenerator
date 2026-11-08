#!/usr/bin/env python3
"""Übersetzungen (JSON: deutsch → englisch) in js/sprache/en-datapack.js einfügen bzw. ersetzen.
Aufruf: python3 tools/sprache/i18n_merge.py neue.json [--leer-erlaubt]
Leere Texte werden übersprungen (Ausgabe von i18n_missing.mjs), außer mit --leer-erlaubt."""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TARGET = os.path.join(HERE, '..', '..', 'js', 'sprache', 'en-datapack.js')
HEAD = ("'use strict';\n// Englische Übersetzungen für Datapack, Bausteine und Zusammenbau (Format wie js/sprache/en.js)\n"
        "// Pflege: node tools/sprache/i18n_missing.mjs listet fehlende Texte, python3 tools/sprache/i18n_merge.py fügt sie ein.\n")

src = open(TARGET, encoding='utf-8').read()
m = re.search(r'Object\.assign\(window\.I18N_EN, (\{.*\})\);', src, re.S)
cur = json.loads(m.group(1)) if m else {}
allow_empty = '--leer-erlaubt' in sys.argv
with open(sys.argv[1], encoding='utf-8') as f:
    new = json.load(f)
empty = [] if allow_empty else [k for k, v in new.items() if v == '' and k not in cur]
cur.update({k: v for k, v in new.items() if allow_empty or v != '' or k in cur})
body = json.dumps(cur, ensure_ascii=False, indent=1)
open(TARGET, 'w', encoding='utf-8').write(HEAD + 'Object.assign(window.I18N_EN, ' + body + ');\n')
print(f'{len(new)} übernommen, jetzt {len(cur)} Einträge' + (f' – {len(empty)} ohne Text übersprungen' if empty else ''))
