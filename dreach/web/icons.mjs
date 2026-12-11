const paths = {
  agency: '<path d="m2 20 10-17 10 17H2Zm10-17 4 17m-4-17L8 20m-3-5h14m-11-5h8"/>',
  studio: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  book: '<path d="M6 3h13v18H6zM3 7h5M3 12h5M3 17h5"/><circle cx="13" cy="10" r="2"/><path d="M9.5 16c.5-3 6.5-3 7 0"/>',
  activity: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.5"/>',
  wallet: '<path d="M20 8H5a2 2 0 0 1 0-4h14v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5"/>',
  layers: '<path d="m2 8 10-5 10 5-10 5L2 8Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  mail: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  canopy: '<path d="m12 2 9 14H3L12 2Zm0 3v16m0-12-4 5m4-2 4 4"/>',
  market: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10 9-5m-9 5L3 7m9 5v10m-5-17 10 6"/>',
  next: '<path d="m9 5 7 7-7 7"/>', prev: '<path d="m15 5-7 7 7 7"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  play: '<path d="m7 4 13 8-13 8z"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/>',
  grip: '<path d="M8 5h1m6 0h1m-8 7h1m6 0h1m-8 7h1m6 0h1"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10s-8-5-8-10V6l8-4Zm-4 10 3 3 5-6"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  reset: '<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm9-9 4 4"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3.5 0h7"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  wave: '<path d="M3 12h1.5m3-4v8m3.5-11v14m3.5-10v6m3.5-4v2M21 12h-.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3m2 3.7a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  ipfs: '<path d="M12 2.5 20.5 7.3v9.4L12 21.5l-8.5-4.8V7.3L12 2.5Z"/><path d="M3.5 7.3 12 12l8.5-4.7M12 12v9.5"/>',
  chat: '<path d="M4 5h16v11H9.5L4 20V5Z"/><path d="M8.5 10.5h.01m3.49 0h.01m3.49 0h.01"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 3.8-6 7-6s6 2 7 6"/>',
};
export const pyramidMark=`<svg class="pyramid-glyph" viewBox="0 0 84 72" aria-hidden="true" stroke-linejoin="round">
  <path fill="#94503a" d="m4 61 44 4 32-5-1 6-31 5-44-5z"/><path fill="#553428" d="m48 65 32-5-1 6-31 5z"/>
  <path fill="#39705b" d="m5 60 9-14 32 3 24-4 9 14-31 6z"/><path fill="#205046" d="m46 49 24-4 9 14-31 6z"/>
  <path fill="#a24d30" d="m14 44 10-14 21 2 16-3 9 14-24 5z"/><path fill="#733723" d="m45 32 16-3 9 14-24 5z"/>
  <path fill="#484c71" d="m24 29 8-12 12 1 9-2 8 12-16 4z"/><path fill="#2e3554" d="m44 18 9-2 8 12-16 4z"/>
  <path fill="#e9daad" d="m32 16 7-10 8-1 6 10-9 3z"/><path fill="#c9b77e" d="m44 8 3-3 6 10-9 3z"/>
  <path fill="#744537" d="m39 6 3-4 3 0 2 3-4 2z"/></svg>`;
export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
