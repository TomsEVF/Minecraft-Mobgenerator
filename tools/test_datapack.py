#!/usr/bin/env python3
"""Erzeugte Datapacks auf echten Minecraft-Servern prüfen.

    python3 tools/test_datapack.py pvp_event.zip pvp_event.datapack.json --version 26.3 [--version 1.21.5 …]

Ablauf je Version:
  1. Server (offizielle server.jar von Mojang) in einem Cache-Ordner einrichten: flache Welt, RCON an
  2. Datapack nach world/datapacks/ kopieren, Server starten
  3. Prüfen: Datapack aktiv, keine Ladefehler im Log, alle Loot-Tables würfelbar
  4. Mit Projektdatei: Loot-Stellen als Blöcke setzen, Runde starten, Loot auslesen, Regeln auslösen (Start, Zeit,
     Knopf, Schalter, Mobs am Ort), Wellen starten, Mobs zählen, Runde stoppen und prüfen, dass nichts übrig bleibt

Braucht nur Python 3, curl und Java (21 für 1.21.x, 25 für 26.x – Pfade per --java21 / --java25 oder
Umgebungsvariablen JAVA21 / JAVA25). Server-JARs werden im System-Temp-Ordner zwischengespeichert.
"""
import argparse, json, os, re, shutil, socket, struct, subprocess, sys, tempfile, time, zipfile

CACHE = os.path.join(tempfile.gettempdir(), 'mc-tools-cache', 'servers')
MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'


# ---------------------------------------------------------------- Downloads
def curl_json(url):
    return json.loads(subprocess.run(['curl', '-sfL', '--retry', '3', url], capture_output=True, check=True).stdout)


def server_jar(version):
    """Lädt die server.jar einer Version (einmalig) und gibt (Pfad, Java-Version) zurück."""
    d = os.path.join(CACHE, version)
    os.makedirs(d, exist_ok=True)
    jar, meta = os.path.join(d, 'server.jar'), os.path.join(d, 'meta.json')
    if not os.path.exists(meta):
        ids = {v['id']: v['url'] for v in curl_json(MANIFEST)['versions']}
        if version not in ids:
            sys.exit(f'Version {version} gibt es bei Mojang nicht.')
        info = curl_json(ids[version])
        with open(meta, 'w') as f:
            json.dump({'java': info.get('javaVersion', {}).get('majorVersion', 21), 'url': info['downloads']['server']['url']}, f)
    with open(meta) as f:
        m = json.load(f)
    if not os.path.exists(jar):
        print('  lade server.jar', version)
        subprocess.run(['curl', '-sfL', '--retry', '3', '-o', jar + '.part', m['url']], check=True)
        os.replace(jar + '.part', jar)
    return jar, m['java']


# ---------------------------------------------------------------- RCON
class Rcon:
    def __init__(self, port, password):
        self.s = socket.create_connection(('127.0.0.1', port), timeout=30)
        self.id = 0
        self._send(3, password)
        if self._recv()[0] == -1:
            raise RuntimeError('RCON-Anmeldung fehlgeschlagen')

    def _send(self, kind, body):
        self.id += 1
        data = struct.pack('<ii', self.id, kind) + body.encode('utf-8') + b'\0\0'
        self.s.sendall(struct.pack('<i', len(data)) + data)

    def _recv(self):
        n = struct.unpack('<i', self._exact(4))[0]
        data = self._exact(n)
        rid, _ = struct.unpack('<ii', data[:8])
        return rid, data[8:-2].decode('utf-8', 'replace')

    def _exact(self, n):
        buf = b''
        while len(buf) < n:
            chunk = self.s.recv(n - len(buf))
            if not chunk:
                raise RuntimeError('RCON getrennt')
            buf += chunk
        return buf

    def cmd(self, c):
        self._send(2, c)
        return self._recv()[1]

    def close(self):
        self.s.close()


# ---------------------------------------------------------------- Server
class Server:
    def __init__(self, version, java, zip_path, port):
        self.version, self.port, self.rcon_port = version, port, port + 1
        self.dir = os.path.join(CACHE, version, 'run')
        shutil.rmtree(self.dir, ignore_errors=True)
        os.makedirs(os.path.join(self.dir, 'world', 'datapacks'))
        jar, need = server_jar(version)
        self.java = java.get(need) or java.get(21)
        if not self.java:
            sys.exit(f'Für {version} wird Java {need} gebraucht (--java{need}).')
        shutil.copy(zip_path, os.path.join(self.dir, 'world', 'datapacks', os.path.basename(zip_path)))
        with open(os.path.join(self.dir, 'eula.txt'), 'w') as f:
            f.write('eula=true\n')
        props = {
            'level-type': 'minecraft\\:flat', 'online-mode': 'false', 'spawn-protection': '0', 'enable-rcon': 'true',
            'rcon.port': str(self.rcon_port), 'rcon.password': 'test', 'server-port': str(self.port),
            'max-players': '4', 'view-distance': '4', 'simulation-distance': '4', 'generate-structures': 'false',
            'spawn-monsters': 'false', 'sync-chunk-writes': 'false', 'broadcast-rcon-to-ops': 'false',
            # ohne Spieler würde der Server ab 1.21.2 nach 60 s anhalten (keine Ticks, keine Schedules)
            'pause-when-empty-seconds': '0'
        }
        with open(os.path.join(self.dir, 'server.properties'), 'w') as f:
            f.write(''.join(f'{k}={v}\n' for k, v in props.items()))
        self.jar = jar

    def start(self):
        self.log = open(os.path.join(self.dir, 'out.log'), 'w')
        self.p = subprocess.Popen([self.java, '-Xmx2G', '-jar', self.jar, 'nogui'], cwd=self.dir,
                                  stdin=subprocess.PIPE, stdout=self.log, stderr=subprocess.STDOUT)
        t0 = time.time()
        while time.time() - t0 < 240:
            if self.p.poll() is not None:
                raise RuntimeError('Server beendet sich beim Start:\n' + self.output()[-3000:])
            if re.search(r'Done \([\d.,]+s\)!', self.output()):
                break
            time.sleep(0.5)
        else:
            raise RuntimeError('Server startet nicht (Zeitüberschreitung)')
        self.rcon = Rcon(self.rcon_port, 'test')

    def output(self):
        with open(os.path.join(self.dir, 'out.log'), encoding='utf-8', errors='replace') as f:
            return f.read()

    def cmd(self, c):
        return self.rcon.cmd(c)

    def stop(self):
        try:
            self.rcon.cmd('stop')
            self.rcon.close()
        except Exception:
            pass
        try:
            self.p.wait(60)
        except subprocess.TimeoutExpired:
            self.p.kill()
        self.log.close()


# ---------------------------------------------------------------- Prüfungen
class Report:
    def __init__(self, version):
        self.version, self.ok, self.fail = version, 0, []

    def check(self, cond, what, detail=''):
        if cond:
            self.ok += 1
        else:
            self.fail.append(f'{what}' + (f' → {detail}' if detail else ''))
            print(f'    ✗ {what}' + (f'\n      {detail}' if detail else ''))
        return cond


def datapack_files(zip_path):
    with zipfile.ZipFile(zip_path) as z:
        return {n: z.read(n).decode('utf-8') for n in z.namelist()}


