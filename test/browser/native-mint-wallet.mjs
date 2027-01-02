// Offline adaptation of DecentMarket's supporter-canopy-handoff.browser rehearsal.
// No keys: the provider only decodes the real contract calls and returns fixture receipts.
export async function installWallet({owner, key}) {
  const E = window.ethers, cfg = (await (await fetch('/community-rewards.json')).json()).firstProject;
  const minter = cfg.minterAddress, collection = cfg.collectionAddress, listings = cfg.listingsAddress;
  const { CREATOR_MINTER_ABI, SELLER_LISTINGS_ABI } = await import('/scripts/vendor/market/creator-supporter.mjs');
  const abi = new Map([[minter, new E.Interface([...CREATOR_MINTER_ABI,
    'event CreatorEditionMinted(uint256 indexed tokenId,address indexed creator,address indexed to,uint256 amount)'])],
  [listings, new E.Interface(SELLER_LISTINGS_ABI)], [collection, new E.Interface([
    'function hasRole(bytes32,address) view returns(bool)', 'function creatorOf(uint256) view returns(address)',
    'function maxSupply(uint256) view returns(uint256)', 'function uri(uint256) view returns(string)',
    'function royaltyInfo(uint256,uint256) view returns(address,uint256)', 'function setApprovalForAll(address,bool)',
    'function isApprovedForAll(address,address) view returns(bool)',
    'function supportsInterface(bytes4) view returns(bool)', 'function balanceOf(address,uint256) view returns(uint256)',
    'function safeTransferFrom(address,address,uint256,uint256,bytes)',
    'event TokenRegistered(uint256 indexed tokenId,address indexed creator,uint256 maxSupply,uint8 kind,string uri)',
    'event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)',
    'event ApprovalForAll(address indexed account,address indexed operator,bool approved)'])]].map(([k,v])=>[k.toLowerCase(),v]));
  const at = address => abi.get(address.toLowerCase());
  const log = (address, name, args) => ({address,...at(address).encodeEventLog(at(address).getEvent(name),args)});
  const s = window.fixture = JSON.parse(sessionStorage.getItem('mock-chain') || 'null') ||
    { txs:[], approved:false, confirmations:1, stock:0, chain:'0x2105', account:owner };
  const save = () => sessionStorage.setItem('mock-chain',JSON.stringify(s));
  const project = E.id(`decent-project:${owner}:${key}`), blockHash = E.id('offline block');
  const byHash = h => s.txs.find(r => r.tx.hash===h);
  const provider = {
    get provider(){return this;},
    destroy() {}, async getNetwork() {return {chainId:BigInt(s.chain)};},
    async getCode() {return s.badCode?'0x00':'0x6000';},
    // Like wallets without eth_maxPriorityFeePerGas: the quote must use the 0.001 gwei Base tip, not ethers' 1 gwei.
    async send(method){if(method==='eth_getBlockByNumber') return {baseFeePerGas:'0x4c4b40'};throw Error('Unsupported '+method);},
    async getBalance(){return 10n**15n;},
    async estimateGas(){if(s.noQuote) throw Error('Base fee estimate unavailable');return 100n;}, async getTransactionCount(){return s.txs.length;},
    async getTransaction(h){const row=byHash(h);return row && {...row.tx,value:0n};},
    async getTransactionReceipt(h){const row=byHash(h);return row && {hash:h,from:owner,to:row.tx.to,blockNumber:100+row.tx.nonce,
      blockHash,status:1,logs:s.badReceipt===h ? [] : row.logs};},
    async getBlockNumber(){return 98+s.txs.length+s.confirmations;},async getBlock(){return {hash:blockHash};},
    async getLogs(){return s.txs.filter(r=>r.name==='list').map(r=>({...r.logs[1],transactionHash:r.tx.hash,blockHash,
      blockNumber:100+r.tx.nonce,index:1,transactionIndex:0,removed:false}));},
    async call({to,data}) {
      const a=at(to), {name}=a.parseTransaction({data});
      const sale=s.txs.find(t=>t.name==='list');
      if(name==='getListing' && sale) {
        const {args}=a.parseTransaction(sale.tx);
        return a.encodeFunctionResult(name,[[owner,owner,collection,args[1],args[3],args[4],args[2],1000,500,true]]);
      }
      const values={collection:[collection],hasRole:[true],isCreatorProjectApproved:[s.approved],paused:[false],
        isApprovedForAll:[s.operator || s.txs.some(t=>t.name==='setApprovalForAll')],sellerListingIds:[sale?[0]:[]],
        creatorEditionLimit:[100],creatorRoyaltyCapBps:[500],editionGiftRecipient:[listings],
        allowedCollection:[true],creatorSource:[minter],allowedPayToken:[true],feesConfigured:[true],
        creatorSaleFeeBps:[1000],resaleFeeBps:[500],feeRecipient:[listings],registerAndMintProduct:[17],registerAndMintProductWithGift:[17],
        setApprovalForAll:[],list:[0],creatorOf:[minter],maxSupply:[s.max||0],uri:[s.uri||''],royaltyInfo:[owner,s.royalty||0],
        supportsInterface:[true],balanceOf:[s.stock],productCreator:[owner],productProject:[project],safeTransferFrom:[]};
      return a.encodeFunctionResult(name,values[name]);
    },
    async getSigner(){return {signMessage:message=>window.ethereum.request({method:'personal_sign',params:[E.hexlify(E.toUtf8Bytes(message)),owner]}),sendTransaction:async tx=>{
      if(s.reject){s.reject=false;throw Object.assign(Error('User rejected the confirmation'),{code:'ACTION_REJECTED',reason:'rejected'});}
      const {name,args}=at(tx.to).parseTransaction(tx), hash=E.id(`${name}:${tx.nonce}`), logs=[];
      if(name===s.declineStep) throw Object.assign(Error('User rejected '+name),{code:4001});
      if(tx.nonce!==s.txs.length || tx.value!==0n || tx.chainId!==8453 || tx.maxFeePerGas!==11000000n || tx.maxPriorityFeePerGas!==1000000n) throw Error('Wrong fixture transaction');
      if(name.startsWith('registerAndMintProduct')){
        if(args[5]!==project) throw Error('Wrong project');
        const gift=args.length===7?args[0]/10n:0n; s.stock=Number(args[0]-gift);
        s.max=String(args[1]); s.uri=args[2]; s.royalty=Number(args[4]);
        logs.push(log(minter,'CreatorProjectLinked',[17,owner,project]),log(minter,'CreatorProductRegistered',[17,owner,owner,args[4],args[1]]),
          log(minter,'CreatorEditionMinted',[17,owner,owner,s.stock]),log(collection,'TokenRegistered',[17,minter,args[1],0,args[2]]),
          log(collection,'TransferSingle',[minter,E.ZeroAddress,owner,17,s.stock]));
        if(gift) logs.push(log(collection,'TransferSingle',[minter,E.ZeroAddress,args[6],17,gift]));
      }else if(name==='setApprovalForAll') logs.push(log(collection,'ApprovalForAll',[owner,...args]));
      else if(name==='list'){
        logs.push(log(collection,'TransferSingle',[listings,owner,listings,args[1],args[2]]),
          log(listings,'ListingCreated',[0,owner,args[0],args[1],args[3],args[4],args[2],1000]));s.stock-=Number(args[2]);
      }else if(name==='safeTransferFrom'){
        logs.push(log(collection,'TransferSingle',[owner,...args.slice(0,4)]));s.stock-=Number(args[3]);
      }else throw Error(`Unexpected ${name}`);
      const unknown=s.unknown; s.unknown=false;
      s.txs.push({name,tx:{to:tx.to,from:owner,data:tx.data,nonce:tx.nonce,chainId:8453,hash},logs});save();
      if(unknown) throw Error('Unknown wallet response after fixture broadcast');
      return {hash,wait:async()=>{}};
    }};}
  };
  window.ethereum={request:async({method})=>{
    if(method==='eth_accounts') return [s.account];
    if(method==='eth_chainId') return s.chain;
    throw Error(`Unexpected wallet method ${method}`);
  }};
  window.ethers={...E,BrowserProvider:class{constructor(){return provider;}},JsonRpcProvider:class{constructor(){return provider;}}};
  window.decentCanopyWallet={address:owner,chainId:8453};
}
