// Project-published hints only. No wallet-wide archive scans on publication or page load.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ethers as eth } from '../relay/node_modules/ethers/lib.esm/index.js';
import reader from '../relay/ledger-threads.js';
import W from './ledger-weave.js';
import R from './creator-records.js';
import { checkHolders } from './supporter-holders.mjs';
import { receiptActivity } from './creator-history-proofs.mjs';
import { MINTER, GIFT, HASH, NFT } from './creator-history-index.mjs';

const service = 'https://decentbusking.onrender.com/api/';
const lower = s => String(s || '').toLowerCase();
const DAY = 86400, BUDGET = 128;
const signed = 'event CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)';
const minter = new eth.Interface([GIFT,signed]);
const read = async file => JSON.parse(await readFile(new URL(`../data/${file}.json`,import.meta.url),'utf8'));
const json = async name => {
  const res = await fetch(service+name,{signal:AbortSignal.timeout(30000)});
  if (!res.ok) throw new Error(`Busking ${name} HTTP ${res.status}`);
  return res.json();
};

export async function collectProjectReceipts({provider,profiles,ens,holders,payroll,bookings,prior}) {
  if ((await provider.getNetwork()).chainId !== 8453n) throw new Error('Expected Base mainnet');
  const through = await provider.getBlockNumber()-3, anchor = await provider.getBlock(through);
  if (!HASH.test(anchor?.hash)) throw new Error('Base confirmation block unavailable');
  if (prior && (prior.chainId!==8453 || prior.through>through || (await provider.getBlock(prior.through))?.hash!==prior.blockHash))
    throw new Error('Project receipt checkpoint changed; rebuild from the published hints');
  const watch = reader.publicScope(profiles,eth.verifyMessage), projects = new Map();
  for (const {record} of profiles.creators) for (const p of record.projects) {
    const id = R.projectId(record.wallet,p.key);
    projects.set(eth.id(id),{issuer:record.wallet,projectId:id});
  }
  const agency = lower(ens.profiles?.['decentagency.eth']?.records?.['addr(Base)']);
  if (ens.parent!=='decentagency.eth' || !eth.isAddress(agency) || agency===eth.ZeroAddress) throw new Error('Agency Base ENS record unavailable');
  if (!payroll.ready || payroll.chainId!==8453 || lower(payroll.routerAddress)!==W.ROUTER || !Array.isArray(payroll.entries) ||
      !bookings.ready || lower(bookings.escrowAddress)!==W.ESCROW || !Array.isArray(bookings.bookings)) throw new Error('Public Busking ledgers unavailable');
  const since = anchor.timestamp-62*DAY, funds = new Set(W.funds.filter(f=>f[2]===W.BUSKING).map(f=>eth.id(f[0])));
  const events = new Map(), pending = new Map();
  for (const row of prior?.events || []) {
    W.classify(row,eth);
    if (watch.wallets.has(row.wallet)) events.set(row.id,row);
  }
  function hint(address,block,tx,wallet,test,booking) {
    if (!HASH.test(tx) || !Number.isSafeInteger(block) || block<W.deployments[address].start) throw new Error('Invalid public payout locator');
    if (block>through) return;
    const matches=e=>e.address===address && e.blockNumber===block && e.txHash===tx && test(e);
    const saved=[...events.values()].find(matches);
    if (saved) {
      if (booking) events.set(saved.id,{...saved,buskingBooking:booking});
      return;
    }
    const key=`${address}:${block}`;
    if (!pending.has(key)) pending.set(key,{address,block,tests:[],wallets:new Set()});
    pending.get(key).wallets.add(wallet);
    pending.get(key).tests.push({matches,booking});
  }
  for (const p of payroll.entries) if (p.verification==='verified' && funds.has(p.fundId) && watch.wallets.has(lower(p.recipient)) &&
      Date.parse(p.paidAt)>=since*1000) {
    hint(W.ROUTER,p.blockNumber,p.txHash,lower(p.recipient),e=>e.logIndex===p.logIndex && e.wallet===lower(p.recipient) &&
      e.fundId===p.fundId && e.asset===lower(p.asset) && e.amount===p.amountUnits);
  }
  for (const b of bookings.bookings) {
    const tx=b.transactions?.PerformancePaid;
    if (b.mode==='phase1' && !b.escrowVersion && b.status==='paid' && tx?.status==='confirmed' && watch.wallets.has(lower(b.wallet)) &&
        Date.parse(b.endUtc)>=since*1000) hint(W.ESCROW,tx.blockNumber,tx.hash,lower(b.wallet),e=>e.wallet===lower(b.wallet) &&
          e.bookingId===eth.id(b.id) && e.termsHash===b.termsHash && e.amount===b.paidUnits,b.id);
  }
  const history=checkHolders(holders), seen = new Set(history.holders.filter(([,w])=>watch.wallets.has(w)).map(([id,,n])=>`${id}:${n}`));
  const gifts=(prior?.gifts || []).filter(g=>g.recipient===agency && watch.wallets.has(g.issuer));
  const candidates=history.holders.filter(([id,w,n])=>w===agency && n<=through && seen.has(`${id}:${n}`) && !gifts.some(g=>g.tokenId===id));
  // Bounded per refresh; the next scheduled pass picks up remaining published hints.
  let budget=BUDGET;
  for (const {address,block,tests,wallets} of pending.values()) {
    if (!budget) break;
    budget--;
    const rows=await reader.payoutSample(provider,{...watch,wallets},address,block);
    for (const {matches,booking} of tests) {
      const row=rows.find(matches);
      if (!row) throw new Error(`Published payout does not match Base block ${block}`);
      if (row.blockTime>=since) events.set(row.id,booking ? {...row,buskingBooking:booking} : row);
    }
  }
  for (const [tokenId,,block] of candidates) {
    if (!budget) break;
    budget--;
    const logs=await provider.getLogs({address:MINTER,fromBlock:block,toBlock:block,
      topics:minter.encodeFilterTopics('CreatorEditionsGifted',[tokenId,null,agency])});
    for (const log of logs) {
      const receipt=await provider.getTransactionReceipt(log.transactionHash);
      if (!receipt || receipt.blockNumber!==block || receipt.blockHash!==log.blockHash || log.removed) throw new Error('Mint receipt changed');
      const links=receipt.logs.filter(l=>lower(l.address)===MINTER).map(l=>minter.parseLog(l))
        .filter(e=>e?.name==='CreatorProjectLinked' && String(e.args.tokenId)===tokenId);
      const origin=links.length===1 && projects.get(links[0].args.projectHash);
      if (!origin || lower(links[0].args.creator)!==origin.issuer || origin.issuer===agency) continue;
      const {rows}=await receiptActivity(log.transactionHash,origin.issuer,{provider,eth,head:through+1});
      const gift=rows.find(r=>r.kind==='mint-gift' && r.to===agency && r.tokenId===tokenId && r.giver===origin.issuer);
      const kept=rows.find(r=>r.kind==='mint' && r.to===origin.issuer && r.tokenId===tokenId && r.operator===MINTER);
      if (!gift || !kept || BigInt(gift.quantity)!==(BigInt(gift.quantity)+BigInt(kept.quantity))/10n) continue;
      gifts.push({...origin,tokenId,recipient:agency,quantity:gift.quantity,total:String(BigInt(kept.quantity)+BigInt(gift.quantity)),
        txHash:gift.tx,logIndex:gift.index,blockNumber:block});
    }
  }
  if ((await provider.getBlock(through))?.hash!==anchor.hash) throw new Error('Base changed while verifying project receipts');
  return {version:1,chainId:8453,collection:NFT,through,blockHash:anchor.hash,checkedAt:new Date(anchor.timestamp*1000).toISOString(),
    remaining:Math.max(0,pending.size+candidates.length-BUDGET),events:[...events.values()].sort((a,b)=>a.blockNumber-b.blockNumber || a.logIndex-b.logIndex),gifts};
}

export async function build(provider) {
  let prior;
  try { prior=await read('project-receipts'); } catch (error) { if (error.code!=='ENOENT') throw error; }
  const [profiles,ens,holders,payroll,bookings]=await Promise.all([read('decent-creators'),read('ens-publication'),
    read('supporter-holders'),json('payroll/ledger'),json('live-bookings')]);
  const next=await collectProjectReceipts({provider,profiles,ens,holders,payroll,bookings,prior});
  const file=new URL('../data/project-receipts.json',import.meta.url), temp=new URL(`${file.href}.tmp`);
  await writeFile(temp,JSON.stringify(next,null,2)+'\n'); await rename(temp,file);
  console.log(`Base ${next.through}: ${next.events.length} verified payouts, ${next.gifts.length} Agency mint shares, ${next.remaining} deferred hints.`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const provider=new eth.JsonRpcProvider(process.env.BASE_RPC_URL || 'https://base-rpc.publicnode.com',8453,{cacheTimeout:-1});
  try { await build(provider); } finally { provider.destroy(); }
}
