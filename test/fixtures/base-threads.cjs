'use strict';
const eth = require('../../relay/node_modules/ethers');
const { iface } = require('../../relay/ledger-threads');
const W = require('../../scripts/ledger-weave');

// Only implements the reads used by the observer. It has no network transport.
function fixture(now = Date.now()) {
  const origin = 67000000, logs = [], queries = [], receiptReads = [];
  const rpc = {
    head:origin, fork:new Map(), logs, queries, receiptReads, status:1,
    getNetwork:async () => ({chainId:8453n}),
    getBlockNumber:async () => rpc.head,
    getBlock:async n => ({number:n, hash:rpc.hash(n), timestamp:Math.floor(now/1000)+(n-origin)*2}),
    hash:n => eth.id(`fixture block ${n}/${rpc.fork.get(n) || 0}`),
    getLogs:async query => {
      queries.push(query);
      if (rpc.maxLogRange && query.toBlock-query.fromBlock+1>rpc.maxLogRange) {
        const error = new Error('eth_getLogs block range exceeds provider limit');
        error.code = -32005;
        throw error;
      }
      const found = logs.filter(l => l.blockNumber>=query.fromBlock && l.blockNumber<=query.toBlock && l.address===query.address &&
        query.topics.every((t,i)=>t===null || (Array.isArray(t) ? t.includes(l.topics[i]) : t===l.topics[i])));
      return rpc.duplicates ? found.concat(found) : found;
    },
    getTransactionReceipt:async tx => {
      receiptReads.push(tx);
      const matching=logs.filter(l=>l.transactionHash===tx);
      if (!matching.length) return null;
      const {blockHash,blockNumber}=matching[0];
      return {hash:tx,status:rpc.status,blockHash,blockNumber,logs:matching.map(l=>({...l,...rpc.receiptOverride}))};
    }
  };
  function add(name,args,n,index,address) {
    const encoded=iface.encodeEventLog(iface.getEvent(name),args);
    const l={...encoded,transactionHash:eth.id(`fixture tx ${n}`),index,blockNumber:n,blockHash:rpc.hash(n),
      address:address || (name==='PerformancePaid'?W.ESCROW:W.ROUTER),removed:false};
    logs.push(l); return l;
  }
  const pay=(wallet,slug,n,index,amount=1250000n) => add('PayrollPaid',[eth.id(slug),W.USDC,wallet,amount,
    eth.id(`work ${n}:${index}`),eth.id('repo reference'),eth.id('contributor'),'',eth.ZeroHash],n,index);
  return {rpc,add,pay,now};
}
module.exports={fixture};
