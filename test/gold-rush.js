'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { Game, CHAR_INFO, SOUND_FILES } = require('../game');

const names = ['Alice', 'Bobby', 'Carol', 'David', 'Elena', 'Frank'];

function setup(opts = {}) {
  const game = new Game(names, { goldRush: true, rng: () => 0.4, ...opts });
  while (game.phase === 'character') game.timeout();
  for (const p of game.players) p.char = 'Rose Doolan';
  game.timeout();
  const actor = game.players[game.turn];
  const target = game.players[game.nextAlive(game.turn)];
  return { game, actor, target };
}

function offer(game, name) {
  const shop = game.goldRush.shop;
  const onDisplay = shop.find((c) => c.name === name);
  if (onDisplay) return onDisplay;
  const deck = game.goldRush.deck;
  const i = deck.findIndex((c) => c.name === name);
  assert.notEqual(i, -1, name);
  [shop[0], deck[i]] = [deck[i], shop[0]];
  return shop[0];
}

function buy(game, actor, name, effect, target, discount) {
  const card = offer(game, name);
  const option = game.goldOptions(game.idx(actor.name), card).find((x) =>
    x.effect === effect && (target === undefined || x.target === game.idx(target.name)));
  assert.ok(option, name);
  game.act(actor.name, { type: 'buyGold', cardId: card.id, option: option.id, discount });
  return card;
}

function deal(game, player, name, suit) {
  const matches = (card) => card.name === name && (!suit || card.suit === suit);
  const pile = [game.deck, game.discard].find((cards) => cards.some(matches));
  assert.ok(pile, name);
  const [card] = pile.splice(pile.findIndex(matches), 1);
  player.hand.push(card);
  return card;
}

function clearHands(game) {
  for (const player of game.players) {
    game.toDiscard(...player.hand);
    player.hand = [];
  }
}

function nextCheckCard(game, suit) {
  const index = game.deck.findIndex((card) => card.suit === suit);
  assert.notEqual(index, -1, suit);
  const [card] = game.deck.splice(index, 1);
  game.deck.push(card);
  return card;
}

function nextGoldCard(game, name) {
  const { deck, shop } = game.goldRush;
  const card = offer(game, name);
  const index = shop.indexOf(card);
  shop[index] = deck.pop();
  deck.push(card);
  return card;
}

test('Gold Rush has a separate deck and exactly one expansion candidate with two independent rerolls', () => {
  const base = new Game(names, { characterChoices: 2 });
  const game = new Game(names, { goldRush: true, characterChoices: 1 });
  assert.deepEqual(game.fullDeck, base.fullDeck);
  assert.ok(base.characterPool.every((name) => !CHAR_INFO[name].goldRush));
  assert.equal(game.goldRush.deck.length, 24);
  assert.equal(game.goldRush.shop.length, 0);
  const actor = game.players[game.pending.player];
  const { options: [basic, gold], goldCharacters } = game.viewFor(actor.name).pending;
  assert.deepEqual(goldCharacters, [gold]);
  assert.equal(game.viewFor('spectator').pending.options, undefined);
  assert.equal(game.viewFor('spectator').pending.goldBonuses, undefined);
  game.act(actor.name, { type: 'rerollCharacter', character: gold });
  const second = game.viewFor(actor.name).pending;
  assert.notEqual(second.goldCharacters[0], gold);
  assert.deepEqual(second.rerollable, [basic]);
  game.act(actor.name, { type: 'rerollCharacter', character: basic });
  const final = game.viewFor(actor.name).pending;
  assert.notEqual(final.options[0], basic);
  assert.deepEqual(final.rerollable, []);
  assert.throws(() => game.act(actor.name, { type: 'rerollCharacter', character: final.options[0] }), /Không còn lượt đổi/);
  while (game.phase === 'character') {
    assert.equal(game.pending.options.filter((name) => CHAR_INFO[name].goldRush).length, 1);
    game.timeout();
  }
  assert.equal(game.players[game.turn].role, 'Sheriff');
  assert.equal(game.turnNumber, 1);
  assert.equal(game.goldRush.shop.length, 3);
  assert.equal(game.goldRush.deck.length, 21);
  assert.ok(base.viewFor('spectator').players.every((p) => p.gold === undefined));
});

test('character gold previews and starting balances apply the Tuco exception and preserve the Sheriff bonus', () => {
  const candidates = [['Paul Regret', 2], ['Bart Cassidy', 1], ['Madam Yto', 0], ['Tuco Franziskaner', 0]];
  for (let sheriff = 0; sheriff < candidates.length; sheriff++) {
    const game = new Game(names.slice(0, 4), { goldRush: true, valleyOfShadow: true });
    const choices = [...candidates.slice(sheriff), ...candidates.slice(0, sheriff)];
    for (const [name, bonus] of choices) {
      const p = game.players[game.pending.player];
      game.pending.options = [name];
      assert.equal(game.viewFor(p.name).pending.goldBonuses[name], bonus);
      game.act(p.name, { type: 'chooseCharacter', character: name });
    }
    const bonuses = new Map(choices);
    for (const p of game.viewFor('spectator').players) {
      assert.equal(p.gold, bonuses.get(p.char) + (p.role === 'Sheriff' ? 2 : 0));
    }
  }
});

