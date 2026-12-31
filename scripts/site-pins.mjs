// Website pins in data/agency-pins.json name the ENS sites they serve (`ens`) and when that site version was
// published (`siteAt`: source commit or City pin time). Shared by the weekly pin workflow and the ENS tree.
export const SITE_CID = /^baf[a-z2-7]{20,100}$/;
const time = row => Date.parse(row?.siteAt || '') || 0;

export function sitePins(ledger, name) {
  return (ledger?.pins || []).filter(row => Array.isArray(row?.ens) && row.ens.includes(name) && SITE_CID.test(row.cid || ''))
    .sort((a, b) => time(b) - time(a) || a.cid.localeCompare(b.cid));
}

export const newestSitePin = (ledger, name) => sitePins(ledger, name)[0] || null;

export const siteNames = ledger => [...new Set((ledger?.pins || []).flatMap(row => Array.isArray(row?.ens) ? row.ens : []))].sort();

export const shortCid = uri => {
  const cid = String(uri || '').replace(/^ipfs:\/\//, '');
  return cid.length > 16 ? `${cid.slice(0, 8)}…${cid.slice(-6)}` : cid || '(none)';
};

// Only point a name at its newest confirmed pin, and only when the live site is empty or an older ledger version:
// an unknown live CID may be newer work published outside Canopy, so it is never replaced automatically.
export function siteRefresh(ledger, name, liveUri = '') {
  const versions = sitePins(ledger, name), newest = versions[0], current = String(liveUri || '');
  if (!newest) return { name, status: 'none', current };
  const value = `ipfs://${newest.cid}`;
  if (current === value) return { name, status: 'current', current, value };
  if (newest.status !== 'pinned') return { name, status: 'unconfirmed', current, value };
  if (current && !versions.some(row => `ipfs://${row.cid}` === current)) return { name, status: 'unknown-live', current, value };
  return { name, status: 'refresh', current, value };
}

// Adds a site version without ever removing a CID; a repeated CID keeps its proven source and gains the name.
export function addSitePin(ledger, row) {
  const pins = [...(ledger?.pins || [])], index = pins.findIndex(pin => pin.cid === row.cid);
  if (index < 0) return { ...ledger, pins: [...pins, row] };
  const prior = pins[index];
  pins[index] = { ...row, ...prior, status: row.status === 'pinned' ? 'pinned' : prior.status,
    ens: [...new Set([...(prior.ens || []), ...(row.ens || [])])],
    siteAt: time(row) > time(prior) ? row.siteAt : prior.siteAt };
  return { ...ledger, pins };
}