def test_version(version, zip_path, project, java, port):
    rep = Report(version)
    files = datapack_files(zip_path)
    pack_id = 'file/' + os.path.basename(zip_path)
    srv = Server(version, java, zip_path, port)
    print(f'  {version}: starte Server …')
    srv.start()
    try:
        # --- Datapack geladen?
        out = srv.cmd('datapack list enabled')
        rep.check(pack_id in out, 'Datapack ist aktiv', out)
        log = srv.output()
        errs = [l for l in log.splitlines() if re.search(r'(ERROR|WARN).*(Failed to load|Couldn\'t (load|parse)|Unknown|Parsing error|Failed to parse)', l)]
        rep.check(not errs, 'keine Ladefehler im Server-Log', '\n      '.join(errs[:10]))

        # --- panel.json: Knöpfe fürs Server-Panel (docs/PANEL-SCHNITTSTELLE.md)
        if 'panel.json' in files:
            aktionen = json.loads(files['panel.json']).get('aktionen', [])
            rep.check(0 < len(aktionen) <= 200, f'panel.json: {len(aktionen)} Knöpfe (höchstens 200)')
            for a in aktionen:
                ns, _, path = a.get('funktion', '').partition(':')
                rep.check(a.get('name') and len(a['name']) <= 60 and f'data/{ns}/function/{path}.mcfunction' in files,
                          f'panel.json: Knopf „{a.get("name")}“ ruft eine vorhandene Funktion', a.get('funktion', ''))

        # --- Loot-Tables würfelbar
        srv.cmd('forceload add -16 -16 15 15')
        time.sleep(3)   # ab 26.x wird ein Chunk erst einige Ticks nach forceload geladen
        for name in files:
            m = re.match(r'data/([^/]+)/loot_table/(.+)\.json$', name)
            if not m:
                continue
            lid = f'{m.group(1)}:{m.group(2)}'
            r = srv.cmd(f'loot spawn 0 -50 0 loot {lid}')
            rep.check(not re.search(r'Unknown|Unbekannt|error|Fehler', r, re.I), f'Loot-Table {lid} würfelbar', r)

        srv.cmd('kill @e[type=item]')
        # --- Szenario aus der Projektdatei (je nach Inhalt des Datapacks)
        for scenario in SCENARIOS:
            scenario(srv, rep, files, project)
    finally:
        srv.stop()
    return rep


def count(srv, selector):
    """Anzahl Entities für einen Selektor (über execute store)."""
    r = srv.cmd(f'execute if entity {selector}')
    m = re.search(r'(\d+)', r)
    return int(m.group(1)) if m and ('passed' in r or 'Test' in r) else 0


def scenario_mobs(srv, rep, files, project):
    """Jede Mob-Funktion einmal aufrufen: Mob muss mit Event-Tags erscheinen."""
    for name in sorted(files):
        m = re.match(r'data/([^/]+)/function/mobs/(.+)\.mcfunction$', name)
        if not m:
            continue
        ns, path = m.group(1), m.group(2)
        if path == 'vanilla_neu':      # Hilfsfunktion: markiert einen schon beschworenen Mob
            continue
        mob_id = path.split('/')[0]
        srv.cmd(f'kill @e[tag={ns}]')
        r = srv.cmd(f'execute positioned 0 -60 0 run function {ns}:mobs/{path}')
        rep.check('Unknown' not in r and 'Unbekannt' not in r, f'Funktion {ns}:mobs/{path} ausführbar', r)
        n = count(srv, f'@e[tag=mob_{mob_id},tag={ns}_mob,tag={ns}]')
        rep.check(n == 1, f'mobs/{path}: genau ein Mob mit Event-Tags', f'{n} gefunden')
        if m and project:
            entry = next((e for e in project.get('mobs', []) if e['id'] == mob_id), None)
            if entry and entry.get('event', {}).get('persistent', True):
                r = srv.cmd(f'data get entity @e[tag=mob_{mob_id},limit=1] PersistenceRequired')
                rep.check('1b' in r or 'true' in r, f'mobs/{path}: kein Despawn', r)
    srv.cmd('execute as @e[type=!player] at @s run tp @s ~ -1000 ~')
    srv.cmd('kill @e[type=!player]')


def score(srv, holder, obj):
    r = srv.cmd(f'scoreboard players get {holder} {obj}')
    m = re.search(r'has (-?\d+)', r)
    return int(m.group(1)) if m else None


def wait_for(fn, timeout=15, step=0.5):
    t0 = time.time()
    while time.time() - t0 < timeout:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def wave_total(w):
    return sum(max(0, int(float(x.get('anzahl') or 0))) for x in w.get('mobs', []))


def scenario_runde(srv, rep, files, project):
    """Runde starten, Gebiete auslösen, Wellen besiegen, Belohnung prüfen, Runde stoppen."""
    if not project or not any(n.endswith('/function/start.mcfunction') for n in files):
        return
    ns = project['datapack']['namespace']
    gebiete = project.get('welt', {}).get('gebiete', [])
    srv.cmd('forceload remove all')   # damit am Ende geprüft werden kann, dass stop alles freigibt
    srv.cmd(f'function {ns}:start')
    ok = wait_for(lambda: score(srv, '#laeuft', ns) == 2, 10)
    rep.check(ok, 'Runde läuft 2 s nach dem Start', str(score(srv, '#laeuft', ns)))
    srv.cmd('time set midnight')   # flache Welt ohne Schatten: Zombies und Skelette würden tagsüber verbrennen
    time.sleep(1)
    for g in gebiete:
        if g['art'] == 'punkte':
            n = count(srv, f'@e[type=marker,tag={ns}_sp_{g["id"]}]')
            rep.check(n == len(g['punkte']), f'Gebiet {g["id"]}: {len(g["punkte"])} Spawnpunkt-Marker', f'{n} gefunden')
    done = set()

    def run_area(g):
        gid = g['id']
        a = g['ausloeser']
        # wie „Dann: Wellen starten“ einer Regel (läuft das Gebiet schon, weil eine Regel es gestartet hat, passiert nichts)
        srv.cmd(f'function {ns}:gebiete/{gid}/starten')
        cap = int(float(g['grenzen'].get('max') or 8))
        for k, w in enumerate(g['wellen'], 1):
            want = min(wave_total(w), cap)
            sel = f'@e[tag=welle_{gid}_{k},tag={ns}_mob]'
            timeout = 12 + float(w.get('verzoegerung') or 0) + float(w.get('abstand') or 0) * want

            def da():
                # ohne Spieler würde „Zurücksetzen, wenn alle weg sind“ ein langes Gebiet mittendrin abbrechen
                srv.cmd(f'scoreboard players set #g.{gid}.leer {ns} 0')
                return count(srv, sel) >= want and count(srv, sel)
            n = wait_for(da, timeout)
            rep.check(n == want, f'Gebiet {gid}, Welle {k}: {want} Mobs erschienen',
                      f'{count(srv, sel)} gefunden, Welle {score(srv, f"#g.{gid}.welle", ns)}, Zustand {score(srv, f"#g.{gid}.w{k}", ns)}, '
                      f'gespawnt {score(srv, f"#g.{gid}.w{k}.n", ns)}, alle {score(srv, "#alle", ns)}')
            if n and count(srv, f'@e[tag=welle_{gid}_{k},tag=!gebiet_{gid}]'):
                rep.check(False, f'Gebiet {gid}, Welle {k}: alle Mobs haben den Gebiets-Tag')
            if wave_total(w) > cap:
                # über der Grenze: nach dem Töten kommt der Rest
                srv.cmd(f'kill {sel}')
                time.sleep(1.5)
                rest = wave_total(w) - cap
                n2 = wait_for(lambda: count(srv, sel) >= min(rest, cap) and count(srv, sel), 12 + float(w.get('abstand') or 0) * rest)
                rep.check(n2 == min(rest, cap), f'Gebiet {gid}, Welle {k}: Grenze {cap} gleichzeitig, Rest kommt nach', f'{n2}')
            srv.cmd(f'kill {sel}')
            time.sleep(1.2)
            st = score(srv, f'#g.{gid}.w{k}', ns)
            rep.check(st == 3, f'Gebiet {gid}, Welle {k}: gilt als besiegt', f'Status {st}')
        b = g.get('belohnung', {})
        if b.get('art') == 'truhe_setzen' and a['art'] != 'takt':
            p = b['pos']
            r = srv.cmd(f'execute if block {p["x"]} {p["y"]} {p["z"]} minecraft:chest')
            rep.check('passed' in r, f'Gebiet {gid}: Belohnungstruhe steht', r)
        if b.get('art') == 'items' and a['art'] != 'takt':
            p = b['pos']
            n = count(srv, f'@e[type=item,x={p["x"]},y={p["y"]},z={p["z"]},distance=..3]')
            rep.check(n > 0, f'Gebiet {gid}: Belohnung liegt am Boden', f'{n} Items')
        done.add(gid)

    # Gebiete, die Regeln starten (Takt-Gebiete laufen nur mit Spielern im Bereich), in Projekt-Reihenfolge
    for g in gebiete:
        if g['ausloeser']['art'] != 'takt':
            run_area(g)
    # Zum Schluss lebende Mobs erzeugen: stop muss sie ohne Beute entfernen
    for g in gebiete:   # jedes Gebiet hat eine ausloesen-Funktion, egal welcher Auslöser
        srv.cmd(f'function {ns}:gebiete/{g["id"]}/ausloesen')
    time.sleep(3)
    srv.cmd('kill @e[type=item]')
    alive = count(srv, f'@e[tag={ns}_mob]')
    srv.cmd(f'function {ns}:stop')
    time.sleep(3)   # der Mob-Plan räumt entfernte Chunks 2 s nach stop
    rep.check(alive > 0 or not gebiete, 'vor stop leben noch Event-Mobs (für die Aufräum-Prüfung)', str(alive))
    n = count(srv, f'@e[tag={ns}]')
    rep.check(n == 0, 'nach stop: keine Event-Entities mehr', f'{n} übrig')
    n = count(srv, '@e[type=item]')
    rep.check(n == 0 or not gebiete, 'nach stop: keine Drops liegen herum', f'{n} Items')
    r = srv.cmd('forceload query')
    rep.check('No force loaded' in r or 'Keine' in r, 'nach stop: keine Chunks mehr geladen', r)
    for g in gebiete:
        b = g.get('belohnung', {})
        if b.get('art') == 'truhe_setzen':
            p = b['pos']
            srv.cmd(f'forceload add {p["x"]} {p["z"]}')
            time.sleep(3)
            r = srv.cmd(f'execute if block {p["x"]} {p["y"]} {p["z"]} minecraft:air')
            srv.cmd(f'forceload remove {p["x"]} {p["z"]}')
            rep.check('passed' in r, f'Gebiet {g["id"]}: Belohnungstruhe nach stop entfernt', r)


