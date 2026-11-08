'use strict';

/* =====================================================================
 * Ablauf der Runde (Zeitleiste) – Datenmodell und Datapack-Funktionen
 *
 * Jeder Eintrag hat einen Zeitpunkt (Sekunden nach Rundenstart) oder ein Ereignis
 * („Welle 3 von Burg besiegt“, „Countdown fertig“, „Runde gewonnen“) und eine Aktion:
 * einen Baustein, Loot befüllen/leeren, ein Gebiet auslösen oder die Runde beenden.
 *
 *   ablauf/t_0600     alles, was 600 s nach Start passiert (t = 0 läuft direkt in intern/los)
 *   ablauf/e_<key>    alles, was bei einem Ereignis passiert
 * Die Oberfläche steht in zusammenbau/ablauf.js.
 * ===================================================================== */

const ABLAUF_AKTIONEN = [
    ['loot_fuellen', tr('Loot befüllen'), 'chest'],
    ['loot_leeren', tr('Loot leeren'), 'hopper'],
    ['gebiet', tr('Gebiet auslösen'), 'zombie_head'],
    ['stop', tr('Runde beenden'), 'red_bed']
];

function newAblaufEntry(aktion, extra = {}) {
    return { id: uid(), wann: 'zeit', bei: 0, ereignis: '', aktion, baustein: '', phase: '', gebiet: '', ...extra };
}

// Ereignisse, auf die der Ablauf reagieren kann: [key, Text]
function ablaufEvents() {
    const out = [];
    for (const g of state.welt.gebiete || []) g.wellen.forEach((w, i) => out.push([`${g.id}_w${i + 1}`, tr`${g.name || g.id}: Welle ${i + 1} besiegt`]));
    for (const b of state.bausteine || []) if (b.typ === 'countdown') out.push([`countdown_${b.id}`, tr`Countdown „${b.name}“ fertig`]);
    if ((state.bausteine || []).some(b => b.typ === 'sieg')) out.push(['sieg', tr('Runde gewonnen')]);
    return out;
}

// Phasen der Weltgrenze für die Auswahl im Ablauf
function borderPhases(b) {
    return [['', tr('Startgröße setzen')], ['alle', tr('Startgröße + alle Phasen nacheinander')],
        ...b.phasen.map((p, i) => [String(i + 1), tr`Phase ${i + 1}: auf ${p.groesse} in ${p.dauer} s`])];
}

function ablaufLabel(a) {
    if (a.aktion === 'baustein') {
        const b = blockById(a.baustein);
        if (!b) return tr`(Baustein fehlt: ${a.baustein})`;
        if (b.typ === 'weltgrenze') return `${b.name} – ${(borderPhases(b).find(p => p[0] === String(a.phase || '')) || ['', '?'])[1]}`;
        return b.name;
    }
    if (a.aktion === 'gebiet') return tr`Gebiet „${gebietById(a.gebiet)?.name || a.gebiet || '?'}“ auslösen`;
    return ABLAUF_AKTIONEN.find(x => x[0] === a.aktion)?.[1] || a.aktion;
}

// Befehl für einen Eintrag (oder null, wenn er nicht geht – dann steht der Grund in problems)
function ablaufCmd(a, problems) {
    const where = a.wann === 'ereignis' ? tr`bei „${(ablaufEvents().find(e => e[0] === a.ereignis) || ['', a.ereignis])[1]}“` : tr`bei ${a.bei} s`;
    const err = m => { problems.push(['err', tr`Ablauf ${where}: ${m}`]); return null; };
    if (a.wann === 'ereignis' && !ablaufEvents().some(e => e[0] === a.ereignis)) return err(tr`Das Ereignis „${a.ereignis || '?'}“ gibt es nicht (mehr).`);
    if (a.aktion === 'baustein') {
        const b = blockById(a.baustein);
        if (!b) return err(tr`Der Baustein „${a.baustein}“ fehlt.`);
        if (b.typ === 'weltgrenze') {
            if (a.phase === 'alle') return `function ${fnId(`bausteine/${b.id}/alle`)}`;
            if (a.phase) {
                if (!b.phasen[N(a.phase) - 1]) return err(tr`${b.name} hat keine Phase ${a.phase}.`);
                return `function ${fnId(`bausteine/${b.id}/phase_${N(a.phase)}`)}`;
            }
        }
        return `function ${fnId(`bausteine/${b.id}`)}`;
    }
    if (a.aktion === 'gebiet') {
        if (!gebietById(a.gebiet)) return err(tr('Kein Gebiet gewählt.'));
        return `function ${fnId(`gebiete/${a.gebiet}/ausloesen`)}`;
    }
    if (a.aktion === 'loot_fuellen' || a.aktion === 'loot_leeren') {
        if (!(state.welt.kategorien || []).length) return err(tr('Es gibt noch keine Loot-Kategorien (Abschnitt „Loot-Stellen“).'));
        return `function ${fnId(a.aktion === 'loot_fuellen' ? 'loot/befuellen' : 'loot/leeren')}`;
    }
    if (a.aktion === 'stop') return `function ${fnId('intern/rundenende')}`;
    return err(tr('Unbekannte Aktion.'));
}

const padTime = s => String(Math.round(s)).padStart(4, '0');

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const zeiten = new Map(), ereignisse = new Map();
    for (const a of state.ablauf || []) {
        const cmd = ablaufCmd(a, rt.problems);
        if (!cmd) continue;
        if (a.wann === 'ereignis') {
            if (!ereignisse.has(a.ereignis)) ereignisse.set(a.ereignis, []);
            ereignisse.get(a.ereignis).push(cmd);
        } else {
            const t = Math.max(0, Math.round(num(a.bei, 0)));
            if (!zeiten.has(t)) zeiten.set(t, []);
            zeiten.get(t).push(cmd);
        }
    }
    for (const [t, cmds] of [...zeiten].sort((x, y) => x[0] - y[0])) {
        if (t === 0) { rt.hook.ablauf0.push(...cmds); continue; }
        rt.add(fnPath(`ablauf/t_${padTime(t)}`), fnHeader(tr`Ablauf: ${t} Sekunden nach Rundenstart`) + fnBody(cmds));
        rt.hook.takt.push(`execute if score ${sc('zeit')} matches ${t * 20} run function ${fnId(`ablauf/t_${padTime(t)}`)}`);
    }
    for (const [key, cmds] of ereignisse) {
        rt.add(fnPath(`ablauf/e_${key}`), fnHeader(tr`Ablauf: bei Ereignis ${key}`) + fnBody(cmds));
        dpEvent(rt, key, [`function ${fnId(`ablauf/e_${key}`)}`]);
    }
    // Hinweise
    if (!(state.ablauf || []).length) rt.problems.push(['warn', tr('Der Ablauf ist leer – beim Start passiert außer den Spawn-Gebieten nichts.')]);
    const regelnAus = (state.ablauf || []).some(a => a.aktion === 'baustein' && blockById(a.baustein)?.typ === 'regeln' && blockById(a.baustein).werte.mobSpawn === 'aus');
    if ((state.welt.gebiete || []).length && !regelnAus) {
        rt.problems.push(['warn', tr('Es gibt Spawn-Gebiete, aber natürliches Mob-Spawnen ist in der Runde nicht ausgeschaltet. Nimm einen Baustein „Spielregeln“ mit „Natürliches Mob-Spawnen: aus“ in den Ablauf.')]);
    }
});
