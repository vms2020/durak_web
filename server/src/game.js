import { randomInt, randomUUID } from 'node:crypto';

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [
  ['6', 6], ['7', 7], ['8', 8], ['9', 9], ['10', 10],
  ['J', 11], ['Q', 12], ['K', 13], ['A', 14],
];

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeDeck() {
  return SUITS.flatMap((suit) => RANKS.map(([rank, value]) => ({
    id: `${rank}-${suit}`,
    rank,
    value,
    suit,
  })));
}

function playerById(players, playerId) {
  return players.find((player) => player.id === playerId);
}

function stockCount(game) {
  // deck[0] is the face-up trump card and is drawn last.
  return game.deck.length;
}

function isOut(game, player) {
  return stockCount(game) === 0 && player.hand.length === 0;
}

function activePlayers(game, players) {
  return players.filter((player) => !isOut(game, player));
}

function nextActivePlayerId(game, players, fromId) {
  const fromIndex = players.findIndex((player) => player.id === fromId);
  for (let step = 1; step <= players.length; step += 1) {
    const candidate = players[(fromIndex + step + players.length) % players.length];
    if (candidate && !isOut(game, candidate)) return candidate.id;
  }
  return null;
}

function beats(cover, attack, trumpSuit) {
  if (cover.suit === attack.suit) return cover.value > attack.value;
  return cover.suit === trumpSuit && attack.suit !== trumpSuit;
}