test('purchases validate funds, refill the offer, replace black equipment and resolve brown cards immediately', () => {
  const { game, actor, target } = setup();
  actor.gold = 0;
  assert.throws(() => buy(game, actor, 'Rucksack', 'equip'), /đủ vàng/);
  assert.equal(actor.goldEquipment, null);
  assert.equal(game.goldRush.shop.length, 3);
  assert.ok(!game.viewFor('spectator').transfers.some(({ from }) => from === 'goldShop'));
  actor.gold = 8;
  const belt = buy(game, actor, 'Gun Belt', 'equip');
  assert.equal(game.handLimit(actor), 8);
  const bag = buy(game, actor, 'Rucksack', 'equip');
  assert.equal(actor.goldEquipment, bag);
  assert.ok(game.goldRush.discard.includes(belt));
  actor.hp--;
  const shot = buy(game, actor, 'Shot', 'heal', actor);
  assert.equal(actor.hp, actor.maxHp);
  assert.equal(actor.goldEquipment, bag);
  assert.ok(game.goldRush.discard.includes(shot));
  assert.equal(actor.gold, 2);
  target.goldEquipment = game.goldRush.discard.splice(game.goldRush.discard.indexOf(belt), 1)[0];
  const wanted = buy(game, actor, 'Wanted', 'wanted', target);
  assert.equal(target.wanted, wanted);
  assert.equal(target.goldEquipment, belt);
  assert.ok(!game.goldRush.discard.includes(belt));
  assert.equal(actor.gold, 0);
  assert.equal(game.goldRush.shop.length, 3);
  const publicView = game.viewFor('spectator');
  assert.equal(publicView.players[game.idx(target.name)].wanted, wanted);
  assert.equal(publicView.players[game.idx(target.name)].goldEquipment, belt);
  assert.equal(publicView.goldRush.deck, undefined);
  const purchases = publicView.transfers.filter(({ from }) => from === 'goldShop');
  assert.deepEqual(purchases.map(({ cards }) => cards[0]), [belt, bag, shot, wanted]);
  assert.ok(purchases.every(({ to }) => to === game.idx(actor.name)));
});

test('Gold Rush purchase clips are public and play once after a successful purchase', () => {
  for (const [name, effect, clip] of [
    ['Bottle', 'heal', 'bottle'], ['Gold Rush', 'extra', 'goldrush'],
    ['Rhum', 'rhum', 'rhum'], ['Union Pacific', 'draw', 'unionpacific'],
  ]) {
    const { game, actor } = setup();
    actor.hp--;
    actor.gold = 0;
    const before = game.soundSeq;
    assert.throws(() => buy(game, actor, name, effect), /đủ vàng/);
    assert.equal(game.soundSeq, before);
    actor.gold = 5;
    buy(game, actor, name, effect);
    assert.deepEqual(game.viewFor(null).sounds.filter((cue) => cue.seq > before).flatMap((cue) => cue.files), [clip]);
    assert.ok(SOUND_FILES.has(`${clip}.mp3`));
  }
});

test('Shot plays the Beer clip for self-healing and samples Whiskey clips for others', (t) => {
  const rng = t.mock.method(Math, 'random', () => 0);
  for (const [self, sample, clip] of [[true, 0, 'beerdrink'], [false, 0, 'whiskey1'], [false, .99, 'whiskey2']]) {
    const { game, actor, target } = setup();
    const patient = self ? actor : target;
    patient.hp--;
    actor.gold = 1;
    rng.mock.mockImplementation(() => sample);
    const before = game.soundSeq;
    buy(game, actor, 'Shot', 'heal', patient);
    assert.equal(patient.hp, patient.maxHp);
    assert.deepEqual(game.viewFor(null).sounds.filter((cue) => cue.seq > before).flatMap((cue) => cue.files), [clip]);
  }
});

test('buying another player’s equipment transfers gold and ownership exactly once', () => {
  const { game, actor, target } = setup();
  actor.gold = 8;
  const belt = buy(game, actor, 'Gun Belt', 'equip');
  const charm = nextGoldCard(game, 'Lucky Charm');
  target.goldEquipment = game.drawGoldCard();
  assert.equal(target.goldEquipment, charm);
  const wanted = buy(game, actor, 'Wanted', 'wanted', target);
  assert.deepEqual(game.viewFor(actor.name).me.goldEquipmentOffers, [{ target: target.name, id: charm.id, price: charm.price }]);
  assert.equal(game.viewFor(target.name).me.goldEquipmentOffers, undefined);

  const action = { type: 'buyPlayerGoldEquipment', target: target.name, cardId: charm.id };
  assert.throws(() => game.act(target.name, action), /Chưa đến lượt/);
  assert.throws(() => game.act(actor.name, { ...action, target: actor.name, cardId: belt.id }), /không còn ở trước mặt/);
  assert.throws(() => game.act(actor.name, { ...action, cardId: belt.id }), /không còn ở trước mặt/);
  assert.throws(() => game.act(actor.name, { ...action, cardId: wanted.id }), /không còn ở trước mặt/);
  actor.gold = charm.price - 1;
  const sellerGold = target.gold;
  assert.throws(() => game.act(actor.name, action), /đủ vàng/);
  assert.equal(actor.gold, charm.price - 1);
  assert.equal(target.gold, sellerGold);
  assert.equal(actor.goldEquipment, belt);
  assert.equal(target.goldEquipment, charm);

  actor.gold = charm.price;
  const shop = game.goldRush.shop.slice();
  game.act(actor.name, action);
  assert.equal(actor.gold, 0);
  assert.equal(target.gold, sellerGold + charm.price);
  assert.equal(actor.goldEquipment, charm);
  assert.equal(target.goldEquipment, null);
  assert.equal(target.wanted, wanted);
  assert.deepEqual(game.goldRush.shop, shop);
  assert.ok(game.goldRush.discard.includes(belt));
  assert.ok(!game.goldRush.discard.includes(charm));
  assert.deepEqual(game.viewFor(actor.name).me.goldEquipmentOffers, []);
  assert.throws(() => game.act(actor.name, action), /không còn ở trước mặt/);
  assert.equal(target.gold, sellerGold + charm.price);
});

