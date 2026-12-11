'use strict';
const eth = require('ethers');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const Records = require('../scripts/creator-records');
const W = require('../scripts/ledger-weave');

const iface = new eth.Interface([
  'event PayrollPaid(bytes32 indexed fundId,address indexed asset,address indexed recipient,uint256 amount,bytes32 workReference,bytes32 repositoryIdHash,bytes32 contributorIdHash,string metadataUri,bytes32 metadataHash)',
  'event ContributorApprovalUpdated(address indexed wallet,bytes32 indexed githubIdHash,bool approved)',
  'event PerformancePaid(bytes32 indexed bookingId,address indexed performer,uint256 amount,bytes32 termsHash)'
]);
const topic = name => iface.getEvent(name).topicHash;
const word = address => eth.zeroPadValue(address,32);
const hashOK = x => typeof x === 'string' && /^0x[0-9a-f]{64}$/.test(x);
const integer = x => Number.isSafeInteger(x) && x >= 0;
const MAX_EVENTS = 512, SPAN = 1000, LOG_CHUNK = 100, CONFIRMATIONS = 3, TTL = 30000;
const LOG_RANGE_LIMIT = /block range.{0,40}(?:limit|large|maximum|exceed)|(?:limit(?:ed)? to|maximum|up to) (?:a )?[\d,]+[- ]block|too many (?:logs|results)|query returned more than|response size.{0,40}(?:maximum|limit|exceed)/i;
const history = [{address:W.ROUTER,block:55642373,source:W.sources.booking}];
function publicScope(index, verifyMessage) {
  const {creators} = Records.verifyPublicIndex(index,verifyMessage);
  return W.scope(W.project(Records.apply({projects:[],associations:[]},creators.map(r => r.entry))));
}
function filters(watch) {
  if (watch.wallets.size > 512) throw new Error('Creator scope exceeds reader capacity.');
  const wallets = [...watch.wallets].sort().map(word), out = [];
  for (let i=0;i<wallets.length;i+=32) {
    const w = wallets.slice(i,i+32), router = watch.projects.get(W.ROUTER);
    if (router) {
      const funds = W.funds.filter(f => router.has(f[2])).map(f => eth.id(f[0]));
      if (funds.length) out.push({address:W.ROUTER,topics:[topic('PayrollPaid'),funds,Object.keys(W.assets).map(word),w]});
      out.push({address:W.ROUTER,topics:[topic('ContributorApprovalUpdated'),w]});
    }
    if (watch.projects.has(W.ESCROW)) out.push({address:W.ESCROW,topics:[topic('PerformancePaid'),null,w]});
  }
  return out;
}
function matched(log,f) {
  return log.address.toLowerCase() === f.address && f.topics.every((t,i) => t === null || (Array.isArray(t) ? t.includes(log.topics[i]) : t === log.topics[i]));
}
function fact(log,at) {
  const ev = iface.parseLog(log), a = ev.args;
  const row = {chainId:8453,address:log.address.toLowerCase(),txHash:log.transactionHash,logIndex:log.index,
    blockHash:at.hash,blockNumber:at.number,blockTime:at.timestamp,event:ev.name};
  row.id = W.eventId(row);
  if (ev.name === 'ContributorApprovalUpdated') Object.assign(row,{wallet:a.wallet.toLowerCase(),githubIdHash:a.githubIdHash,approved:a.approved});
  else if (ev.name === 'PerformancePaid') Object.assign(row,{wallet:a.performer.toLowerCase(),asset:W.USDC,amount:a.amount.toString(),bookingId:a.bookingId,termsHash:a.termsHash});
  else Object.assign(row,{wallet:a.recipient.toLowerCase(),asset:a.asset.toLowerCase(),amount:a.amount.toString(),fundId:a.fundId,
    workReference:a.workReference,repositoryIdHash:a.repositoryIdHash,contributorIdHash:a.contributorIdHash,metadataHash:a.metadataHash});
  W.classify(row,eth);
  return row;
}
async function block(provider,n) {
  const at = await provider.getBlock(n);
  if (at?.number !== n || !hashOK(at.hash) || !integer(at.timestamp)) throw new Error('Canonical Base block unavailable.');
  return at;
}
const caches = () => ({receipts:new Map(),blocks:new Map()});
async function confirmed(provider,hint,queries,{receipts,blocks},discovery) {
  const {txHash,blockNumber,blockHash,logIndex} = hint;
  if (!receipts.has(txHash)) receipts.set(txHash,await provider.getTransactionReceipt(txHash));
  const r = receipts.get(txHash);
  if (!r || r.status !== 1 || r.hash !== txHash || r.blockNumber !== blockNumber || r.blockHash !== blockHash)
    throw new Error('Receipt missing or inconsistent.');
  if (!blocks.has(blockNumber)) blocks.set(blockNumber,await block(provider,blockNumber));
  const at = blocks.get(blockNumber), exact = r.logs.filter(l => l.index === logIndex), l = exact[0];
  if (exact.length !== 1 || l.removed || r.blockHash !== at.hash || l.transactionHash !== txHash || l.blockHash !== at.hash ||
      l.blockNumber !== at.number || !queries.some(q=>matched(l,q)) || discovery &&
      (l.data !== discovery.data || JSON.stringify(l.topics) !== JSON.stringify(discovery.topics)))
    throw new Error('Receipt log does not match its canonical discovery.');
  return fact(l,at);
}
async function scan(provider,queries,from,to) {
  const rows = [], cache = caches();
  async function getLogs(filter,lo,hi) {
    try { return await provider.getLogs({...filter,fromBlock:lo,toBlock:hi}); }
    catch (error) {
      const message = [error?.message,error?.shortMessage,error?.info?.error?.message,error?.error?.message]
        .filter(value=>typeof value==='string').join(' ');
      if (lo === hi || !LOG_RANGE_LIMIT.test(message)) throw error;
      const mid = Math.floor((lo+hi)/2);
      return [...await getLogs(filter,lo,mid),...await getLogs(filter,mid+1,hi)];
    }
  }
  for (let lo=from;lo<=to;lo+=LOG_CHUNK) {
    const hi = Math.min(lo+LOG_CHUNK-1,to);
    for (const f of queries) {
      const found = await getLogs(f,lo,hi);
      for (const log of found) {
        if (!matched(log,f)) continue;
        if (log.removed || !integer(log.index) || !hashOK(log.transactionHash) || !integer(log.blockNumber) || log.blockNumber < lo || log.blockNumber > hi)
          throw new Error('Inconsistent Base log discovery.');
        if (cache.receipts.size >= 150 && !cache.receipts.has(log.transactionHash)) throw new Error('Receipt sample exceeds scan capacity.');
        rows.push(await confirmed(provider,{txHash:log.transactionHash,logIndex:log.index,blockHash:log.blockHash,blockNumber:log.blockNumber},[f],cache,log));
      }
    }
  }
  return rows;
}
const scopeKey = w => createHash('sha256').update(JSON.stringify([[...w.wallets].sort(),
  [...w.projects].map(([a,ps]) => [a,[...ps].sort()]).sort()])).digest('hex');
