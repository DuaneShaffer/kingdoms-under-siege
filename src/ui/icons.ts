const SNOWFLAKE_ARM =
  'M10.8 2h2.4v3.6l2.3-1.8 1.3 1.7-3.6 2.8v7.4l3.6 2.8-1.3 1.7-2.3-1.8V22h-2.4v-3.6l-2.3 1.8-1.3-1.7 3.6-2.8V8.3L7.2 5.5l1.3-1.7 2.3 1.8z';

const snowflake = [0, 60, 120].map((deg) => `<path transform="rotate(${deg} 12 12)" d="${SNOWFLAKE_ARM}"/>`).join('');

const SWORD = 'M12 1l1.5 2.3V15h-3V3.3zM7.2 15h9.6v2H7.2zM10.9 17h2.2v3.4h-2.2zM12 19.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2z';

function arrow(cx: number, top: number, length: number): string {
  return `M${cx - 1.2} ${top}h2.4v${length - 5}h2.4l-3.6 5-3.6-5h2.4z`;
}

const ray = (deg: number, cy: number, path: string) => `<path transform="rotate(${deg} 12 ${cy})" d="${path}"/>`;

const MORNING_RAY = 'M11 10.4h2l-.45-3.3h-1.1z';
const NOON_LONG = 'M10.4 6.2 12 .9l1.6 5.3z';
const NOON_SHORT = 'M10.9 6.4 12 3l1.1 3.4z';

