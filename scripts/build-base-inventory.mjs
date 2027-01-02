// Read only public, reviewed fields. This tool never opens a wallet or contacts an RPC.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { officeOverlay } from './office-projects.mjs';
import R from './creator-records.js';
import I from './base-inventory.js';

const require=createRequire(import.meta.url);
const data=n=>new URL(`../data/${n}.json`,import.meta.url);
const read=async n=>JSON.parse(await readFile(data(n),'utf8'));
const pins={
  'decent-canopy':['4c47219b3517bb24a1651c3f1f2045ad6d55c5b0','2026-12-05T20:56:03Z'],
  'decent-busking':['6f32659beba992c492f6772fac475dd83fec11a3','2026-12-05T22:37:47Z'],
  market:['a617442380f7b8f19ac6f8b6ac8e0890c41c9935','2026-12-01T07:36:48Z'],
  'big-nuten':['f33c4876b9d3ebf6380cc762b666d38e51036aac','2026-11-13T13:20:14Z'],
  'green-tea-hut':['0308532eadfc48018d78d81df2c698b0a6e45d4a','2026-11-12T17:05:58Z'],
  artfi:['2d98a6f035a9acf0163dca423035bd89e7d11a10','2026-11-29T01:38:05Z'],
  airdrop:['67d573710830954e01751904eb477d3bef85481e','2026-11-28T17:09:42Z'],
  escrow:['8d2b712ca9c98be0fd01be35dc6011fb2e493729','2026-11-28T17:09:31Z'],
  subscriptions:['03aaa1752a575cfb62fa17a9a86928d0d1e61d0a','2026-11-28T17:09:37Z'],
  calendar:['08e60c4157e294be85d2fc88a5a53b33778d5bd9','2026-11-12T17:05:32Z'],
  asteroid:['3324b27fe727e2efd239cf73b601195c67f05b89','2026-11-17T17:59:10Z'],
  dlang:['279aed357160dbe4a9bbf43022442e8c5fc0aa69','2026-11-28T16:26:26Z'],
  'decent-jukebox':['3958594ca7f355f412894291cb12de8dd2b12ed1','2026-11-12T17:13:20Z'],
};
const notes={
  invoice:'The V1 default is a local demonstration. No Base deployment was confirmed in the reviewed sources.',
  nda:'The archived address lacks verified deployment evidence. No Base contract is attributed here.',
  'green-tea-party':'The reviewed registry configuration is on Optimism, not Base. The Hut has its own Base records.',
  'babel-bet':'The shared repository documents Polygon. No Base deployment was established for this product.',
  'babel-prototype':'The shared repository documents Polygon. No Base deployment was established for this prototype.',
  pilgrimages:'The Supporter edition is on Base. V1 source and a network definition alone do not establish a deployed pilgrimage contract.',
};
const collection='DecentNFT v0.2', songs='DecentNFT v0.3', sale='Supporter sales escrow', router='Settlements Router';
const bus='decent-busking', canopy='decent-canopy', big='big-nuten', hut='green-tea-hut', voyager='asteroid';
const compare=(a,b)=>a<b?-1:a>b?1:0;
const timing=(when,{at,block,tx})=>at||block||tx?{when,...at&&{at},...block&&{block},...tx&&{tx}}:{};
const deployed=d=>timing('Deployment',{at:d.deployedAt,block:d.deploymentBlock??d.blockNumber??d.startBlock??d.block,tx:d.transactionHash??d.deploymentTx??d.transaction});
const base=d=>assert.equal(d.chainId,8453,'Expected Base mainnet');
function literal(text,key) {
  const re=new RegExp(`(?:^|\\s)${key}\\s*[:=]\\s*['"](0x[0-9a-fA-F]{40})['"]`,'g');
  const matches=[...new Set([...text.matchAll(re)].map(m=>m[1]))];
  assert.equal(matches.length,1,`Ambiguous/missing literal: ${key}`); return matches[0];
}
async function build(reviewedAt) {
  const [agency,snapshot,index,activity]=await Promise.all(['agency-map','office-public-cache','decent-creators','repository-activity'].map(read));
  const graph=officeOverlay(R.apply({projects:[],associations:[]},index.creators),agency,{mode:'cached',snapshot});
  const cards=graph.projects.map(n=>n.officeProject).filter(Boolean).sort((a,b)=>compare(a.id,b.id));
  const projects=cards.map(p=>({id:p.id,repo:p.repoURL?new URL(p.repoURL).pathname.slice(1).toLowerCase():null}));
  const byId=new Map(projects.map(p=>[p.id,p])), sources=[], links=[];
  async function source(id,path,release,pin=pins[id]) {
    const repo=byId.get(id).repo;
    const [rev,asOf]=release||pin;
    const where=release?`releases/download/${rev}/${path}`:`blob/${rev}/${path}`;
    const url=`https://github.com/${repo}/${where}`;
    const r=await fetch(release?url:`https://raw.githubusercontent.com/${repo}/${rev}/${path}`,{credentials:'omit',signal:AbortSignal.timeout(25000)});
    if(!r.ok) throw Error(`Public source HTTP ${r.status}: ${url}`);
    const bytes=Buffer.from(await r.arrayBuffer()), source=sources.length;
    sources.push({repo,url,asOf,sha256:createHash('sha256').update(bytes).digest('hex')});
    const raw=bytes.toString('utf8');
    return [path.endsWith('.json')?JSON.parse(raw):raw,(project,address,name,kind,role,when={})=>{
      assert.ok(byId.has(project) && /^0x[\da-fA-F]{40}$/.test(address),`Missing contract for ${project}: ${role} in ${url}`);
      links.push({project,address:address.toLowerCase(),name,kind,role,source,...when});
    }];
  }
  for (const [id,path] of [['airdrop','data/deployment.json'],['escrow','default/deployment.json'],
    ['subscriptions','default/deployment.json'],['artfi','deployments/base-reward-nft-escrow.json']]) {
    const [d,add]=await source(id,path); base(d);
    add(id,d.address,d.contractName||'Reward NFT Escrow','deployment','Base deployment manifest',deployed(d));
  }
  {
    const [d,add]=await source(big,'deployments/base.json'); base(d);
    for(const [key,name,kind] of [['bnut','BNUT','use'],['treasury','BigNuten Treasury','deployment'],
      ['governance','BigNuten Governance','deployment'],['networkRegistry','BigNuten Network Registry','deployment'],
      ['decentNft',collection,'use'],['decentEscrow',sale,'use']]) add(big,d[key],name,kind,`BigNuten manifest: ${key}`);
    const when=timing('Replacement',{at:d.streakBetReplacementAt});
    add(big,d.streakBetEscrow,'StreakBet Escrow','deployment','Replacement challenge escrow',when);
    add(big,d.previousStreakBetEscrow,'StreakBet Escrow (previous)','historical','Replaced challenge escrow',when);
    const [pay,payroll]=await source(big,'settlement-router.json'); base(pay);
    payroll(big,pay.routerAddress,router,'use',`Repo development: ${pay.fundSlug}`);
    for (const symbol of ['BNUT','USDC','ART']) payroll(big,pay.assets[symbol].address,symbol,'use','Configured payroll asset');
    const [sharing,health]=await source(big,'data-sharing-settlement.json'); base(sharing);
    health(big,sharing.routerAddress,router,'use',`Data sharing: ${sharing.fundSlug}`);
    const [registry,network]=await source(big,'network-registry.json'); base(registry);
    network(big,registry.settlementRouterAddress,router,'use',`Node rewards: ${registry.rewardFundSlug}`);
  }
  {
    const [d,add]=await source(hut,'web/base-deployment.json'); base(d);
    add(hut,d.address,d.contract,'deployment','Base treasury V2',deployed(d));
    assert.equal(d.previous.status,'retired');
    add(hut,d.previous.address,d.previous.contract,'historical','Retired Base treasury V1',deployed(d.previous));
    const [store,use]=await source(hut,'web/storefront-deployment.json'); base(store);
    assert.equal(store.address,d.address); use(hut,store.usdcAddress,'USDC','use','Storefront currency');
  }
  {
    const [s,add]=await source('artfi','index.html');
    const a=literal(s,'publicRouterAddress');
    add('artfi',a,router,'use','ArtFi treasury interface');
    add('decent-settlements-router',a,router,'use','Shared router identified by the ArtFi interface');
    add('artfi',literal(s,'artTokenAddress'),'ART','use','Settlement asset');
    add('artfi',literal(s,'ARTFI_NETWORK_REGISTRY_ADDRESS'),'ArtFi Network Registry','use','Network registry');
  }
  for(const id of [bus,canopy]) {
    const [d,add]=await source(id,'payroll-assets.json'); base(d);
    add(id,d.routerAddress,router,'use',`Payroll fund: ${d.fundSlug}`);
    for(const [symbol,{address}] of Object.entries({...d.assets,...d.campaignAssets})) {
      if (!['USDC','ART','Ommm'].includes(symbol)) continue;
      add(id,address,symbol,'use',`Configured payroll or campaign asset: ${symbol}`);
    }
  }
  {
    const [d,add]=await source(canopy,'community-rewards.json');
    for(const [field,name] of [['collectionAddress',collection],['minterAddress','Creator Supporter Minter'],['listingsAddress','Supporter Seller Listings']])
      add(canopy,d.firstProject[field],name,'use','Creator Supporter flow configuration');
  }
  {
    const [d,add]=await source('market','deployments/creator-supporter-base.json'); base(d);
    for(const [key,name] of [['sidecar','Creator Supporter Minter'],['listings','Supporter Seller Listings']]) {
      assert.equal(d[key].status,'deployed'); add('market',d[key].address,name,'deployment',d[key].contract,deployed(d[key]));
    }
    const [s,use]=await source('market','js/config/contracts.js'); assert.match(s,/chainId:\s*'0x2105'/);
    for(const [key,name] of [['DNFT',collection],['DNFT_BUSKING',songs],['ESCROW',sale],['BNUT','BNUT'],['USDC','USDC']])
      use('market',literal(s,key),name,'use',`Market configuration: ${key}`);
  }
  {
    const [s,add]=await source(bus,'decent.config.js'); assert.match(s,/chainId:\s*8453/);
    for (const [key,name] of [['djukeContractAddress','DJuke v0.5'],['devertContractAddress','DeVert v0.2'],['devertQueueContractAddress','DVert paid queue'],
      ['dmtvEscrowAddress','DMTv video escrow'],['songSplitWalletFactory','Song Split Wallet Factory'],['songSplitWalletImplementation','Song Split Wallet implementation'],
      ['tipRouterAddress','Busking Tip Router'],['tipSplitRouterAddress','Busking Split Tip Router']])
      add(bus,literal(s,key),name,'use',`Busking configuration: ${key}`);
    const [doc,guide]=await source(bus,'docs/CONTRACTS.md');
    assert.match(doc,/Base mainnet, chain 8453/);
    const rows=doc.split('\n').map(line=>line.match(/^\| ([^|]+?) \| `(0x[0-9a-fA-F]{40})` \| ([^|]+?) \|/)).filter(Boolean);
    assert.ok(rows.length>=16);
    for(const [,title,address,role] of rows) {
      const retired=/retired|legacy, paused/.test(title);
      guide(bus,address,title.split(' (')[0],retired?'historical':'use',role.length<=160?role:title);
    }
    const [widget,widgetUse]=await source('decent-jukebox','index.html');
    widgetUse('decent-jukebox',literal(widget,'djukeContractAddress'),'DJuke v0.5','use','Widget host configuration, not an independent deployment');
  }
  for(const [file,name,historical] of [
    ['busking-tip-router-base','Busking Tip Router'],['busking-tip-router-v02-base','Busking Split Tip Router'],
    ['live-performance-escrow-base','Live Performance Escrow'],['live-performance-assets-escrow-base','Live Performance Assets Escrow'],
    ['song-split-wallets-v01-base','Song Split Wallet Factory'],['devert-queue-base','DVert original queue',true],
    ['devert-queue-v02-base','DVert previous paid queue',true],['devert-v01-base','DeVert v0.1',true],['djuke-v02-base','DJuke v0.2',true]]) {
    const [d,add]=await source('market',`deployments/${file}.json`); base(d);
    add(bus,d.address,name,historical?'historical':'deployment',`Market deployment record for Busking: ${name}`,deployed(d));
    if(d.implementation) add(bus,d.implementation,'Song Split Wallet implementation','use','Implementation recorded by factory rollout');
  }
  {
    const [d,add]=await source('market','deployments/dbusk-base.json'); base(d);
    for(const [key,name,kind] of [['decentNftV03',songs,'deployment'],['djukeV01','DJuke v0.1','historical']])
      add(bus,d[key],name,kind,'Busking launch manifest',timing('Deployment',{at:d.deployedAt,block:d[key+'DeploymentBlock'],tx:d[key+'DeploymentTx']}));
    const [j,juke]=await source('market','deployments/djuke-v05-base.json');
    juke(bus,j.address,'DJuke v0.5','deployment','Jukebox host',timing('Deployment',{block:j.deploymentBlock,tx:j.transactions['deploy-djuke']}));
    juke(bus,j.module,'DJuke sponsored playlist module','deployment','Sponsored playlist module',timing('Deployment',{tx:j.transactions['deploy-module']}));
    const [v,vert]=await source('market','deployments/devert-v02-base.json');
    for(const [key,b,t,name] of [['address','deploymentBlock','campaignDeployment','DeVert v0.2'],['queueAddress','queueDeploymentBlock','queueDeployment','DVert paid queue']])
      vert(bus,v[key],name,'deployment','Busking campaign and queue rollout',timing('Deployment',{block:v[b],tx:v.transactions[t]}));
  }
  for(const [file,name] of [['appointments-1','DCal Appointments'],['invitations-1','DCal Invitations'],
    ['timebox-1','DCal Booking'],['booking-rewards-1','DCal Booking Rewards']]) {
    const [d,add]=await source('calendar',`docs/deployments/base-dcal-${file}.json`); base(d);
    add('calendar',d.address,name,'deployment',`Calendar ${file}`,deployed(d));
  }
  {
    const [d,add]=await source(voyager,'contracts/deployments/base.json'); base(d);
    for(const key of ['VoyagerPilots','VoyagerArena','VoyagerPrizes','VoyagerStamps'])
      add(voyager,d[key],key,'deployment','Voyager rollout',timing('Deployment',{at:d.deployedAt}));
    const [v,rewards]=await source(voyager,'contracts/deployments/base-rewards.json'); base(v);
    rewards(voyager,v.VoyagerRewards,'Voyager Rewards','deployment','Funded rewards vault',timing('Deployment',{tx:v.deploymentTxHash}));
    rewards(voyager,v.bnut,'BNUT','use','Rewards budget asset');
    const [r,reserve]=await source(voyager,'contracts/deployments/base-reserves.json'); base(r);
    for(const [key,name] of [['nftContract',collection],['escrow',sale]])
      reserve(voyager,r[key],name,'use','Edition reserve and listing record',timing('Verification',{at:r.verifiedAt,block:r.independentVerificationBlock}));
    const [h,funding]=await source(voyager,'contracts/deployments/dhearse-v0.1.1.json'); base(h);
    assert.equal(h.project,'DHearse'); assert.equal(h.rewardsContract,v.VoyagerRewards);
    funding('dhearse',h.rewardsContract,'Voyager Rewards','use',`DHearse #${h.tokenId} funded Voyager rewards`,
      timing('Funding',{block:h.fundingBlock,tx:h.fundingTxHash}));
  }
  {
    const [d,add]=await source('dlang','public/dlang/deployment.json'); base(d);
    add('dlang',d.contract,'DLang round contract','deployment','Round contract (deployment is not a funded round)',deployed(d));
    add('dlang',d.token,'USDC','use','Round asset');
    const [o,ommm]=await source('dlang','public/dlang/ommm-deployment.json'); base(o);
    for(const [key,address,name] of [['ommm',o.contract,'Ommm'],['voice',o.pools.voice.contract,'DLang voice pool'],['learning',o.pools.learning.contract,'DLang learning pool']]) {
      const t=o.transactions[`deploy-${key}`]; assert.equal(t.receiptStatus,1);
      ommm('dlang',address,name,'deployment','Ommm v1 rollout',timing('Deployment',{tx:t.hash,block:t.blockNumber}));
    }
    for(const [key,t] of Object.entries(o.retired))
      ommm('dlang',t.contract,`DLang ${key} (retired)`,'historical',t.action,timing('Retirement',{tx:t.tx}));
  }
  for(const p of cards.filter(p=>p.edition)) {
    const ed=p.edition;
    if (p.id==='dmtv') {
      const [d,add]=await source(canopy,'data/supporter-dnfts.json');
      const t=d.tokens.find(t=>t.chainId===8453 && t.contract.toLowerCase()===ed.collection && t.tokenId===ed.tokenId &&
        t.properties?.repo?.toLowerCase()===ed.project && t.properties.version===ed.version && t.properties.code_archive_cid &&
        t.metadataUri?.endsWith('/'+ed.metadataURI.slice(7)));
      assert.ok(t && BigInt(t.totalMinted)>0n,'Unmatched DMTv edition');
      add(p.id,t.contract,collection,'edition',`Supporter #${t.tokenId} in dated inventory; not a mint timestamp`,timing('Observation',{at:d.generatedAt}));
      continue;
    }
    const latest=activity.repositories.find(r=>r.repo===ed.project)?.release;
    let publishedAt=latest?.tag===ed.version && latest.publishedAt;
    if(!publishedAt) {
      const r=await fetch(`https://api.github.com/repos/${ed.project}/releases/tags/${encodeURIComponent(ed.version)}`,
        {credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000)});
      if(!r.ok) throw Error(`Release date HTTP ${r.status}: ${ed.project}@${ed.version}`);
      const release=await r.json();
      assert.equal(release.tag_name,ed.version); assert.equal(release.draft,false);
      publishedAt=release.published_at;
    }
    const [d,add]=await source(p.id,p.id===voyager?'supporter-minted.json':'supporter-evidence.json',[ed.version,publishedAt]);
    const m=d.verification||d.mint||d; base(m);
    if(d.repo) assert.equal(d.repo.toLowerCase(),ed.project);
    if(d.version) assert.equal(d.version,ed.version);
    assert.equal(m.nftContract.toLowerCase(),ed.collection); assert.equal(String(m.tokenId),ed.tokenId);
    assert.ok(/^0x[\da-f]{64}$/.test(m.mintTxHash));
    add(p.id,m.nftContract,collection,'edition',`Supporter #${ed.tokenId} · ${ed.version}`,timing('Mint',{tx:m.mintTxHash}));
    if(m.escrow) add(p.id,m.escrow,sale,'edition',`Release lists Supporter #${ed.tokenId} at listing ${m.listingId}; not live stock`);
  }
  {
    // DecentBaskets has its own site repository; its deployment record lives with the contract source in DecentMarket.
    const [d,add]=await source('market','deployments/decent-baskets-base.json',null,['acc39fb1114cba9fe1714984ac54fbdb46be5a52','2027-01-01T23:14:33Z']); base(d);
    add('decent-baskets',d.address,'DecentBaskets v0.1','deployment','Market deployment record for DecentBaskets',deployed(d));
  }
  for(const p of projects) {
    const note=notes[p.id] || (!links.some(l=>l.project===p.id) && (p.repo?
      'No Base contract established by the reviewed sources.':'Repository not resolved in this catalog; no Base address inferred.'));
    if(note) p.note=note;
  }
  return I.validate({format:'decentcanopy-base-inventory',version:1,chainId:8453,reviewedAt,projects,sources,links});
}

const [mode,path,reviewedAt]=process.argv.slice(2);
if(mode==='--check' && !path) {
  const saved=I.verify(await read('base-ledger-inventory'),require('../relay/node_modules/ethers'));
  assert.deepEqual(await build(saved.reviewedAt),saved);
  console.log(`Verified signature and reproduced ${saved.links.length} source associations.`);
} else if (mode==='--candidate' && path) {
  const inventory=await build(reviewedAt||new Date().toISOString());
  await writeFile(path,JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
  console.log(`Unsigned: ${inventory.sources.length} sources, ${inventory.links.length} associations, ${new Set(inventory.links.map(l=>l.address)).size} distinct Base addresses.`);
} else throw Error('Use --candidate NEW_OUTPUT_PATH [ISO_REVIEW_DATE] to review a new unsigned catalog, or --check to verify the signed one.');
