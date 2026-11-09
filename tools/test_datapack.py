#!/usr/bin/env python3
"""Erzeugte Datapacks auf echten Minecraft-Servern prüfen.

    python3 tools/test_datapack.py pvp_event.zip pvp_event.datapack.json --version 26.3 [--version 1.21.5 …]

Ablauf je Version:
  1. Server (offizielle server.jar von Mojang) in einem Cache-Ordner einrichten: flache Welt, RCON an
  2. Datapack nach world/datapacks/ kopieren, Server starten
  3. Prüfen: Datapack aktiv, keine Ladefehler im Log, alle Loot-Tables würfelbar
  4. Mit Projektdatei: Loot-Stellen als Blöcke setzen, Runde starten, Loot auslesen, Wellen auslösen,
     Mobs zählen, Runde stoppen und prüfen, dass nichts übrig bleibt (sobald das Datapack diese Teile hat)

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
            'spawn-monsters': 'false', 'sync-chunk-writes': 'false', 'broadcast-rcon-to-ops': 'false'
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
            rep.check(0 < len(aktionen) <= 20, f'panel.json: {len(aktionen)} Knöpfe (höchstens 20)')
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
    time.sleep(1)
    for g in gebiete:
        if g['art'] == 'punkte':
            n = count(srv, f'@e[type=marker,tag={ns}_sp_{g["id"]}]')
            rep.check(n == len(g['punkte']), f'Gebiet {g["id"]}: {len(g["punkte"])} Spawnpunkt-Marker', f'{n} gefunden')
    done = set()

    def run_area(g):
        gid = g['id']
        a = g['ausloeser']
        if a['art'] == 'knopf':
            srv.cmd(f'function {ns}:gebiete/{gid}/ausloesen')
        cap = int(float(g['grenzen'].get('max') or 8))
        for k, w in enumerate(g['wellen'], 1):
            want = min(wave_total(w), cap)
            sel = f'@e[tag=welle_{gid}_{k},tag={ns}_mob]'
            timeout = 12 + float(w.get('verzoegerung') or 0) + float(w.get('abstand') or 0) * want
            if a['art'] == 'zeit' and k == 1:
                timeout += float(a.get('zeit') or 0)
            n = wait_for(lambda: count(srv, sel) >= want and count(srv, sel), timeout)
            rep.check(n == want, f'Gebiet {gid}, Welle {k}: {want} Mobs erschienen', f'{n} gefunden')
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

    # Reihenfolge: erst Knopf/Zeit/Takt-Gebiete, dann die, die per Ereignis folgen
    pending = list(gebiete)
    for _ in range(len(pending) + 1):
        for g in list(pending):
            a = g['ausloeser']
            if a['art'] in ('knopf', 'zeit') or (a['art'] == 'ereignis' and a['ereignis']['gebiet'] in done):
                run_area(g)
                pending.remove(g)
    # Zum Schluss lebende Mobs erzeugen: stop muss sie ohne Beute entfernen
    for g in gebiete:
        if g['ausloeser']['art'] == 'knopf':
            srv.cmd(f'function {ns}:gebiete/{g["id"]}/ausloesen')
    time.sleep(3)
    srv.cmd('kill @e[type=item]')
    alive = count(srv, f'@e[tag={ns}_mob]')
    srv.cmd(f'function {ns}:stop')
    time.sleep(1)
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
    """Spiel-Einstellungen und Bausteine im Ablauf bei t = 0 und nach dem Countdown prüfen, danach stop: alles wie vorher?"""
    if not project or not (project.get('bausteine') or project.get('spiel')):
        return
    ns = project['datapack']['namespace']
    spiel = project.get('spiel') or {}
    blocks = {b['id']: b for b in project['bausteine']}
    at0 = [blocks.get(a['baustein']) for a in project.get('ablauf', []) if a['aktion'] == 'baustein' and a['wann'] == 'zeit' and int(float(a['bei'] or 0)) == 0]
    at0 = [b for b in at0 if b]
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
        after = [blocks.get(a['baustein']) for a in project['ablauf'] if a['wann'] == 'ereignis' and a['ereignis'] == key and a['aktion'] == 'baustein']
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


# Weitere Prüfungen tragen sich hier ein: fn(srv, rep, files, project)
SCENARIOS = [scenario_mobs, scenario_loot, scenario_bausteine, scenario_runde]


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
