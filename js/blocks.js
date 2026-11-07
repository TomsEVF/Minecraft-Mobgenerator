'use strict';

/* =====================================================================
 * Bereich Bausteine
 *
 * Alles, was eine PvP-Runde braucht, aber weder Loot noch Mob ist (Kit, Countdown,
 * Weltgrenze, Nachrichten …). Jeder Baustein wird einzeln gebaut und im Zusammenbau
 * in den Ablauf gezogen.
 * ===================================================================== */

function renderBlocks() {
    const list = $('#blocks-list'), ed = $('#blocks-editor'), out = $('#blocks-output');
    if (!list) return;
    list.replaceChildren(h('h2', null, h('span', { class: 'step-no' }, '1'), tr('Meine Bausteine')),
        h('div', { class: 'empty-note' }, tr('Noch keine Bausteine.')));
    ed.replaceChildren(explain(datapackSupported()
        ? tr('Hier entstehen die Spielbausteine der Runde (Kit, Countdown, Weltgrenze …).')
        : tr`Der Datapack-Teil (Zusammenbau und Bausteine) funktioniert ab Minecraft ${DP_MIN_VERSION}. Wähle oben eine neuere Version – Loot-Tables und Mobs gehen weiterhin für jede Version.`));
    out.replaceChildren();
}

function initBlocks() {
    viewRenderers.blocks = renderBlocks;
}