RULES = {  # Schlüssel im Projekt → (Name bis 1.21.10, Name ab 1.21.11)
    'mobSpawn': ('doMobSpawning', 'spawn_mobs'), 'zeit': ('doDaylightCycle', 'advance_time'), 'wetter': ('doWeatherCycle', 'advance_weather'),
    'inventar': ('keepInventory', 'keep_inventory'), 'regen': ('naturalRegeneration', 'natural_health_regeneration'),
    'sofortRespawn': ('doImmediateRespawn', 'immediate_respawn'), 'griefing': ('mobGriefing', 'mob_griefing'), 'fallschaden': ('fallDamage', 'fall_damage'),
    'phantome': ('doInsomnia', 'spawn_phantoms'), 'tnt': ('tntExplodes', 'tnt_explodes'), 'mobBeute': ('doMobLoot', 'mob_drops'),
}
# Regeln, deren Wert bis 1.21.10 andersherum gemeint war
RULES_UMGEKEHRT = {'raids': ('disableRaids', 'raids')}


def rule_value(srv, name):
    r = srv.cmd(f'gamerule {name}')
    m = re.search(r'(true|false|-?\d+)\s*$', r.strip())
    return m.group(1) if m else r


def border_size(srv):
    m = re.search(r'([\d.]+) block', srv.cmd('worldborder get'))
    return float(m.group(1)) if m else None


def new_names(srv):
    return 'Unknown' not in srv.cmd('gamerule spawn_mobs') and 'Incorrect' not in srv.cmd('gamerule spawn_mobs')


