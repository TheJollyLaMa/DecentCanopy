'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { Wallet, verifyMessage } = require('../relay/node_modules/ethers');
const { buildRewardMessage, parseRewardMessage } = require('../scripts/reward-messages');
const { requestIdFor } = require('../scripts/communityRewards');
const { createRelay } = require('../relay/server');

const NOW = new Date('2026-09-14T12:00:00Z');
const claimer = new Wallet('0x' + '11'.repeat(32));

test('reward messages round-trip and reject tampering', () => {
  const message = buildRewardMessage({ action: 'airdrop-claim', wallet: claimer.address, data: { consent: true }, issuedAt: NOW.toISOString(), nonce: 'a'.repeat(32) });
  const parsed = parseRewardMessage(message);
  assert.equal(parsed.action, 'airdrop-claim');
  assert.equal(parsed.wallet, claimer.address);
  assert.deepEqual(parsed.data, { consent: true });
  assert.throws(() => parseRewardMessage(message.replace('"consent":true', '"consent":false ')));
  assert.throws(() => parseRewardMessage(message.replace('airdrop-claim', 'reward-review')));
  assert.throws(() => parseRewardMessage('hello'));
});

test('request ids are stable and case-insensitive', () => {
  assert.match(requestIdFor('0xABC'), /^[a-f0-9]{20}$/);
  assert.equal(requestIdFor('0xABC'), requestIdFor('0xabc'));
});

test('relay answers retired reward requests without dispatching them', async () => {
  const calls = [];
  const relay = createRelay({ token: 't', repository: 'o/r', allowedOrigins: ['https://x.example'], verifyMessage,
    fetchImpl: async url => { calls.push(url); throw new Error(`unexpected ${url}`); }, now: () => NOW.getTime() });
  const message = buildRewardMessage({ action: 'airdrop-claim', wallet: claimer.address, data: { consent: true }, issuedAt: NOW.toISOString() });
  const airdrop = await relay.submit({ message, signature: await claimer.signMessage(message) }, '1.1.1.1');
  assert.equal(airdrop.status, 410);
  const pinner = message.replace('Action: airdrop-claim', 'Action: pinner-request');
  assert.equal((await relay.submit({ message: pinner, signature: await claimer.signMessage(pinner) }, '1.1.1.1')).status, 400);
  assert.deepEqual(calls, []);
});

test('relay accepts the Pages origin and any CID on known IPFS subdomain gateways, nothing else', () => {
  const { originMatches, IPFS_GATEWAY_ORIGINS } = require('../relay/server');
  const allowed = ['https://thejollylama.github.io', ...IPFS_GATEWAY_ORIGINS];
  const cid = 'bafybeibafwpepqhlhm7tvvetnvkmgqpe36nx4n4pka63z2smqhid253deu';
  assert.ok(originMatches('https://thejollylama.github.io', allowed));
  assert.ok(originMatches(`https://${cid}.ipfs.inbrowser.link`, allowed));
  assert.ok(originMatches(`https://${cid}.ipfs.dweb.link`, allowed));
  assert.ok(!originMatches('https://evil.example', allowed));
  assert.ok(!originMatches(`https://evil.example.${cid}.ipfs.dweb.link`, allowed));
  assert.ok(!originMatches(`https://${cid}.ipfs.dweb.link.evil.example`, allowed));
  assert.ok(!originMatches('https://notacid.ipfs.dweb.link', allowed));
  assert.ok(!originMatches(`http://${cid}.ipfs.dweb.link`, allowed));
  assert.ok(!originMatches(undefined, allowed));
});