function tableRanks(game) {
  const ranks = new Set();
  for (const pair of game.table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

export function createGame(players) {
  const shuffled = shuffle(makeDeck());
  const trumpCard = shuffled[0];
  const deck = [...shuffled];
  const gamePlayers = players;
  for (const player of gamePlayers) player.hand = [];

  for (let cardNumber = 0; cardNumber < 6; cardNumber += 1) {
    for (const player of gamePlayers) {
      const card = deck.pop();
      if (card) player.hand.push(card);
    }
  }

  const trumpCards = gamePlayers.flatMap((player) => player.hand)
    .filter((card) => card.suit === trumpCard.suit)
    .sort((a, b) => a.value - b.value);
  const lowestTrump = trumpCards[0];
  const firstAttacker = gamePlayers.find((player) => player.hand.some((card) => card.id === lowestTrump?.id))
    ?? gamePlayers[0];
  const defenderId = nextActivePlayerId({ deck, table: [] }, gamePlayers, firstAttacker.id);

  return {
    phase: 'attack',
    deck,
    discard: [],
    trumpCard,
    trumpSuit: trumpCard.suit,
    table: [],
    attackerId: firstAttacker.id,
    defenderId,
    roundFirstAttackerId: firstAttacker.id,
    attackLimit: 6,
    winnerIds: [],
    durakId: null,
    draw: false,
    message: `${firstAttacker.name} ходит первым`,
  };
}

function refillHands(game, players) {
  const firstIndex = players.findIndex((player) => player.id === game.roundFirstAttackerId);
  const ordered = players.map((_, offset) => players[(firstIndex + offset) % players.length]);
  const defender = playerById(players, game.defenderId);
  const drawOrder = ordered.filter((player) => player.id !== game.defenderId);
  if (defender) drawOrder.push(defender);

  for (const player of drawOrder) {
    while (player.hand.length < 6 && stockCount(game) > 0) {
      player.hand.push(game.deck.pop());
    }
  }
}

function concludeIfFinished(game, players) {
  const stillInGame = activePlayers(game, players);
  if (stockCount(game) === 0 && stillInGame.length <= 1) {
    game.phase = 'finished';
    game.durakId = stillInGame[0]?.id ?? null;
    game.winnerIds = players.filter((player) => player.id !== game.durakId).map((player) => player.id);
    game.draw = stillInGame.length === 0;
    game.message = game.draw
      ? 'Ничья: все игроки избавились от карт'
      : `${playerById(players, game.durakId)?.name ?? 'Игрок'} остался с картами и проиграл`;
    return true;
  }
  return false;
}

function finishRound(game, players, tookCards) {
  const defender = playerById(players, game.defenderId);
  const cardsOnTable = game.table.flatMap((pair) => pair.defense
    ? [pair.attack, pair.defense]
    : [pair.attack]);

  if (tookCards && defender) {
    defender.hand.push(...cardsOnTable);
  } else {
    game.discard.push(...cardsOnTable);
  }

  const oldDefenderId = game.defenderId;
  const oldAttackerId = game.roundFirstAttackerId;
  game.table = [];
  refillHands(game, players);

  if (concludeIfFinished(game, players)) return;

  const oldDefender = playerById(players, oldDefenderId);
  const nextAttackerId = !tookCards && oldDefender && !isOut(game, oldDefender)
    ? oldDefenderId
    : nextActivePlayerId(game, players, oldDefenderId);
  if (!nextAttackerId) {
    game.phase = 'finished';
    game.draw = true;
    game.message = 'Ничья';
    return;
  }
  const nextDefenderId = nextActivePlayerId(game, players, nextAttackerId);
  if (!nextDefenderId) {
    game.phase = 'finished';
    game.durakId = nextAttackerId;
    game.winnerIds = players.filter((player) => player.id !== nextAttackerId).map((player) => player.id);
    game.message = `${playerById(players, nextAttackerId)?.name ?? 'Игрок'} проиграл`;
    return;
  }

  game.phase = 'attack';
  game.attackerId = nextAttackerId;
  game.defenderId = nextDefenderId;
  game.roundFirstAttackerId = nextAttackerId;
  game.attackLimit = Math.min(6, playerById(players, nextDefenderId).hand.length);
  game.message = tookCards
    ? `${playerById(players, oldDefenderId)?.name} берёт карты. ${playerById(players, nextAttackerId)?.name} ходит`
    : `${playerById(players, oldDefenderId)?.name} отбился. ${playerById(players, nextAttackerId)?.name} ходит`;
  // Keep the old attacker in the message for diagnostics in server logs, not game rules.
  void oldAttackerId;
}

export function removePlayerFromGame(game, players, playerId) {
  const playerIndex = players.findIndex((player) => player.id === playerId);
  if (playerIndex < 0) return false;

  const departingPlayer = players[playerIndex];

  if (game && game.phase !== 'finished') {
    // Cancel the unfinished trick. Cards played by players who stay are
    // returned to their hands; the departing player's cards leave with them.
    for (const pair of game.table) {
      if (pair.by !== playerId) {
        const attacker = playerById(players, pair.by);
        if (attacker) attacker.hand.push(pair.attack);
      }
      if (pair.defense && pair.defendedBy !== playerId) {
        const defender = playerById(players, pair.defendedBy);
        if (defender) defender.hand.push(pair.defense);
      }
    }
    game.table = [];
  }

  players.splice(playerIndex, 1);
  if (!game || game.phase === 'finished' || players.length === 0) {
    if (game?.phase === 'finished') {
      game.winnerIds = game.winnerIds.filter((id) => id !== playerId);
      if (game.durakId === playerId) game.durakId = null;
      game.draw = players.length === 0;
    }
    return true;
  }

  if (players.length === 1) {
    const winner = players[0];
    game.phase = 'finished';
    game.attackerId = null;
    game.defenderId = null;
    game.roundFirstAttackerId = null;
    game.durakId = null;
    game.winnerIds = [winner.id];
    game.draw = false;
    game.message = `${departingPlayer.name} покинул игру. ${winner.name} победил`;
    return true;
  }

  if (concludeIfFinished(game, players)) return true;

  let nextAttackerId = null;
  for (let offset = 0; offset < players.length; offset += 1) {
    const candidate = players[(playerIndex + offset) % players.length];
    if (candidate && !isOut(game, candidate)) {
      nextAttackerId = candidate.id;
      break;
    }
  }
  const nextDefenderId = nextAttackerId
    ? nextActivePlayerId(game, players, nextAttackerId)
    : null;

  if (!nextAttackerId || !nextDefenderId) {
    game.phase = 'finished';
    game.draw = true;
    game.durakId = null;
    game.winnerIds = [];
    game.message = 'Ничья: невозможно продолжить игру';
    return true;
  }

  game.phase = 'attack';
  game.attackerId = nextAttackerId;
  game.defenderId = nextDefenderId;
  game.roundFirstAttackerId = nextAttackerId;
  game.attackLimit = Math.min(6, playerById(players, nextDefenderId).hand.length);
  game.message = `${departingPlayer.name} покинул игру. ${playerById(players, nextAttackerId).name} начинает новую атаку`;
  return true;
}

export function applyAction(game, players, playerId, action) {
  const player = playerById(players, playerId);
  if (!player) throw new Error('Игрок не найден в комнате');
  if (game.phase === 'finished') throw new Error('Игра уже завершена');

  if (action.type === 'attack') {
    if (game.phase !== 'attack' || game.attackerId !== playerId) throw new Error('Сейчас не ваш ход');
    const cardIndex = player.hand.findIndex((card) => card.id === action.cardId);
    if (cardIndex < 0) throw new Error('Эта карта не у вас на руках');
    const [card] = player.hand.splice(cardIndex, 1);
    game.table.push({ id: randomUUID(), by: playerId, attack: card, defense: null, defendedBy: null });
    game.phase = 'defense';
    game.attackLimit = Math.min(6, playerById(players, game.defenderId).hand.length);
    game.message = `${player.name} атакует картой ${card.rank}${card.suit}`;
    return;
  }

  if (game.phase !== 'defense') throw new Error('Сейчас нельзя выполнить это действие');

  if (action.type === 'defend') {
    if (game.defenderId !== playerId) throw new Error('Отбиваться может только защищающийся');
    const pair = game.table.find((item) => item.id === action.attackId);
    if (!pair) throw new Error('Карта атаки уже не на столе');
    if (pair.defense) throw new Error('Эта карта уже отбита');
    const cardIndex = player.hand.findIndex((card) => card.id === action.cardId);
    if (cardIndex < 0) throw new Error('Эта карта не у вас на руках');
    const card = player.hand[cardIndex];
    if (!beats(card, pair.attack, game.trumpSuit)) throw new Error('Этой картой нельзя побить выбранную');
    player.hand.splice(cardIndex, 1);
    pair.defense = card;
    pair.defendedBy = playerId;
    game.message = `${player.name} отбивается картой ${card.rank}${card.suit}`;
    return;
  }

  if (action.type === 'throw') {
    if (game.defenderId === playerId) throw new Error('Защищающийся не может подкидывать');
    if (game.table.length >= game.attackLimit) throw new Error('Достигнут лимит карт на столе');
    const validRanks = tableRanks(game);
    const cardIndex = player.hand.findIndex((card) => card.id === action.cardId);
    if (cardIndex < 0) throw new Error('Эта карта не у вас на руках');
    const card = player.hand[cardIndex];
    if (!validRanks.has(card.rank)) throw new Error('Можно подкинуть только карту совпадающего достоинства');
    player.hand.splice(cardIndex, 1);
    game.table.push({ id: randomUUID(), by: playerId, attack: card, defense: null, defendedBy: null });
    game.message = `${player.name} подкидывает ${card.rank}${card.suit}`;
    return;
  }

  if (action.type === 'take') {
    if (game.defenderId !== playerId) throw new Error('Брать карты может только защищающийся');
    finishRound(game, players, true);
    return;
  }

  if (action.type === 'done') {
    if (game.defenderId === playerId) throw new Error('Защищающийся не может завершить атаку');
    if (game.table.length === 0 || game.table.some((pair) => !pair.defense)) {
      throw new Error('Сначала нужно отбить все карты');
    }
    finishRound(game, players, false);
    return;
  }

  throw new Error('Неизвестное действие');
}

export function publicState(room, viewerId) {
  const viewer = playerById(room.players, viewerId);
  const game = room.game;
  return {
    roomCode: room.code,
    stage: room.stage,
    capacity: room.capacity,
    hostId: room.hostId,
    you: viewerId,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      handCount: player.hand?.length ?? 0,
      online: player.online,
      isHost: player.id === room.hostId,
    })),
    game: game ? {
      phase: game.phase,
      deckCount: stockCount(game),
      trumpCard: game.trumpCard,
      trumpSuit: game.trumpSuit,
      table: game.table,
      attackerId: game.attackerId,
      defenderId: game.defenderId,
      attackLimit: game.attackLimit,
      message: game.message,
      durakId: game.durakId,
      winnerIds: game.winnerIds,
      draw: game.draw,
      hand: viewer?.hand ?? [],
    } : null,
  };
}