test('Gold Rush blocks Bandidos for everyone and Jail for non-Sheriffs until the second Sheriff turn', () => {
  const { game, actor: sheriff, target } = setup({ valleyOfShadow: true });
  clearHands(game);
  const other = game.players[game.nextAlive(game.idx(target.name))];
  const play = (p, card, t) => game.act(p.name, { type: 'play', cardId: card.id, target: t?.name });
  const bandidos = deal(game, sheriff, 'Bandidos');
  const jail = deal(game, sheriff, 'Jail');
  assert.equal(game.roundNumber, 1);
  assert.match(game.viewFor(sheriff.name).me.openingRestrictions.Bandidos, /vòng 2/);
  assert.equal(game.viewFor(sheriff.name).me.openingRestrictions.Jail, undefined);
  assert.throws(() => play(sheriff, bandidos), /Bandidos chỉ được dùng từ vòng 2/);
  play(sheriff, jail, target);
  assert.ok(target.eq.includes(jail));
  assert.ok(sheriff.hand.includes(bandidos));
  game.timeout();
  nextCheckCard(game, 'H');
  game.timeout();
  game.timeout();
  const secondJail = deal(game, target, 'Jail');
  assert.throws(() => play(target, secondJail, other), /chỉ Sheriff được đánh Jail/);
  assert.ok(target.hand.includes(secondJail));
  game.toDiscard(game.takeFromHand(sheriff, bandidos.id));
  const bandidosAgain = deal(game, target, 'Bandidos');
  assert.throws(() => play(target, bandidosAgain), /Bandidos chỉ được dùng từ vòng 2/);
  clearHands(game);
  while (game.roundNumber === 1) game.timeout();
  assert.equal(game.players[game.turn], sheriff);
  assert.equal(game.viewFor(sheriff.name).me.openingRestrictions, undefined);
  game.timeout();
  game.timeout();
  game.timeout();
  play(target, deal(game, target, 'Jail'), other);
  play(target, deal(game, target, 'Bandidos'));
  assert.equal(game.mass?.card.name, 'Bandidos');
});

test('each player can exchange one Jail for a different card in their own first turn', () => {
  for (const goldRush of [false, true]) {
    const { game, actor, target } = setup({ goldRush });
    clearHands(game);
    const jail = deal(game, actor, 'Jail');
    const otherJail = deal(game, actor, 'Jail');
    const targetJail = deal(game, target, 'Jail');
    const returned = (p, card) => game.act(p.name, { type: 'returnJail', cardId: card.id });
    const replacement = game.deck.at(-1);
    const deckSize = game.deck.length;
    const transferSeq = game.transferSeq;

    assert.deepEqual(game.viewFor(actor.name).me.returnableJailIds, [jail.id, otherJail.id]);
    assert.deepEqual(game.viewFor(target.name).me.returnableJailIds, []);
    assert.throws(() => returned(target, targetJail), /Chưa đến lượt/);
    assert.throws(() => returned(actor, replacement), /Jail trên tay/);
    returned(actor, jail);
    assert.deepEqual(actor.hand, [otherJail, replacement]);
    assert.equal(game.deck.length, deckSize);
    assert.ok(game.deck.includes(jail));
    assert.deepEqual(game.viewFor(actor.name).me.returnableJailIds, []);
    const privateDraw = game.viewFor(actor.name).transfers.find(({ seq }) => seq > transferSeq);
    assert.deepEqual(privateDraw.cards, [replacement]);
    assert.deepEqual(game.viewFor(target.name).transfers.find(({ seq }) => seq === privateDraw.seq).cards, [null]);
    assert.throws(() => returned(actor, otherJail), /Jail trên tay/);

    game.act(actor.name, { type: 'endTurn' });
    assert.deepEqual(game.viewFor(target.name).me.returnableJailIds, []);
    game.timeout();
    assert.ok(game.viewFor(target.name).me.returnableJailIds.includes(targetJail.id));
    returned(target, targetJail);
    assert.ok(game.deck.includes(targetJail));
  }
});

test('a Gold Rush extra turn does not reopen an unused Jail exchange', () => {
  const { game, actor } = setup();
  clearHands(game);
  actor.gold = 5;
  const jail = deal(game, actor, 'Jail');
  assert.deepEqual(game.viewFor(actor.name).me.returnableJailIds, [jail.id]);
  buy(game, actor, 'Gold Rush', 'extra');
  game.timeout();
  assert.equal(game.roundNumber, 1);
  assert.equal(game.players[game.turn], actor);
  assert.deepEqual(game.viewFor(actor.name).me.returnableJailIds, []);
  assert.throws(() => game.act(actor.name, { type: 'returnJail', cardId: jail.id }), /lượt đầu/);
});

