'use strict';

/*
 * DecentCanopy publishing relay. Accepts wallet-signed creator publications from the browser, checks
 * them, and forwards them to GitHub as repository_dispatch events. It holds the only GitHub token; the
 * browser never sees it. The workflow re-verifies every signature, so this relay is a gatekeeper
 * against spam rather than the source of truth. Retired in-app reward requests get a 410.
 */

const http = require('node:http');
const { parseRewardMessage } = require('../scripts/reward-messages');
const { requestIdFor } = require('../scripts/communityRewards');
const CreatorRecords = require('../scripts/creator-records');
const { createGitHubOAuth } = require('./github-oauth');
const ledger = require('./ledger-threads');
const { editionPublisher } = require('./supporter-editions');
const { basketPublisher } = require('./basket-metadata');

const MAX_BODY_BYTES = 40 * 1024;
const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_PER_IP = 20;
const RATE_LIMIT_PER_WALLET = 6;

// IPFS subdomain gateways give each CID its own origin, so any pinned copy of the site can publish.
const IPFS_GATEWAY_ORIGINS = ['https://*.ipfs.inbrowser.link', 'https://*.ipfs.dweb.link', 'https://*.ipfs.w3s.link'];
const CID_LABEL = /^(baf[a-z2-7]{20,100}|k51[a-z0-9]{40,70})$/;

function originMatches(origin, allowed) {
  if (typeof origin !== 'string' || !origin) return false;
  return allowed.some(rule => {
    if (!rule.includes('*')) return rule === origin;
    const [prefix, suffix] = rule.split('*');
    if (!origin.startsWith(prefix) || !origin.endsWith(suffix)) return false;
    return CID_LABEL.test(origin.slice(prefix.length, origin.length - suffix.length));
  });
}

