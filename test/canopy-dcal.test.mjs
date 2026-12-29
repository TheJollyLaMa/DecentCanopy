import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { calendarRange } from '../scripts/vendor/busking/dcal-core.mjs';
import {
  DCAL_STORAGE_KEY, normalizeEntry, parseCalendarDocument, readLocalEdits, mergeEntries, publicEntries, exportCalendar,
  workerCampaignEntries, entryDetails, entryPortal, presetEntry, isAdminWallet, SIGNED_PRESETS, signedPresetStart, nextPinnerDay, campaignMarks, weekOverlay,
} from '../scripts/canopy-dcal.mjs';
import { canopyCampaignEntries, buskingCampaignEntries } from '../scripts/canopy-campaign-rules.mjs';

const seed = JSON.parse(fs.readFileSync(new URL('../data/community-calendar.json', import.meta.url)));
const OWNER = '0x807061DF657A7697c04045dA7d16D941861cAABc';
const memory = (value = null) => ({ value, getItem() { return this.value; }, setItem(k, v) { this.value = v; }, removeItem() { this.value = null; } });

test('Busking campaign projections coexist with Canopy without moving their actions into Canopy', () => {
  const campaign = { id: 'referral', title: 'Bring musicians', template: 'musician-referral', status: 'published',
    startsAt: '2026-12-01T05:00:00Z', endsAt: '2026-12-15T05:00:00Z' };
  const entries = buskingCampaignEntries([campaign, { ...campaign, id: 'pins', template: 'pinner', application: 'decentbusking' },
    { ...campaign, id: 'canopy', application: 'decentcanopy' }, { ...campaign, id: 'archived', status: 'archived' },
    { ...campaign, id: 'draft', status: 'draft' }]);
  assert.deepEqual(entries.map(c => c.id), ['busking:referral', 'busking:pins', 'busking:draft']);
  assert.deepEqual(publicEntries(entries).map(c => c.id), ['busking:referral', 'busking:pins']);
  assert.deepEqual(entryPortal(entries[0]), { kind: 'link', href: 'https://thejollylama.github.io/DecentBusking/?promotion=referral' });
  assert.deepEqual(entryPortal(entries[1]), { kind: 'link', href: 'https://thejollylama.github.io/DecentBusking/?pinning=1' });
  assert.match(entries[0].title, /DecentBusking/);
});

test('seeded First Project and DLang voice week are public tentative entries', () => {
  const { entries, skipped } = parseCalendarDocument(seed);
  assert.deepEqual(skipped, []);
  assert.deepEqual(publicEntries(entries).map(e => [e.id, e.status]), [
    ['canopy-first-project-2026-12', 'tentative'], ['dlang-voice-week-tentative', 'tentative']]);
  assert.deepEqual(exportCalendar(entries).entries, entries, 'export round-trips the published file');
});

test('drafts stay admin-only and invalid entries are reported, not dropped silently', () => {
  const doc = { version: 1, timeZone: 'UTC', entries: [
    { id: 'a', kind: 'event', title: 'Draft', status: 'draft', startUtc: '2027-01-01T00:00Z', endUtc: '2027-01-02T00:00Z' },
    { id: 'b', kind: 'event', title: 'Backwards', status: 'published', startUtc: '2027-01-02T00:00Z', endUtc: '2027-01-01T00:00Z' },
    { id: 'c', kind: 'event', title: 'Local time', status: 'published', startUtc: '2027-01-01T00:00', endUtc: '2027-01-02T00:00Z' },
  ] };
  const { entries, skipped } = parseCalendarDocument(doc);
  assert.deepEqual(publicEntries(entries), []);
  assert.equal(skipped.length, 2);
  assert.throws(() => parseCalendarDocument({ version: 2, timeZone: 'UTC', entries: [] }), /version 1 UTC/);
  assert.throws(() => normalizeEntry({ ...presetEntry('community-event', '2027-01-01', 'x'), title: 'Bad link', link: 'http://example.com' }), /HTTPS/);
});

