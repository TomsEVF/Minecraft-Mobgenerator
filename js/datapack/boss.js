'use strict';

/* =====================================================================
 * Bosse und Teams für Mobs (Einstellungen in der Mob-Vorlage: event.boss, event.team)
 *
 *  bosse/<id>/takt      Lebensleiste <ns>:boss_<id>: Leben aller lebenden Mobs der Vorlage zusammen, sichtbar für Spieler
 *                       im Umkreis
 *  bosse/<id>/messen    je Mob (@s): Leben zählen, Schwellen prüfen
 *  bosse/<id>/p<n>      je Mob einmal: nur noch n % Leben → Ereignis mob_<id>_p<n> (Regeln reagieren darauf). Der Mob ist
 *                       dabei der „Auslöser“, eigene Befehle laufen als er und an seiner Stelle.
 *
 * Mobs einer Vorlage mit Boss tragen <ns>_boss_<id> (mobs/vorlagen.js).
 *
 * Teams: Mobs im selben Team greifen sich nicht an. event.team ist '' (keins), '#<id>' (Team der Spieler) oder ein eigener
 * Name → Team <ns>.m.<name>. Die Teams bleiben nach der Runde stehen – ohne Mobs bewirken sie nichts.
 * ===================================================================== */

const mobTeamId = t => (!t ? '' : t[0] === '#' ? `${dpNamespace()}.${t.slice(1)}` : `${dpNamespace()}.m.${slugify(t, 'team')}`);
// Alle Stellen mit einem Team für Mobs: Vorlagen und Mobs der Welt (Mob-Plan, Tags)
const mobTeamStellen = () => [...(state.mobs || []).map(e => e.event), ...Object.values(state.welt.mobplan?.entscheid || {}), ...(state.welt.tags || []).flatMap(t => t.tut.filter(x => x.art === 'mob'))];
const mobTeamNamen = () => [...new Set(mobTeamStellen().map(x => x.team).filter(t => t && t[0] !== '#'))].sort((a, b) => a.localeCompare(b));

