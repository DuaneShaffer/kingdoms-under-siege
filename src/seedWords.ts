import { seededRandom } from './sim/math';

const TINCTURES = [
  'Amber', 'Ashen', 'Azure', 'Argent', 'Auburn', 'Barley', 'Jet', 'Bramble', 'Bright', 'Bronze', 'Brown', 'Burnt', 'Chalk', 'Cinder', 'Copper', 'Crimson',
  'Dapple', 'Dawn', 'Dew', 'Dun', 'Dusk', 'Ember', 'Fallow', 'Fern', 'Flax', 'Frost', 'Gilt', 'Golden', 'Grey', 'Gules', 'Hazel', 'Hoar',
  'Holly', 'Honey', 'Iron', 'Ivory', 'Ivy', 'Linen', 'Moss', 'Oaken', 'Ochre', 'Pale', 'Pearl', 'Pewter', 'Pine', 'Rowan', 'Russet', 'Rust',
  'Sable', 'Saffron', 'Salt', 'Silver', 'Slate', 'Sorrel', 'Stone', 'Straw', 'Tawny', 'Thistle', 'Umber', 'Vert', 'Wheat', 'White', 'Willow', 'Woad',
];

const BEASTS = [
  'Adder', 'Badger', 'Bear', 'Boar', 'Bull', 'Buzzard', 'Crane', 'Crow', 'Cockerel', 'Curlew', 'Doe', 'Dove', 'Drake', 'Eagle', 'Ermine', 'Falcon',
  'Fawn', 'Finch', 'Fox', 'Gander', 'Goshawk', 'Griffin', 'Gull', 'Hare', 'Hart', 'Hawk', 'Heron', 'Hind', 'Hound', 'Jackdaw', 'Kestrel', 'Kite',
  'Lamb', 'Lark', 'Lion', 'Mare', 'Marten', 'Mole', 'Moth', 'Newt', 'Otter', 'Owl', 'Ox', 'Pike', 'Plover', 'Ram', 'Raven', 'Rook',
  'Salmon', 'Snipe', 'Sparrow', 'Stag', 'Stoat', 'Swan', 'Teal', 'Thrush', 'Toad', 'Trout', 'Unicorn', 'Vole', 'Weasel', 'Wolf', 'Wren', 'Wyvern',
];

const PLACES = [
  'Barrow', 'Beck', 'Bridge', 'Brook', 'Byre', 'Cairn', 'Chapel', 'Combe', 'Common', 'Copse', 'Croft', 'Cross', 'Dale', 'Dell', 'Dike', 'Down',
  'Fell', 'Fen', 'Field', 'Fold', 'Ford', 'Gate', 'Glade', 'Glen', 'Grange', 'Green', 'Grove', 'Hall', 'Heath', 'Hedge', 'Hill', 'Holm',
  'Hollow', 'Knoll', 'Lane', 'Lea', 'Marsh', 'Meadow', 'Mere', 'Mill', 'Moor', 'Orchard', 'Pasture', 'Pond', 'Quarry', 'Reach', 'Ridge', 'Rise',
  'Shaw', 'Spring', 'Stead', 'Tarn', 'Thorpe', 'Tor', 'Vale', 'Ward', 'Weir', 'Well', 'Wharf', 'Wick', 'Wold', 'Wood', 'Yard', 'Paddock',
];

const LISTS = [TINCTURES, BEASTS, PLACES];
const BASE = 64;
export const SEED_SPACE = BASE ** LISTS.length;
const MAX_NUMERIC_SEED = 2 ** 31;
const DAY_MS = 86_400_000;
const DAILY_SALT = 0x5eed;

export function randomSeed(random: () => number = Math.random): number {
  return Math.floor(random() * SEED_SPACE);
}

export function seedWords(seed: number): string | null {
  if (!Number.isInteger(seed) || seed < 0 || seed >= SEED_SPACE) return null;
  const digits = [Math.floor(seed / (BASE * BASE)), Math.floor(seed / BASE) % BASE, seed % BASE];
  return digits.map((d, i) => LISTS[i][d]).join('-');
}

export function seedName(seed: number): string {
  return seedWords(seed) ?? String(seed);
}

export function wordsToSeed(text: string): number | null {
  const words = text.trim().split(/[\s\-_.,+]+/).filter(Boolean);
  if (words.length !== LISTS.length) return null;
  let seed = 0;
  for (const [i, word] of words.entries()) {
    const index = LISTS[i].findIndex((w) => w.toLowerCase() === word.toLowerCase());
    if (index < 0) return null;
    seed = seed * BASE + index;
  }
  return seed;
}

export function dailySeed(now: Date = new Date()): number {
  const day = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / DAY_MS);
  return randomSeed(seededRandom(day ^ DAILY_SALT));
}

export function parseSeed(text: string, now: Date = new Date()): number | null {
  const trimmed = text.trim();
  if (/^(daily|today)$/i.test(trimmed)) return dailySeed(now);
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n < MAX_NUMERIC_SEED ? n : null;
  }
  return wordsToSeed(trimmed);
}

export function seedFromQuery(search: string, now: Date = new Date()): number | null {
  const value = new URLSearchParams(search).get('seed');
  return value === null ? null : parseSeed(value, now);
}
