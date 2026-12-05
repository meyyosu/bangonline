'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Game, goldRushCardCount } = require('../game');
const { tickBots } = require('../room-bots');
const { pauseAction } = require('../room-pause');

for (const [dodgeCity, valleyOfShadow] of [[false, false], [true, false], [false, true], [true, true]]) test(`25 bot games conserve cards and finish (Dodge City: ${dodgeCity}, Valley of Shadow: ${valleyOfShadow})`, () => {
  for (let seed = 1; seed <= 25; seed++) {
    let state = seed;
    const rng = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    const bots = Array.from({ length: 4 + seed % (dodgeCity ? 5 : 4) }, (_, i) => `Bot ${i + 1}`);
    const game = new Game(bots, { rng, characterChoices: 3, dodgeCity, valleyOfShadow, goldRush: seed % 2 === 0 });
    const room = { game, bots, players: bots, status: 'playing', turnSeconds: 0, characterSeconds: 0, chat: [] };
    let moves = 0;
    for (let now = 0; !game.winner; now += 2000) {
      assert.ok(++moves < 20000, `stuck game ${seed}`);
      tickBots(room, now);
      const count = game.deck.length + game.discard.length
        + game.players.reduce((n, p) => n + p.hand.length + p.eq.length, 0)
        + (game.pending?.cards?.length || 0) + game.queue.reduce((n, q) => n + (q.cards?.length || 0), 0);
      assert.equal(count, game.fullDeck.length);
      if (game.goldRush) {
        const { deck, shop, discard } = game.goldRush;
        const equipped = game.players.flatMap((p) => [p.goldEquipment, p.wanted].filter(Boolean));
        const cards = [...deck, ...shop, ...discard, ...equipped];
        if (game.pending?.type === 'goldChoice') cards.push(game.pending.card);
        assert.equal(cards.length, goldRushCardCount);
        assert.equal(new Set(cards.map((card) => card.id)).size, cards.length);
      }
      assert.ok(game.viewFor(null).players.every((p) => !('hand' in p)));
    }
  }
});

function targetingGame(roles, options) {
  const names = roles.map((_, i) => `Player ${i + 1}`);
  const game = new Game(names, { valleyOfShadow: true, rng: () => 0.4, ...options });
  while (game.phase === 'character') game.timeout();
  for (const [i, player] of game.players.entries()) {
    player.role = roles[i];
    player.char = 'Willy the Kid';
    game.toDiscard(...player.hand);
    player.hand = [];
  }
  game.turn = 0;
  game.phase = 'play';
  game.pending = null;
  game.bangsPlayed = 0;
  const room = { game, status: 'playing', bots: [game.players[game.turn].name], botNextAt: 0 };
  return { game, room };
}

function deal(game, player, name) {
  const pile = [game.deck, game.discard].find((cards) => cards.some((c) => c.name === name));
  assert.ok(pile, `Missing ${name}`);
  const [card] = pile.splice(pile.findIndex((c) => c.name === name), 1);
  player.hand.push(card);
  return card;
}

function revive(game, player, target) {
  game.kill(game.idx(target.name), null);
  const card = deal(game, player, 'Ghost');
  game.act(player.name, { type: 'play', cardId: card.id, target: target.name });
  return card;
}

test('bots upgrade their weapon and keep a shorter-range gun in hand', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw']);
  const [bot] = game.players;
  const current = deal(game, bot, 'Remington');
  bot.eq.push(game.takeFromHand(bot, current.id));
  const shorter = deal(game, bot, 'Schofield');
  const longer = deal(game, bot, 'Winchester');
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.gun(bot), longer);
  assert.ok(bot.hand.includes(shorter));
  assert.equal(tickBots(room, 2000), true);
  assert.equal(game.gun(bot), longer);
  assert.ok(bot.hand.includes(shorter));
  assert.equal(game.pending?.type, 'bang');
});

test('bots place Jail, Rattlesnake and Bounty before a shot', () => {
  for (const name of ['Jail', 'Rattlesnake', 'Bounty']) {
    const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Renegade', 'Outlaw']);
    const [bot, sheriff, renegade] = game.players;
    const bang = deal(game, bot, 'Bang');
    const debuff = deal(game, bot, name);
    assert.equal(tickBots(room, 0), true);
    const target = name === 'Jail' ? renegade : sheriff;
    assert.ok(target.eq.includes(debuff), name);
    assert.ok(bot.hand.includes(bang));
    assert.equal(game.pending, null);
    assert.equal(tickBots(room, 2000), true);
    assert.equal(game.pending?.type, 'bang');
  }
});