// Auswahl: kein Team, Teams der Spieler, eigene Teams
function mobTeamWahl(obj, ch, redraw) {
    const eigene = mobTeamNamen(), spieler = allTeams().map(({ t }) => ['#' + t.id, tr`Spieler-Team ${pick(t.name) || t.id}`]);
    if (obj.team && obj.team[0] === '#' && !spieler.some(([k]) => k === obj.team)) spieler.push([obj.team, tr`Team „${obj.team.slice(1)}“ (gibt es nicht)`]);
    return h('select', { value: obj.team || '', style: 'width:auto;max-width:240px', 'aria-label': tr('Team'), onchange: ev => {
        let v = ev.target.value;
        if (v === '+') {
            v = (prompt(tr('Name des neuen Teams, z. B. Burgbewohner')) || '').trim().replace(/^#+/, '');
            if (!v) { ev.target.value = obj.team || ''; return; }
        }
        obj.team = v;
        ch(); redraw();
    } },
        h('option', { value: '' }, tr('– kein Team –')),
        eigene.length ? h('optgroup', { label: tr('Teams für Mobs') }, eigene.map(t => h('option', { value: t }, t))) : null,
        spieler.length ? h('optgroup', { label: tr('Teams der Spieler') }, spieler.map(([k, l]) => h('option', { value: k }, l))) : null,
        h('option', { value: '+' }, tr('+ Neues Team …')));
}

function checkMobTeam(t, wo, problems) {
    if (t && t[0] === '#' && !allTeams().some(x => '#' + x.t.id === t)) problems.push(['err', tr`${wo}: Das Spieler-Team „${t.slice(1)}“ gibt es nicht (mehr).`]);
}

DATAPACK_PARTS.push(rt => {
    if (!datapackSupported()) return;
    const ns = dpNamespace(), O = dpObj();
    for (const e of state.mobs) checkMobTeam(e.event.team, tr`Mob „${mobEntryLabel(e)}“`, rt.problems);
    for (const d of Object.values(state.welt.mobplan?.entscheid || {})) if (['bleibt', 'neu'].includes(d.art)) checkMobTeam(d.team, `${tr('Mob-Plan')}, ${mobTypName(d.typ)}`, rt.problems);
    const slugs = new Map();
    for (const t of mobTeamNamen()) {
        const id = mobTeamId(t);
        if (slugs.has(id)) { rt.problems.push(['err', tr`Teams für Mobs: „${t}“ und „${slugs.get(id)}“ sind zu ähnlich – nimm einen anderen Namen.`]); continue; }
        slugs.set(id, t);
        rt.hook.objectives.push(`team add ${id} ${textComp(t)}`, `team modify ${id} friendlyFire false`);
    }

    for (const e of state.mobs.filter(hatBoss)) {
        const b = e.event.boss, tag = bossTag(e), bb = `${ns}:boss_${e.id}`, P = `bosse/${e.id}`;
        const formen = [...(istBoss(e) ? [e.name || ''] : []), ...e.varianten.filter(v => istBoss(e, v)).map(v => String(v.anzeigename || '').trim())];
        const name = (istBoss(e) && e.mob.name.text) || formen.find((n, i) => n && !(istBoss(e) && i === 0)) || e.mob.name.text || mobEntryLabel(e);
        const add = (path, what, lines) => rt.add(fnPath(`${P}/${path}`), fnHeader(tr`Boss „${mobEntryLabel(e)}“: ${what}`) + fnBody(lines));
        const R = Math.max(1, Math.round(num(b.radius, 48))), nah = `${ns}_beiboss`, schwellen = bossSchwellen(e);
        rt.hook.los.push(`bossbar remove ${bb}`, `bossbar add ${bb} ${textComp(name)}`, `bossbar set ${bb} color ${b.farbe || 'red'}`, `bossbar set ${bb} style ${b.stil || 'progress'}`, `bossbar set ${bb} visible false`);
        rt.hook.stop.push(`bossbar remove ${bb}`);
        rt.hook.takt.push(`execute unless entity @e[tag=${tag},limit=1] run bossbar set ${bb} visible false`, `execute if entity @e[tag=${tag},limit=1] run ${fnIdCall(P + '/takt')}`);
        add('takt', tr('Lebensleiste'), [
            `scoreboard players set ${sc('boss_h')} 0`,
            `scoreboard players set ${sc('boss_m')} 0`,
            schwellen.length ? `scoreboard players set ${sc('hundert')} 100` : null,
            `execute as @e[tag=${tag}] at @s run ${fnIdCall(P + '/messen')}`,
            `execute store result bossbar ${bb} max run scoreboard players get ${sc('boss_m')}`,
            `execute store result bossbar ${bb} value run scoreboard players get ${sc('boss_h')}`,
            `execute at @e[tag=${tag}] run tag @a[distance=..${R}] add ${nah}`,
            `bossbar set ${bb} players @a[tag=${nah}]`,
            `tag @a[tag=${nah}] remove ${nah}`,
            `bossbar set ${bb} visible true`
        ]);
        add('messen', tr('Leben dieses Mobs (@s)'), [
            // aufgerundet: 0 heißt wirklich tot
            `execute store result score ${sc('boss_a')} run data get entity @s Health 10`,
            `scoreboard players add ${sc('boss_a')} 9`,
            `scoreboard players set ${sc('boss_t')} 10`,
            `scoreboard players operation ${sc('boss_a')} /= ${sc('boss_t')}`,
            `execute if score ${sc('boss_a')} matches ..0 run return 0`,
            `execute store result score ${sc('boss_b')} run attribute @s ${attrName('max_health')} get`,
            `scoreboard players operation ${O_OP('boss_h', '+=', 'boss_a')}`,
            `scoreboard players operation ${O_OP('boss_m', '+=', 'boss_b')}`,
            schwellen.length ? [
                `scoreboard players operation ${O_OP('boss_a', '*=', 'hundert')}`,
                `scoreboard players operation ${O_OP('boss_a', '/=', 'boss_b')}`,
                schwellen.map(p => `execute if score ${sc('boss_a')} matches ..${p} unless entity @s[tag=${ns}_p${p}] run ${fnIdCall(`${P}/p${p}`)}`)
            ] : null
        ]);
        for (const p of schwellen) add(`p${p}`, tr`Nur noch ${p} % Leben (@s)`, [
            `tag @s add ${ns}_p${p}`,
            `tag @s add ${auslTag()}`,
            dpEvent(rt, bossEreignis(e, p)),
            `tag @s remove ${auslTag()}`
        ]);
    }
});
const O_OP = (a, op, b) => `${sc(a)} ${op} ${sc(b)}`;
// Attribut-ID dieser Version (bis 1.21.1: generic.max_health)
const attrName = kurz => nsId((regOptions('attribute') || []).map(([id]) => id).find(id => shortAttr(id) === kurz) || kurz);

/* ---------- Oberfläche (Abschnitt „Im Datapack“ der Vorlage) ---------- */
function bossEditor(e, ch, redraw) {
    const b = e.event.boss, neu = () => { ch(); redraw(); };
    const varianten = e.varianten.some(v => istBoss(e, v) !== istBoss(e));
    return h('div', { class: 'field' },
        checkInput(b, 'an', tr('Boss: Lebensleiste oben am Bildschirm'), { ch, after: redraw, help: HELP_DP.boss }),
        hatBoss(e) ? h('div', { style: 'margin:8px 0 0 26px' },
            varianten ? h('div', { class: 'hint', style: 'margin-bottom:6px' }, tr('Bei einzelnen Varianten anders eingestellt.')) : null,
            h('div', { class: 'row', style: 'gap:14px;flex-wrap:wrap' },
                field(tr('Farbe'), selectInput(b, 'farbe', BOSSBAR_COLORS, { ch, style: 'width:auto' })),
                field(tr('Leiste'), selectInput(b, 'stil', BOSSBAR_STYLES, { ch, style: 'width:auto' })),
                field(tr('Sichtbar im Umkreis'), h('span', { class: 'range-input' }, numInput(b, 'radius', { min: 1, step: 8, width: 76, ch }), h('span', null, tr('Blöcke'))))),
            h('div', { class: 'section-label' }, tr('Ereignisse bei wenig Leben')),
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
                b.schwellen.map((p, i) => h('span', { class: 'range-input' },
                    h('input', { type: 'number', min: 1, max: 99, value: p, style: 'width:64px', 'aria-label': tr('Prozent'), onchange: ev => {
                        const alt = b.schwellen[i], n = Math.min(99, Math.max(1, Math.round(+ev.target.value || 50)));
                        b.schwellen[i] = n;
                        // Regeln, die darauf reagieren, ziehen mit
                        for (const w of regelWenns()) if (w.ereignis === bossEreignis(e, alt)) w.ereignis = bossEreignis(e, n);
                        neu();
                    } }), h('span', null, '%'),
                    h('button', { class: 'icon-btn', title: tr('Entfernen'), onclick: () => { b.schwellen.splice(i, 1); neu(); } }, '🗑'))),
                h('button', { class: 'btn btn-small', onclick: () => { b.schwellen.push([50, 25, 75, 10].find(p => !b.schwellen.includes(p)) || 5); neu(); } }, tr('+ Schwelle'))),
            h('div', { class: 'hint' }, tr('Jede Schwelle wird ein Ereignis, z. B. „nur noch 50 % Leben“. In einer Regel legst du fest, was dann passiert: Helfer spawnen, Effekt geben, Nachricht …'))) : null);
}
// Auslöser aller Regeln, auch der in Tags
const regelWenns = () => [...state.regeln.map(r => r.wenn), ...(state.welt.tags || []).flatMap(t => t.tut.filter(x => x.art === 'regel').map(x => x.wenn))];