async function collect({provider,watch,previous,restored=false,now=Date.now}) {
  if ((await provider.getNetwork()).chainId !== 8453n) throw new Error('Not Base mainnet.');
  const through = await provider.getBlockNumber() - CONFIRMATIONS + 1;
  if (!integer(through)) throw new Error('Missing Base head.');
  const anchor = await block(provider,through), time = now();
  if (time - anchor.timestamp*1000 > 180000 || anchor.timestamp*1000 > time+60000) throw new Error('Base reader head is stale.');
  const key = scopeKey(watch), queries = filters(watch);
  let prior = previous;
  if (prior && through < prior.coverage.through) throw new Error('Base reader is behind its checkpoint.');
  if (prior && (await block(provider,prior.coverage.through)).hash !== prior.coverage.blockHash) prior = null;
  const sameScope = prior?.scope === key, from = Math.max(0,through-SPAN+1,sameScope ? prior.coverage.through+1 : 0);
  const continuous = sameScope && from === prior.coverage.through+1;
  const rows = new Map(), cache = caches(), samples = history.filter(h => through >= h.block && queries.some(q => q.address === h.address));
  const scoped = e => {
    const role=W.classify(e,eth), owners=watch.projects.get(e.address);
    return owners && watch.wallets.has(e.wallet) && (!role.projectId || owners.has(role.projectId));
  };
  for (const hint of prior?.events || []) if (scoped(hint)) {
    // A persisted row is a locator, never a substitute for a receipt after restart.
    const row = restored ? await confirmed(provider,hint,queries,cache) : hint;
    if (scoped(row)) rows.set(row.id,row);
  }
  async function add(q,a,b) {
    for (const e of await scan(provider,q,a,b)) {
      if (!scoped(e)) continue;
      if (rows.has(e.id) && JSON.stringify(rows.get(e.id)) !== JSON.stringify(e)) throw new Error('Conflicting receipt identity.');
      rows.set(e.id,e);
    }
  }
  for (const h of samples) if (h.block < from && (!sameScope || !prior.coverage.samples.some(s=>s.address===h.address && s.block===h.block)))
    await add(queries.filter(q => q.address === h.address),h.block,h.block);
  if (from <= through) await add(queries,from,through);
  // Check the end again *after* reading receipts. Its ancestry binds the entire pass.
  if ((await block(provider,through)).hash !== anchor.hash) throw new Error('Base changed during observation.');
  const sorted = [...rows.values()].sort((a,b) => b.blockNumber-a.blockNumber || b.logIndex-a.logIndex);
  return {format:'canopy-ledger-threads',version:1,chainId:8453,status:'observed',scope:key,
    epoch:continuous && !restored ? prior.epoch : randomUUID(),checkedAt:new Date(time).toISOString(),
    coverage:{from:continuous ? prior.coverage.from : from,through,blockHash:anchor.hash,blockTime:anchor.timestamp,
      confirmations:CONFIRMATIONS,samples,retainedLimit:MAX_EVENTS,truncated:!!prior?.coverage.truncated || sorted.length>MAX_EVENTS,
      gap:!!prior?.coverage.gap || !!previous && !continuous},
    events:sorted.slice(0,MAX_EVENTS)};
}
function checkpoint(file) {
  return {
    async read() {
      let value;
      try { value = JSON.parse(await fs.readFile(file,'utf8')); }
      catch (err) { if (err.code === 'ENOENT') return null; throw err; }
      const c = value?.coverage;
      if (value?.format !== 'canopy-ledger-threads' || value.version !== 1 || value.chainId !== 8453 || !c ||
          !integer(c.from) || !integer(c.through) || c.from > c.through || !hashOK(c.blockHash) ||
          !Array.isArray(c.samples) || !Array.isArray(value.events) || value.events.length>MAX_EVENTS ||
          value.events.some(e=>e.blockNumber>c.through)) throw new Error('Unrecognized ledger checkpoint.');
      for (const e of value.events) W.classify(e,eth);
      return value;
    },
    async save(value) {
      const temp = `${file}.${randomUUID()}.tmp`;
      await fs.mkdir(path.dirname(file),{recursive:true});
      try { await fs.writeFile(temp,JSON.stringify(value),{mode:0o600,flag:'wx'}); await fs.rename(temp,file); }
      finally { await fs.rm(temp,{force:true}); }
    }
  };
}
function alchemyProvider(key) {
  if (!key) return null;
  const req = new eth.FetchRequest(`https://base-mainnet.g.alchemy.com/v2/${encodeURIComponent(key)}`);
  req.timeout = 10000;
  return new eth.JsonRpcProvider(req,8453,{batchMaxCount:1,cacheTimeout:-1});
}
function reader({provider,loadIndex,verifyMessage=eth.verifyMessage,now=Date.now,store}) {
  let saved, restored = false, result, next = 0, pending;
  const unavailable = reason => ({format:'canopy-ledger-threads',version:1,chainId:8453,status:'unavailable',reason});
  return function read() {
    if (!provider) return Promise.resolve(unavailable('Base receipt reader not configured.'));
    if (pending) return pending;
    if (result && now()<next) return Promise.resolve(result);
    pending = (async () => {
      try {
        if (saved === undefined && store) { saved = await store.read(); restored = !!saved; }
        const watch = publicScope(await loadIndex(),verifyMessage);
        const value = await collect({provider,watch,previous:saved,restored,now});
        if (store && (restored || value.coverage.blockHash !== saved?.coverage.blockHash || value.scope !== saved?.scope)) await store.save(value);
        saved = value; result = value; restored = false;
      } catch {
        restored = !!saved; // Reconfirm the retained receipts and start a new epoch after an outage.
        // Provider errors can contain the credentialed URL. Never log or return their raw messages.
        result = unavailable('Base receipts could not be confirmed. Coverage is unknown.');
      } finally { next = now()+TTL; pending = null; }
      return result;
    })();
    return pending;
  };
}
module.exports = { reader,publicScope,collect,alchemyProvider,checkpoint,iface,TTL,
  payoutSample(provider, watch, address, number) {
    const event = address === W.ROUTER ? 'PayrollPaid' : 'PerformancePaid';
    return scan(provider,filters(watch).filter(f => f.address === address && f.topics[0] === topic(event)),number,number);
  }
};