def scenario_bausteine(srv, rep, files, project):
    """Spiel-Einstellungen und Bausteine aus Regeln beim Start und nach dem Countdown prüfen, danach stop: alles wie vorher?"""
    if not project or not (project.get('bausteine') or project.get('spiel')):
        return
    ns = project['datapack']['namespace']
    spiel = project.get('spiel') or {}
    blocks = {b['id']: b for b in project['bausteine']}
    aktive = [r for r in project.get('regeln', []) if r.get('an', True) and not r.get('nur')]

    def bausteine_von(rs):
        return [blocks.get(d.get('baustein')) for r in rs for d in r['dann'] if d['art'] == 'baustein' and blocks.get(d.get('baustein'))]
    at0 = bausteine_von(r for r in aktive if r['wenn']['art'] == 'start' or (r['wenn']['art'] == 'zeit' and float(r['wenn'].get('zeit') or 0) == 0))
    neu = new_names(srv)
    before = {k: rule_value(srv, v[1] if neu else v[0]) for k, v in {**RULES, **RULES_UMGEKEHRT}.items()}
    diff_before = srv.cmd('difficulty')
    srv.cmd('worldborder set 1000')
    srv.cmd('forceload remove all')
    srv.cmd(f'function {ns}:start')
    wait_for(lambda: score(srv, '#laeuft', ns) == 2, 10)
    time.sleep(1)
    regeln = spiel.get('regeln') or {}
    if regeln.get('an'):
        for k, v in regeln.get('werte', {}).items():
            if v not in ('an', 'aus'):
                continue
            if k in RULES:
                got = rule_value(srv, RULES[k][1] if neu else RULES[k][0])
                rep.check(got == ('true' if v == 'an' else 'false'), f'Spielregel {k} = {v}', got)
            if k in RULES_UMGEKEHRT:
                got = rule_value(srv, RULES_UMGEKEHRT[k][1] if neu else RULES_UMGEKEHRT[k][0])
                want = (v == 'an') if neu else (v != 'an')
                rep.check(got == ('true' if want else 'false'), f'Spielregel {k} = {v} (Name je Version)', got)
        if regeln.get('schwierigkeit'):
            r = srv.cmd('difficulty')
            rep.check(regeln['schwierigkeit'] in r.lower(), f'Schwierigkeit {regeln["schwierigkeit"]}', r)
    modus = spiel.get('modus') or {}
    if modus.get('modus') == 'teams':
        for t in modus['teams']:
            r = srv.cmd(f'team list {ns}.{t["id"]}')
            rep.check('Unknown' not in r and 'Unbekannt' not in r, f'Team {t["id"]} angelegt', r)
    if (spiel.get('sieg') or {}).get('an'):
        rep.check(score(srv, '#sieg_aktiv', ns) == 1, 'Siegprüfung ab Rundenstart eingeschaltet')
    if (spiel.get('schutzzeit') or {}).get('an') and 'Unknown' not in srv.cmd('gamerule pvp') and 'Incorrect' not in srv.cmd('gamerule pvp'):
        rep.check(rule_value(srv, 'pvp') == 'false', 'Schutzzeit: PvP aus', rule_value(srv, 'pvp'))
    zl = spiel.get('zeitlimit') or {}
    if zl.get('an') and (spiel.get('anzeige') or {}).get('bossbarZeit'):
        r = srv.cmd(f'bossbar get {ns}:zeit max')
        rep.check(str(int(float(zl['minuten']) * 60)) in r, 'Zeitlimit: Bossbar mit Restzeit', r)
    anz = spiel.get('anzeige') or {}
    if anz.get('seitenleiste'):
        r = srv.cmd('scoreboard objectives list')
        rep.check(ns in r, 'Anzeige: Scoreboard angelegt', r)
    for b in at0:
        if b['typ'] == 'regeln':
            for k, v in b['werte'].items():
                if k in RULES and v in ('an', 'aus'):
                    got = rule_value(srv, RULES[k][1] if neu else RULES[k][0])
                    rep.check(got == ('true' if v == 'an' else 'false'), f'Spielregel {k} = {v}', got)
        if b['typ'] == 'modus' and b['modus'] == 'teams':
            for t in b['teams']:
                r = srv.cmd(f'team list {ns}.{t["id"]}')
                rep.check('Unknown' not in r and 'Unbekannt' not in r, f'Team {t["id"]} angelegt', r)
    # Countdown und was danach kommt
    cds = [b for b in at0 if b['typ'] == 'countdown']
    if cds:
        cd = cds[0]
        key = f'countdown_{cd["id"]}'
        after = bausteine_von(r for r in aktive if r['wenn']['art'] == 'ereignis' and r['wenn'].get('ereignis') == key)
        time.sleep(int(cd['sekunden']) + 2)
        r = score(srv, f'#cd.{cd["id"]}', ns)
        rep.check(r is not None and r <= 0, 'Countdown ist abgelaufen', str(r))
        for b in after:
            if b and b['typ'] == 'weltgrenze':
                size = border_size(srv)
                rep.check(size is not None and size <= float(b['start']) + 0.5, f'Weltgrenze nach Countdown gesetzt/schrumpft (≤ {b["start"]})', str(size))
                if b['phasen']:
                    total = sum(float(p['warten']) + float(p['dauer']) for p in b['phasen'])
                    time.sleep(total + 2)
                    size = border_size(srv)
                    want = float(b['phasen'][-1]['groesse'])
                    rep.check(size is not None and abs(size - want) < 1, f'Weltgrenze nach allen Phasen bei {want}', str(size))
            if b and b['typ'] == 'sieg':
                rep.check(score(srv, '#sieg_aktiv', ns) == 1, 'Siegprüfung eingeschaltet')
    srv.cmd(f'function {ns}:stop')
    time.sleep(1)
    after = {k: rule_value(srv, v[1] if neu else v[0]) for k, v in {**RULES, **RULES_UMGEKEHRT}.items()}
    if (regeln.get('an') and regeln.get('zuruecksetzen')) or any(b['typ'] == 'regeln' and b.get('zuruecksetzen') for b in project['bausteine']):
        rep.check(after == before, 'Spielregeln nach stop wie vorher', f'vorher {before} nachher {after}')
        if regeln.get('schwierigkeit'):
            rep.check(srv.cmd('difficulty') == diff_before, 'Schwierigkeit nach stop wie vorher', srv.cmd('difficulty'))
    if zl.get('an') and anz.get('bossbarZeit'):
        r = srv.cmd('bossbar list')
        rep.check('Restzeit' not in r and 'Time left' not in r, 'Restzeit-Bossbar nach stop entfernt', r)
    if modus.get('modus') == 'teams':
        for t in modus['teams']:
            r = srv.cmd(f'team list {ns}.{t["id"]}')
            rep.check('Unknown' in r or 'Unbekannt' in r, f'Team {t["id"]} nach stop entfernt', r)
    for b in project['bausteine']:
        if b['typ'] == 'weltgrenze' and b.get('nachher') == 'vorher':
            rep.check(abs((border_size(srv) or 0) - 1000) < 1, 'Weltgrenze nach stop wie vorher (1000)', str(border_size(srv)))
        if b['typ'] == 'modus' and b['modus'] == 'teams':
            for t in b['teams']:
                r = srv.cmd(f'team list {ns}.{t["id"]}')
                rep.check('Unknown' in r or 'Unbekannt' in r, f'Team {t["id"]} nach stop entfernt', r)


ARTS = {'behaelter', 'regal', 'buecherregal', 'topf', 'ofen', 'braustand', 'lagerfeuer', 'archaeologie', 'rahmen', 'redstone',
        'lesepult', 'plattenspieler', 'ruestungsstaender', 'fahrzeug'}
VEHICLE_RE = re.compile(r'^(chest_minecart|hopper_minecart|.+_chest_boat|.+_chest_raft)$')
ENTITY_ARTS = {'rahmen', 'ruestungsstaender', 'fahrzeug'}


def spot_art(s):
    """Art der Stelle: Spalte „gruppe“ der CSV, sonst aus dem Block (wie js/datapack/loot.js)."""
    if s.get('gruppe') in ARTS:
        return s['gruppe']
    b = s['block'].replace('minecraft:', '')
    if b.endswith('item_frame'): return 'rahmen'
    if b == 'chiseled_bookshelf': return 'buecherregal'
    if b == 'shelf' or b.endswith('_shelf'): return 'regal'
    if b == 'decorated_pot': return 'topf'
    if b in ('furnace', 'blast_furnace', 'smoker'): return 'ofen'
    if b == 'brewing_stand': return 'braustand'
    if b in ('campfire', 'soul_campfire'): return 'lagerfeuer'
    if b in ('brushable_block', 'suspicious_sand', 'suspicious_gravel'): return 'archaeologie'
    if b in ('dispenser', 'dropper', 'hopper', 'crafter'): return 'redstone'
    if b == 'lectern': return 'lesepult'
    if b == 'jukebox': return 'plattenspieler'
    if b == 'armor_stand': return 'ruestungsstaender'
    if VEHICLE_RE.match(b): return 'fahrzeug'
    return 'behaelter'


def spot_hidden(s, welt):
    """Ausgeblendet (wie spotHidden in js/datapack/loot.js): eigene Angabe der Stelle, sonst Regeln je Art."""
    if s.get('ausgeblendet') in (True, False):
        return s['ausgeblendet']
    r = welt.get('ausblenden') or {}
    art = spot_art(s)
    leer = str(s.get('inhalt', '')) != '' and float(s.get('inhalt') or 0) == 0
    return art in (r.get('arten') or []) or (art in (r.get('leer') or []) and leer)


# Die CSV nennt das Blockobjekt; zum Setzen braucht es einen echten Block
PLACE_AS = {'minecraft:shelf': 'minecraft:oak_shelf', 'minecraft:brushable_block': 'minecraft:suspicious_sand'}


def uuid_ints(u):
    h = u.replace('-', '')
    parts = [int(h[i:i + 8], 16) for i in range(0, 32, 8)]
    return ','.join(str(p - (1 << 32) if p >= (1 << 31) else p) for p in parts)


