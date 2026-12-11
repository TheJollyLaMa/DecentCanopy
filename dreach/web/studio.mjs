import { createStore, iso, sendWindow, tick } from '../engine.mjs';
import { campaign, campaigns, channelFor, clipFor, envelope, hold, isSeries } from '../campaigns.mjs';
import { emailAdapter, voicemailAdapter } from '../adapters.mjs';

const OPEN = '2026-01-05T09:00:00.000Z';
const ZERO = '0x' + '0'.repeat(40);
const CONTRACT = '0xdecade0000000000000000000000000000000abc';
export const series = [
  { id: 'canopy', name: 'DecentCanopy', token: '101', code: 'CN / 01', day: '2026-01-06' },
  { id: 'market', name: 'DecentMarket', token: '102', code: 'MK / 02', day: '2026-01-08' },
];
export const clock = s => s.rows.at(-1).timestamp;
const named = id => {
  const p = series.find(p => p.id === id);
  if (!p) throw new Error('Unknown series');
  return p;
};
export const minted = (s, id) => s.byKey.get(`series:${id}`);
export const members = (s, id) => [...s.contacts.values()].filter(c => c.project === id);
export const plan = (s, id) => s.rows.findLast(r => r.event === 'MINT_SCHEDULED' && r.details.project === id)?.details.at;
export function schedule(s, id, when) {
  named(id);
  const at = iso(when);
  if (minted(s, id) || at <= clock(s)) throw new Error('Choose a future time for an unminted series.');
  if (plan(s, id) !== at) s.append(`plan:${s.rows.length}`, clock(s), null, 'MINT_SCHEDULED', { project: id, at });
}
export function openStudio(seed, rows = []) {
  const s = createStore(rows, seed);
  if (!s.byKey.has('studio:open')) {
    s.append('studio:open', OPEN, null, 'STUDIO_OPENED', {});
    for (const p of series) schedule(s, p.id, `${p.day}T09:00Z`);
  }
  return s;
}
export function mockMint(id) {
  const p = named(id);
  return { chainId: 8453, address: CONTRACT, event: 'TransferSingle', transactionHash: '0x' + p.token.padStart(64, '0'),
    logIndex: 0, args: { operator: CONTRACT, from: ZERO, to: CONTRACT, id: p.token, value: '1000' } };
}
function runEligible(s, at, active = series.filter(p => minted(s, p.id)).map(p => p.id)) {
  tick(s, at, {
    includes: c => active.includes(c.project) && !hold(campaign(c.project), c, c.status === 'new' ? 'sms' : 'voice'),
    prepare: (c, channel) => campaignPayload(campaign(c.project), c, channel),
    scope: `${active.join('+')}:`,
  });
}
export function consumeMint(s, log, at = clock(s)) {
  const p = series.find(p => p.token === log.args?.id);
  if (!p || log.chainId !== 8453 || log.address !== CONTRACT || log.event !== 'TransferSingle' ||
      log.args.from !== ZERO || !/^[1-9]\d*$/.test(log.args.value)) throw new Error('Not a mint for a configured mock Supporter series.');
  if (minted(s, p.id)) return false;
  if (at < clock(s)) throw new Error('Cannot mint in the past.');
  s.append(`series:${p.id}`, at, null, 'SERIES_MINTED', { project: p.id, log, audience: members(s, p.id).map(c => c.id) });
  runEligible(s, at, [p.id]);
  return true;
}
export function advance(s, when) {
  const at = iso(when);
  if (at < clock(s)) throw new Error('Cannot rewind the studio clock.');
  const due = series.filter(p => !minted(s, p.id) && plan(s, p.id) <= at)
    .sort((a, b) => plan(s, a.id).localeCompare(plan(s, b.id)));
  for (const p of due) consumeMint(s, mockMint(p.id), plan(s, p.id));
  runEligible(s, at);
  flushCommunity(s, at);
}

function campaignPayload(p, c, channel) {
  const payload = envelope(p,c,channel);
  if (channel === 'voice') {
    const file = clipFor(p,c,payload.script);
    payload.audio_ref = file ? `/web/assets/voice/${file}` : 'mock://audio/transcript-only';
  }
  return payload;
}
export const runKey = p => `community:${p.id}:${p.run}`;
export function launchCampaign(s, id) {
  const p = campaign(id);
  if (isSeries(id)) return consumeMint(s, mockMint(id));
  const key = runKey(p), at = clock(s);
  if (s.byKey.has(key)) return false;
  s.append(key, at, null, 'COMMUNITY_EVENT', { campaign:p.id, event_id:p.run, trigger:p.event, audience:[...p.audience] });
  flushCommunity(s,at);
  return true;
}
function flushCommunity(s, at) {
  for (const p of campaigns) {
    const run = s.byKey.get(runKey(p));
    if (!run) continue;
    for (const id of run.details.audience) {
      const key = `${run.event_key}:${id}`;
      if (s.byKey.has(key)) continue;
      const c = s.contacts.get(id), channel = channelFor(p,c);
      const reason = hold(p,c,channel);
      if (reason) {
        s.append(key,at,id,'COMMUNITY_HELD',{ campaign:p.id, channel, reason });
        continue;
      }
      const wait = sendWindow(s,at);
      if (wait) {
        const deferred = `${key}:wait:${at}`;
        if (!s.byKey.has(deferred)) s.append(deferred,at,id,'COMMUNITY_DEFERRED',{ campaign:p.id, channel, reason:wait });
        continue;
      }
      const payload = campaignPayload(p,c,channel);
      const receipt = channel === 'email' ? emailAdapter(payload) : voicemailAdapter(payload,c);
      s.append(key,at,id,'COMMUNITY_RECEIPT',{ campaign:p.id, payload, receipt });
    }
  }
}