test('spending all gold on lethal damage keeps one life and resumes the queued attack', () => {
  const { game, actor, target } = setup();
  clearHands(game);
  target.hp = 1;
  target.gold = 3;
  const card = deal(game, actor, 'Gatling');
  game.act(actor.name, { type: 'play', cardId: card.id });
  game.act(target.name, { type: 'take' });
  const ti = game.idx(target.name);
  assert.deepEqual(game.viewFor(target.name).pending, { type: 'goldSave', player: ti });
  assert.equal(target.alive, true);
  assert.equal(target.gold, 3);
  assert.equal(game.mass.targets[0].res, null);
  assert.throws(() => game.act(actor.name, { type: 'goldSave' }), /Chưa đến lượt bạn phản hồi/);
  game.act(target.name, { type: 'goldSave' });
  assert.equal(target.hp, 1);
  assert.equal(target.gold, 0);
  assert.equal(game.mass.targets[0].res.hurt, 1);
  assert.equal(game.pending?.player, game.nextAlive(ti));
});

test('declining the gold save can still use Beer and timing out without a save eliminates the player', () => {
  for (const keepBeer of [true, false]) {
    const { game, actor, target } = setup();
    clearHands(game);
    target.hp = 1;
    target.gold = 2;
    if (keepBeer) deal(game, target, 'Beer');
    const card = deal(game, actor, 'Bang');
    game.act(actor.name, { type: 'play', cardId: card.id, target: target.name });
    game.act(target.name, { type: 'take' });
    assert.equal(game.pending?.type, 'goldSave');
    if (keepBeer) game.act(target.name, { type: 'take' });
    else game.timeout();
    assert.equal(target.alive, keepBeer);
    assert.equal(target.gold, 2);
    assert.equal(game.pending, null);
  }
});

test('forfeiting during the gold save completes the hit and advances the group attack', () => {
  const { game, actor, target } = setup();
  clearHands(game);
  target.hp = 1;
  target.gold = 2;
  const card = deal(game, actor, 'Gatling');
  game.act(actor.name, { type: 'play', cardId: card.id });
  game.act(target.name, { type: 'take' });
  assert.equal(game.pending?.type, 'goldSave');
  const next = game.nextAlive(game.idx(target.name));
  game.forfeit(target.name);
  assert.equal(target.alive, false);
  assert.equal(target.forfeited, true);
  assert.deepEqual(game.mass.targets[0].res, { dead: true });
  assert.equal(game.pending?.player, next);
});

test('gold cannot prevent death without gold, after the opening round, or with Gold Rush off', () => {
  for (const [goldRush, nextRound, gold] of [[true, false, 0], [true, true, 2], [false, false, 2]]) {
    const { game, actor, target } = setup({ goldRush });
    if (nextRound) {
      while (game.roundNumber === 1) game.timeout();
      game.timeout();
    }
    clearHands(game);
    target.hp = 1;
    if (goldRush) target.gold = gold;
    const card = deal(game, actor, 'Bang');
    game.act(actor.name, { type: 'play', cardId: card.id, target: target.name });
    game.act(target.name, { type: 'take' });
    assert.equal(game.pending, null);
    assert.equal(target.alive, false);
  }
});

test('gold can save a player from Rattlesnake and resumes their first draw phase', () => {
  const { game, actor, target } = setup({ valleyOfShadow: true });
  clearHands(game);
  target.hp = 1;
  target.gold = 1;
  const snake = deal(game, actor, 'Rattlesnake');
  game.act(actor.name, { type: 'play', cardId: snake.id, target: target.name });
  game.timeout();
  nextCheckCard(game, 'S');
  game.timeout();
  assert.equal(game.pending?.type, 'goldSave');
  game.act(target.name, { type: 'goldSave' });
  assert.equal(target.hp, 1);
  assert.equal(target.gold, 0);
  assert.equal(game.pending?.type, 'draw');
  assert.equal(game.pending.player, game.idx(target.name));
});

test('damage credits each lost point, excludes self and neutral damage, and stacks with Wanted and Simeon', () => {
  const { game, actor, target } = setup();
  const pi = game.idx(actor.name), ti = game.idx(target.name);
  const startingGold = actor.gold;
  const targetGold = target.gold;
  const other = game.players.find((p) => p !== actor && p !== target);
  target.role = 'Outlaw';
  target.char = 'Simeon Picos';
  game.damage(ti, 2, pi);
  game.damage(game.idx(other.name), 1, pi);
  game.damage(pi, 1, pi);
  game.damage(pi, 1, null);
  assert.equal(actor.gold, startingGold + 3);
  assert.equal(target.gold, targetGold + 2);
  const wanted = buy(game, actor, 'Wanted', 'wanted', target);
  const belt = nextGoldCard(game, 'Gun Belt');
  target.goldEquipment = game.drawGoldCard();
  target.hp = 1;
  game.toDiscard(...target.hand);
  target.hand = [];
  const before = actor.hand.length;
  game.damage(ti, 2, pi);
  assert.equal(game.pending?.type, 'goldSave');
  assert.equal(actor.hand.length, before);
  game.act(target.name, { type: 'take' });
  assert.equal(actor.gold, startingGold + 3);
  assert.equal(target.gold, targetGold + 3);
  assert.equal(actor.hand.length, before + 5);
  assert.equal(target.goldEquipment, null);
  assert.equal(target.wanted, null);
  assert.ok(game.goldRush.discard.includes(belt));
  assert.ok(game.goldRush.discard.includes(wanted));
});

