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
    srv.cmd('kill @e[type=!player]')


# Weitere Prüfungen (Loot-Stellen, Wellen, Ablauf …) tragen sich hier ein: fn(srv, rep, files, project)
SCENARIOS = [scenario_mobs]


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