test('bots place Wanted before buying a shot in the Gold Rush Shop', () => {
  const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Renegade', 'Outlaw'], { goldRush: true });
  const [bot, sheriff] = game.players;
  const { deck, shop } = game.goldRush;
  for (const [index, name] of ['Bottle', 'Wanted'].entries()) {
    const pile = [shop, deck].find((cards) => cards.some((card) => card.name === name));
    const i = pile.findIndex((card) => card.name === name);
    [shop[index], pile[i]] = [pile[i], shop[index]];
  }
  bot.gold = 2;
  assert.equal(tickBots(room, 0), true);
  assert.equal(sheriff.wanted?.name, 'Wanted');
  assert.equal(bot.gold, 0);
  assert.equal(game.pending, null);
});

test('an Outlaw uses Bang on Sheriff before any attack that would also hit a fellow Outlaw', () => {
  const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Outlaw', 'Renegade']);
  const [bot, sheriff, ally, renegade] = game.players;
  revive(game, bot, renegade);
  ally.hp = 1;
  const gatling = deal(game, bot, 'Gatling');
  const fanning = deal(game, bot, 'Fanning');
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending?.type, 'bang');
  assert.equal(game.players[game.pending.player], sheriff);
  assert.ok(bot.hand.includes(gatling) && bot.hand.includes(fanning));
});

test('an Outlaw holds attacks if Sheriff is out of range and the ally can act first', () => {
  const { game, room } = targetingGame(['Outlaw', 'Outlaw', 'Sheriff', 'Renegade']);
  const [bot, ally, sheriff, renegade] = game.players;
  game.kill(game.idx(renegade.name), null);
  ally.hp = 1;
  const mustang = deal(game, sheriff, 'Mustang');
  sheriff.eq.push(game.takeFromHand(sheriff, mustang.id));
  const bang = deal(game, bot, 'Bang');
  const gatling = deal(game, bot, 'Gatling');
  // Gatling can hit Sheriff, but would also hit the ally.
  assert.equal(tickBots(room, 0), true);
  assert.deepEqual(bot.hand, [bang, gatling]);
  assert.equal(game.combatEffects.length, 0);
  assert.equal(game.players[game.turn], ally);
});

test('an Outlaw can deny the reward if Sheriff can shoot the one-life ally before that ally acts', () => {
  const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Outlaw', 'Renegade']);
  const [bot, sheriff, ally, renegade] = game.players;
  game.kill(game.idx(renegade.name), null);
  ally.hp = 1;
  const mustang = deal(game, sheriff, 'Mustang');
  sheriff.eq.push(game.takeFromHand(sheriff, mustang.id));
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending?.type, 'bang');
  assert.equal(game.players[game.pending.player], ally);
  game.act(ally.name, { type: 'take' });
  assert.equal(ally.alive, false);
  assert.equal(bot.hand.length, 3);
  assert.equal(sheriff.hand.length, 0);
});

test('an Outlaw defending against an ally uses Missed instead of firing Backfire', () => {
  const { game, room } = targetingGame(['Outlaw', 'Outlaw', 'Sheriff', 'Renegade']);
  const [shooter, bot, , renegade] = game.players;
  room.bots = [bot.name];
  game.kill(game.idx(renegade.name), null);
  const backfire = deal(game, bot, 'Backfire');
  const missed = deal(game, bot, 'Missed');
  const bang = deal(game, shooter, 'Bang');
  game.act(shooter.name, { type: 'play', cardId: bang.id, target: bot.name });
  assert.equal(tickBots(room, 0), true);
  assert.ok(game.discard.includes(missed));
  assert.ok(bot.hand.includes(backfire));
  assert.equal(game.pending, null);
});

test('an Outlaw using Josh skips a blind purchase that could force a shot at a healthy ally', () => {
  const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Outlaw', 'Renegade'], { goldRush: true });
  const [bot, sheriff, ally, renegade] = game.players;
  bot.char = 'Josh McCloud';
  bot.gold = 2;
  game.kill(game.idx(renegade.name), null);
  const mustang = deal(game, sheriff, 'Mustang');
  sheriff.eq.push(game.takeFromHand(sheriff, mustang.id));
  const { deck, shop } = game.goldRush;
  deck.push(...shop.splice(0));
  deck.push(...deck.splice(deck.findIndex((card) => card.name === 'Bottle'), 1));
  assert.ok(ally.hp > 1);
  assert.equal(tickBots(room, 0), true);
  assert.equal(bot.gold, 2);
  assert.equal(game.players[game.turn], sheriff);
});