test('Sheriff and Deputy win immediately when their remaining opponents are Ghosts', () => {
  const { game, actor: sheriff } = setup({ dodgeCity: true, valleyOfShadow: true });
  clearHands(game);
  const deputy = game.players.find((p) => p.role === 'Deputy');
  const renegade = game.players.find((p) => p.role === 'Renegade');
  const [outlawGhost, lastOutlaw, ...others] = game.players.filter((p) => p.role === 'Outlaw');
  const ghosts = [outlawGhost, renegade];
  const anchors = ghosts.map((p) => {
    game.kill(game.idx(p.name), null);
    const card = deal(game, sheriff, 'Ghost');
    game.act(sheriff.name, { type: 'play', cardId: card.id, target: p.name });
    return card;
  });
  for (const p of others) game.kill(game.idx(p.name), null);
  assert.equal(game.winner, null);
  assert.ok(ghosts.every((p) => p.alive && p.ghost));

  const held = deal(game, outlawGhost, 'Beer');
  const green = deal(game, outlawGhost, 'Iron Plate');
  outlawGhost.eq.push(game.takeFromHand(outlawGhost, green.id));
  outlawGhost.coolingGreen.add(green.id);
  const boots = nextGoldCard(game, 'Boots');
  outlawGhost.goldEquipment = game.drawGoldCard();
  sheriff.gold = 2;
  const wanted = buy(game, sheriff, 'Wanted', 'wanted', renegade);

  lastOutlaw.hp = 1;
  lastOutlaw.gold = 0;
  const bang = deal(game, sheriff, 'Bang');
  game.act(sheriff.name, { type: 'play', cardId: bang.id, target: lastOutlaw.name });
  game.act(lastOutlaw.name, { type: 'take' });

  const view = game.viewFor(sheriff.name);
  assert.equal(view.winner, 'Sheriff');
  assert.equal(view.phase, 'over');
  assert.equal(view.pending, null);
  assert.equal(game.queue.length, 0);
  assert.deepEqual(new Set(view.players.filter((p) => p.alive).map((p) => p.name)), new Set([sheriff.name, deputy.name]));
  for (const p of ghosts) {
    assert.equal(p.ghost, false);
    assert.equal(p.hand.length + p.eq.length + p.coolingGreen.size, 0);
    assert.equal(p.goldEquipment, null);
    assert.equal(p.wanted, null);
  }
  assert.ok([...anchors, held, green].every((card) => game.discard.includes(card)));
  assert.ok([boots, wanted].every((card) => game.goldRush.discard.includes(card)));
  assert.equal(game.stats[game.idx(sheriff.name)].kills, 1);
});

test('Knife, Tomahawk and Howitzer earn one gold per player actually hit', () => {
  for (const name of ['Knife', 'Tomahawk', 'Howitzer']) {
    const { game, actor, target } = setup({ dodgeCity: true, valleyOfShadow: true });
    const startingGold = actor.gold;
    clearHands(game);
    const card = deal(game, actor, name);
    const pi = game.idx(actor.name);
    const green = name !== 'Tomahawk';
    if (green) {
      game.act(actor.name, { type: 'play', cardId: card.id });
      game.timeout();
      while (game.turn !== pi) game.timeout();
      game.timeout();
      clearHands(game);
    }
    game.act(actor.name, { type: green ? 'activate' : 'play', cardId: card.id, target: target.name });
    assert.equal(actor.gold, startingGold);
    const hitCount = name === 'Howitzer' ? game.players.length - 1 : 1;
    for (let i = 1; i <= hitCount; i++) {
      game.act(game.players[game.pending.player].name, { type: 'take' });
      assert.equal(actor.gold, startingGold + i, name);
    }
    assert.equal(game.pending, null);
  }
});

test('Aim pays two gold for a full hit and pays only for life lost after a save, dodge or overkill', () => {
  for (const [response, expected] of [['take', 2], ['Saved!', 1], ['Missed', 0], ['overkill', 1]]) {
    const { game, actor, target } = setup({ valleyOfShadow: true });
    const startingGold = actor.gold;
    clearHands(game);
    const aim = deal(game, actor, 'Aim');
    const bang = deal(game, actor, 'Bang');
    const saver = game.players[game.nextAlive(game.idx(target.name))];
    const save = response === 'Saved!' && deal(game, saver, 'Saved!');
    const dodge = response === 'Missed' && deal(game, target, 'Missed');
    if (response === 'overkill') { target.hp = 1; target.gold = 0; }
    game.act(actor.name, { type: 'play', cardId: aim.id, bangCardId: bang.id, target: target.name });
    assert.equal(actor.gold, startingGold);
    if (save) game.act(saver.name, { type: 'saved', target: target.name, cardId: save.id, from: 'deck' });
    else if (dodge) game.act(target.name, { type: 'respond', cardId: dodge.id });
    else game.act(target.name, { type: 'take' });
    assert.equal(actor.gold, startingGold + expected, response);
  }
});

