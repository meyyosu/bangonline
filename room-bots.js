'use strict';

const { GameError, CARD_INFO, ROLE_SETS } = require('./game');
const { pauseAction } = require('./room-pause');
const DEFENSIVE_CARDS = new Set(['Missed', 'Backfire', 'Escape', 'Beer', 'Saloon', 'Last Call', 'Canteen', 'Whisky', 'Barrel', 'Mustang', 'Hideout']);
const DEBUFF_CARDS = new Set(['Jail', 'Rattlesnake', 'Bounty']);
const isGoldAttack = (option) => ['shoot', 'duel'].includes(option.effect);

function outlawEndgame(g, bot) {
  if (bot.role !== 'Outlaw') return null;
  const sheriff = g.players.find((p) => p.alive && !p.ghost && p.role === 'Sheriff');
  const rivals = ROLE_SETS[g.players.length].filter((role) => role === 'Deputy' || role === 'Renegade');
  // The starting role counts and the roles of defeated players are public.
  const revealedRivals = g.players.filter((p) => (!p.alive || p.ghost) && rivals.includes(p.role));
  if (!sheriff || revealedRivals.length !== rivals.length) return null;
  const sheriffIndex = g.idx(sheriff.name);
  const seats = g.players.length;
  const turnOffset = (i) => (i - g.turn + seats) % seats;
  const endangered = new Set(g.living().filter((i) => {
    const player = g.players[i];
    return player !== bot && player !== sheriff && player.hp === 1 && turnOffset(sheriffIndex) < turnOffset(i) &&
      g.distance(sheriffIndex, i) <= g.range(sheriff);
  }).map((i) => g.players[i]));
  return { sheriff, endangered };
}

function targetCards(player) {
  const anchor = player.ghost && player.eq.find((card) => card.name === 'Ghost');
  const choices = player.eq.filter((card) => card !== anchor).map((card) => card.id);
  if (player.hand.length) choices.unshift('hand');
  if (anchor) choices.unshift(anchor.id);
  return choices;
}

