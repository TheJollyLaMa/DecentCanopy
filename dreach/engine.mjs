import { replyHandler, smsAdapter, voicemailAdapter } from './adapters.mjs';

export const START = '2026-01-05T00:00:00.000Z';
const MINUTE = 60_000;
const FOLLOWUP_DELAY = 60 * MINUTE;
const MAX_ACTIONS_PER_MINUTE = 3;
const OUTBOUND = new Set(['SMS_DELIVERED', 'VM_COMPLETED', 'VM_FAILED']);
const stages = {
  SMS_DELIVERED: 'texted',
  VM_COMPLETED: 'vm_dropped',
  VM_FAILED: 'vm_failed',
  OPT_OUT_RECORDED: 'opted_out',
  REPLY_RECEIVED: 'replied',
  HUMAN_HANDOFF: 'needs_human',
};

export function iso(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{3})?)?Z$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error('Expected a UTC timestamp, e.g. 2026-01-05T09:00:00Z');
  }
  return new Date(value).toISOString();
}

export function project(contacts, row) {
  const { event, contact_id: id, details, timestamp } = row;
  if (event === 'CONTACT_LOADED') {
    contacts.set(id, { ...details });
  } else if (id !== null) {
    const contact = contacts.get(id);
    if (event === 'ACCESS_UPDATED') contact.access = [...details.access];
    if (stages[event]) contact.status = stages[event];
    if (event === 'OPT_OUT_RECORDED') {
      contact.opt_out = true;
      contact.consent = false;
    }
    if (OUTBOUND.has(event)) contact.last_action_at = timestamp;
  }
}

export function createStore(rows, seed, persist = () => {}) {
  const contacts = new Map();
  const byKey = new Map();
  for (const row of rows) {
    project(contacts, row);
    byKey.set(row.event_key, row);
  }
  function append(event_key, timestamp, contact_id, event, details) {
    if (byKey.has(event_key)) throw new Error(`Duplicate event: ${event_key}`);
    const row = { seq: (rows.at(-1)?.seq ?? 0) + 1, event_key, timestamp, contact_id, event, details };
    persist(row);
    rows.push(row);
    byKey.set(event_key, row);
    project(contacts, row);
  }
  if (!rows.length) {
    const phones = new Set();
    for (const c of seed) {
      if (!c.id || !c.name || !/^\+[1-9]\d{7,14}$/.test(c.phone) || phones.has(c.phone) ||
          typeof c.consent !== 'boolean' || typeof c.opt_out !== 'boolean' ||
          c.status !== (c.opt_out ? 'opted_out' : c.consent ? 'new' : 'no_consent')) {
        throw new Error(`Invalid or duplicate seed contact: ${c.id}`);
      }
      phones.add(c.phone);
      append(`seed:${c.id}`, START, c.id, 'CONTACT_LOADED', c);
    }
  }
  return { contacts, rows, byKey, append };
}

function checkClock(store, at) {
  if (at < store.rows.at(-1).timestamp) throw new Error('Cannot move the simulation clock backwards');
}

export function inbound(store, at, id, key, text) {
  const contact = store.contacts.get(id);
  if (!contact) throw new Error(`Unknown contact: ${id}`);
  if (!text?.trim()) throw new Error('Reply text must not be empty');
  const prior = store.byKey.get(key);
  if (prior) {
    if (prior.contact_id !== id || prior.details.text !== text) throw new Error(`Conflicting inbound event: ${key}`);
    return;
  }
  // Apply late inbound events immediately without rewinding outbound scheduling.
  const clock = store.rows.at(-1).timestamp;
  store.append(key, at < clock ? clock : at, id, replyHandler(contact, text), { text, source_timestamp: at });
}

export function sendWindow(store, at) {
  const now = Date.parse(at), hour = new Date(now).getUTCHours();
  if (hour < 9 || hour >= 17) return 'quiet_hours';
  return store.rows.filter(r => r.details.receipt && Date.parse(r.timestamp) > now - MINUTE).length >= MAX_ACTIONS_PER_MINUTE ? 'rate_limit' : '';
}

export function tick(store, at, { includes = () => true, scope = '', subject = () => 'demo', prepare } = {}) {
  const tickKey = `tick:${scope}${at}`;
  if (store.byKey.has(tickKey)) return;
  checkClock(store, at);
  const now = Date.parse(at);
  const deferred = [];
  for (const c of store.contacts.values()) {
    if (!includes(c)) continue;
    if (c.consent !== true || c.opt_out || !['new', 'texted'].includes(c.status)) continue;
    const sms = c.status === 'new';
    if (!sms && now - Date.parse(c.last_action_at) < FOLLOWUP_DELAY) continue;
    const reason = sendWindow(store, at);
    if (reason) {
      deferred.push({ contact_id: c.id, reason });
      continue;
    }
    const key = `${sms ? 'sms' : 'vm'}:${c.id}`;
    const payload = prepare ? prepare(c, sms ? 'sms' : 'voice') : { idempotency_key: key, to: c.phone };
    if (sms) {
      payload.body ??= `Hi ${c.name}, this is a ${subject(c)} check-in. Reply STOP to opt out.`;
      const { simulated_reply, ...receipt } = smsAdapter(payload, c);
      store.append(key, at, c.id, 'SMS_DELIVERED', { payload, receipt });
      if (simulated_reply) inbound(store, at, c.id, `sim-reply:${key}`, simulated_reply);
    } else {
      payload.script ??= `Hi ${c.name}, this is your ${subject(c)} follow-up.`;
      payload.audio_ref ??= 'mock://audio/follow-up';
      payload.personalization = { name: c.name };
      const receipt = voicemailAdapter(payload, c);
      store.append(key, at, c.id, receipt.status === 'completed' ? 'VM_COMPLETED' : 'VM_FAILED', { payload, receipt });
    }
  }
  store.append(tickKey, at, null, 'TICK_FINISHED', { deferred });
}
