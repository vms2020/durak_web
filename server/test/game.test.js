import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame, publicState, removePlayerFromGame } from '../src/game.js';

function players(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    hand: [],
  }));
}

test('deals six cards to each player and chooses a trump suit', () => {
  const seats = players(4);
  const game = createGame(seats);
  assert.deepEqual(seats.map((player) => player.hand.length), [6, 6, 6, 6]);
  assert.ok(['♠', '♥', '♦', '♣'].includes(game.trumpSuit));
  assert.equal(game.table.length, 0);
  assert.ok(game.deck.length > 0);
});

test('attack action moves a card from hand to the table', () => {
  const seats = players(2);
  const game = createGame(seats);
  const attacker = seats.find((player) => player.id === game.attackerId);
  const card = attacker.hand[0];
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: card.id });
  assert.equal(game.phase, 'defense');
  assert.equal(game.table[0].attack.id, card.id);
  assert.equal(attacker.hand.length, 5);
});

test('throw-in only accepts a rank already present on the table', () => {
  const seats = players(3);
  const game = createGame(seats);
  const attacker = seats.find((player) => player.id === game.attackerId);
  const attackerCard = attacker.hand[0];
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: attackerCard.id });
  const thrower = seats.find((player) => player.id !== game.defenderId && player.id !== attacker.id);
  const matching = thrower.hand.find((card) => card.rank === attackerCard.rank);
  if (matching) {
    applyAction(game, seats, thrower.id, { type: 'throw', cardId: matching.id });
    assert.equal(game.table.length, 2);
  } else {
    const nonMatching = thrower.hand.find((card) => card.rank !== attackerCard.rank);
    assert.throws(() => applyAction(game, seats, thrower.id, { type: 'throw', cardId: nonMatching.id }));
  }
});

test('a defence with a higher card clears the round after all cards are covered', () => {
  const seats = players(2);
  const game = createGame(seats);
  game.trumpSuit = '♠';
  game.deck = [];
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  attacker.hand = [
    { id: '9-♥', rank: '9', value: 9, suit: '♥' },
    { id: '8-♣', rank: '8', value: 8, suit: '♣' },
  ];
  defender.hand = [
    { id: '10-♥', rank: '10', value: 10, suit: '♥' },
    { id: '7-♣', rank: '7', value: 7, suit: '♣' },
  ];
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: '9-♥' });
  applyAction(game, seats, defender.id, { type: 'defend', attackId: game.table[0].id, cardId: '10-♥' });
  assert.throws(() => applyAction(game, seats, defender.id, { type: 'done' }));
  applyAction(game, seats, attacker.id, { type: 'done' });
  assert.equal(game.phase, 'attack');
  assert.equal(game.table.length, 0);
  assert.equal(game.attackerId, defender.id);
  assert.equal(attacker.hand.length, 1);
  assert.equal(defender.hand.length, 1);
});

test('taking cards transfers every attack and cover card to the defender', () => {
  const seats = players(2);
  const game = createGame(seats);
  game.deck = [];
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  attacker.hand = [
    { id: '8-♣', rank: '8', value: 8, suit: '♣' },
    { id: '9-♦', rank: '9', value: 9, suit: '♦' },
  ];
  defender.hand = [
    { id: '6-♣', rank: '6', value: 6, suit: '♣' },
    { id: '7-♦', rank: '7', value: 7, suit: '♦' },
  ];
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: '8-♣' });
  applyAction(game, seats, defender.id, { type: 'take' });
  assert.equal(defender.hand.length, 3);
  assert.ok(defender.hand.some((card) => card.id === '8-♣'));
  assert.equal(game.table.length, 0);
  assert.equal(game.phase, 'attack');
  assert.equal(game.attackerId, attacker.id);
});

test('public state contains only the viewing player hand', () => {
  const seats = players(3);
  const game = createGame(seats);
  const room = { code: 'ABC123', stage: 'game', capacity: 3, hostId: seats[0].id, players: seats, game };
  const snapshot = publicState(room, seats[0].id);
  assert.equal(snapshot.game.hand.length, 6);
  assert.equal(snapshot.players.some((player) => Object.hasOwn(player, 'hand')), false);
});

test('six players receive the complete 36-card deck with no stock left', () => {
  const seats = players(6);
  const game = createGame(seats);
  assert.deepEqual(seats.map((player) => player.hand.length), [6, 6, 6, 6, 6, 6]);
  assert.equal(game.deck.length, 0);
});