test('a bot shoots a living target even when it could reach a Ghost first', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw']);
  const [bot, ghost, distant, other] = game.players;
  distant.char = 'Paul Regret';
  revive(game, bot, ghost);
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending.type, 'bang');
  assert.equal(game.players[game.pending.player], other);
});

test('a bot using Fanning prefers a living secondary target over Ghost', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Outlaw', 'Renegade', 'Deputy']);
  const [bot, first, ghost, second] = game.players;
  first.char = 'Rose Doolan';
  revive(game, bot, ghost);
  deal(game, bot, 'Fanning');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.players[game.pending.player], first);
  game.act(first.name, { type: 'take' });
  assert.equal(game.players[game.pending.player], second);
});

test('a Renegade attacks the third player and waits for the final duel to attack Sheriff', () => {
  const { game, room } = targetingGame(['Renegade', 'Sheriff', 'Outlaw', 'Outlaw']);
  const [bot, sheriff, other] = game.players;
  game.kill(3, null);
  other.hp = 1;
  const fanning = deal(game, bot, 'Fanning');
  const gatling = deal(game, bot, 'Gatling');
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending.type, 'bang');
  assert.equal(game.players[game.pending.player], other);
  assert.ok(bot.hand.includes(fanning) && bot.hand.includes(gatling));
  game.act(other.name, { type: 'take' });
  assert.equal(tickBots(room, 2000), true);
  assert.equal(game.pending.type, 'bang');
  assert.equal(game.players[game.pending.player], sheriff);
});

test('a Renegade holds the shot when only Sheriff is in range with three living players and a Ghost', () => {
  const { game, room } = targetingGame(['Renegade', 'Sheriff', 'Outlaw', 'Outlaw']);
  const [bot, , other, ghost] = game.players;
  revive(game, bot, ghost);
  other.char = 'Paul Regret';
  const bang = deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.ok(bot.hand.includes(bang));
  assert.equal(game.combatEffects.length, 0);
  assert.notEqual(game.turn, 0);
});

test('a Renegade can shoot Sheriff to win with an Outlaw Ghost at the table', () => {
  const { game, room } = targetingGame(['Renegade', 'Sheriff', 'Outlaw', 'Outlaw']);
  const [bot, sheriff, third] = game.players;
  game.kill(3, null);
  const ghost = revive(game, bot, third);
  deal(game, third, 'Missed');
  sheriff.hp = 1;
  deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending.type, 'bang');
  assert.equal(game.players[game.pending.player], sheriff);
  game.act(sheriff.name, { type: 'take' });
  assert.equal(game.winner, 'Renegade');
  assert.ok(third.eq.includes(ghost));
});

test('a Gold Rush bot trades Beer for gold with two living players and a Ghost', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw'], { goldRush: true });
  const [bot, , third, ghost] = game.players;
  game.kill(game.idx(third.name), null);
  revive(game, bot, ghost);
  bot.hp = 1;
  bot.gold = 0;
  const beer = deal(game, bot, 'Beer');
  assert.equal(tickBots(room, 0), true);
  assert.equal(bot.hp, 1);
  assert.equal(bot.gold, 1);
  assert.ok(game.discard.includes(beer));
});

test('bots hold a lone Missed! against Slab unless a Barrel check supplies the other dodge', () => {
  for (const suit of [null, 'S', 'H']) {
    const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Renegade', 'Outlaw']);
    const [slab, bot] = game.players;
    room.bots = [bot.name];
    slab.char = 'Slab the Killer';
    const missed = deal(game, bot, 'Missed');
    if (suit) {
      const barrel = deal(game, bot, 'Barrel');
      bot.eq.push(game.takeFromHand(bot, barrel.id));
      game.deck.push(...game.deck.splice(game.deck.findIndex((card) => card.suit === suit), 1));
    }
    const hp = bot.hp;
    const bang = deal(game, slab, 'Bang');
    game.act(slab.name, { type: 'play', cardId: bang.id, target: bot.name });
    assert.equal(game.pending.need, 2);
    assert.equal(tickBots(room, 0), true);
    if (suit) {
      assert.equal(game.pending.kind, 'Barrel');
      assert.equal(tickBots(room, 2000), true);
      assert.equal(tickBots(room, 4000), true);
    }
    assert.equal(game.pending, null);
    assert.equal(bot.hand.includes(missed), suit !== 'H');
    assert.equal(bot.hp, suit === 'H' ? hp : hp - 1);
  }
});

