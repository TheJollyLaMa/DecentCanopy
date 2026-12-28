'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { ethers } = require('../relay/node_modules/ethers'), records = require('../scripts/creator-records');
const creator = `0x${'1'.repeat(40)}`, minter = `0x${'2'.repeat(40)}`, collection = `0x${'3'.repeat(40)}`;
const hash = ethers.id('mint'), blockHash = ethers.id('block'), key = 'porch', id = records.projectId(creator,key);
function event(address, abi, args) {
  const iface = new ethers.Interface(['event '+abi]); return { address, ...iface.encodeEventLog(iface.fragments[0],args) };
}
function fixture() {
  const receipt = { hash, blockNumber: 7, blockHash, from:creator, to:minter, status:1, logs:[
    event(minter,'CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)',[83n,creator,ethers.id(id)]),
    event(minter,'CreatorProductRegistered(uint256 indexed tokenId,address indexed creator,address indexed royaltyReceiver,uint96 royaltyFeeBps,uint256 maxSupply)',[83n,creator,creator,500n,100n]),
    event(minter,'CreatorEditionMinted(uint256 indexed tokenId,address indexed creator,address indexed to,uint256 amount)',[83n,creator,creator,9n]),
    event(collection,'TokenRegistered(uint256 indexed tokenId,address indexed creator,uint256 maxSupply,uint8 kind,string uri)',[83n,minter,100n,0,'ipfs://art']),
    event(collection,'TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',[minter,ethers.ZeroAddress,creator,83n,9n]),
  ] };
  return { receipt, options:{creator,key,hash,config:{minterAddress:minter,collectionAddress:collection},ethers,records,
    provider:{getNetwork:async()=>({chainId:8453}),getTransactionReceipt:async()=>receipt,getBlockNumber:async()=>8,getBlock:async()=>({hash:blockHash})},
    loadCreator:async()=>({record:{wallet:creator,projects:[{key,name:'Porch music'}]}})} };
}
test('a confirmed register-and-mint reveals the signed project even without a listing',async()=>{
  const {verifyCreatorArrival} = await import('../scripts/creator-mint-proof.mjs');
  const proof = await verifyCreatorArrival(fixture().options);
  assert.deepEqual([proof.project.name,proof.projectId,proof.tokenId],['Porch music',id,'83']);
  const relayed = fixture(); relayed.receipt.to = '0xdb9b1e94b5b69df7e401ddbede43491141047db3';
  assert.equal((await verifyCreatorArrival(relayed.options)).tokenId, '83', 'a smart-account relayed mint still counts');
  const bundled = fixture(); bundled.receipt.from = `0x${'4'.repeat(40)}`;
  assert.equal((await verifyCreatorArrival(bundled.options)).tokenId, '83', 'a bundler-submitted (Ambire) mint still counts');
});
test('another project, missing edition delivery, failed receipts and orphaned blocks do not earn a branch',async()=>{
  const {verifyCreatorArrival} = await import('../scripts/creator-mint-proof.mjs');
  const other = `0x${'4'.repeat(40)}`;
  for (const change of [
    f=>{f.options.key='other';}, f=>{f.receipt.logs[0].address=creator;}, f=>{f.receipt.logs.pop();},
    f=>{f.receipt.from=other; f.receipt.logs[0]=event(minter,'CreatorProjectLinked(uint256 indexed tokenId,address indexed creator,bytes32 indexed projectHash)',[83n,other,ethers.id(id)]);},
    f=>{f.receipt.status=0;}, f=>{f.receipt.blockHash=ethers.id('orphan');},
    f=>{f.options.provider.getBlockNumber=async()=>7;},
    f=>{f.options.provider.getNetwork=async()=>({chainId:1});},
  ]) {
    const f=fixture(); change(f); await assert.rejects(verifyCreatorArrival(f.options));
  }
});