test('Dynamite and Rattlesnake deal damage without paying damage gold to another player', () => {
  for (const [name, lost] of [['Dynamite', 3], ['Rattlesnake', 1]]) {
    const { game, actor, target } = setup({ valleyOfShadow: true });
    clearHands(game);
    const hazard = deal(game, actor, name);
    if (name === 'Rattlesnake') game.act(actor.name, { type: 'play', cardId: hazard.id, target: target.name });
    else target.eq.push(actor.hand.pop());
    game.timeout();
    assert.equal(game.pending.kind, name);
    const i = game.deck.findIndex(({ suit, rank }) => suit === 'S' && /^[2-9]$/.test(rank));
    assert.notEqual(i, -1);
    game.deck.push(...game.deck.splice(i, 1));
    const before = target.hp;
    const startingGold = game.players.map((p) => p.gold);
    game.act(target.name, { type: 'checkDraw' });
    assert.equal(target.hp, Math.max(before - lost, 0));
    assert.deepEqual(game.players.map((p) => p.gold), startingGold);
  }
});

test('Pickaxe completes Dutch Will’s draw after a private choice, and a Gold Rush card grants another turn', () => {
  const { game, actor } = setup();
  actor.char = 'Dutch Will';
  actor.gold = 9;
  buy(game, actor, 'Pickaxe', 'equip');
  actor.hp--;
  game.toDiscard(...actor.hand);
  actor.hand = [];
  const priorTurn = game.turnNumber;
  buy(game, actor, 'Gold Rush', 'extra');
  assert.equal(actor.hp, actor.maxHp);
  assert.equal(game.players[game.turn], actor);
  assert.equal(game.turnNumber, priorTurn + 1);
  assert.equal(game.roundNumber, 1);
  assert.match(game.viewFor(actor.name).me.openingRestrictions.Bandidos, /vòng 2/);
  game.act(actor.name, { type: 'drawChoice', from: 'deck' });
  assert.equal(game.viewFor('spectator').pending.cards, undefined);
  const [discard, keep] = game.viewFor(actor.name).pending.cards;
  assert.throws(() => game.act(actor.name, { type: 'goldDutch', cardId: game.deck.at(-1).id }), /Chọn một trong hai lá/);
  game.act(actor.name, { type: 'goldDutch', cardId: discard.id });
  assert.equal(actor.gold, 1);
  assert.equal(actor.hand.length, 2);
  assert.ok(actor.hand.includes(keep));
  assert.ok(game.discard.includes(discard));
  game.timeout();
  while (game.turn !== game.idx(actor.name)) game.timeout();
  assert.equal(game.roundNumber, 2);
  assert.equal(game.viewFor(actor.name).me.openingRestrictions, undefined);
});

test('the Gold Rush purchase response preserves discard mode when the room update arrives first', async () => {
  const { game, actor } = setup();
  actor.gold = 5;
  game.give(actor, actor.maxHp + 3 - actor.hand.length);
  const card = offer(game, 'Gold Rush');
  const option = game.goldOptions(game.idx(actor.name), card)[0];
  const view = game.viewFor(actor.name);
  const ui = { mode: { kind: 'goldBuy', cardId: card.id }, selected: [] };
  const button = { dataset: { act: 'buyGold' } };
  const main = { querySelector: () => null, querySelectorAll: (selector) => selector === '[data-act]' ? [button] : [] };
  let acknowledgePurchase;
  const response = new Promise((resolve) => { acknowledgePurchase = resolve; });
  const context = {
    view, ui, run: (fn) => fn,
    $: (selector) => selector === '#mainArea' ? main : selector === '#goldOption' ? { value: option.id } : null,
    sendAction(action) {
      game.act(actor.name, action);
      const pending = game.viewFor(actor.name).pending;
      assert.equal(pending.type, 'goldExtraDiscard');
      assert.equal(pending.count, 3);
      ui.mode = { kind: pending.type };
      return response;
    },
  };
  const source = readFileSync(join(__dirname, '../public/app.js'), 'utf8');
  const bind = source.slice(source.indexOf('function bindGame('), source.indexOf('function chooseTargetCard('));
  vm.runInNewContext(`${bind}\nbindGame(view, view.me.index, view.players[view.me.index], true, false)`, context);
  const purchase = button.onclick();
  const discardMode = ui.mode;
  acknowledgePurchase();
  await purchase;
  assert.equal(ui.mode, discardMode);
});

test('Don Bell gets an extra turn only on hearts and skips the check at the end of the extra turn', () => {
  for (const suit of ['H', 'D', 'C', 'S']) {
    const { game, actor } = setup();
    actor.char = 'Don Bell';
    const card = nextCheckCard(game, suit);
    const next = game.nextAlive(game.turn);
    game.timeout();
    const extra = suit === 'H';
    assert.equal(game.lastCheck.kind, 'Don Bell');
    assert.equal(game.lastCheck.cards[0], card);
    assert.equal(game.lastCheck.ok, extra);
    assert.equal(game.turn, extra ? game.idx(actor.name) : next);
    if (extra) {
      assert.equal(game.roundNumber, 1);
      assert.equal(game.goldOpeningRound(), true);
      game.timeout();
      const checkSeq = game.lastCheck.seq;
      const remaining = nextCheckCard(game, 'H');
      game.timeout();
      assert.equal(game.turn, next);
      assert.equal(game.lastCheck.seq, checkSeq);
      assert.equal(game.deck.at(-1), remaining);
    }
  }
});