def spot_has_loot(srv, s, kat):
    p = f'{s["x"]} {s["y"]} {s["z"]}'
    art = spot_art(s)
    if art == 'rahmen':
        r = srv.cmd(f'data get entity {s["uuid"]} Item')
        return 'id:' in r or 'id"' in r or '"id"' in r or 'has the following' in r, r
    if art in ('behaelter', 'redstone') and kat.get('befuellung') != 'sofort':
        r = srv.cmd(f'data get block {p} LootTable')
        return 'has the following' in r, r
    if art == 'archaeologie':
        r = srv.cmd(f'data get block {p} LootTable')
        return 'has the following' in r, r
    if art == 'topf':
        r = srv.cmd(f'data get block {p} item')
        return 'has the following' in r, r
    if art == 'plattenspieler':
        r = srv.cmd(f'data get block {p} RecordItem')
        rec = srv.cmd(f'execute if block {p} minecraft:jukebox[has_record=true]')
        return 'has the following' in r and 'passed' in rec, r + ' | has_record: ' + rec
    if art == 'lesepult':
        r = srv.cmd(f'data get block {p} Book')
        book = srv.cmd(f'execute if block {p} minecraft:lectern[has_book=true]')
        return 'has the following' in r and 'passed' in book, r + ' | has_book: ' + book
    if art == 'ruestungsstaender':
        r = srv.cmd(f'data get entity {s["uuid"]} equipment')
        return 'id:' in r, r
    if art == 'fahrzeug':
        if kat.get('befuellung') != 'sofort':
            r = srv.cmd(f'data get entity {s["uuid"]} LootTable')
            return 'has the following' in r, r
        r = srv.cmd(f'data get entity {s["uuid"]} Items')
        return 'id:' in r, r
    r = srv.cmd(f'data get block {p} Items')
    return 'id:' in r or 'id"' in r, r


def kat_table(project, kat):
    lt = kat.get('lootTable') or {}
    if lt.get('mode') != 'library':
        return None
    return next((t for t in project.get('lootTables', []) if t.get('id') == lt.get('value')), None)


# Pool je Platz: welche container-Plätze die Pools belegen (wie slotContainer in js/loot/loot.js)
SLOT_INDEX = {'shelf': {'links': [0], 'mitte': [1], 'rechts': [2]},
              'brewing': {'flaschen': [0, 1, 2], 'zutat': [3], 'lohenstaub': [4]}}


def check_extras(srv, rep, s, table):
    """Optionen der Loot-Table: Bücherregal mit Büchern auffüllen, Regal/Braustand Pool je Platz."""
    if not table:
        return
    p = f'{s["x"]} {s["y"]} {s["z"]}'
    art = spot_art(s)
    if art == 'buecherregal' and table.get('restBuecher'):
        full = ','.join(f'slot_{i}_occupied=true' for i in range(6))
        r = srv.cmd(f'execute if block {p} minecraft:chiseled_bookshelf[{full}]')
        items = srv.cmd(f'data get block {p} Items')
        rep.check('passed' in r and items.count('Slot:') == 6, f'Bücherregal voll aufgefüllt bei {p}', items[:200])
    if art in ('regal', 'braustand') and table.get('jePlatz') and table.get('type') in SLOT_INDEX:
        allowed = set()
        for pool in table.get('pools', []):
            allowed.update(SLOT_INDEX[table['type']].get(pool.get('platz'), []))
        items = srv.cmd(f'data get block {p} Items')
        used = {int(m) for m in re.findall(r'Slot: (\d+)b', items)}
        rep.check(used <= allowed, f'Pool je Platz: nur Plätze {sorted(allowed)} belegt bei {p}', items[:200])