// Make one move per tick so clients can follow each bot's actions.
function tickBots(room, now = Date.now()) {
  const g = room.game;
  if (room.status !== 'playing' || !g || g.winner) return false;
  let changed = false;
  for (const name of room.bots || []) {
    const vote = room.pause;
    if (vote?.phase === 'voting' && now < vote.deadline && vote.voters.includes(name) && !vote.accepted.includes(name)) {
      pauseAction(room, name, { type: 'vote', id: vote.id, agree: true }, now);
      changed = true;
    }
  }
  if (room.pause?.frozenAt != null) return changed;
  const p = g.players[g.pending ? g.pending.player : g.turn];
  if (!room.bots?.includes(p?.name)) { room.botNextAt = null; return changed; }
  const delay = room.fasterBots ? 0 : 2000;
  if (room.botNextAt == null) room.botNextAt = now + delay;
  if (now < room.botNextAt) return changed;
  room.botNextAt = now + delay;
  const actions = [];
  const pending = g.pending;
  const endgame = g.phase === 'character' ? null : outlawEndgame(g, p);
  const canShoot = (q) => !endgame || q === endgame.sheriff || endgame.endangered.has(q);
  const canUseGoldOption = (option) => !isGoldAttack(option) || canShoot(g.players[option.target]);
  const preferGoldOption = (options) => options.find((option) => !endgame || !isGoldAttack(option) ||
    g.players[option.target] === endgame.sheriff) || options.find(canUseGoldOption);
  const lowSheriff = p.role === 'Sheriff' && p.hp < 2;
  const calamity = lowSheriff && g.ability(p) === 'Calamity Janet';
  const defensive = (card) => CARD_INFO[card.name].defense || DEFENSIVE_CARDS.has(card.name) || (calamity && card.name === 'Bang');
  const spendable = lowSheriff ? p.hand.filter((card) => !defensive(card)) : p.hand;
  const discardOrder = lowSheriff ? [...spendable, ...p.hand.filter(defensive)] : p.hand;
  if (g.phase === 'character') {
    actions.push({ type: 'chooseCharacter', character: pending.options[0] });
  } else if (pending) {
    if (pending.type === 'bang') {
      if (pending.barrels > 0) actions.push({ type: 'barrel' });
      const dodges = g.dodgeCards(p).filter((card) => card.name !== 'Backfire' || canShoot(g.players[pending.source]));
      if (dodges.length >= pending.need - pending.got) {
        for (const c of dodges) actions.push({ type: 'respond', cardId: c.id });
      }
    }
    if (['indians', 'duel'].includes(pending.type)) {
      for (const c of discardOrder.filter((card) => g.canRespondWithBang(p, card))) actions.push({ type: 'respond', cardId: c.id });
    }
    if (pending.canEscape) for (const card of g.escapeCards(p)) actions.push({ type: 'escape', cardId: card.id });
    if (pending.type === 'saved' && p.role === g.players[pending.target].role) {
      actions.push({ type: 'saved', cardId: p.hand.find((c) => c.name === 'Saved!')?.id, from: 'deck' });
    }
    if (pending.type === 'lemonade' && discardOrder.length) actions.push({ type: 'lemonade', cardId: discardOrder[0].id });
    if (pending.type === 'poker') actions.push({ type: 'poker', cardIds: pending.ids.slice(0, 2) });
    if (pending.type === 'valleyDiscard' && pending.count) actions.push({ type: 'valleyDiscard', cardIds: discardOrder.slice(0, pending.count).map((c) => c.id) });
    if (pending.type === 'check') actions.push({ type: 'checkDraw' });
    if (pending.type === 'draw') actions.push({ type: 'drawChoice', from: 'deck' });
    if (pending.type === 'kit') actions.push({ type: 'kit', cardIds: pending.cards.slice(0, 2).map((c) => c.id) });
    if (pending.type === 'goldDutch') actions.push({ type: 'goldDutch', cardId: pending.cards[0].id });
    if (pending.type === 'goldSave') actions.push({ type: 'goldSave' });
    if (pending.type === 'goldChoice') {
      const option = preferGoldOption(g.goldOptions(pending.player, pending.card));
      if (option) actions.push({ type: 'goldChoice', option: option.id });
    }
    if (pending.type === 'goldExtraDiscard') {
      const excess = p.hand.length - g.handLimit(p);
      actions.push({ type: 'goldExtraDiscard', cardIds: discardOrder.slice(0, excess).map((c) => c.id) });
    }
    if (pending.type === 'store') actions.push({ type: 'pick', cardId: pending.cards[0].id });
    if (pending.type === 'copyAbility') actions.push({ type: 'copyAbility', target: g.players.find((q) => q.alive && q !== p)?.name });
    actions.push({ type: 'take' });
  } else {
    const saloon = lowSheriff && p.hand.find((card) => card.name === 'Saloon');
    if (saloon) actions.push({ type: 'play', cardId: saloon.id });
    const debuffs = [];
    const rewardDenials = [];
    const shotPlan = (target) => endgame && target !== endgame.sheriff ? rewardDenials : actions;
    // Only use the bot's own hand and public information about other players.
    const targets = g.players.filter((q) => q.alive && q !== p);
    targets.sort((a, b) => Number(!!a.ghost) - Number(!!b.ghost) ||
      (p.role === 'Outlaw' ? Number(b.role === 'Sheriff') - Number(a.role === 'Sheriff') : 0));
    const livingTargets = targets.filter((q) => !q.ghost);
    const keepSheriffAlive = p.role === 'Renegade' && livingTargets.length === 2 && livingTargets.some((q) => q.role === 'Sheriff');
    const avoidSheriff = keepSheriffAlive || ['Sheriff', 'Deputy'].includes(p.role);
    const enemies = targets.filter((q) => !avoidSheriff || q.role !== 'Sheriff');
    const shootable = enemies.filter((q) => !q.ghost && canShoot(q));
    const debuffTargets = endgame ? [endgame.sheriff] : shootable;
    const canAttackAll = shootable.length > 0 && !keepSheriffAlive && livingTargets.every(canShoot);
    const areaPlan = endgame && livingTargets.length > 1 ? rewardDenials : actions;
    const convertBang = g.canPlayAnyCardAsBang(p);
    const weaponRange = g.range(p);
    const skill = g.activeSkill(p);
    const beerHealingAllowed = g.beerHealingAllowed();
    if (g.goldRush) {
      for (const card of g.goldRush.shop) {
        const discount = g.ability(p) === 'Pretty Luzena' && !g.goldUses.luzena;
        if (p.gold < card.price - Number(discount)) continue;
        const options = g.goldOptions(g.turn, card).filter(({ effect, target }) => {
          if (target === undefined) return true;
          if (effect === 'heal') return target === g.turn;
          if (card.name === 'Wanted') return debuffTargets.includes(g.players[target]);
          return shootable.includes(g.players[target]);
        });
        const option = preferGoldOption(options);
        if (option) {
          const plan = card.name === 'Wanted' ? debuffs : isGoldAttack(option) ? shotPlan(g.players[option.target]) : actions;
          plan.push({ type: 'buyGold', cardId: card.id, option: option.id, discount });
        }
      }
      for (const { skill, options } of g.goldSkillOptions(g.turn)) {
        if (skill === 'josh' && endgame && !g.goldOptions(g.turn, { name: 'Bottle' }).some(canUseGoldOption)) continue;
        const option = options && preferGoldOption(options.filter(({ target }) => shootable.includes(g.players[target])));
        if (!options || option) {
          const plan = option ? shotPlan(g.players[option.target]) : actions;
          plan.push({ type: 'goldSkill', skill, option: option?.id });
        }
      }
      const beer = p.hand.find((c) => c.name === 'Beer');
      if (beer && (!beerHealingAllowed || (p.hp === p.maxHp && !p.gold))) {
        actions.push({ type: 'play', cardId: beer.id, forGold: true });
      }
    }
    if (skill === 'Der Spot-Burst Ringer' && canAttackAll) areaPlan.push({ type: 'skill', cardIds: [p.hand.find((card) => card.name === 'Bang').id] });
    const club = skill === 'Black Flower' && spendable.find((card) => card.suit === 'C');
    if (club) for (const target of shootable) {
      shotPlan(target).push({ type: 'skill', cardIds: [club.id], target: target.name });
    }
    for (const c of [...p.eq.filter((card) => CARD_INFO[card.name].type === 'green' && !p.coolingGreen.has(card.id)), ...p.hand]) {
      const type = p.eq.includes(c) ? 'activate' : 'play';
      const info = CARD_INFO[c.name];
      const canPlayCard = !g.openingCardRestriction(p, c.name) && (c.name !== 'Beer' || beerHealingAllowed);
      if (lowSheriff && g.bangCard(p, c) && defensive(c)) continue;
      const cost = info.discardCost ? spendable.find((card) => card.id !== c.id) : null;
      if (info.discardCost && !cost) continue;
      const payment = cost ? { costCardId: cost.id } : {};
      if (c.name === 'Ghost') {
        for (const q of g.players.filter((q) => !q.alive && !q.forfeited && q.role === p.role)) actions.push({ type, cardId: c.id, target: q.name });
        continue;
      }
      if (info.effect === 'discardAll') {
        const choices = livingTargets.filter((q) => q.hand.length || q.eq.length).map((q) => ({
          target: q.name, targetCard: targetCards(q)[0],
        }));
        actions.push({ type, cardId: c.id, ...payment, targets: choices });
        continue;
      }
      const attackAll = info.effect === 'attackAll' || ['Gatling', 'Indians', 'Bandidos'].includes(c.name);
      const singleAttack = info.effect === 'attack' || g.bangCard(p, c) || ['Aim', 'Fanning', 'Duel'].includes(c.name);
      const targetsCard = ['Panic', 'Cat Balou'].includes(c.name) || ['take', 'discard'].includes(info.effect);
      if (canPlayCard && DEBUFF_CARDS.has(c.name)) {
        for (const target of debuffTargets) {
          if (g.hasEq(target, c.name) || (c.name === 'Jail' && target.role === 'Sheriff') ||
              (c.suit === 'D' && g.ignoresDiamonds(target))) continue;
          debuffs.push({ type, cardId: c.id, target: target.name });
        }
      } else if (canPlayCard && attackAll) {
        if (canAttackAll) areaPlan.push({ type, cardId: c.id, ...payment });
      } else if (canPlayCard && (info.type !== 'gun' || info.range >= weaponRange)) {
        for (const target of singleAttack ? shootable : enemies) {
          if (c.name === 'Aim') {
            const bang = spendable.find((card) => card !== c && (g.bangCard(p, card) || convertBang));
            if (bang) shotPlan(target).push({ type, cardId: c.id, target: target.name, bangCardId: bang.id });
          } else if (c.name === 'Fanning') {
            const choices = g.fanningTargets(g.turn, g.idx(target.name));
            const allowed = choices.filter((i) => (!keepSheriffAlive || g.players[i].role !== 'Sheriff') && canShoot(g.players[i]));
            const second = allowed.find((i) => !g.players[i].ghost) ?? allowed[0];
            if (!choices.length || second !== undefined) {
              const secondary = g.players[second];
              shotPlan(endgame && secondary && secondary !== endgame.sheriff ? secondary : target)
                .push({ type, cardId: c.id, target: target.name, secondTarget: secondary?.name });
            }
          } else if (targetsCard) {
            for (const targetCard of targetCards(target)) {
              actions.push({ type, cardId: c.id, target: target.name, targetCard, ...payment });
            }
          } else {
            const plan = singleAttack ? shotPlan(target) : actions;
            plan.push({ type, cardId: c.id, target: target.name, ...payment });
          }
        }
        if (!singleAttack) actions.push({ type, cardId: c.id, ...payment });
      }
      if (type === 'play' && convertBang && spendable.includes(c)) {
        for (const target of shootable) shotPlan(target).push({ type, cardId: c.id, target: target.name, asBang: true });
      }
    }
    actions.splice(saloon ? 1 : 0, 0, ...debuffs);
    actions.push(...rewardDenials);
    const excess = p.hand.length - g.handLimit(p);
    if (excess > 0 && !p.ghost) actions.push({ type: 'discard', cardIds: discardOrder.slice(0, excess).map((c) => c.id) });
    else actions.push({ type: 'endTurn' });
  }
  for (const action of actions) {
    try { g.act(p.name, action); return true; }
    catch (e) { if (!(e instanceof GameError)) throw e; }
  }
  // The rules engine supplies safe defaults for remaining choices and excess cards.
  g.timeout();
  return true;
}

module.exports = { tickBots };