test('Don Bell skips the check after a Gold Rush card turn or when Jail skips his turn', () => {
  const { game, actor, target } = setup();
  actor.char = 'Don Bell';
  actor.gold = 5;
  game.toDiscard(...actor.hand);
  actor.hand = [];
  buy(game, actor, 'Gold Rush', 'extra');
  game.timeout();
  nextCheckCard(game, 'H');
  game.timeout();
  assert.equal(game.turn, game.idx(target.name));
  assert.equal(game.lastCheck, undefined);
  target.char = 'Don Bell';
  target.eq = [deal(game, target, 'Jail')];
  target.hand.pop();
  game.startTurn();
  nextCheckCard(game, 'D');
  const next = game.nextAlive(game.turn);
  game.act(target.name, { type: 'checkDraw' });
  assert.equal(game.lastCheck.kind, 'Jail');
  assert.equal(game.turn, next);
});

test('Bottle still grants an extra shot before or after Ringer spends his regular Bang on Gatling', () => {
  for (const bottleFirst of [false, true]) {
    const { game, actor, target } = setup({ valleyOfShadow: true });
    actor.char = 'Der Spot-Burst Ringer';
    actor.gold = 8;
    const bang = deal(game, actor, 'Bang');
    const resolve = () => {
      while (game.pending) game.act(game.players[game.pending.player].name, { type: 'take' });
    };
    const buyShot = () => {
      buy(game, actor, 'Bottle', 'shoot', target);
      resolve();
    };
    if (bottleFirst) {
      buyShot();
      assert.equal(game.bangsPlayed, 0);
    }
    const before = actor.gold;
    const hits = game.living().length - 1;
    game.act(actor.name, { type: 'skill', cardIds: [bang.id] });
    resolve();
    assert.equal(actor.gold, before + hits);
    if (!bottleFirst) buyShot();
    assert.equal(game.bangsPlayed, 1);
    assert.equal(game.activeSkill(actor), null);
  }
});

test('Apache Kid and Calumet ignore Ringer’s diamond Gatling while Lucky Charm earns gold on a hit', () => {
  for (const [suit, gatling] of [['D', true], ['C', true], ['D', false]]) {
    const { game, actor, target: charmHolder } = setup({ dodgeCity: true, valleyOfShadow: true });
    const [apache, calumetHolder] = game.players.filter((p) => p !== actor && p !== charmHolder);
    actor.char = 'Der Spot-Burst Ringer';
    apache.char = 'Apache Kid';
    nextGoldCard(game, 'Lucky Charm');
    charmHolder.goldEquipment = game.drawGoldCard();
    nextGoldCard(game, 'Calumet');
    calumetHolder.goldEquipment = game.drawGoldCard();
    const bang = deal(game, actor, 'Bang', suit);
    const targets = gatling ? game.players.filter((p) => p !== actor && (suit !== 'D' || (p !== apache && p !== calumetHolder))) : [charmHolder];
    const before = game.players.map(({ hp }) => hp);
    const gold = charmHolder.gold;
    const ringerGold = actor.gold;
    const action = gatling ? { type: 'skill', cardIds: [bang.id] } : { type: 'play', cardId: bang.id, target: charmHolder.name };
    game.act(actor.name, action);
    const responders = [];
    while (game.pending) {
      const player = game.players[game.pending.player];
      responders.push(player);
      game.act(player.name, { type: 'take' });
    }
    assert.equal(responders.length, targets.length);
    assert.deepEqual(new Set(responders), new Set(targets));
    assert.deepEqual(game.players.map(({ hp }) => hp), before.map((hp, i) => hp - Number(targets.includes(game.players[i]))));
    assert.equal(charmHolder.gold, gold + 1);
    assert.equal(actor.gold, ringerGold + targets.length);
    assert.equal(game.bangsPlayed, 1);
  }
});

test('Jacky Murieta can pay for several shots after a regular Bang and cannot shoot beyond range', () => {
  const { game, actor, target } = setup();
  const ti = game.idx(target.name), pi = game.idx(actor.name);
  actor.char = 'Jacky Murieta';
  actor.gold = 5;
  const bang = deal(game, actor, 'Bang');
  game.act(actor.name, { type: 'play', cardId: bang.id, target: target.name });
  game.act(target.name, { type: 'take' });
  const other = game.nextAlive(ti);
  const skill = (i) => game.act(actor.name, { type: 'goldSkill', skill: 'jacky', option: `shoot:${i}:` });
  assert.ok(game.distance(pi, other) > game.range(actor));
  assert.throws(() => skill(other), /Không thể dùng kỹ năng/);
  assert.equal(actor.gold, 6);
  const miss = deal(game, target, 'Missed');
  const hand = actor.hand.length;
  skill(ti);
  game.act(target.name, { type: 'respond', cardId: miss.id });
  skill(ti);
  game.act(target.name, { type: 'take' });
  assert.equal(actor.gold, 3);
  assert.equal(actor.hand.length, hand);
  assert.equal(game.bangsPlayed, 1);
  assert.equal(target.hp, target.maxHp - 2);
});