test('unreadable or unavailable local edits are surfaced and kept, never erased', () => {
  const corrupt = memory('{not json');
  const result = readLocalEdits(corrupt);
  assert.match(result.error, /unreadable/);
  assert.equal(result.raw, '{not json');
  assert.equal(corrupt.value, '{not json');
  const blocked = readLocalEdits({ getItem() { throw new Error('denied'); } });
  assert.match(blocked.error, /unavailable/);
  assert.equal(readLocalEdits(memory()).error, '');
});

test('local edits and deletions merge over the published calendar', () => {
  const { entries } = parseCalendarDocument(seed);
  const moved = { ...entries[1], startUtc: '2026-12-15T00:00:00.000Z' };
  const store = memory(JSON.stringify([moved, { id: entries[0].id, deleted: true }]));
  const merged = mergeEntries(entries, readLocalEdits(store).entries);
  assert.deepEqual(merged.map(e => [e.id, e.localEdit]), [['dlang-voice-week-tentative', true]]);
  assert.equal(exportCalendar(merged).entries[0].startUtc, '2026-12-15T00:00:00.000Z');
  assert.equal(DCAL_STORAGE_KEY, 'decentcanopy:dcal-admin-v1');
});

test('First Project entries explain the offer and lead to the campaign', () => {
  const entry = presetEntry('first-project', '2027-02-01', 'x');
  assert.equal(entry.status, 'draft');
  assert.equal(entry.claimDeadlineUtc, '2027-02-22T15:00:00.000Z');
  assert.deepEqual(entryPortal(entry), { kind: 'first-project' });
  const details = entryDetails(entry).join('\n');
  assert.match(details, /\$5 Base USDC · first 12/);
  assert.match(details, /not escrowed/);
  assert.deepEqual(entryDetails(normalizeEntry({ ...presetEntry('community-event', '2027-02-01', 'y'), title: 'Meetup' })), []);
});

