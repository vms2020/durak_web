import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { buildPipRows, cardAssetName, displayCardRank } from '../src/cards.js';

const SUITS = ['♥', '♣', '♦', '♠'];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

test('numeric cards show exactly as many suit symbols as their rank', () => {
  for (const rank of ['6', '7', '8', '9', '10']) {
    for (const suit of SUITS) {
      const rows = buildPipRows(rank, suit);
      assert.ok(rows, `${rank}${suit} should have a pip layout`);
      assert.equal(rows.flat().length, Number(rank), `${rank}${suit} pip count`);
      assert.ok(rows.flat().every((pip) => pip === suit));
    }
  }
});

test('ace has one central suit symbol', () => {
  for (const suit of SUITS) {
    assert.deepEqual(buildPipRows('A', suit), [[suit]]);
  }
});

test('face cards use illustrated court-card artwork', () => {
  for (const rank of ['J', 'Q', 'K']) {
    assert.equal(buildPipRows(rank, '♠'), null);
  }
});

test('all 36 Atlasnye-style card illustrations exist as local SVG assets', () => {
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      const asset = cardAssetName(rank, suit);
      assert.ok(existsSync(resolve(ROOT, 'assets', 'cards', `${asset}.svg`)), `${asset}.svg exists`);
    }
  }
  assert.ok(existsSync(resolve(ROOT, 'assets', 'cards', 'back.svg')));
});

test('server ranks map to Russian corner labels', () => {
  assert.deepEqual(['J', 'Q', 'K', 'A'].map(displayCardRank), ['В', 'Д', 'К', 'Т']);
});

test('asset names map all suits and face ranks', () => {
  assert.equal(cardAssetName('7', '♠'), '7_spades');
  assert.equal(cardAssetName('J', '♥'), 'jack_hearts');
  assert.equal(cardAssetName('Q', '♦'), 'queen_diamonds');
  assert.equal(cardAssetName('K', '♣'), 'king_clubs');
  assert.equal(cardAssetName('A', '♠'), 'ace_spades');
});
