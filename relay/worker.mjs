/*
 * Cloudflare Worker entry for the DecentCanopy relay. Every route runs the same handler as the Render
 * server (relay/server.js) through the fetch adapter. Requests are forwarded to one Durable Object so
 * GitHub sign-in sessions, rate limits and the ledger cache live in a single in-memory instance, as on
 * the single Render process. CANOPY_LEDGER_CHECKPOINT is ignored here: Workers have no persistent files.
 */
import { verifyMessage } from 'ethers';
import { createRelay, relayOptions } from './server.js';
import { fetchHandler } from './fetch-adapter.js';

const unconfigured = () => new Response(JSON.stringify({ error: 'Relay is not configured.' }), {
  status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

export function workerHandler(env, options = {}) {
  if (!env.GITHUB_TOKEN) {
    console.error('GITHUB_TOKEN is required.');
    return unconfigured;
  }
  return fetchHandler(createRelay({ ...relayOptions(env, { verifyMessage, fileCheckpoint: false }), ...options }));
}

// Like the Render process, which sleeps after 15 idle minutes, a pending timer keeps this object and its
// in-memory state from hibernating that long. One object in memory all day is at most 10,800 GB-s, inside
// the Free plan's 13,000 GB-s/day.
const KEEP_ALIVE_MS = 15 * 60 * 1000;

export class RelayState {
  constructor(state, env) {
    this.handle = workerHandler(env);
  }

  fetch(request) {
    clearTimeout(this.keepAlive);
    this.keepAlive = setTimeout(() => {}, KEEP_ALIVE_MS);
    return this.handle(request);
  }
}

let local;
export default {
  fetch(request, env) {
    if (env.RELAY_STATE) return env.RELAY_STATE.get(env.RELAY_STATE.idFromName('relay')).fetch(request);
    local ||= workerHandler(env);
    return local(request);
  },
};
