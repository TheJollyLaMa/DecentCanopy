import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import worker, { workerHandler } from '../relay/worker.mjs';

const require = createRequire(import.meta.url);
const { Wallet, verifyMessage } = require('../relay/node_modules/ethers');
const Records = require('../scripts/creator-records');
const { createRelay, relayOptions } = require('../relay/server');

const NOW = Date.parse('2026-10-08T12:00:00Z');
const origin = 'https://decentagency.space';
const env = { GITHUB_TOKEN: 'test', GITHUB_REPOSITORY: 'o/r', ALLOWED_ORIGINS: `https://thejollylama.github.io,${origin}` };
const compared = ['content-type', 'cache-control', 'vary', 'access-control-allow-origin', 'access-control-allow-methods', 'access-control-allow-headers'];

function github(calls) {
  return async (url, init = {}) => {
    calls.push({ url, body: init.body });
    return url.endsWith('/dispatches') ? new Response(null, { status: 204 }) : Response.json({ version: 1, creators: [], publications: [] });
  };
}

async function publication() {
  const owner = new Wallet('0x' + '44'.repeat(32));
  const message = Records.message(Records.validate({
    format: 'decentcanopy-creator', version: 1, consent: true, wallet: owner.address, revision: 1, previousCid: null,
    updatedAt: new Date(NOW).toISOString(), name: 'Forest Maker', bio: '', website: '', avatar: '', location: null,
    projects: [], funding: [], journey: [],
  }));
  return JSON.stringify({ message, signature: await owner.signMessage(message) });
}

async function snapshot(response) {
  return { status: response.status, headers: Object.fromEntries(compared.map(name => [name, response.headers.get(name)])), body: await response.text() };
}

test('Worker adapter answers like the Node relay server', async t => {
  const nodeCalls = [], workerCalls = [];
  const relay = createRelay({ ...relayOptions(env, { verifyMessage, fileCheckpoint: false }), fetchImpl: github(nodeCalls), now: () => NOW });
  const server = http.createServer((req, res) => relay.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const handle = workerHandler(env, { fetchImpl: github(workerCalls), now: () => NOW });
  const json = { origin, 'content-type': 'application/json' };
  const cases = [
    ['/health', {}],
    ['/requests', { method: 'OPTIONS', headers: { origin } }],
    ['/requests', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }],
    ['/publications/0123456789abcdef0123', { headers: { origin: 'https://evil.example' } }],
    ['/requests', { method: 'POST', headers: json, body: await publication() }],
    ['/requests', { method: 'POST', headers: json, body: JSON.stringify({ padding: 'x'.repeat(50 * 1024) }) }],
  ];
  const statuses = [];
  for (const [path, init] of cases) {
    const fromNode = await snapshot(await fetch(base + path, init));
    const fromWorker = await snapshot(await handle(new Request(`https://relay.example${path}`, init)));
    assert.deepEqual(fromWorker, fromNode, `${init.method || 'GET'} ${path}`);
    statuses.push(fromWorker.status);
  }
  assert.deepEqual(statuses, [200, 204, 403, 403, 202, 413]);
  assert.equal(workerCalls.filter(call => call.url === 'https://api.github.com/repos/o/r/dispatches').length, 1);
  assert.deepEqual(workerCalls.map(call => call.url), nodeCalls.map(call => call.url));
  assert.equal((await (await worker.fetch(new Request('https://relay.example/health'), env)).json()).ok, true);
});

test('Worker rate limits by the edge client IP, not a spoofable X-Forwarded-For', async () => {
  const handle = workerHandler(env, { fetchImpl: github([]), now: () => NOW });
  const post = n => handle(new Request('https://relay.example/requests', { method: 'POST', body: '{"message":"x"}',
    headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': `198.51.100.${n}` } }));
  for (let n = 0; n < 20; n++) assert.equal((await post(n)).status, 400);
  assert.equal((await post(20)).status, 429);
});

test('Worker config enables the fetch redirect mode the relay uses', () => {
  const relayDir = new URL('../relay/', import.meta.url);
  const users = readdirSync(relayDir).filter(f => /\.(c|m)?js$/.test(f))
    .filter(f => /redirect:\s*'error'/.test(readFileSync(new URL(f, relayDir), 'utf8')));
  assert.ok(users.length, 'expected relay fetches with redirect: error');
  const flags = /compatibility_flags\s*=\s*\[([^\]]*)\]/.exec(readFileSync(new URL('wrangler.toml', relayDir), 'utf8'))?.[1] || '';
  // Workers reject redirect: 'error' unless this flag is set (GitHub sign-in and edition saves fail).
  assert.match(flags, /"fetch_redirect_error"/, `${users.join(', ')} need the fetch_redirect_error flag`);
});
