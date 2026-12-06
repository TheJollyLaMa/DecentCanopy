// Apache-2.0. Adapted for indivisible ERC-1155 editions from DecentAirdrop
// scripts/airdrop-plan.mjs (67d5737): decimal strings, uint256 bounds, unique recipients.
// No native amount, ERC-20 allowance, external import, or distributor contract.
const ethers = globalThis.ethers;

export const MAX_RECIPIENTS = 20;
// From DecentAirdrop's amountToUnits/uint256. Do not bring its token approvals
// or 18-decimal native default across the asset boundary.
const UINT256_MAX = (1n << 256n) - 1n;
function uint256(value, label) {
  if (value > UINT256_MAX) throw new Error(`${label} exceeds uint256.`);
  return value;
}
function amountToUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255)
    throw new Error('Token decimals must be an integer from 0 to 255.');
  if (typeof value !== 'string' || value.length > 100 || !/^\d+(?:\.\d+)?$/.test(value))
    throw new Error('Amounts must be nonnegative decimal strings, without exponent notation.');
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw new Error(`Amount has more than ${decimals} decimal places.`);
  return uint256(BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0') || '0'), 'Amount');
}
export function editions(value) {
  const units = amountToUnits(value, 0);
  if (String(units) !== value) throw new Error('Use canonical whole edition counts without leading zeroes.');
  return units;
}
export function distribution(amount, give, list, airdrop) {
  const total = editions(amount), gift = give ? total / 10n : 0n;
  const keep = total - gift - editions(list) - editions(airdrop);
  if (!total || keep < 0n) throw new Error('Listing and airdrop quantities must fit within the mint after the Agency gift.');
  return { keep: String(keep), list, airdrop };
}
export function reviewRecipients(rows, manifest) {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_RECIPIENTS)
    throw new Error(`Enter 1–${MAX_RECIPIENTS} recipient rows.`);
  const seen = new Set([ethers.ZeroAddress, manifest.creator, manifest.collection, manifest.minter, manifest.listings]
    .map(a => a.toLowerCase()));
  let total = 0n;
  const checked = rows.map(row => {
    if (!ethers.isAddress(row?.address)) throw new Error('Enter each full recipient wallet address; ENS and malformed checksums are not accepted.');
    const address = ethers.getAddress(row.address), key = address.toLowerCase();
    if (seen.has(key)) throw new Error('Duplicate, zero, sender or Market contract recipient is not allowed.');
    seen.add(key);
    const quantity = editions(row.quantity);
    if (!quantity) throw new Error('Each recipient needs at least one edition.');
    total += quantity;
    return { address, quantity: String(quantity) };
  });
  if (total !== editions(manifest.plan.airdrop)) throw new Error(`Recipients must total exactly ${manifest.plan.airdrop} airdrop editions.`);
  return checked;
}
export function parseRecipients(text) {
  if (text.length > 3200) throw new Error('Recipient input is too long.');
  return text.trim().split(/\r?\n/).map(line => {
    const parts = line.trim().split(/\s+/);
    if (parts.length !== 2) throw new Error('Use one wallet address and whole quantity per line, separated by a space.');
    return { address: parts[0], quantity: parts[1] };
  });
}