test('a bot can spend two dodges to avoid Slab’s Bang!', () => {
  const { game, room } = targetingGame(['Outlaw', 'Sheriff', 'Renegade', 'Outlaw']);
  const [slab, bot] = game.players;
  room.bots = [bot.name];
  slab.char = 'Slab the Killer';
  const bang = deal(game, slab, 'Bang');
  const misses = [deal(game, bot, 'Missed'), deal(game, bot, 'Missed')];
  const hp = bot.hp;
  game.act(slab.name, { type: 'play', cardId: bang.id, target: bot.name });
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending.got, 1);
  assert.equal(tickBots(room, 2000), true);
  assert.equal(game.pending, null);
  assert.equal(bot.hp, hp);
  assert.ok(misses.every((card) => game.discard.includes(card)));
});

test('a Sheriff at one life plays Saloon before a shot', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw']);
  const bot = game.players[0];
  bot.hp = 1;
  const bang = deal(game, bot, 'Bang');
  const saloon = deal(game, bot, 'Saloon');
  assert.equal(tickBots(room, 0), true);
  assert.equal(bot.hp, 2);
  assert.ok(bot.hand.includes(bang));
  assert.ok(game.discard.includes(saloon));
});

test('a Sheriff at one life discards an attack card before a dodge', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw']);
  const [bot, ...others] = game.players;
  for (const other of others) other.char = 'Paul Regret';
  bot.hp = 1;
  const missed = deal(game, bot, 'Missed');
  const bang = deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.deepEqual(bot.hand, [missed]);
  assert.ok(game.discard.includes(bang));
});

test('a Sheriff at one life pays for Springfield with a spare attack card', () => {
  const { game, room } = targetingGame(['Sheriff', 'Outlaw', 'Renegade', 'Outlaw'], { dodgeCity: true });
  const bot = game.players[0];
  bot.hp = 1;
  deal(game, bot, 'Springfield');
  const missed = deal(game, bot, 'Missed');
  const bang = deal(game, bot, 'Bang');
  assert.equal(tickBots(room, 0), true);
  assert.equal(game.pending.type, 'bang');
  assert.deepEqual(bot.hand, [missed]);
  assert.ok(game.discard.includes(bang));
});

test('bots wait two seconds between gameplay actions unless Faster Bots is enabled', () => {
  for (const fasterBots of [false, true]) {
    const { game, room } = targetingGame(['Renegade', 'Sheriff', 'Outlaw', 'Outlaw']);
    const bot = game.players[0];
    room.fasterBots = fasterBots;
    room.botNextAt = null;
    bot.hp = 1;
    const misses = [deal(game, bot, 'Missed'), deal(game, bot, 'Missed')];
    const delay = 2000;
    const first = fasterBots ? 0 : delay;
    if (!fasterBots) {
      assert.equal(tickBots(room, 0), false);
      assert.equal(tickBots(room, first - 1), false);
      assert.deepEqual(bot.hand, misses);
    }
    assert.equal(tickBots(room, first), true);
    assert.equal(bot.hand.length, 1);
    assert.equal(game.turn, 0);
    if (!fasterBots) assert.equal(tickBots(room, first + delay - 1), false);
    assert.equal(tickBots(room, first + (fasterBots ? 250 : delay)), true);
    assert.notEqual(game.turn, 0);
  }
});

test('bots accept pauses, remain frozen, and never play a human turn', () => {
  const players = ['Human', 'Bot 1', 'Bot 2', 'Bot 3'];
  const game = new Game(players, { characterChoices: 3 });
  const room = { game, players, bots: players.slice(1), status: 'playing', chat: [] };
  const pending = game.pending;
  pending.player = game.idx('Human');
  assert.equal(tickBots(room, 0), false);
  assert.equal(tickBots(room, 10000), false);
  assert.equal(game.pending, pending);
  pauseAction(room, 'Human', { type: 'request' }, 10000);
  assert.equal(tickBots(room, 10250), true);
  assert.equal(room.pause.phase, 'paused');
  assert.equal(tickBots(room, 12000), false);
  assert.equal(game.pending, pending);
});