function createRelay({
  token,
  editionPinToken,
  repository,
  allowedOrigins = [],
  verifyMessage,
  fetchImpl = fetch,
  now = () => Date.now(),
  githubOAuth = {},
  ledgerProvider = null, ledgerStore,
}) {
  const hits = new Map();
  const oauth = createGitHubOAuth({ ...githubOAuth, fetchImpl, now,
    allowed: origin => originMatches(origin, allowedOrigins), limited });

  function github(path, options = {}) {
    return fetchImpl(`https://api.github.com${path}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'decentcanopy-relay',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.headers || {}),
      },
    });
  }

  async function repoJson(file, ref = 'main') {
    const response = await github(`/repos/${repository}/contents/${file}?ref=${encodeURIComponent(ref)}`, { headers: { Accept: 'application/vnd.github.raw+json' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`GitHub contents ${file} returned ${response.status}`);
    return response.json();
  }
  const ledgerThreads = ledger.reader({provider:ledgerProvider,store:ledgerStore,verifyMessage,now,
    loadIndex:() => repoJson('data/decent-creators.json')});
  const saveEdition = editionPublisher({ token:editionPinToken, fetchImpl, repoJson, verifyMessage, now, limited });
  const saveBasket = basketPublisher({ token:editionPinToken, fetchImpl, repoJson, verifyMessage, now, limited });

  function limited(key, limit) {
    const time = now();
    const recent = (hits.get(key) || []).filter(stamp => time - stamp < RATE_WINDOW_MS);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return true;
    }
    recent.push(time);
    hits.set(key, recent);
    return false;
  }

  // Returns { status, body } so it can be tested without sockets.
  async function submit(body, ip) {
    if (typeof body?.message === 'string' && body.message.startsWith('DecentCanopy creator publication v1\n')) return submitCreator(body, ip);
    if (limited(`ip:${ip}`, RATE_LIMIT_PER_IP)) return { status: 429, body: { error: 'Too many requests. Please wait a while and try again.' } };
    try {
      parseRewardMessage(body?.message);
    } catch (error) {
      return { status: 400, body: { error: error.message } };
    }
    // The only remaining reward action is the retired in-app Artizen airdrop; pinning runs through the Canopy pinner network.
    return { status: 410, body: { error: 'Artizen airdrop claims are retired. Publish a Decent Creator profile instead.' } };
  }

  async function submitCreator(body, ip) {
    if (limited(`ip:${ip}`, RATE_LIMIT_PER_IP)) return { status: 429, body: { error: 'Too many publications. Please wait.' } };
    let record;
    try {
      record = CreatorRecords.verify(body, verifyMessage);
      if (Math.abs(now() - Date.parse(record.updatedAt)) > MAX_CLOCK_SKEW_MS) throw new Error('Sign a fresh profile; this signature has expired.');
      const index = await repoJson('data/decent-creators.json');
      const existing = index.creators.find(row => row.record.wallet === record.wallet);
      if (CreatorRecords.assertNext(record, existing) === 'duplicate') return { status: 200, body: { id: requestIdFor(body.signature), status: 'published', cid: existing.cid } };
    } catch (error) {
      return { status: 400, body: { error: error.message } };
    }
    if (limited(`wallet:${record.wallet}`, RATE_LIMIT_PER_WALLET)) return { status: 429, body: { error: 'Too many publications from this wallet. Please wait.' } };
    const response = await github(`/repos/${repository}/dispatches`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'creator-publish', client_payload: { message: body.message, signature: body.signature } }),
    });
    if (response.status !== 204) return { status: 502, body: { error: `Publishing queue rejected the request (${response.status}). Keep your signed export and retry.` } };
    return { status: 202, body: { id: requestIdFor(body.signature), status: 'processing' } };
  }

  async function publicationStatus(id) {
    if (!/^[a-f0-9]{20}$/.test(id)) return { status: 400, body: { error: 'Invalid publication id.' } };
    const index = await repoJson('data/decent-creators.json');
    const receipt = (index.publications || []).find(row => row.id === id);
    return { status: 200, body: receipt || { id, status: 'processing' } };
  }

  function corsHeaders(origin) {
    if (!originMatches(origin, allowedOrigins)) return {};
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      Vary: 'Origin',
    };
  }

  async function handle(req, res) {
    const origin = req.headers.origin;
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(origin) };
    const send = (code, body) => {
      res.writeHead(code, headers);
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    const url = new URL(req.url, 'http://relay');
    if (req.method === 'OPTIONS') return send(originMatches(origin, allowedOrigins) ? 204 : 403);
    if (req.method === 'GET' && url.pathname === '/health') return send(200, { ok: true, repository });
    if (origin && !originMatches(origin, allowedOrigins)) return send(403, { error: 'Origin not allowed.' });
    try {
      if (req.method === 'GET' && url.pathname === '/ledger/threads') {
        if (url.search) return send(400,{error:'This public feed does not accept wallet or contract queries.'});
        const feed = await ledgerThreads();
        return send(feed.status === 'observed' ? 200 : 503,feed);
      }
      if (await oauth.handle(req, res, url)) return;
      const publication = url.pathname.match(/^\/publications\/([a-f0-9]{20})$/);
      if (req.method === 'GET' && publication) {
        const result = await publicationStatus(publication[1]);
        return send(result.status, result.body);
      }
      // Lets the basket widget skip this route, and its signature, until the relay is deployed with a pin key.
      if (req.method === 'GET' && url.pathname === '/basket-metadata') return send(editionPinToken ? 200 : 503, { ok: !!editionPinToken });
      if (req.method === 'POST' && ['/requests','/supporter-editions','/basket-metadata'].includes(url.pathname)) {
        if (!origin) return send(403, { error: 'Origin header required.' });
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'Send JSON.' });
        const raw = await readBody(req);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return send(400, { error: 'Invalid JSON.' });
        }
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
        const result = url.pathname === '/supporter-editions' ? await saveEdition(body, origin, ip)
          : url.pathname === '/basket-metadata' ? await saveBasket(body, origin, ip) : await submit(body, ip);
        return send(result.status, result.body);
      }
      return send(404, { error: 'Not found.' });
    } catch (error) {
      if (!error.statusCode) console.error(error);
      return send(error.statusCode || 500, { error: error.statusCode ? error.message : 'Relay error.' });
    }
  }

  return { handle, submit, submitCreator, publicationStatus, ledgerThreads };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 64 * MAX_BODY_BYTES) req.destroy();
      else if (size > MAX_BODY_BYTES) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) return resolve(Buffer.concat(chunks).toString('utf8'));
      const error = new Error('Request body too large.');
      error.statusCode = 413;
      reject(error);
    });
    req.on('error', reject);
  });
}

// Shared by the Render server and the Cloudflare Worker (relay/worker.mjs), which has no filesystem checkpoint.
function relayOptions(env, { verifyMessage, fileCheckpoint = true }) {
  return {
    token: env.GITHUB_TOKEN,
    editionPinToken: env.CANOPY_EDITION_PIN_JWT,
    repository: env.GITHUB_REPOSITORY || 'TheJollyLaMa/DecentCanopy',
    allowedOrigins: [
      ...String(env.ALLOWED_ORIGINS || 'https://thejollylama.github.io').split(',').map(origin => origin.trim()).filter(Boolean),
      ...(env.ALLOW_IPFS_GATEWAYS === 'false' ? [] : IPFS_GATEWAY_ORIGINS),
    ],
    verifyMessage,
    ledgerProvider: ledger.alchemyProvider(env.ALCHEMY_API_KEY),
    ledgerStore: fileCheckpoint && env.CANOPY_LEDGER_CHECKPOINT ? ledger.checkpoint(env.CANOPY_LEDGER_CHECKPOINT) : undefined,
    githubOAuth: {
      clientId: env.GITHUB_OAUTH_CLIENT_ID,
      clientSecret: env.GITHUB_OAUTH_CLIENT_SECRET,
      callbackUrl: env.GITHUB_OAUTH_CALLBACK_URL,
    },
  };
}

if (require.main === module) {
  const { verifyMessage } = require('ethers');
  if (!process.env.GITHUB_TOKEN) {
    console.error('GITHUB_TOKEN is required.');
    process.exit(1);
  }
  const relay = createRelay(relayOptions(process.env, { verifyMessage }));
  if (process.env.ALCHEMY_API_KEY) {
    void relay.ledgerThreads();
    setInterval(relay.ledgerThreads,ledger.TTL + 1000).unref();
  }
  const port = Number(process.env.PORT || 8787);
  http.createServer((req, res) => relay.handle(req, res)).listen(port, () => console.log(`DecentCanopy relay listening on ${port}`));
}

module.exports = { createRelay, relayOptions, originMatches, IPFS_GATEWAY_ORIGINS };
