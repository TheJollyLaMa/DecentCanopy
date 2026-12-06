import { createRequire } from 'node:module';
import { ethers as eth } from '../../relay/node_modules/ethers/lib.esm/index.js';
import R from '../../scripts/creator-records.js';
import W from '../../scripts/ledger-weave.js';
import { purchaseProofs, START } from '../../scripts/supporter-connections.mjs';
import { NFT, SELLER, MINTER, GIFT, PURCHASE, TRANSFERS } from '../../scripts/creator-history-index.mjs';
import { receiptActivity } from '../../scripts/creator-history-proofs.mjs';

const require = createRequire(import.meta.url);
const bundled = require('../../data/decent-creators.json');
export const edition = id => `supporter-edition:8453:${NFT}:${id}`;
export async function profiles({ sharedRepo = false, mutual = false, sharedReference = false, includeBundled = false } = {}) {
  const signers = Array.from({length:3}, () => eth.Wallet.createRandom());
  const [a,b,c] = signers.map(s => s.address.toLowerCase()), project = w => R.projectId(w,'studio');
  const updatedAt = new Date().toISOString();
  const index = {version:1,updatedAt,creators:includeBundled ? [...bundled.creators] : []};
  for (const [i,s] of signers.entries()) {
    const wallet = s.address.toLowerCase();
    let r = R.validate({format:'decentcanopy-creator',version:2,revision:1,previousCid:null,consent:true,wallet,updatedAt,
      name:['Ada','Bea','Cy'][i],projects:[{key:'studio', name:i===1 ? 'Field recordings' : 'Common name',status:'active',
        repositories:i===0 ? ['https://github.com/demo/studio','https://github.com/thejollylama/decentbusking'] :
          i===2 ? ['https://github.com/another/studio'] : sharedRepo ? ['https://github.com/Demo/Studio'] : [],
        related:sharedReference && i<2 ? [project(c)] : i===1 ? [project(a)] : i===0 && mutual ? [project(b)] : []}], funds:[],funding:[],journey:[]});
    r = R.validate(R.setProjectLedgers(r,'studio',R.parseLedgerLines(
      [W.USDC, NFT, ...(i === 2 ? [] : [W.ROUTER])].map(v => `${v} | Declared use`).join('\n'))));
    const message = R.message(r), signature = await s.signMessage(message);
    // Real raw CIDv1 for the portable envelope bytes, never uploaded or pinned.
    const bytes = eth.toUtf8Bytes(JSON.stringify({format:'decentcanopy-signed-creator',version:1,message,signature}));
    const bits = [...eth.getBytes(eth.concat(['0x01551220',eth.sha256(bytes)]))].map(n=>n.toString(2).padStart(8,'0')).join('');
    const cid = 'b'+bits.match(/.{1,5}/g).map(s=>'abcdefghijklmnopqrstuvwxyz234567'[parseInt(s.padEnd(5,'0'),2)]).join('');
    index.creators.push({record:r,message,signature,cid,publishedAt:updatedAt});
  }
  const verified = R.verifyPublicIndex(index,eth.verifyMessage);
  const graph = W.project(R.apply({projects:[],associations:[]},verified.creators.map(c=>c.entry)));
  return {a,b,c,index,project,graph};
}

// Both facts pass through the existing canonical receipt decoders. Neither signer
// is funded. The final bare transfer resembles a gift but has no gift event.
export async function trades({a,b,project}) {
  const block = START+20, tx = eth.id('local sidecar receipt'), blockHash = eth.id('local confirmed block');
  const log = (address, abi, name, values, index) => ({address, index, transactionHash:tx, blockHash,
    ...new eth.Interface(abi).encodeEventLog(name,values)});
  const transfer = (op,from,to,id,index) => log(NFT,TRANSFERS,'TransferSingle',[op,from,to,id,1n],index);
  const logs = [log(SELLER,[PURCHASE],'Purchased',[17n,b,a,1n,eth.ZeroAddress,100n],1),transfer(SELLER,SELLER,b,902,2),
    transfer(MINTER,eth.ZeroAddress,b,901,3),log(MINTER,[GIFT],'CreatorEditionsGifted',[901n,a,b,1n],4),transfer(a,a,b,903,5)];
  const provider = {getNetwork:async()=>({chainId:8453n}),getBlockNumber:async()=>block+3,
    getBlock:async()=>({hash:blockHash,timestamp:Math.floor(Date.now()/1000)}),
    getTransactionReceipt:async()=>({status:1,hash:tx,blockHash,blockNumber:block,logs})};
  class Contract {
    getListing = async()=>({collection:NFT,tokenId:902n,creator:a,seller:a,payToken:eth.ZeroAddress});
    creatorSource = async()=>MINTER; productCreator = async()=>a; productProject = async()=>eth.id(project(a));
    uri = async()=>'ipfs://fixture';
  }
  const ethers = {...eth,Contract};
  return {block, tx, proofs:await purchaseProofs(tx,provider,ethers,new Set([b])),
    rows:(await receiptActivity(tx,b,{provider,eth:ethers,head:block+3})).rows};
}
