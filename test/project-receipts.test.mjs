import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { ethers as eth } from '../relay/node_modules/ethers/lib.esm/index.js';
import { collectProjectReceipts } from '../scripts/build-project-receipts.mjs';
import { emptyHolders } from '../scripts/supporter-holders.mjs';
import { GIFT, MINTER, NFT, TRANSFERS } from '../scripts/creator-history-index.mjs';
import W from '../scripts/ledger-weave.js';
import UI from '../scripts/ledger-thread-ui.js';
import { profiles } from './fixtures/creator-trees.mjs';
const require=createRequire(import.meta.url), ens=require('../data/ens-publication.json');
const agency=ens.profiles[ens.parent].records['addr(Base)'];

test('new signer gains only canonical public fund payouts; a duplicate live log is not a second payment',async()=>{
  const f=await profiles({includeBundled:true}), {rpc,pay,now}=require('./fixtures/base-threads.cjs').fixture();
  const n=rpc.head-10, l=pay(f.b,'dbusk-playback',n,0);
  const item={recipient:f.b,verification:'verified',paidAt:new Date(now-30000).toISOString(),blockNumber:n,
    fundId:eth.id('dbusk-playback'),txHash:l.transactionHash,logIndex:0,asset:W.USDC,amountUnits:'1250000'};
  const args={provider:rpc,profiles:f.index,ens,holders:emptyHolders(),bookings:{escrowAddress:W.ESCROW,ready:true,bookings:[]},
    payroll:{ready:true,chainId:8453,routerAddress:W.ROUTER,entries:[item,{...item,fundId:eth.id('some-other-project')}]}};
  const history=await collectProjectReceipts(args);
  assert.equal(history.events.length,1);
  const [edge]=W.threads(f.graph,history.events,eth);
  assert.equal(edge.target,`decent-creator:${f.b}`); assert.equal(edge.evidence[0].projectId,W.BUSKING);
  assert.equal(UI.mergeEdges([edge],[edge])[0].evidence.length,1);
  rpc.queries.length=0;
  assert.deepEqual((await collectProjectReceipts({...args,prior:history})).events,history.events);
  assert.equal(rpc.queries.length,0,'existing verified seed does not trigger a repeat log scan');
  item.amountUnits='999'; await assert.rejects(collectProjectReceipts(args),/does not match Base/);
  rpc.receiptOverride={blockHash:eth.ZeroHash}; await assert.rejects(collectProjectReceipts(args),/canonical/);
});

test('Agency mint share requires the signed origin, actual minter gift and exact rounded delivery, not merely a transfer',async()=>{
  const f=await profiles(), {rpc}=require('./fixtures/base-threads.cjs').fixture();
  const n=rpc.head-10, tx=eth.id('newcomer mint'), tokenId='901';
  const linked='event CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)';
  const iface=new eth.Interface([linked,GIFT,...TRANSFERS]);
  function add(name,address,args) {
    rpc.logs.push({...iface.encodeEventLog(iface.getEvent(name),args),index:rpc.logs.length,address,transactionHash:tx,blockHash:rpc.hash(n),blockNumber:n});
  }
  add('CreatorProjectLinked',MINTER,[tokenId,f.b,eth.id(f.project(f.b))]);
  add('TransferSingle',NFT,[MINTER,eth.ZeroAddress,f.b,tokenId,800]);
  add('TransferSingle',NFT,[MINTER,eth.ZeroAddress,agency,tokenId,88]);
  add('CreatorEditionsGifted',MINTER,[tokenId,f.b,agency,88]);
  const args={provider:rpc,profiles:f.index,ens,holders:{...emptyHolders(),holders:[[tokenId,agency,n],[tokenId,f.b,n]]},
    bookings:{ready:true,escrowAddress:W.ESCROW,bookings:[]},payroll:{ready:true,chainId:8453,routerAddress:W.ROUTER,entries:[]}};
  const valid=await collectProjectReceipts(args);
  assert.deepEqual(valid.gifts,[{issuer:f.b,projectId:f.project(f.b),tokenId,recipient:agency,quantity:'88',total:'888',txHash:tx,logIndex:2,blockNumber:n}]);
  rpc.logs[1]={...rpc.logs[1],...iface.encodeEventLog('TransferSingle',[MINTER,eth.ZeroAddress,f.b,tokenId,1])};
  assert.deepEqual((await collectProjectReceipts(args)).gifts,[]);
  rpc.logs.pop(); assert.deepEqual((await collectProjectReceipts(args)).gifts,[]);
});

test('a different performer and booking join the Busking project only with matched public terms and a paid escrow receipt',async()=>{
  const f=await profiles({includeBundled:true}), {rpc,add,now}=require('./fixtures/base-threads.cjs').fixture();
  const id='new-public-show', termsHash=eth.id('signed terms'), n=rpc.head-4;
  const log=add('PerformancePaid',[eth.id(id),f.a,3000000n,termsHash],n,1);
  const booking={id,status:'paid',mode:'phase1',wallet:f.a,endUtc:new Date(now-30000).toISOString(),paidUnits:'3000000',termsHash,
    transactions:{PerformancePaid:{hash:log.transactionHash,blockNumber:n,status:'confirmed'}}};
  const args={provider:rpc,profiles:f.index,ens,holders:emptyHolders(),bookings:{escrowAddress:W.ESCROW,ready:true,bookings:[booking]},
    payroll:{ready:true,chainId:8453,routerAddress:W.ROUTER,entries:[]}};
  const {events}=await collectProjectReceipts(args);
  const live=W.threads(f.graph,events,eth), history=W.threads(f.graph,events,eth,{publishedBookings:true});
  assert.equal(live[0].evidence[0].projectId,null);
  const merged=UI.mergeEdges(history,live);
  assert.equal(merged[0].evidence.length,1); assert.equal(merged[0].evidence[0].projectId,W.BUSKING);
  booking.termsHash=eth.ZeroHash; await assert.rejects(collectProjectReceipts(args),/does not match Base/);
});