test('signed worker offers project read-only with honest progress', () => {
  const [published, draft] = workerCampaignEntries([
    { id: 'fp1', title: 'First Project', status: 'published', startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-01-15T00:00:00Z', claimDeadline: '2027-01-22T00:00:00Z', remainingAwards: 9 },
    { id: 'fp2', title: 'Next', status: 'draft', startsAt: '2027-02-01T00:00:00Z', endsAt: '2027-02-15T00:00:00Z' },
  ]);
  assert.equal(published.source, 'worker');
  assert.deepEqual(published.progress, { value: 3, max: 12, label: '3 of 12 rewards claimed · 9 left' });
  assert.deepEqual(publicEntries([published, draft]).map(e => e.id), ['worker:fp1']);
  assert.deepEqual(exportCalendar([published]).entries, [], 'worker records are never exported into the calendar file');
});

test('pinner and referral presets start signed campaigns and their entries open the campaign', () => {
  assert.deepEqual(SIGNED_PRESETS, { 'canopy-pinners': 'pinner', 'supporter-referral': 'supporter-referral' });
  assert.equal(signedPresetStart('canopy-pinners', '2026-11-02'), '2026-11-02T05:00:00.000Z', 'pinner days begin at New York midnight');
  assert.equal(signedPresetStart('canopy-pinners', '2026-07-01'), '2026-07-01T04:00:00.000Z');
  assert.equal(signedPresetStart('supporter-referral', '2026-11-02'), '2026-11-02T15:00:00.000Z');
  const [entry] = canopyCampaignEntries([{ id: 'ref-1', application: 'decentcanopy', template: 'supporter-referral',
    qualificationVersion: 'canopy-supporter-referral-v1', fund: 'dcanopy-referral', status: 'published', title: 'Refer',
    asset: 'eth', rewardUnits: '30000000000000', maxAwards: 1, remainingAwards: 1,
    startsAt: '2027-01-01T15:00:00Z', endsAt: '2027-01-08T15:00:00Z', claimDeadline: '2027-01-15T15:00:00Z' }]);
  assert.deepEqual(entryPortal(entry), { kind: 'canopy-campaign', campaignId: 'ref-1' });
  assert.equal(entryDetails(entry), entry.details);
  assert.equal(entryPortal({ ...entry, source: 'calendar' }), null, 'only signed worker records open campaigns');
});

test('the one-press pinning button starts at the next New York midnight', () => {
  const start = at => signedPresetStart('canopy-pinners', nextPinnerDay(Date.parse(at)));
  assert.equal(start('2026-12-29T16:38:00Z'), '2026-12-30T05:00:00.000Z');
  assert.equal(start('2026-12-30T02:00:00Z'), '2026-12-30T05:00:00.000Z', '9 pm in New York is already the 30th in UTC');
  assert.equal(start('2026-12-30T05:00:00Z'), '2026-12-31T05:00:00.000Z', 'at New York midnight the next full day is tomorrow');
  assert.equal(start('2026-03-08T12:00:00Z'), '2026-03-09T04:00:00.000Z', 'after the daylight-saving switch');
});

test('admin requires the owner wallet on Base', () => {
  assert.equal(isAdminWallet({ address: OWNER.toLowerCase(), chainId: 8453 }, OWNER), true);
  assert.equal(isAdminWallet({ address: OWNER, chainId: 10 }, OWNER), false);
  assert.equal(isAdminWallet({ address: '0x0000000000000000000000000000000000000001', chainId: 8453 }, OWNER), false);
  assert.equal(isAdminWallet({ address: OWNER, chainId: 8453 }, null), false);
});

test('month grid covers leap-year February in UTC', () => {
  const { dates } = calendarRange('2028-02-10', 'month');
  assert.ok(dates.includes('2028-02-29'));
  assert.equal(dates.length % 7, 0);
});

test('campaign marks show who runs a campaign and what kind it is', () => {
  const canopyPin = campaignMarks({ kind: 'campaign', source: 'worker', template: 'pinner' });
  assert.match(canopyPin.origin.src, /decentcanopy-ens-avatar/);
  assert.match(canopyPin.type.src, /ipfs-logo/);
  const buskReferral = campaignMarks({ kind: 'campaign', source: 'busking', template: 'referral' });
  assert.match(buskReferral.origin.src, /dbusker-portrait/);
  assert.equal(buskReferral.type.text, '🤝');
  assert.equal(campaignMarks({ kind: 'campaign', source: 'worker', template: 'supporter-referral' }).type.text, '🤝');
  assert.match(campaignMarks({ kind: 'campaign', template: 'first-project' }).origin.src, /decentcanopy/);
  assert.equal(campaignMarks({ kind: 'event' }).origin, null);
});

test('week overlay caps lanes and lists the overflow under each covered day instead of growing cells', () => {
  const dates = calendarRange('2026-11-30', 'week').dates;
  const entry = (id, start, end, interval = true) => ({ id, startUtc: `${start}T00:00:00Z`, endUtc: `${end}T00:00:00Z`, interval });
  const events = [entry('a', '2026-11-30', '2026-12-07'), entry('b', '2026-12-01', '2026-12-07'), entry('c', '2026-12-02', '2026-12-07'),
    entry('d', '2026-12-03', '2026-12-05'), entry('single', '2026-11-30', '2026-12-01', false), entry('late', '2026-12-06', '2026-12-07', false)];
  const { shown, hidden } = weekOverlay(events, dates, 3);
  assert.deepEqual(shown.map(segment => [segment.event.id, segment.lane]), [['a', 0], ['b', 1], ['c', 2], ['single', 1]]);
  assert.equal(shown.find(segment => segment.event.id === 'single').event.interval, false);
  assert.deepEqual(hidden.map(day => day.map(event => event.id)), [[], [], [], ['d'], ['d'], [], ['late']]);
});
