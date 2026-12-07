import type { BoonSpec, ChargeKind, TowerCategory } from './types';

export const LONE_RADIUS = 2.5;
export const ALARM_SECONDS = 5;
export const BEACON_REACH = 1.5;
export const BEACON_HOPS = Infinity;

export const CATEGORY_CHARGE: Record<TowerCategory, ChargeKind> = { arrow: 'arrow', siege: 'grenade', frost: 'snowflake', support: 'pennon' };

const LIST: BoonSpec[] = [
  { id: 'fletchers', name: "Fletchers' Guild", description: 'Arrow towers deal 20% more damage.', scope: { category: 'arrow' }, charge: 'arrow', tower: { damage: 0.2 } },
  { id: 'keen-eyes', name: 'Keen Eyes', description: 'Arrow towers reach 15% farther.', scope: { category: 'arrow' }, charge: 'arrow', tower: { range: 0.15 } },
  { id: 'quick-hands', name: 'Quick Hands', description: 'Arrow towers shoot 20% faster.', scope: { category: 'arrow' }, charge: 'arrow', tower: { rate: 0.2 } },
  { id: 'black-powder', name: 'Black Powder', description: 'Siege towers deal 20% more damage.', scope: { category: 'siege' }, charge: 'grenade', tower: { damage: 0.2 } },
  { id: 'wide-blast', name: 'Wide Blast', description: 'Siege blasts are 25% wider.', scope: { category: 'siege' }, charge: 'grenade', tower: { splash: 0.25 } },
  { id: 'skyward', name: 'Skyward Mortars', description: 'Bombards can hit harpies and other flyers.', scope: { tower: 'bombard' }, charge: 'grenade', tower: { hitsFlyers: true } },
  { id: 'bitter-cold', name: 'Bitter Cold', description: 'Frost slows are 30% stronger.', scope: { category: 'frost' }, charge: 'snowflake', tower: { slowStrength: 0.3 } },
  { id: 'lingering-chill', name: 'Lingering Chill', description: 'Frost slows last 50% longer.', scope: { category: 'frost' }, charge: 'snowflake', tower: { slowDuration: 0.5 } },
  { id: 'ice-shards', name: 'Sharpened Ice', description: 'Frost towers deal 60% more damage.', scope: { category: 'frost' }, charge: 'snowflake', tower: { damage: 0.6 } },
  { id: 'rallying-cry', name: 'Rallying Cry', description: 'War Banner auras are 50% stronger.', scope: { category: 'support' }, charge: 'pennon', tower: { aura: 0.5 } },
  { id: 'royal-charter', name: 'Royal Charter', description: 'War Banners and their upgrades cost 30% less.', scope: { tower: 'banner' }, charge: 'pennon', tower: { discount: 0.3 } },
  { id: 'masons', name: 'Master Masons', description: 'Every tower and upgrade costs 12% less.', scope: { allTowers: true }, charge: 'tower', tower: { discount: 0.12 } },
  { id: 'drillmasters', name: 'Drillmasters', description: 'Every tower attacks 10% faster.', scope: { allTowers: true }, charge: 'sword', tower: { rate: 0.1 } },
  { id: 'war-chest', name: 'War Chest', description: 'Start every battle with 75 more gold.', scope: { kingdom: true }, charge: 'key', kingdom: { startingGold: 75 } },
  { id: 'bounty', name: 'Bounty Hunters', description: 'Every kill pays 1 more gold.', scope: { kingdom: true }, charge: 'roundel', kingdom: { bounty: 1 } },
  { id: 'tax', name: 'Tax Collectors', description: 'Every wave you beat pays 15 more gold.', scope: { kingdom: true }, charge: 'purse', kingdom: { waveBonus: 15 } },
  { id: 'walls', name: 'Mended Walls', description: 'The castle gains 5 lives, even past 20.', scope: { kingdom: true }, charge: 'portcullis', kingdom: { lives: 5 }, repeatable: true },
  { id: 'couriers', name: 'Swift Couriers', description: 'Abilities recharge 30% faster.', scope: { anyAbility: true }, charge: 'horseshoe', kingdom: { abilityRecharge: 0.3 } },
  { id: 'heavy-volley', name: 'Heavy Volleys', description: 'Volley hits 60% harder over a 20% wider area.', scope: { ability: 'volley' }, charge: 'sheaf', kingdom: { volleyDamage: 0.6, volleyRadius: 0.2 } },
  { id: 'deep-winter', name: 'Deep Winter', description: "Winter's Breath lasts twice as long.", scope: { ability: 'freeze' }, charge: 'estoile', kingdom: { freezeDuration: 1 } },
  { id: 'tarred-arrows', name: 'Tarred Arrows', description: 'Arrow towers deal 35% more damage to chilled enemies.', scope: { category: 'arrow' }, charge: 'arrow', requires: { towers: ['frost'] }, rules: { chilledArrowDamage: 0.35 } },
  { id: 'shatter', name: 'Shatter', description: 'Shells deal double damage to chilled enemies, but break the chill.', scope: { category: 'siege' }, charge: 'grenade', requires: { towers: ['frost'] }, rules: { chilledShellDamage: 1 } },
  { id: 'bell-ringers', name: 'Bell-Ringers', description: `When an enemy reaches the castle, every tower shoots 50% faster for ${ALARM_SECONDS} seconds.`, scope: { allTowers: true }, charge: 'bell', rules: { alarmRate: 0.5 } },
  { id: 'long-shadows', name: 'Long Shadows', description: `A tower with no other tower within ${LONE_RADIUS} paces reaches 25% farther.`, scope: { allTowers: true }, charge: 'sun', rules: { loneRange: 0.25 } },
  { id: 'beacons', name: 'Chain of Beacons', description: 'A tower beside an inspired tower is inspired too, all down the line.', scope: { tower: 'banner' }, charge: 'pennon', rules: { beaconChain: 1 } },
  { id: 'engineers', name: 'Royal Engineers', description: 'Selling between waves refunds everything you spent.', scope: { kingdom: true }, charge: 'hammer', rules: { sellRefund: 0.3 } },
  { id: 'second-quiver', name: 'Second Quiver', description: 'Volley holds two charges.', scope: { ability: 'volley' }, charge: 'quiver', rules: { volleyCharges: 1 } },
  { id: 'ransom', name: 'Ransom', description: 'Armored Knights pay 10 more gold.', scope: { kingdom: true }, charge: 'fetterlock', rules: { knightRansom: 10 } },
  { id: 'gleaners', name: 'Gleaners', description: "Kills inside a War Banner's circle pay double gold.", scope: { tower: 'banner' }, charge: 'pennon', rules: { bannerBounty: 1 } },
  { id: 'hoarfrost', name: 'Hoarfrost', description: 'Frost towers reach 20% farther.', scope: { category: 'frost' }, charge: 'snowflake', tower: { range: 0.2 } },
];

export const BOONS: Record<string, BoonSpec> = Object.fromEntries(LIST.map((b) => [b.id, b]));
export const BOON_IDS = LIST.map((b) => b.id);
