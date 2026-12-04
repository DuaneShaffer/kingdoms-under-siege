import type { BoonSpec } from './types';

const LIST: BoonSpec[] = [
  { id: 'fletchers', name: "Fletchers' Guild", description: 'Arrow towers deal 20% more damage.', scope: { category: 'arrow' }, tower: { damage: 0.2 } },
  { id: 'keen-eyes', name: 'Keen Eyes', description: 'Arrow towers reach 15% farther.', scope: { category: 'arrow' }, tower: { range: 0.15 } },
  { id: 'quick-hands', name: 'Quick Hands', description: 'Arrow towers shoot 20% faster.', scope: { category: 'arrow' }, tower: { rate: 0.2 } },
  { id: 'black-powder', name: 'Black Powder', description: 'Siege towers deal 20% more damage.', scope: { category: 'siege' }, tower: { damage: 0.2 } },
  { id: 'wide-blast', name: 'Wide Blast', description: 'Siege blasts are 25% wider.', scope: { category: 'siege' }, tower: { splash: 0.25 } },
  { id: 'skyward', name: 'Skyward Mortars', description: 'Bombards can hit harpies and other flyers.', scope: { tower: 'bombard' }, tower: { hitsFlyers: true } },
  { id: 'bitter-cold', name: 'Bitter Cold', description: 'Frost slows are 30% stronger.', scope: { category: 'frost' }, tower: { slowStrength: 0.3 } },
  { id: 'lingering-chill', name: 'Lingering Chill', description: 'Frost slows last 50% longer.', scope: { category: 'frost' }, tower: { slowDuration: 0.5 } },
  { id: 'ice-shards', name: 'Sharpened Ice', description: 'Frost towers deal 60% more damage.', scope: { category: 'frost' }, tower: { damage: 0.6 } },
  { id: 'rallying-cry', name: 'Rallying Cry', description: 'War Banner auras are 50% stronger.', scope: { category: 'support' }, tower: { aura: 0.5 } },
  { id: 'royal-charter', name: 'Royal Charter', description: 'War Banners and their upgrades cost 30% less.', scope: { tower: 'banner' }, tower: { discount: 0.3 } },
  { id: 'masons', name: 'Master Masons', description: 'Every tower and upgrade costs 12% less.', scope: { allTowers: true }, tower: { discount: 0.12 } },
  { id: 'drillmasters', name: 'Drillmasters', description: 'Every tower attacks 10% faster.', scope: { allTowers: true }, tower: { rate: 0.1 } },
  { id: 'war-chest', name: 'War Chest', description: 'Start every battle with 75 more gold.', scope: { kingdom: true }, kingdom: { startingGold: 75 } },
  { id: 'bounty', name: 'Bounty Hunters', description: 'Every kill pays 1 more gold.', scope: { kingdom: true }, kingdom: { bounty: 1 } },
  { id: 'tax', name: 'Tax Collectors', description: 'Every wave you beat pays 15 more gold.', scope: { kingdom: true }, kingdom: { waveBonus: 15 } },
  { id: 'walls', name: 'Mended Walls', description: 'The castle gains 5 lives, even past 20.', scope: { kingdom: true }, kingdom: { lives: 5 }, repeatable: true },
  { id: 'couriers', name: 'Swift Couriers', description: 'Abilities recharge 30% faster.', scope: { anyAbility: true }, kingdom: { abilityRecharge: 0.3 } },
  { id: 'heavy-volley', name: 'Heavy Volleys', description: 'Volley hits 60% harder over a 20% wider area.', scope: { ability: 'volley' }, kingdom: { volleyDamage: 0.6, volleyRadius: 0.2 } },
  { id: 'deep-winter', name: 'Deep Winter', description: "Winter's Breath lasts twice as long.", scope: { ability: 'freeze' }, kingdom: { freezeDuration: 1 } },
];

export const BOONS: Record<string, BoonSpec> = Object.fromEntries(LIST.map((b) => [b.id, b]));
export const BOON_IDS = LIST.map((b) => b.id);
