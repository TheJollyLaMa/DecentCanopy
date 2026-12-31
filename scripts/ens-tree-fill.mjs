// 🌳 Fill the decentagency.eth tree: the City, every Canopy creator and each creator project without an Agency name.
// Pure: callers pass public Canopy data (signed creator records, /go/ short links, protected pins, Base Supporter links).
// The Agency creates and holds every name; a creator's addr records point to the creator's wallet.
import { DIRECTORY_ROOT } from './agency-ens-directory.mjs';
import { subnameLabel } from './canopy-ens-home.mjs';
import { deepLink, GO_HOME, qrEntity } from './creator-qr-rules.mjs';

export const CITY_LABEL = 'decentcity', CITY_NAME = `${CITY_LABEL}.${DIRECTORY_ROOT}`, CITY_SITE = 'https://decentagency.space/';
export const CITY_DESCRIPTION = "Decent City · the Agency's Planning Office and city map: an open construction site for a more decent internet.";
export const DESCRIPTION_LIMIT = 140;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, MEDIA = /^(?:https|ipfs):\/\/\S+$/, ADDRESS = /^0x[0-9a-f]{40}$/;

// Whitespace collapsed; cut at a sentence end, else a word, so each record stays a few storage words.
export function shortText(value, max = DESCRIPTION_LIMIT) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const head = text.slice(0, max), sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (sentence >= max / 2) return head.slice(0, sentence + 1);
  return `${head.slice(0, Math.max(head.lastIndexOf(' '), max / 2)).replace(/[\s,;:·—-]+$/, '')}…`;
}

// Retired Artizen marks never go into ENS. Without the shared image guard (scripts/creator-images.js) no avatar is published.
const media = value => typeof value === 'string' && MEDIA.test(value) &&
  globalThis.DecentCreatorImages?.isArtizenLogo?.(value) === false ? value : '';
// A /go/ slug (`creator` or `creator/project`) ends in the ENS label, so each part must be a valid label.
const shortSlug = (manifest, entity, kind) => (manifest?.version === 1 && Array.isArray(manifest.links) ? manifest.links : [])
  .find(link => link?.kind === kind && qrEntity(link.entity) === entity && typeof link.slug === 'string' &&
    link.slug.split('/').length <= 2 && link.slug.split('/').every(part => LABEL.test(part)))?.slug || '';
const compact = records => Object.fromEntries(Object.entries(records).filter(([, value]) => value));

/**
 * @returns {{ requests: object[], rows: {kind:string,label:string,name:string,title:string}[], skipped: {name:string,title:string,reason:string}[] }}
 * `catalogId(wallet, key)` maps a signed project to its published Agency project id (empty when none).
 * `supporters` maps a project entity to its `eip155:8453/erc1155:<collection>/<token>` record.
 * `sitePin(name)` returns a protected ipfs:// pin for that name, or ''.
 */
export function treeFillRequests({ publication, creators = [], manifest = null, cityAvatar = '', cityPin = '',
  sitePin = () => '', supporters = new Map(), catalogId = () => '' } = {}) {
  if (publication?.parent !== DIRECTORY_ROOT || !publication.profiles || !Array.isArray(publication.projects))
    throw Error('The published Agency ENS snapshot is unavailable.');
  const taken = new Set([...Object.keys(publication.profiles), ...publication.projects.flatMap(p => p.names)]);
  const published = new Set(publication.projects.map(p => p.id)), requests = [], rows = [], skipped = [];
  function add(kind, label, title, row) {
    const name = `${label}.${DIRECTORY_ROOT}`;
    if (!LABEL.test(label)) return skipped.push({ name: label || '(none)', title, reason: 'no valid label' });
    if (taken.has(name)) return skipped.push({ name, title, reason: 'exists' });
    taken.add(name); rows.push({ kind, label, name, title });
    requests.push({ project: DIRECTORY_ROOT, name, ...row, records: compact(row.records) });
  }
  add('city', CITY_LABEL, 'Decent City', { records: { description: CITY_DESCRIPTION, url: CITY_SITE, avatar: media(cityAvatar) },
    ...(cityPin ? { contenthash: cityPin } : {}) });
  const people = creators.filter(record => ADDRESS.test(String(record?.wallet || '').toLowerCase()) && typeof record.name === 'string');
  const later = [];
  for (const record of [...people].sort((a, b) => a.name.localeCompare(b.name))) {
    const wallet = record.wallet.toLowerCase(), entity = qrEntity(`decent-creator:${wallet}`);
    const slug = shortSlug(manifest, entity, 'creator'), label = slug || subnameLabel(record.name);
    const projects = Array.isArray(record.projects) ? record.projects : [];
    const owners = new Set(projects.flatMap(p => (p.repositories || []).map(url => /^https:\/\/github\.com\/([\w.-]+)\//i.exec(url)?.[1] || '')));
    const github = [...owners].find(owner => owner.toLowerCase() === label) || '';
    add('creator', label, record.name, { wallet, records: { description: shortText(record.bio), avatar: media(record.avatar),
      url: slug ? `${GO_HOME}${slug}/` : deepLink(entity), 'com.github': github } });
    for (const project of projects) later.push({ wallet, project });
  }
  for (const { wallet, project } of later.sort((a, b) => String(a.project.name).localeCompare(String(b.project.name)))) {
    const entity = qrEntity(`decent-project:${wallet}:${project.key}`);
    if (!entity || typeof project.name !== 'string') continue;
    const named = String(project.ens || '').endsWith(`.${DIRECTORY_ROOT}`) || published.has(catalogId(wallet, project.key));
    if (named) continue;
    const slug = shortSlug(manifest, entity, 'project'), label = slug ? slug.split('/').at(-1) : subnameLabel(project.name);
    const name = `${label}.${DIRECTORY_ROOT}`, site = sitePin(name);
    add('project', label, project.name, { records: { description: shortText(project.description), avatar: media(project.image),
      url: /^https:\/\//.test(project.website || '') ? project.website : slug ? `${GO_HOME}${slug}/` : deepLink(entity),
      supporter: supporters.get(entity) || '' }, ...(site ? { contenthash: site } : {}) });
  }
  return { requests, rows, skipped };
}