test('Josh McCloud can assign a second Wanted to a different player and resolve brown cards', () => {
  const { game, actor, target } = setup();
  actor.char = 'Josh McCloud';
  actor.gold = 6;
  const wanted = buy(game, actor, 'Wanted', 'wanted', actor);
  const nextWanted = nextGoldCard(game, 'Wanted');
  const buyHidden = () => game.act(actor.name, { type: 'goldSkill', skill: 'josh' });
  buyHidden();
  const { options } = game.viewFor(actor.name).pending;
  assert.equal(game.pending.card, nextWanted);
  assert.ok(!options.some((option) => option.target === game.idx(actor.name)));
  game.act(actor.name, { type: 'goldChoice', option: options.find((option) => option.target === game.idx(target.name)).id });
  assert.equal(actor.wanted, wanted);
  assert.equal(target.wanted, nextWanted);
  actor.hp--;
  const bottle = nextGoldCard(game, 'Bottle');
  const beforeBottle = game.soundSeq;
  buyHidden();
  assert.equal(actor.gold, 0);
  assert.equal(game.pending.card, bottle);
  assert.equal(game.viewFor('spectator').pending.options, undefined);
  assert.equal(game.soundSeq, beforeBottle);
  game.act(actor.name, { type: 'goldChoice', option: 'heal::' });
  assert.equal(actor.hp, actor.maxHp);
  assert.equal(actor.wanted, wanted);
  assert.equal(actor.goldEquipment, null);
  assert.ok(game.goldRush.discard.includes(bottle));
  assert.deepEqual(game.viewFor(null).sounds.at(-1).files, ['bottle']);
});

test('Josh must confirm Bottle even when healing is its only legal effect', () => {
  const { game, actor } = setup();
  actor.char = 'Josh McCloud';
  actor.gold = 2;
  actor.hp--;
  for (const p of game.players.filter((p) => p !== actor)) p.char = 'Paul Regret';
  const bottle = nextGoldCard(game, 'Bottle');
  game.act(actor.name, { type: 'goldSkill', skill: 'josh' });
  assert.equal(game.pending?.card, bottle);
  assert.deepEqual(game.viewFor(actor.name).pending.options.map(({ id }) => id), ['heal::']);
  assert.equal(actor.hp, actor.maxHp - 1);
  game.act(actor.name, { type: 'goldChoice', option: 'heal::' });
  assert.equal(actor.hp, actor.maxHp);
});

test('Madam Yto draws for Beer used to heal or earn gold, including her own Beer, and ignores Bottle', () => {
  const { game, actor, target } = setup();
  target.char = 'Madam Yto';
  const count = target.hand.length;
  actor.hp--;
  const healingBeer = deal(game, actor, 'Beer');
  game.act(actor.name, { type: 'play', cardId: healingBeer.id });
  assert.equal(target.hand.length, count + 1);
  actor.hp--;
  actor.gold = 2;
  buy(game, actor, 'Bottle', 'heal');
  assert.equal(target.hand.length, count + 1);
  const trade = deal(game, actor, 'Beer');
  game.act(actor.name, { type: 'play', cardId: trade.id, forGold: true });
  assert.equal(target.hand.length, count + 2);
  game.timeout();
  game.timeout();
  const ownBeer = deal(game, target, 'Beer');
  const before = target.hand.length;
  const startingGold = target.gold;
  game.act(target.name, { type: 'play', cardId: ownBeer.id, forGold: true });
  assert.equal(target.gold, startingGold + 1);
  assert.equal(target.hand.length, before);
});

test('Pretty Luzena can buy a one-gold card for free once per turn and can still pay full price', () => {
  const { game, actor } = setup();
  actor.char = 'Pretty Luzena';
  actor.gold = 0;
  actor.hp -= 2;
  buy(game, actor, 'Shot', 'heal', actor, true);
  assert.equal(actor.gold, 0);
  assert.throws(() => buy(game, actor, 'Shot', 'heal', actor, true), /Không thể giảm giá/);
  actor.gold = 1;
  buy(game, actor, 'Shot', 'heal', actor);
  assert.equal(actor.gold, 0);
  assert.equal(actor.hp, actor.maxHp);
  const pi = game.idx(actor.name);
  game.timeout();
  while (game.turn !== pi) game.timeout();
  game.timeout();
  assert.ok(game.viewFor(actor.name).me.goldBuys.every(({ discount }) => discount));
});

test('Raddie Snake draws twice per turn with his own ability independently of Gold Pan', () => {
  const { game, actor } = setup();
  actor.char = 'Raddie Snake';
  actor.gold = 8;
  buy(game, actor, 'Gold Pan', 'equip');
  const count = actor.hand.length;
  const spend = (skill) => game.act(actor.name, { type: 'goldSkill', skill });
  spend('raddie');
  spend('raddie');
  assert.throws(() => spend('raddie'), /Không thể dùng kỹ năng/);
  spend('pan');
  spend('pan');
  assert.equal(actor.hand.length, count + 4);
  assert.equal(actor.gold, 1);
  const pi = game.idx(actor.name);
  game.timeout();
  while (game.turn !== pi) game.timeout();
  game.timeout();
  spend('raddie');
  assert.equal(actor.gold, 0);
});