test('the face-up trump card is drawn last from the stock', () => {
  const seats = players(2);
  const game = createGame(seats);
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  const trump = { id: '6-♠', rank: '6', value: 6, suit: '♠' };
  game.trumpSuit = '♠';
  game.deck = [trump];
  attacker.hand = [
    { id: '8-♥', rank: '8', value: 8, suit: '♥' },
    { id: '9-♥', rank: '9', value: 9, suit: '♥' },
    { id: '10-♥', rank: '10', value: 10, suit: '♥' },
    { id: 'J-♥', rank: 'J', value: 11, suit: '♥' },
    { id: 'Q-♥', rank: 'Q', value: 12, suit: '♥' },
  ];
  defender.hand = [
    { id: '7-♣', rank: '7', value: 7, suit: '♣' },
    { id: '8-♣', rank: '8', value: 8, suit: '♣' },
    { id: '9-♣', rank: '9', value: 9, suit: '♣' },
    { id: '10-♣', rank: '10', value: 10, suit: '♣' },
    { id: 'J-♣', rank: 'J', value: 11, suit: '♣' },
  ];
  game.roundFirstAttackerId = attacker.id;
  game.attackLimit = 5;
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: '8-♥' });
  applyAction(game, seats, defender.id, { type: 'take' });
  assert.equal(game.deck.length, 0);
  assert.ok(attacker.hand.some((card) => card.id === trump.id) || defender.hand.some((card) => card.id === trump.id));
});

test('a player can throw in a matching rank and the defender remains excluded', () => {
  const seats = players(3);
  const game = createGame(seats);
  game.deck = [];
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  const thrower = seats.find((player) => player.id !== attacker.id && player.id !== defender.id);
  attacker.hand = [
    { id: '6-♠', rank: '6', value: 6, suit: '♠' },
    { id: '7-♣', rank: '7', value: 7, suit: '♣' },
  ];
  defender.hand = [
    { id: '8-♦', rank: '8', value: 8, suit: '♦' },
    { id: '9-♦', rank: '9', value: 9, suit: '♦' },
  ];
  thrower.hand = [
    { id: '6-♥', rank: '6', value: 6, suit: '♥' },
    { id: '9-♣', rank: '9', value: 9, suit: '♣' },
  ];
  applyAction(game, seats, attacker.id, { type: 'attack', cardId: '6-♠' });
  applyAction(game, seats, thrower.id, { type: 'throw', cardId: '6-♥' });
  assert.equal(game.table.length, 2);
  assert.throws(() => applyAction(game, seats, defender.id, { type: 'throw', cardId: '8-♦' }));
  assert.throws(() => applyAction(game, seats, thrower.id, { type: 'throw', cardId: '9-♣' }));
});


test('leaving during a trick removes the player and returns other players’ played cards', () => {
  const seats = players(3);
  const game = createGame(seats);
  game.deck = [];
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  const thrower = seats.find((player) => player.id !== attacker.id && player.id !== defender.id);
  const attackCard = { id: '6-♠', rank: '6', value: 6, suit: '♠' };
  const defenseCard = { id: '7-♠', rank: '7', value: 7, suit: '♠' };
  attacker.hand = [attackCard];
  defender.hand = [defenseCard];
  thrower.hand = [{ id: '8-♥', rank: '8', value: 8, suit: '♥' }];
  game.table = [{ id: 'pair-1', by: attacker.id, attack: attackCard, defense: defenseCard, defendedBy: defender.id }];
  game.phase = 'defense';

  assert.equal(removePlayerFromGame(game, seats, attacker.id), true);
  assert.equal(seats.some((player) => player.id === attacker.id), false);
  assert.equal(game.table.length, 0);
  assert.ok(defender.hand.some((card) => card.id === defenseCard.id));
  assert.equal(game.phase, 'attack');
  assert.equal(game.attackerId, defender.id);
  assert.equal(game.defenderId, thrower.id);
});

test('leaving as defender returns attack cards to their remaining owners', () => {
  const seats = players(3);
  const game = createGame(seats);
  game.deck = [];
  const attacker = seats.find((player) => player.id === game.attackerId);
  const defender = seats.find((player) => player.id === game.defenderId);
  const thrower = seats.find((player) => player.id !== attacker.id && player.id !== defender.id);
  const attackCard = { id: '9-♦', rank: '9', value: 9, suit: '♦' };
  attacker.hand = [];
  defender.hand = [{ id: '6-♣', rank: '6', value: 6, suit: '♣' }];
  game.table = [{ id: 'pair-2', by: attacker.id, attack: attackCard, defense: null, defendedBy: null }];
  game.phase = 'defense';

  removePlayerFromGame(game, seats, defender.id);
  assert.equal(game.table.length, 0);
  assert.ok(attacker.hand.some((card) => card.id === attackCard.id));
  assert.equal(game.phase, 'attack');
  assert.equal(game.attackerId, thrower.id);
  assert.equal(game.defenderId, attacker.id);
});

test('the remaining player wins when everyone else leaves', () => {
  const seats = players(2);
  const game = createGame(seats);
  const departing = seats[0];
  const remaining = seats[1];

  removePlayerFromGame(game, seats, departing.id);
  assert.deepEqual(seats.map((player) => player.id), [remaining.id]);
  assert.equal(game.phase, 'finished');
  assert.equal(game.durakId, null);
  assert.deepEqual(game.winnerIds, [remaining.id]);
  assert.equal(game.draw, false);
});
