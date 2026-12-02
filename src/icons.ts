// Original line icons (24x24, stroke = currentColor).
export const ICONS: Record<string, string> = {
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  apple: '<path d="M12 8c-2-1.6-6-1-6 4 0 4 2.5 8.5 4.5 8.5.8 0 1-.5 1.5-.5s.7.5 1.5.5c2 0 4.5-4.5 4.5-8.5 0-5-4-5.6-6-4z"/><path d="M12 8c0-2 1-3.4 3-4"/>',
  coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5v2M12 3.5v2"/>',
  leaf: '<path d="M5 19c0-8 5-13.5 14-14 0 9-5 14-13 14"/><path d="M5 19c3-5 6-8 10-10"/>',
  paw: '<circle cx="6.5" cy="11" r="1.7"/><circle cx="10" cy="6.5" r="1.7"/><circle cx="14" cy="6.5" r="1.7"/><circle cx="17.5" cy="11" r="1.7"/><path d="M12 12c-3 0-5.5 3-5 5.2.4 1.8 2.2 1.8 3.4 1.2.9-.4 1.7-.4 2.6 0 1.2.6 3 .6 3.4-1.2.5-2.2-2-5.2-4.4-5.2z"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-1.5a3 3 0 0 0-3-3h-7V14"/><circle cx="7" cy="11" r="1.6"/>',
  drop: '<path d="M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3z"/>',
  run: '<circle cx="15" cy="5" r="1.8"/><path d="M13 9l-3 3 3.5 2.5V20M10 12l-3.5 1M13 9l3 2.5 3-1M13.5 14.5l3 2"/>',
  yoga: '<circle cx="12" cy="5" r="1.8"/><path d="M12 8v5M12 10.5l-5.5-2M12 10.5l5.5-2M12 13l-4 6M12 13l4 6"/>',
  book: '<path d="M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2V5z"/><path d="M5 20a2 2 0 0 1 2-2h12"/>',
  dumbbell: '<path d="M6 7.5v9M3 10v4M18 7.5v9M21 10v4M6 12h12"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5"/>',
  // UI
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10z"/>',
  repeat: '<path d="M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20M7 21l-3-3 3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
  bolt: '<path d="M13 2L5 13.5h6L10 22l8-11.5h-6z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
  warn: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v5M12 18h.01"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  wand: '<path d="M4 20L15 9M14 5l1-2 1 2 2 1-2 1-1 2-1-2-2-1zM19 12l.6-1.2.6 1.2 1.2.6-1.2.6-.6 1.2-.6-1.2-1.2-.6z"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  flame: '<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .2 1.5 1 2 1.5 2C10 8 11 5 12 3z"/>',
};
export const ICON_NAMES = ['heart', 'apple', 'coffee', 'leaf', 'paw', 'bed', 'drop', 'run', 'yoga', 'book', 'dumbbell', 'coin'];
export const AREA_ICON: Record<string, string> = { Health: 'heart', Mind: 'book', Career: 'dumbbell', Money: 'coin', Relationships: 'heart', Creative: 'leaf' };

export function icon(name: string | undefined, size = 22, area?: string): string {
  const own = (k: string | undefined) => !!k && Object.prototype.hasOwnProperty.call(ICONS, k);
  const n = own(name) ? name! : (area && Object.prototype.hasOwnProperty.call(AREA_ICON, area) && AREA_ICON[area]) || 'heart';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
}
