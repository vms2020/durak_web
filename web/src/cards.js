const PIP_LAYOUTS = Object.freeze({
  '6': [2, 2, 2],
  '7': [2, 2, 1, 2],
  '8': [2, 2, 2, 2],
  '9': [2, 2, 1, 2, 2],
  '10': [2, 2, 2, 2, 2],
  A: [1],
});

const SUIT_ASSETS = Object.freeze({
  '♠': 'spades',
  '♥': 'hearts',
  '♦': 'diamonds',
  '♣': 'clubs',
});

const RANK_ASSETS = Object.freeze({
  J: 'jack',
  Q: 'queen',
  K: 'king',
  A: 'ace',
});

const RANK_LABELS = Object.freeze({
  J: 'В',
  Q: 'Д',
  K: 'К',
  A: 'Т',
});

/**
 * Returns the number of suit symbols in each horizontal row of a card.
 * Number cards show exactly their rank; an ace has one central symbol.
 */
export function buildPipRows(rank, suit) {
  const layout = PIP_LAYOUTS[String(rank)];
  if (!layout) return null;
  return layout.map((count) => Array.from({ length: count }, () => suit));
}

/** Map a server card to the corresponding local SVG/PNG illustration. */
export function cardAssetName(rank, suit) {
  const suitName = SUIT_ASSETS[suit];
  if (!suitName) throw new Error(`Unknown card suit: ${suit}`);
  const rankName = RANK_ASSETS[rank] ?? String(rank);
  if (!['6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace'].includes(rankName)) {
    throw new Error(`Unknown card rank: ${rank}`);
  }
  return `${rankName}_${suitName}`;
}

/** Russian corner labels used by the Atlasnye-style deck. */
export function displayCardRank(rank) {
  return RANK_LABELS[rank] ?? String(rank);
}
