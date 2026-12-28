'use strict';

/* =====================================================================
 * Test-Hilfen (abschaltbar, Datapack-Einstellungen)
 *
 * Für den Probelauf auf dem Server; ohne den Haken entsteht nichts davon:
 *   test/an            Protokoll einschalten (Tag <ns>_debug) und die Regel-Liste zeigen – im Chat für den, der es
 *                      aufruft, aus Konsole oder Panel für alle
 *   test/aus           Protokoll ausschalten
 *   test/regeln        Liste aller Regeln im Chat: wie oft ausgelöst, Klick löst sie aus
 *   test/regel/<id>    Regel jetzt auslösen, ohne „Wenn“, „Nur wenn“ und „Wie oft“ (zählt wie normal ausgelöst)
 *   test/zeit          Rundenzeit in Minuten und Sekunden (#tm, #ts)
 *
 * Protokoll: Chatzeilen nur für Spieler mit dem Tag <ns>_debug – Regel ausgelöst, Regel an „Nur wenn“ gescheitert
 * (mit der Bedingung) und jedes Ereignis (Welle besiegt, Countdown fertig …), je mit Rundenzeit. Die Zeilen in den
 * Regeln schreibt datapack/regeln.js mit testZeile().
 * ===================================================================== */
const testAn = () => !!state.datapack.testhilfen;
const testTag = () => `${dpNamespace()}_debug`;
const testSpieler = () => `@a[tag=${testTag()}]`;

// Chatzeile fürs Protokoll: [Test] 2 min 5 s · Text (vorher muss test/zeit gelaufen sein)
function testZeile(text, farbe = 'gray') {
    const zahl = x => `{score:{name:"#${x}",objective:${JSON.stringify(dpObj())}},color:"dark_gray"}`;
    return `tellraw ${testSpieler()} [${textComp('[Test] ', 'aqua')},${zahl('tm')},${textComp(' min ', 'dark_gray')},${zahl('ts')},${textComp(' s · ', 'dark_gray')},${textComp(text, farbe)}]`;
}
// Rundenzeit ausrechnen – nur, wenn jemand zuhört
const testZeitCmd = () => `execute if entity ${testSpieler()} run function ${fnId('test/zeit')}`;

// Text einer Bedingung „Nur wenn“ (in der Sprache der Ansagen)
function nurText(c) {
    const s = v => (isNum(v) ? fmtUhr(v) : '');
    const regel = () => regelById(c.regel) ? regelName(regelById(c.regel)) : '?';
    switch (c.art) {
        case 'spieler': return L(`mindestens ${c.min} Spieler im Ort`, `at least ${c.min} players in the place`);
        case 'zeit': return L(`Rundenzeit ${s(c.von) || '0:00'} … ${s(c.bis) || 'Ende'}`, `round time ${s(c.von) || '0:00'} … ${s(c.bis) || 'end'}`);
        case 'regel': return L(`Regel „${regel()}“ schon ausgelöst`, `rule “${regel()}” already triggered`);
        case 'nicht_regel': return L(`Regel „${regel()}“ noch nicht ausgelöst`, `rule “${regel()}” not triggered yet`);
        case 'zufall': return L(`Zufall ${c.prozent} %`, `chance ${c.prozent} %`);
        case 'team': return L(`Spieler aus Team ${c.team} im Ort`, `player of team ${c.team} in the place`);
    }
    return c.art;
}

// Muss nach allen anderen Teilen laufen (hängt sich an deren Ereignisse)
DATAPACK_PARTS.push(rt => {
    if (!datapackSupported() || !testAn()) return;
    const T = testTag(), D = testSpieler();
    const add = (path, what, lines) => rt.add(fnPath(`test/${path}`), fnHeader(tr`Test-Hilfe: ${what}`) + fnBody(lines));
    const regeln = (state.regeln || []).filter(r => rt.files.has(fnPath(`regeln/${r.id}/ausloesen`)));

    add('zeit', tr('Rundenzeit in Minuten und Sekunden'), [
        `scoreboard players operation ${sc('ts')} = ${sc('zeit')}`,
        `scoreboard players set ${sc('tk')} 20`,
        `scoreboard players operation ${sc('ts')} /= ${sc('tk')}`,
        `scoreboard players operation ${sc('tm')} = ${sc('ts')}`,
        `scoreboard players set ${sc('tk')} 60`,
        `scoreboard players operation ${sc('tm')} /= ${sc('tk')}`,
        `scoreboard players operation ${sc('ts')} %= ${sc('tk')}`
    ]);
    // @s gibt es aus Konsole und Panel nicht – dann gilt es für alle
    add('an', tr('Protokoll einschalten, Regeln zeigen'), [
        `tag @s[type=player] add ${T}`,
        `execute unless entity @s run tag @a add ${T}`,
        `tellraw ${D} [${textComp('[Test] ', 'aqua')},${textComp(L('Protokoll an. Aus mit ', 'Log on. Turn it off with '), 'gray')},${textComp(`/function ${fnId('test/aus')}`, 'white')}]`,
        `function ${fnId('test/regeln')}`
    ]);
    add('aus', tr('Protokoll ausschalten'), [
        `tellraw ${D} [${textComp('[Test] ', 'aqua')},${textComp(L('Protokoll aus.', 'Log off.'), 'gray')}]`,
        `tag @s[type=player] remove ${T}`,
        `execute unless entity @s run tag @a remove ${T}`
    ]);
    const zeile = r => {
        const cmd = `/function ${fnId(`test/regel/${r.id}`)}`;
        const hover = `${regelSummary(r)} – ${L('Klick: jetzt auslösen', 'click: trigger now')}`;
        const klick = `,click_event:{action:"run_command",command:${JSON.stringify(cmd)}},hover_event:{action:"show_text",value:${textComp(hover, 'gray')}}`;
        return `tellraw ${D} [${textComp('▶ ', 'green', klick)},${textComp(regelName(r), 'white', klick)},${textComp('  ×', 'dark_gray')},{score:{name:"#r.${r.id}.n",objective:${JSON.stringify(dpObj())}},color:"dark_gray"}]`;
    };
    add('regeln', tr('alle Regeln im Chat, Klick löst aus'), [
        `tellraw ${D} [${textComp('[Test] ', 'aqua')},${textComp(regeln.length ? L('Regeln (Klick löst aus, × = wie oft ausgelöst):', 'Rules (click triggers, × = times triggered):') : L('Es gibt keine Regeln.', 'There are no rules.'), 'gray')}]`,
        regeln.map(zeile)
    ]);

    // Ereignisse ins Protokoll (Regeln melden sich selbst)
    for (const [key, lines] of rt.events) {
        if (key.startsWith('regel_')) continue;
        lines.unshift(testZeitCmd(), testZeile(L(`Ereignis: ${testEreignisText(key)}`, `Event: ${key}`), 'yellow'));
    }
});
const testEreignisText = key => regelEvents().find(e => e[0] === key)?.[1] || key;