def scenario_loot(srv, rep, files, project):
    """Loot-Stellen setzen, alle Kategorien befüllen, prüfen, leeren, prüfen."""
    if not project or not project.get('welt', {}).get('kategorien'):
        return
    ns = project['datapack']['namespace']
    kats = {k['id']: k for k in project['welt']['kategorien']}
    welt = project['welt']
    hidden = [s for s in welt['lootStellen'] if s.get('kategorie') in kats and spot_hidden(s, welt)]
    spots = [s for s in welt['lootStellen'] if s.get('kategorie') in kats and s.get('status') != 'weg' and not spot_hidden(s, welt)]
    srv.cmd('forceload remove all')
    # Blöcke setzen (Chunks dafür kurz laden)
    chunks = {(s['x'] // 16, s['z'] // 16) for s in spots}
    for cx, cz in chunks:
        srv.cmd(f'forceload add {cx * 16} {cz * 16}')
    time.sleep(3)
    for s in spots:
        p = f'{s["x"]} {s["y"]} {s["z"]}'
        if spot_art(s) == 'rahmen':
            srv.cmd(f'setblock {s["x"]} {s["y"] - 1} {s["z"]} minecraft:stone')
            srv.cmd(f'summon {s["block"]} {p} {{Facing:1b,UUID:[I;{uuid_ints(s["uuid"])}]}}')
        elif spot_art(s) in ENTITY_ARTS:
            srv.cmd(f'summon {s["block"]} {s["x"] + 0.5} {s["y"]} {s["z"] + 0.5} {{NoGravity:1b,UUID:[I;{uuid_ints(s["uuid"])}]}}')
        else:
            block = PLACE_AS.get(s["block"], s["block"])
            # mit Blickrichtung aus der CSV, falls der Block sie kennt
            r = srv.cmd(f'setblock {p} {block}[facing={s["facing"]}]') if s.get('facing') else 'Unknown'
            if 'Changed' not in r and 'geändert' not in r:
                r = srv.cmd(f'setblock {p} {block}')
            if 'Unknown' in r or 'Unbekannt' in r:
                print(f'    (übersprungen: {s["block"]} gibt es in dieser Version nicht)')
                s['_skip'] = True
    spots = [s for s in spots if not s.get('_skip')]
    # ausgeblendete Stellen mit Kategorie: als Block setzen – sie dürfen nicht befüllt werden
    for s in hidden:
        if spot_art(s) not in ENTITY_ARTS:
            srv.cmd(f'setblock {s["x"]} {s["y"]} {s["z"]} {PLACE_AS.get(s["block"], s["block"])}')
    # alle Chunks wieder freigeben, damit das Datapack sie selbst laden muss
    srv.cmd('forceload remove all')
    time.sleep(2)
    srv.cmd(f'function {ns}:loot/befuellen')
    time.sleep(4)
    r = srv.cmd('forceload query')
    rep.check('No force loaded' in r or 'Keine' in r, 'nach dem Befüllen: Chunks wieder freigegeben', r)
    for helper in ('armor_stand', 'chest_minecart'):
        r = srv.cmd(f'execute if entity @e[type=minecraft:{helper},tag={ns}]')
        rep.check('passed' not in r, f'nach dem Befüllen: kein Helfer ({helper}) übrig', r)
    for cx, cz in chunks:
        srv.cmd(f'forceload add {cx * 16} {cz * 16}')
    time.sleep(3)
    for s in hidden:
        if spot_art(s) not in ENTITY_ARTS:
            ok, r = spot_has_loot(srv, s, kats[s['kategorie']])
            rep.check(not ok, f'ausgeblendet, nicht befüllt: {s["block"]} bei {s["x"]} {s["y"]} {s["z"]}', r[:200])
    for s in spots:
        ok, r = spot_has_loot(srv, s, kats[s['kategorie']])
        if spot_art(s) in ('buecherregal', 'braustand'):
            ok = ok or 'Items: []' in r   # nur Passendes kommt hinein – leer ist erlaubt, wenn die Table nichts davon gewürfelt hat
        rep.check(ok, f'Loot in {s["block"]} bei {s["x"]} {s["y"]} {s["z"]}', r[:200])
        check_extras(srv, rep, s, kat_table(project, kats[s['kategorie']]))
        if spot_art(s) in ('ofen', 'lagerfeuer'):
            print(f'    {s["block"]}: {r[r.find(":") + 1:][:220].strip()}')
    srv.cmd(f'function {ns}:loot/leeren')
    time.sleep(4)
    for s in spots:
        ok, r = spot_has_loot(srv, s, kats[s['kategorie']])
        rep.check(not ok, f'geleert: {s["block"]} bei {s["x"]} {s["y"]} {s["z"]}', r[:200])
    srv.cmd('kill @e[type=item]')
    srv.cmd('forceload remove all')


def scenario_start(srv, rep, files, project):
    """Startpaket ohne Spieler: Phasen 1 → 2 → 3 → 4, PvP aus und wieder an, stop stellt PvP zurück."""
    m = next((re.match(r'data/([^/]+)/function/spiel/start\.mcfunction$', n) for n in files
              if re.match(r'data/[^/]+/function/spiel/start\.mcfunction$', n)), None)
    if not m or not project:
        return
    ns = m.group(1)
    srv.cmd('gamerule pvp true')
    srv.cmd(f'function {ns}:start')
    ok = wait_for(lambda: score(srv, '#start_phase', ns) == 1, 10)
    rep.check(ok, 'Startpaket: Countdown läuft (Phase 1)', str(score(srv, '#start_phase', ns)))
    rep.check('false' in srv.cmd('gamerule pvp'), 'Startpaket: PvP während des Starts aus')
    srv.cmd(f'scoreboard players set #start_t {ns} 190')
    # ohne Spieler: Absprung (2), dann sofort „alle gelandet“ (3)
    ok = wait_for(lambda: (score(srv, '#start_phase', ns) or 0) >= 3, 5)
    rep.check(ok, 'Startpaket: nach dem Countdown abgesprungen und gelandet (Phase 3)', str(score(srv, '#start_phase', ns)))
    srv.cmd(f'scoreboard players set #start_t {ns} 590')
    ok = wait_for(lambda: score(srv, '#start_phase', ns) == 4, 5)
    rep.check(ok, 'Startpaket: PvP-Phase erreicht (Phase 4)', str(score(srv, '#start_phase', ns)))
    rep.check('true' in srv.cmd('gamerule pvp'), 'Startpaket: PvP danach an')
    srv.cmd('gamerule pvp false')
    srv.cmd(f'function {ns}:stop')
    time.sleep(1)
    rep.check(score(srv, '#start_phase', ns) == 0, 'Startpaket: stop setzt die Phase zurück', str(score(srv, '#start_phase', ns)))
    rep.check('true' in srv.cmd('gamerule pvp'), 'Startpaket: stop stellt PvP wie vor dem Start her')


def scenario_regeln(srv, rep, files, project):
    """Regeln ohne Spieler prüfen: Rundenstart und frühe Zeitpunkte, Knopf (einmal / jedes Mal), Reaktion auf eine
    andere Regel, Schalter (Hebel umlegen) mit „Block setzen“, Mobs am Ort. Regeln mit „Nur wenn“ und Orts-Auslöser
    (betreten, verlassen …) brauchen Spieler und werden hier nur aufgerufen, nicht ausgewertet."""
    if not project or not any(n.endswith('/function/start.mcfunction') for n in files):
        return
    ns = project['datapack']['namespace']
    alle = [r for r in project.get('regeln', []) if r.get('an', True)]
    if not alle:
        return
    frei = [r for r in alle if not r.get('nur')]
    n_of = lambda r: score(srv, f'#r.{r["id"]}.n', ns)
    wo = lambda r: r['ort'].get('dimension') or 'minecraft:overworld'

    srv.cmd('forceload remove all')
    srv.cmd(f'function {ns}:start')
    wait_for(lambda: score(srv, '#laeuft', ns) == 2, 10)
    time.sleep(1)
    for r in alle:
        rep.check(n_of(r) is not None, f'Regel {r["id"]}: Zähler angelegt', str(n_of(r)))

    # Rundenstart und Zeitpunkte bis 15 s
    for r in frei:
        w = r['wenn']
        if w['art'] == 'start' or (w['art'] == 'zeit' and float(w.get('zeit') or 0) == 0):
            rep.check(n_of(r) == 1, f'Regel {r["id"]}: beim Rundenstart ausgelöst', str(n_of(r)))
    frueh = [r for r in frei if r['wenn']['art'] == 'zeit' and 0 < float(r['wenn'].get('zeit') or 0) <= 15]
    if frueh:
        t = max(float(r['wenn']['zeit']) for r in frueh)
        wait_for(lambda: (score(srv, '#zeit', ns) or 0) >= t * 20 + 20, t + 10)
        for r in frueh:
            rep.check(n_of(r) == 1, f'Regel {r["id"]}: nach {r["wenn"]["zeit"]} s ausgelöst', str(n_of(r)))

    # Knopf: zweimal drücken
    for r in [r for r in frei if r['wenn']['art'] == 'knopf']:
        srv.cmd(f'function {ns}:regeln/{r["id"]}/ausloesen')
        srv.cmd(f'function {ns}:regeln/{r["id"]}/ausloesen')
        oft = r['wieOft']['art'] == 'immer' and not float(r['wieOft'].get('abkuehlung') or 0)
        want = 2 if oft else 1
        rep.check(n_of(r) == want, f'Regel {r["id"]}: zweimal gedrückt → {want}× ausgelöst ({r["wieOft"]["art"]})', str(n_of(r)))
    time.sleep(1)
    # Reaktion auf eine andere Regel
    for r in frei:
        e = r['wenn'].get('ereignis') or ''
        if r['wenn']['art'] == 'ereignis' and e.startswith('regel_'):
            andere = next((x for x in alle if x['id'] == e[6:]), None)
            if andere and (n_of(andere) or 0) > 0:
                rep.check((n_of(r) or 0) >= 1, f'Regel {r["id"]}: reagiert auf Regel {andere["id"]}', str(n_of(r)))

    # Schalter: Hebel an der Stelle umlegen
    for r in [r for r in frei if r['wenn']['art'] == 'schalter']:
        p = r['wenn']['pos']
        x, y, z = int(p['x']), int(p['y']), int(p['z'])
        srv.cmd(f'forceload add {x} {z}')
        time.sleep(2)
        srv.cmd(f'execute in {wo(r)} run setblock {x} {y - 1} {z} minecraft:stone')
        srv.cmd(f'execute in {wo(r)} run setblock {x} {y} {z} minecraft:lever[face=floor,powered=false]')
        time.sleep(1.5)
        rep.check(n_of(r) == 0, f'Regel {r["id"]}: Hebel aus → nichts', str(n_of(r)))
        srv.cmd(f'execute in {wo(r)} run setblock {x} {y} {z} minecraft:lever[face=floor,powered=true]')
        ok = wait_for(lambda: n_of(r) == 1, 4)
        rep.check(ok, f'Regel {r["id"]}: Hebel an → ausgelöst', str(n_of(r)))
        for d in r['dann']:
            if d['art'] == 'block':
                q = d['pos']
                res = srv.cmd(f'execute in {wo(r)} if block {int(q["x"])} {int(q["y"])} {int(q["z"])} {d["block"]}')
                rep.check('passed' in res, f'Regel {r["id"]}: Block {d["block"]} gesetzt', res)
        srv.cmd(f'forceload remove {x} {z}')

    # Mobs am Ort: Aktionen direkt aufrufen (ohne „Wenn“ und „Nur wenn“)
    srv.cmd('time set midnight')
    for r in [r for r in alle if any(d['art'] == 'mobs' for d in r['dann'])]:
        want = sum(max(1, int(float(d.get('anzahl') or 1))) for d in r['dann'] if d['art'] == 'mobs')
        sel = f'@e[tag=regel_{r["id"]},tag={ns}_mob]'
        srv.cmd(f'kill {sel}')
        time.sleep(0.5)
        srv.cmd(f'function {ns}:regeln/{r["id"]}/dann')
        n = wait_for(lambda: count(srv, sel) >= want and count(srv, sel), 6)
        rep.check(n == want, f'Regel {r["id"]}: {want} Mobs am Ort ({r["ort"]["art"]})', f'{count(srv, sel)} gefunden')
    srv.cmd(f'function {ns}:stop')
    time.sleep(3)
    n = count(srv, f'@e[tag={ns}]')
    rep.check(n == 0, 'Regeln: nach stop keine Event-Entities mehr', f'{n} übrig')


def scenario_testhilfen(srv, rep, files, project):
    """Test-Hilfen: ohne Runde löst test/regel/<id> nichts aus; in der Runde jede Regel einmal von Hand (Zähler + 1,
    trotz „Nur wenn“ und „einmal“); Rundenzeit in Minuten und Sekunden. Das Protokoll selbst sieht nur ein Spieler."""
    if not project or not any(n.endswith('/function/test/an.mcfunction') for n in files):
        return
    ns = project['datapack']['namespace']
    # „Runde beenden“ und eigene Befehle zuletzt, sonst bricht die Runde vorher ab
    alle = [r for r in project.get('regeln', []) if r.get('an', True)]
    ende = lambda r: any(d['art'] == 'stop' for d in r['dann'])
    n_of = lambda r: score(srv, f'#r.{r["id"]}.n', ns) or 0
    srv.cmd(f'function {ns}:stop')
    time.sleep(3)
    for f in ('test/an', 'test/regeln', 'test/aus'):
        res = srv.cmd(f'function {ns}:{f}')
        rep.check('Unknown' not in res and 'rror' not in res, f'Test-Hilfe: {f} läuft', res)
    if alle:
        vorher = n_of(alle[0])
        srv.cmd(f'function {ns}:test/regel/{alle[0]["id"]}')
        rep.check(n_of(alle[0]) == vorher, 'Test-Hilfe: ohne Runde wird nichts ausgelöst', str(n_of(alle[0])))
    srv.cmd(f'function {ns}:start')
    wait_for(lambda: score(srv, '#laeuft', ns) == 2, 10)
    time.sleep(1)
    for r in [r for r in alle if not ende(r)] + [r for r in alle if ende(r)][:1]:
        if ende(r):
            srv.cmd(f'function {ns}:test/regel/{r["id"]}')
            rep.check(wait_for(lambda: (score(srv, '#laeuft', ns) or 0) != 2, 15), f'Test-Hilfe: Regel {r["id"]} beendet die Runde', str(score(srv, '#laeuft', ns)))
            continue
        vorher = n_of(r)
        srv.cmd(f'function {ns}:test/regel/{r["id"]}')
        rep.check(n_of(r) > vorher, f'Test-Hilfe: Regel {r["id"]} von Hand ausgelöst', f'{vorher} → {n_of(r)}')
    srv.cmd(f'scoreboard players set #zeit {ns} 2500')
    srv.cmd(f'function {ns}:test/zeit')
    zeit = (score(srv, '#tm', ns), score(srv, '#ts', ns))
    rep.check(zeit == (2, 5), 'Test-Hilfe: 2500 Ticks = 2 min 5 s', str(zeit))
    srv.cmd(f'function {ns}:stop')
    time.sleep(3)


def scenario_mobplan(srv, rep, files, project):
    """Mob-Plan: die gescannten Mobs mit ihren UUIDs beschwören, dann mobplan/welt (entfernen, ersetzen, „jede Runde neu“
    → Original weg; „bleibt“ → kein Despawn; Wunsch-Mob „einmal“), Rundenstart (Kopien, Ersatz, Wunsch-Mobs jeder Runde,
    „zurück an den Platz“) und stop (Kopien weg, Einmal-Mobs bleiben)."""
    if not project or not any(n.endswith('/function/mobplan/welt.mcfunction') for n in files):
        return
    ns = project['datapack']['namespace']
    mp = project.get('welt', {}).get('mobplan') or {}
    ent = mp.get('entscheid', {})
    wunsch = mp.get('wunsch', [])
    orte = list(ent.values()) + wunsch
    chunks = {(int(float(d['x'])) // 16 * 16, int(float(d['z'])) // 16 * 16) for d in orte}
    srv.cmd(f'function {ns}:stop')
    time.sleep(3)
    srv.cmd('time set midnight')
    for cx, cz in chunks:
        srv.cmd(f'forceload add {cx} {cz}')
    time.sleep(3)
    # die Welt wie beim Scan: jeder Mob mit seiner UUID an seinem Platz
    for uuid, d in ent.items():
        srv.cmd(f'kill {uuid}')
        extra = ',NoAI:1b' if d['art'] == 'bleibt' else ''
        srv.cmd(f'summon {d["typ"]} {d["x"]} {d["y"]} {d["z"]} {{UUID:[I;{uuid_ints(uuid)}]{extra}}}')
        rep.check(count(srv, uuid) == 1, f'Mob-Plan: {d["typ"]} mit UUID {uuid[-4:]} beschworen')

    def einmal_pruefen(wann):
        for uuid, d in ent.items():
            if d['art'] == 'bleibt':
                r = srv.cmd(f'data get entity {uuid} PersistenceRequired')
                rep.check('1b' in r or 'true' in r, f'Mob-Plan {wann}: {d["typ"]} „bleibt“ verschwindet nicht mehr', r)
            else:
                rep.check(count(srv, uuid) == 0, f'Mob-Plan {wann}: Original {d["typ"]} ({d["art"]}) entfernt')
        for w in [w for w in wunsch if w['wann'] == 'einmal']:
            n = count(srv, f'@e[tag={ns}_w_{w["id"]}]')
            rep.check(n == 1, f'Mob-Plan {wann}: Wunsch-Mob {w["id"]} genau einmal da',
                      f'{n} gefunden: ' + srv.cmd(f'execute as @e[tag={ns}_w_{w["id"]}] run data get entity @s Tags'))
            rep.check(count(srv, f'@e[tag={ns}_w_{w["id"]},tag={ns}]') == 0, f'Mob-Plan {wann}: Wunsch-Mob {w["id"]} ohne Runden-Tag')

    srv.cmd(f'function {ns}:mobplan/welt')
    time.sleep(3.5)
    einmal_pruefen('angewendet')
    rep.check(score(srv, '#mobplan.v', ns) not in (None, 0), 'Mob-Plan: Stand (#mobplan.v) gespeichert', str(score(srv, '#mobplan.v', ns)))
    srv.cmd(f'function {ns}:mobplan/welt')
    time.sleep(3.5)
    einmal_pruefen('zweimal angewendet')

    # Runde: Kopien, Ersatz, Wunsch-Mobs jeder Runde, „bleibt“ zurück an den Platz
    zurueck = {u: d for u, d in ent.items() if d['art'] == 'bleibt' and d.get('zurueck')}
    for u, d in zurueck.items():
        srv.cmd(f'tp {u} {float(d["x"]) + 3} {d["y"]} {d["z"]}')
    want = sum(1 for d in ent.values() if d['art'] in ('neu', 'ersetzen')) + sum(1 for w in wunsch if w['wann'] == 'runde')
    plan = f'@e[tag={ns}_plan]'

    def runde_pruefen(wann, genau):
        n = wait_for(lambda: count(srv, plan) >= want and count(srv, plan), 8)
        rep.check(n == want, f'Mob-Plan {wann}: {want} Mobs dieser Runde', f'{count(srv, plan)} gefunden')
        rep.check(count(srv, f'@e[tag={ns}_plan,tag={ns}_mob]') == 0, f'Mob-Plan {wann}: Mobs zählen nicht zur Höchstzahl')
        rep.check(count(srv, f'@e[tag={ns}_plan,tag={ns}_neu]') == 0, f'Mob-Plan {wann}: kein Mob behält {ns}_neu')
        for u, d in zurueck.items():
            r = srv.cmd(f'execute as {u} if entity @s[x={d["x"]},y={d["y"]},z={d["z"]},distance=..0.6]')
            rep.check('passed' in r, f'Mob-Plan {wann}: {d["typ"]} zurück an seinem Platz', srv.cmd(f'data get entity {u} Pos'))
        if not genau:   # die Mobs laufen schon umher: Plätze und Blickrichtung nur direkt nach dem Beschwören prüfen
            return
        for d in ent.values():
            if d['art'] == 'neu':
                tags = ''.join(f',tag={t}' for t in d.get('tags', []) if re.match(r'^[A-Za-z0-9_.+-]+$', t))
                sel = f'@e[type={d["typ"]},tag={ns}_plan{tags},x={d["x"]},y={d["y"]},z={d["z"]},distance=..1.5]'
                rep.check(count(srv, sel) == 1, f'Mob-Plan {wann}: Kopie von {d["typ"]} mit ihren Tags am Platz', sel)
            if d['art'] == 'ersetzen' and d.get('vanilla'):
                sel = f'@e[type=minecraft:{d["vanilla"]},tag={ns}_plan,x={d["x"]},y={d["y"]},z={d["z"]},distance=..1.5]'
                rep.check(count(srv, sel) == 1, f'Mob-Plan {wann}: {d["typ"]} durch {d["vanilla"]} ersetzt', sel)
        for w in [w for w in wunsch if w['wann'] == 'runde' and w.get('vanilla')]:
            sel = f'@e[type=minecraft:{w["vanilla"]},tag={ns}_plan,x={float(w["x"]) + .5},y={w["y"]},z={float(w["z"]) + .5},distance=..1.5]'
            rep.check(count(srv, sel) == 1, f'Mob-Plan {wann}: Wunsch-Mob {w["id"]} da', sel)
            r = srv.cmd(f'data get entity {sel[:-1]},limit=1] Rotation[0]')
            m = re.search(r'(-?\d+(?:\.\d+)?)f?\s*$', r.strip())
            rep.check(m and abs(float(m.group(1)) % 360 - float(w.get('yaw') or 0) % 360) < 1, f'Mob-Plan {wann}: Wunsch-Mob {w["id"]} schaut in die gewählte Richtung', r)

    srv.cmd(f'function {ns}:start')
    wait_for(lambda: score(srv, '#laeuft', ns) == 2, 10)
    time.sleep(2.5)
    runde_pruefen('Rundenstart', False)
    # noch einmal: alte Kopien weg, nicht doppelt
    for u, d in zurueck.items():
        srv.cmd(f'tp {u} {float(d["x"]) + 3} {d["y"]} {d["z"]}')
    srv.cmd(f'function {ns}:mobplan/runde_jetzt')
    runde_pruefen('direkter Aufruf', True)

    srv.cmd(f'function {ns}:stop')
    time.sleep(3.5)
    n = count(srv, plan)
    rep.check(n == 0, 'Mob-Plan: nach stop keine Kopien mehr', f'{n} übrig')
    for w in [w for w in wunsch if w['wann'] == 'einmal']:
        rep.check(count(srv, f'@e[tag={ns}_w_{w["id"]}]') == 1, f'Mob-Plan: Wunsch-Mob {w["id"]} bleibt nach stop')
    for u, d in ent.items():
        if d['art'] == 'bleibt':
            rep.check(count(srv, u) == 1, f'Mob-Plan: {d["typ"]} „bleibt“ nach stop noch da')
    # aufräumen
    for sel in list(ent) + [f'@e[tag={ns}_w_{w["id"]}]' for w in wunsch]:
        srv.cmd(f'execute as {sel} at @s run tp @s ~ -1000 ~')
        srv.cmd(f'kill {sel}')
    for cx, cz in chunks:
        srv.cmd(f'forceload remove {cx} {cz}')


def scenario_raeume(srv, rep, files, project):
    """Räume: Entscheidungsbaum mit Rüstungsständern an Stellen in jedem Raum (und daneben) befragen."""
    m = next((re.match(r'data/([^/]+)/function/raeume/spieler\.mcfunction$', n) for n in files
              if re.match(r'data/[^/]+/function/raeume/spieler\.mcfunction$', n)), None)
    if not m or not project:
        return
    ns = m.group(1)
    raeume = project.get('welt', {}).get('raeume', [])

    # Bereich aller Räume einmal laden (ab 1.21.11 sind Chunks erst einige Ticks nach forceload da)
    alle = [q for r in raeume[:12] for q in r['quader'][:2]]
    if not alle:
        return
    box = [min(q['x1'] for q in alle), min(q['z1'] for q in alle), max(q['x2'] for q in alle), max(q['z2'] for q in alle)]
    srv.cmd('forceload add {} {} {} {}'.format(*box))
    time.sleep(3)

    def frage(x, y, z):
        srv.cmd(f'kill @e[tag={ns}_raumtest]')
        srv.cmd(f'summon minecraft:armor_stand {x} {y} {z} {{Tags:["{ns}_raumtest"],NoGravity:1b,Invisible:1b}}')
        srv.cmd(f'execute as @e[tag={ns}_raumtest] at @s run function {ns}:raeume/spieler')
        r = srv.cmd(f'scoreboard players get @e[tag={ns}_raumtest,limit=1] {ns}.raum')
        mm = re.search(r'has (-?\d+)', r)
        srv.cmd(f'kill @e[tag={ns}_raumtest]')
        return int(mm.group(1)) if mm else 0

    for n, r in enumerate(raeume[:12], 1):
        for q in r['quader'][:2]:
            x, z = (q['x1'] + q['x2']) / 2 + 0.5, (q['z1'] + q['z2']) / 2 + 0.5
            got = frage(x, q['y1'] + 0.2, z)
            rep.check(got == n, f'Raum {r["id"]}: Stelle in Quader {q} gehört zu Raum {n}', str(got))
        q = r['quader'][0]
        got = frage((q['x1'] + q['x2']) / 2 + 0.5, q['y2'] + 3.2, (q['z1'] + q['z2']) / 2 + 0.5)
        rep.check(got != n, f'Raum {r["id"]}: drei Blöcke über dem Quader nicht mehr im Raum', str(got))
    srv.cmd('forceload remove {} {} {} {}'.format(*box))


# Weitere Prüfungen tragen sich hier ein: fn(srv, rep, files, project)
SCENARIOS = [scenario_mobs, scenario_loot, scenario_bausteine, scenario_regeln, scenario_testhilfen, scenario_mobplan, scenario_raeume, scenario_runde, scenario_start]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('zip', help='erzeugtes Datapack (.zip)')
    ap.add_argument('project', nargs='?', help='Projektdatei (.datapack.json), für die Runden-Prüfung')
    ap.add_argument('--version', action='append', help='Minecraft-Version (mehrfach möglich)')
    ap.add_argument('--java21', default=os.environ.get('JAVA21', shutil.which('java')))
    ap.add_argument('--java25', default=os.environ.get('JAVA25'))
    ap.add_argument('--port', type=int, default=25665)
    a = ap.parse_args()
    project = json.load(open(a.project, encoding='utf-8')) if a.project else None
    versions = a.version or ([project['version']] if project else ['26.3'])
    java = {21: a.java21, 25: a.java25}
    total_fail = 0
    for v in versions:
        rep = test_version(v, a.zip, project, java, a.port)
        print(f'  {v}: {rep.ok} ok, {len(rep.fail)} Fehler')
        total_fail += len(rep.fail)
    sys.exit(1 if total_fail else 0)


if __name__ == '__main__':
    main()