const GLYPHS = {
  morning: `<path d="M1.5 18h21v2.1h-21zM6.3 18a5.7 5.7 0 0 1 11.4 0z"/>${[-52, 0, 52].map((deg) => ray(deg, 18, MORNING_RAY)).join('')}`,
  noon: `<circle cx="12" cy="12" r="4.3"/>${[0, 90, 180, 270].map((deg) => ray(deg, 12, NOON_LONG)).join('')}${[45, 135, 225, 315].map((deg) => ray(deg, 12, NOON_SHORT)).join('')}`,
  dusk: '<path d="M1.5 14.4h21v2h-21zM5.9 14.4a6.3 6.3 0 0 1 12.2 0zM4.6 18.4h14.8v1.8H4.6zM8.2 21.8h7.6v1.6H8.2z"/>',
  night: '<path d="M8.92 5.15A8.5 8.5 0 1 0 18.85 15.08 7.2 7.2 0 0 1 8.92 5.15z"/><path d="M19.3 1l.88 2.39 2.54.1-1.99 1.57.69 2.45-2.12-1.41-2.12 1.41.69-2.45-1.99-1.57 2.54-.1z"/>',
  vane: '<path d="M12 .8 17.6 9 13.2 7.4h-2.4L6.4 9zM10.8 7h2.4v14.6h-2.4zM11.4 14.2v5l-4.6 4v-4.8zM12.6 14.2l4.6 4.2v4.8l-4.6-4z"/>',
  watchtower:
    '<path fill-rule="evenodd" d="M5 2h3v2.5h2.5V2h3v2.5H16V2h3v6.5l-2 2V22H7V10.5l-2-2zM11 11.5h2v5h-2zM10 22v-2.5a2 2 0 0 1 4 0V22z"/>',
  bombard:
    '<path transform="rotate(-38 10 13)" d="M3.5 9.5h11v7h-11zM14.5 8.3h2.8v9.4h-2.8z"/><path d="M2.5 18.5h15V22h-15z"/><circle cx="20.2" cy="4.2" r="2.5"/>',
  frost: snowflake,
  banner: '<path d="M4 3.5h2.2V22H4z"/><path d="M6.2 4.5H21l-3.6 4.75L21 14H6.2z"/><circle cx="5.1" cy="2.6" r="1.8"/>',
  volley: `<g transform="rotate(-22 12 12)"><path d="${arrow(5, 2, 13)}"/><path d="${arrow(12, 7, 14)}"/><path d="${arrow(19, 3, 13)}"/></g>`,
  freeze: `<g transform="translate(8.5 0) scale(.65)">${snowflake}</g><path d="M1.5 15.5c4-2.6 9-2.8 13.5-.4 2 1 3.8 1 5.3-.3-.6 2.7-3.4 3.9-6.3 2.6-4.2-1.9-8.3-2.3-12.5-1.9zM3 20c3-1.6 6.5-1.7 9.5-.3 1.4.7 2.7.7 3.8-.1-.6 2-2.7 2.8-4.7 1.9-2.8-1.3-5.6-1.6-8.6-1.5z"/>`,
  goblin:
    '<path d="M7.6 10.2 1 5.5l3.4 7.8 3.6 1.4zM16.4 10.2 23 5.5l-3.4 7.8-3.6 1.4z"/><path fill-rule="evenodd" d="M12 5.5c3.6 0 5.5 2.8 5.5 6.6 0 4.6-2.6 7.9-5.5 7.9s-5.5-3.3-5.5-7.9c0-3.8 1.9-6.6 5.5-6.6zM8.6 11.2l2.4.9-.4 1.2-2.2-.6zM15.4 11.2l-2.4.9.4 1.2 2.2-.6zM9.8 16.2h4.4l-2.2 1.3z"/>',
  wolf: '<path fill-rule="evenodd" d="M2 2l6 5.5h8L22 2l-.5 9-3.5 4-3.5 7h-5L6 15l-3.5-4zM7.5 10.5l3.3 1.6-.5 1.3-2.8-1.2zM16.5 10.5l-3.3 1.6.5 1.3 2.8-1.2zM10.4 18.2h3.2L12 20z"/>',
  orc: '<path fill-rule="evenodd" d="M6 8.5C6 6.3 8 5 12 5s6 1.3 6 3.5V16c0 3.3-2.7 6-6 6s-6-2.7-6-6zM7.8 11h3.2v1.6H7.8zM13 11h3.2v1.6H13zM8.6 19.6l.6-4.4 1.6 4z M15.4 19.6l-.6-4.4-1.6 4z"/><path d="M6.4 9.2C3.4 8.4 2 5.4 2.6 1.8c.9 2.6 2.6 4 4.9 4.4zM17.6 9.2c3-.8 4.4-3.8 3.8-7.4-.9 2.6-2.6 4-4.9 4.4z"/>',
  shaman:
    '<path d="M4.2 22.2 13.4 8.8l1.7 1.2-9.2 13.4z"/><circle cx="16.6" cy="6.2" r="4.4"/><path d="M20.6 12.4l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z"/>',
  harpy:
    '<path d="M2.5 21C3.6 11.5 10 4 21.5 2.5c-.9 2.1-2.2 3.3-4.2 3.8 1.5.5 2.7.3 3.8-.3-1 2.4-2.6 3.7-4.8 4.2 1.4.4 2.5.3 3.6-.2-1.3 2.4-3.2 3.7-5.6 4.1 1.1.5 2.2.5 3.3.1-1.8 2.5-4.4 3.6-7.2 3.4C8.6 18.5 5.4 19.6 2.5 21z"/>',
  knight:
    '<path fill-rule="evenodd" d="M5 5.5C5 3.3 8 2 12 2s7 1.3 7 3.5V18l-3 4H8l-3-4zM6.6 9.8h10.8v1.9H6.6zM11.1 11.7h1.8v6.3h-1.8z"/>',
  coin: '<path fill-rule="evenodd" d="M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18zM12 5.6a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 1 0 0-12.8zM12 7.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 1 1 0-9.8z"/>',
  shield:
    '<path fill-rule="evenodd" d="M3 1.5h18V18l-9 4.5L3 18zM12 5.25l1.9 4.5h4.5l-3.75 3 1.5 4.5L12 14.25l-4.15 3 1.5-4.5-3.75-3h4.5z"/>',
  swords: `<path transform="rotate(-45 12 12)" d="${SWORD}"/><path transform="rotate(45 12 12)" d="${SWORD}"/>`,
  crown:
    '<path d="M2.5 8.5 7 12.5l5-7 5 7 4.5-4-2 10h-15z"/><path d="M4.5 19.5h15V22h-15z"/><path d="M2.5 5.4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2zM12 2.4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2zM21.5 5.4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2z"/>',
  hammer:
    '<g transform="rotate(40 12 12)"><path d="M5 2.5h10.5L19 4.5v3.5h-3.5l-1-1.5H5z"/><path d="M10.6 6.5h2.8V22.5h-2.8z"/></g>',
  rotate:
    '<path fill-rule="evenodd" d="M4.5 10a1.5 1.5 0 0 1 1.5-1.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 16zM6.5 10.5v5h11v-5z"/><path d="M3.5 7.2A9 9 0 0 1 15 3.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14.2 1l4 2.6-4.1 2.3z"/>',
  mark: '<path fill-rule="evenodd" d="M4 2h16v9.5c0 5-3.4 8.6-8 10.5-4.6-1.9-8-5.5-8-10.5zM6.2 4.2v7.3c0 3.7 2.3 6.5 5.8 8.1 3.5-1.6 5.8-4.4 5.8-8.1V4.2z"/><path d="M7.9 7.6l2.1 2 2-3 2 3 2.1-2-.9 5.6H8.8z"/>',
  hourglass: '<path d="M4 1.8h16v2.4H4zM4 19.8h16v2.4H4z"/><path d="M6.4 4.2h11.2L12.6 11.6h-1.2zM11.4 12.4h1.2l5 7.4H6.4z"/>',
  pause: '<path d="M6 4h4.2v16H6zM13.8 4H18v16h-4.2z"/>',
  play: '<path d="M7 3.5 20 12 7 20.5z"/>',
  menu: '<path d="M3.5 5.5h17v2.4h-17zM3.5 10.8h17v2.4h-17zM3.5 16.1h17v2.4h-17z"/>',
  bell: '<path d="M12 2a1.6 1.6 0 0 1 1.6 1.6v.7c2.9.8 4.9 3.4 4.9 6.6v4.5l2.1 2.6v1.5H3.4V18l2.1-2.6v-4.5c0-3.2 2-5.8 4.9-6.6v-.7A1.6 1.6 0 0 1 12 2z"/><path d="M9.4 20.4h5.2a2.6 2.6 0 0 1-5.2 0z"/>',
  laurel:
    '<path d="M10.6 21L8.4 20.2L6.5 18.9L5.1 17.1L4.3 15L4 12.8L4.4 10.6L5.4 8.7L6.8 7L7.3 7.6L6.1 9.1L5.4 10.9L5.2 12.8L5.5 14.7L6.3 16.4L7.6 17.7L9.1 18.7L10.9 19.2zM7.9 18.9Q5.5 21.5 2.9 19.8Q5.3 17.3 7.9 18.9zM5.2 15.8Q1.4 16.3 0.4 13Q4.2 12.6 5.2 15.8zM4.7 11.5Q1.7 9.3 3 6.2Q6 8.4 4.7 11.5zM6.5 7.8Q6.3 4.6 9 3.8Q9.3 7 6.5 7.8zM6.3 17.6Q4.8 15.4 6.5 13.8Q8 15.9 6.3 17.6zM4.6 13.6Q4.5 10.9 6.8 10.4Q6.9 13.1 4.6 13.6zM5.3 9.6Q6.5 7.5 8.5 8.2Q7.3 10.2 5.3 9.6zM13.1 19.2L14.9 18.7L16.4 17.7L17.7 16.4L18.5 14.7L18.8 12.8L18.6 10.9L17.9 9.1L16.7 7.6L17.2 7L18.6 8.7L19.6 10.6L20 12.8L19.7 15L18.9 17.1L17.5 18.9L15.6 20.2L13.4 21zM16.1 18.9Q18.7 17.3 21.1 19.8Q18.5 21.5 16.1 18.9zM18.8 15.8Q19.8 12.6 23.6 13Q22.6 16.3 18.8 15.8zM19.3 11.5Q18 8.4 21 6.2Q22.3 9.3 19.3 11.5zM17.5 7.8Q14.7 7 15 3.8Q17.7 4.6 17.5 7.8zM17.7 17.6Q16 15.9 17.5 13.8Q19.2 15.4 17.7 17.6zM19.4 13.6Q17.1 13.1 17.2 10.4Q19.5 10.9 19.4 13.6zM18.7 9.6Q16.7 10.2 15.5 8.2Q17.5 7.5 18.7 9.6z"/>',
} as const;

export type IconName = keyof typeof GLYPHS;

export const ICON_SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0" aria-hidden="true">${Object.entries(GLYPHS)
  .map(([name, body]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${body}</symbol>`)
  .join('')}</svg>`;

export function icon(name: IconName, cls?: string): string {
  return `<svg class="icon${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}
