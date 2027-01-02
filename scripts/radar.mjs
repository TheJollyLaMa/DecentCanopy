import { HANDLER, projectSlug, projectUrl, readProject } from './giveth.mjs';
import { NFT } from './supporter-connections.mjs';
import { withBase } from './creator-history-reader.mjs';

export const RADAR_TOKEN = '79';
export async function holdsRadarToken(wallet, eth, provider) {
  const read = async p => {
    if ((await p.getNetwork()).chainId !== 8453n) throw new Error('Check your Supporter on Base.');
    const nft = new eth.Contract(NFT,['function balanceOf(address,uint256) view returns (uint256)'],p);
    const balance = await nft.balanceOf(wallet,RADAR_TOKEN);
    if (typeof balance !== 'bigint' || balance < 0n) throw new Error('Invalid Supporter balance.');
    return balance > 0n;
  };
  return provider ? read(provider) : withBase(eth,read);
}

const home = 'radar:giveth', contract = 'radar:giveth-handler';
export const KNOWLEDGE = 'Intellectual wealth', FUNDING = 'Monetary funding';
const directory = [
  {id:'radar:precious-plastic',name:'Precious Plastic',track:KNOWLEDGE,websiteUrl:'https://www.preciousplastic.com/',
    keywords:['Precious Plastics','recycling','knowledge'],
    description:'Learn how to start a local plastic recycling workspace with open-source designs, material research and lessons from other recyclers.',
    links:[['https://community.preciousplastic.com/academy/intro.html','Explore the recycling Academy'],
      ['https://community.preciousplastic.com/map','Find nearby recyclers']]},
  {id:'radar:one-army',name:'One Army',track:KNOWLEDGE,websiteUrl:'https://www.onearmy.earth/',
    keywords:['open source','knowledge'],
    description:'See how communities document local solutions and share what they learn so others can build on their work.',
    links:[['https://www.onearmy.earth/community-platform','Community platform'],
      ['https://www.onearmy.earth/project/precious-plastic','Precious Plastic at One Army']]},
  {id:'radar:ipfs',name:'IPFS',track:KNOWLEDGE,websiteUrl:'https://ipfs.tech/',fundingVia:'radar:ipfs-grants',
    keywords:['IPFS Foundation','content addressing','pinning','knowledge'],
    description:'Open-source tools that identify data by what it is, not where it lives. Every Canopy record and site build is an IPFS CID kept online by pinners. The non-profit IPFS Foundation stewards the tools and hosts a monthly CID Congress for builders.',
    links:[['https://docs.ipfs.tech/','Learn IPFS'],['https://ipfsfoundation.org/','IPFS Foundation'],
      ['https://luma.com/cid-congress','Join the CID Congress']],
    pinnerCanopy:true},
  {id:'radar:retribalize',name:'Retribalize',track:KNOWLEDGE,websiteUrl:'https://retribalize.org/',
    keywords:['ReTribalize.io','community matching','intentional community','residencies','Canopy introductions'],
    description:'Retribalize LLC, founded by Kristian Bell, helps people build intentional communities through residencies, an Academy and the ReTribalize.io app. The app matches members using a questionnaire about their values, vision and skills. Its privacy policy names Anthropic and Voyage AI as the AI providers for its own matching system. Canopy found no onchain or Base presence in January 2027 and hasn\'t tested the matcher.',
    match:{why:'Both introduce people. ReTribalize matches on values and vision. Canopy introductions (#223) add code, structure and intent from GitNexus and signed creator records, then grow each connection in DecentCity from path to road to highway. Their public materials show no code-level matching or onchain records.',
      next:'An intro conversation. Compare their questionnaire and compatibility scores with our three-layer introduction reports, and look for a return gift each way.'},
    links:[['https://retribalize.org/our-app','How ReTribalize.io matches people'],['https://retribalize.io/privacy','Matching data and AI providers'],
      ['https://retribalize.org/about','Read the manifesto'],['https://www.youtube.com/@ReTribalize','ReTribalize Project on YouTube'],
      ['https://github.com/TheJollyLaMa/DecentCanopy/issues/223','Canopy introductions · #223']]},
  {id:home,name:'Giveth',track:FUNDING,websiteUrl:'https://giveth.io/',
    description:'Raise donations, meet creators and explore matching rounds. Canopy has verified the donation route on Base, not eligibility for a grant.',
    links:[['https://giveth.io/projects','Meet projects']],
    fundingEvidence:['https://docs.giveth.io/createproject','Find funding for your project']},
  {id:'radar:gooddollar',name:'GoodDollar',track:FUNDING,websiteUrl:'https://www.gooddollar.org/',
    description:'GoodDollar distributes digital basic income. Canopy is looking for evidence of project funding, such as a documented grant or payout.'},
  {id:'radar:ipfs-grants',name:'IPFS Grants',track:FUNDING,websiteUrl:'https://ipfsgrants.io/',
    keywords:['IPFS Implementations Grants','Data Utilities Grants','grants'],
    description:'Grants of $5,000–25,000 fund 1–3 months of open-source IPFS tooling, chosen from proposals to each round\'s requests. No round was open in December 2026: the Winter 2026 requests closed on 15 March, and the next round was expected in late 2026. Canopy has verified the program, not eligibility for a grant.',
    links:[['https://ipfsgrants.io/','Current requests for proposals'],['https://bsky.app/profile/ipfs.tech','Watch for the next round']],
    fundingEvidence:['https://ipfsfoundation.org/ipfs-data-utilities-grants-year-1-primitives-in-motion/','Year 1: 9 grants, $200,000']},
  {id:'radar:octant',name:'Octant',track:FUNDING,websiteUrl:'https://octant.app/',
    keywords:['Golem Foundation','quadratic funding','public goods','grants'],
    description:'The Golem Foundation\'s public-goods funding platform. In quadratic funding rounds called epochs, participants direct a matching pool to Ethereum public-goods projects. Projects apply through Atlas with an invitation from the Octant team. Rounds run on Ethereum mainnet, not Base. Canopy could not confirm an open round in December 2026. Canopy has verified the program, not eligibility for a grant.',
    links:[['https://docs.octant.app/docs/projects/apply-for-funding/','How projects apply'],['https://epoch.octant.app/','Check current rounds']],
    fundingEvidence:['https://golem.foundation/blog/next-chapter-for-octant','13 epochs, 5,273 ETH in grants']},
  {id:'radar:karma',name:'Karma',track:FUNDING,websiteUrl:'https://www.karmahq.org/',
    keywords:['grants','RFPs','funding map','impact reporting'],
    description:'Find grants, bounties and requests for proposals. Karma helps organizations run programs, track milestones and report impact. Check each sponsor’s rules and deadline. Karma itself is not a verified grantmaker here.',
    links:[['https://www.karmahq.org/funding-map','Search funding opportunities']]},
  {id:'radar:filecoin',name:'Filecoin',track:FUNDING,websiteUrl:'https://filecoin.io/',
    keywords:['FIL-ProPGF','public goods','grants','storage'],
    description:'Filecoin’s ProPGF program funds work on its network through milestone-based grants. Batch 3’s $2 million General Track closed on 16 June 2026. The strategy explains the focus on paid storage and adoption. Check the program for new calls.',
    links:[['https://www.filpgf.io/propgf/','ProPGF program and timeline'],
      ['https://filecoin.io/blog/ProPGF-Batch-3-Call-for-Builders','Past call for builders'],
      ['https://filecoin.io/blog/the-2026-filecoin-network-strategy','2026 network strategy']],
    fundingEvidence:['https://app.filpgf.io/programs/1479','Batch 3 · applications closed']}
];
// Match only reviewed homepages, never an organization name or an arbitrary page on its domain.
const siteKey = url => url.replace(/^https:\/\/www\./,'https://');
const sites = new Map(directory.map(n=>[siteKey(n.websiteUrl),n.id]));
const seeds = [
  {id:'2961',name:'DIGITAL Street Musician Doing Free Live Concerts',website:projectUrl('digital-street-musician-doing-free-live-concerts')},
  {id:'3572',name:'Huottoja University Of Ancestral Knowledge',website:projectUrl('huottoja-university-of-ancestral-knowledge')}
];
const fields = ['name','description','image','website'];
const linkNote = 'Linked to Giveth for project updates.';
const fingerprint = (eth,value) => eth.id(value || '').slice(2,10);
const projectId = id => `radar:giveth:${id}`;
export const targetKey = (eth,address) => eth.id(`giveth:8453:${address.toLowerCase()}`);
const publicUrl = value => {
  const url = URL.parse(value);
  if (url?.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') ||
      url.href.length > 2048) throw new Error('Enter a public HTTPS link without credentials.');
  return url;
};
const givethProject = url => ['giveth.io','www.giveth.io'].includes(url.hostname) && url.pathname.startsWith('/project/');
export const roles = {
  spotted:'Spotted', supported:'Supported', code:'Contributed code to', introduced:'Made introductions for',
  helped:'Helped', participates:'Participates in', voted:'Voted in', funded:'Funded a pool on'
};
export const reports = {opportunity:'Funding opportunity',learning:'Learning resource',welcome:'Welcoming experience',changing:'Changes underway',
  caution:'Concern',followup:'Follow-up'};
const radarTarget = (eth,url) => sites.get(siteKey(url)) || `radar:web:${eth.id(url)}`;
export function report(entry) {
  const tag = entry.key?.match(/^radar-note-([a-z]+)-[a-f0-9]{16}$/)?.[1];
  if (!Object.hasOwn(reports,tag) || entry.type!=='progress' || entry.projectKey) return null;
  const [name,website,...body] = entry.note.split('\n');
  const text = body.join('\n').trim(), prefix = reports[tag] + ' · ';
  if (!name.startsWith(prefix) || !text) return null;
  try {
    return {name:name.slice(prefix.length),website:publicUrl(website).href,tag,text,date:entry.date,
      evidence:entry.evidence ? publicUrl(entry.evidence).href : ''};
  } catch { return null; }
}
export function reportEntry(node,tag,text,evidence) {
  if (!Object.hasOwn(reports,tag) || !text.trim() || text.length>600) throw new Error('Describe what changed in up to 600 characters.');
  const website = publicUrl(node.websiteUrl).href;
  const note = `${reports[tag]} · ${node.name.replace(/\s+/g,' ')}\n${website}\n${text.trim()}`;
  if (note.length>1200) throw new Error('Shorten the website link or details to fit a 1,200-character journey update.');
  return {key:`radar-note-${tag}-${crypto.randomUUID().replaceAll('-','').slice(0,16)}`,date:new Date().toISOString().slice(0,10),
    type:'progress',projectKey:'',note,evidence:evidence ? publicUrl(evidence).href : ''};
}

export function fundingSource(website,eth) {
  const url = publicUrl(website);
  if (givethProject(url))
    throw new Error('Use ＋ Add for a Giveth project, not a funding source.');
  return {id:radarTarget(eth,url.href),websiteUrl:url.href};
}

// A project-scoped journey link keeps v2 signatures portable. Fingerprint the
// source fields at import, not subsequent edits or a newly refreshed snapshot.
export function attachment(projectKey, source, eth) {
  const key = `gv-${source.id}-${fields.map(k=>fingerprint(eth,source[k])).join('')}`;
  return {key,projectKey,type:'progress',date:new Date().toISOString().slice(0,10),note:linkNote,evidence:source.website};
}
export function linked(entry) {
  const match = entry?.key?.match(/^gv-([1-9]\d{0,8})-([a-f0-9]{32})$/);
  if (!match || entry.type !== 'progress' || !entry.projectKey || entry.note !== linkNote) return null;
  try { projectSlug(entry.evidence); } catch { return null; }
  return {id:match[1], baseline:match[2].match(/.{8}/g)};
}
export function mergeFields(project, source, link, eth) {
  const display = {...project};
  if (source?.id === link.id && !source.unavailable) fields.forEach((k,i) => {
    if (source[k] && link.baseline[i] === fingerprint(eth,project[k])) display[k] = source[k];
  });
  return display;
}

export function connection({role, kind, name, website, source}) {
  if (!Object.hasOwn(roles,role) || !['project','organization'].includes(kind)) throw new Error('Choose a connection and type.');
  const url = publicUrl(source?.website || website);
  if (!source && givethProject(url))
    throw new Error('Look up the Giveth project before sharing.');
  const label = (source?.name || name || '').trim();
  if (!label || label.length > 100) throw new Error('Add a name of up to 100 characters.');
  const ref = source ? `giveth-${source.id}` : kind;
  return {key:`radar-${role}-${ref}`,projectKey:'',type:'progress',date:new Date().toISOString().slice(0,10),
    note:`${roles[role]} ${label}`,evidence:url.href};
}
export function sighting(entry) {
  const match = entry.key?.match(/^radar-([a-z]+)-(organization|project|giveth-([1-9]\d{0,8}))-[a-f0-9]{8}$/);
  if (!match || entry.type !== 'progress' || entry.projectKey || !Object.hasOwn(roles,match[1])) return null;
  const [,role,kind,id] = match, prefix = roles[role] + ' ';
  if (!entry.note?.startsWith(prefix) || !entry.note.slice(prefix.length).trim()) return null;
  try {
    const website = id ? projectUrl(projectSlug(entry.evidence)) : publicUrl(entry.evidence).href;
    return {role,id,kind:id ? 'project' : kind, website,name:entry.note.slice(prefix.length).trim().slice(0,100)};
  } catch { return null; }
}
export function signedEntry(input,eth) {
  const entry = connection(input);
  return {...entry,key:`${entry.key}-${fingerprint(eth,entry.evidence)}`};
}
// A former holder can still edit their profile or remove a report without repurchasing.
export function changesRadar(record, prior) {
  return record.journey.some(j => (sighting(j) || report(j)) &&
    !prior?.journey.some(old => JSON.stringify(old) === JSON.stringify(j)));
}
export function references(creators) {
  const refs = new Map(seeds.map(s=>[s.id,s]));
  for (const record of creators) for (const j of record.journey) {
    const id = linked(j)?.id || sighting(j)?.id;
    if (id && !refs.has(id)) refs.set(id,{id,name:`Giveth project #${id}`});
  }
  return refs;
}
export async function catalog(refs, lookup = readProject) {
  const projects = new Map();
  const queue = [...refs.values()];
  async function next() {
    while (queue.length) {
      const ref = queue.shift();
      try { projects.set(ref.id,await lookup(ref.id)); }
      catch (error) {
        console.warn('[Radar] Giveth project unavailable:',ref.id,error.message);
        projects.set(ref.id,{...ref,unavailable:true});
      }
    }
  }
  await Promise.all(Array.from({length:4},next));
  return projects;
}
export function matches(address, projects) {
  const options = [...projects.values()].filter(s=>s?.recipients?.includes(address));
  return options.length === 1 ? options[0] : null;
}

export function projection(graph, projects, unknown, eth, radar, organizations = []) {
  const list = [], associations = [], nodes = new Map(), edges = new Map();
  const add = (id,kind,name,details) => {
    if (!nodes.has(id)) nodes.set(id,{id,kind,track:'Radar',name,status:'discovered',raised:null,goal:null,
      description:'',tags:['On The Radar'],radar:true,...details});
  };
  const edge = (source,target,label) => edges.set(`${source}:${target}:${label}`,{source,target,type:'radar',sourceLabel:label});
  const timeline = [];
  const targetFor = url => radarTarget(eth,url);
  if (radar) for (const {id,name,keywords = [],fundingVia,...source} of directory) {
    const monetary = source.track === FUNDING;
    const fundingStatus = monetary ? (source.fundingEvidence ? 'verified' : 'unverified') : 'not-identified';
    const via = directory.find(n=>n.id===fundingVia)?.name;
    add(id,'organization',name,{...source,fundingStatus,tags:['On The Radar',source.track,...keywords],
      radarLabel:monetary ? `Funding · ${fundingStatus}` : source.track,
      sourceLabel:`${source.track} · ${monetary ? fundingStatus : via ? `Funds builders through ${via}` : 'No funding identified'}`});
  }
  if (radar) for (const org of organizations) add(targetFor(org.website),'organization',org.name,{
    organization:org,websiteUrl:org.website,sourceLabel:org.token ? 'Governance · Builder registry on Base' : 'Funding infrastructure · Base',
    description:org.description});
  for (const node of graph.projects) {
    const record = node.creatorRecord, key = node.creatorProjectKey;
    if (!record || node.creatorDraft || !node.creatorCid) { if (!radar) list.push(node); continue; }
    if (!radar) {
      const link = key && record.journey.filter(j=>j.projectKey === key).map(linked).find(Boolean);
      if (!link) { list.push(node); continue; }
      const source = projects.get(link.id);
      const display = mergeFields(record.projects.find(p=>p.key === key),source,link,eth);
      list.push({...node, name:display.name, description:display.description, image:display.image,websiteUrl:display.website,
        giveth:{display,url:source?.website,status:!source ? 'No longer listed' : source.unavailable ? 'Refresh unavailable' : 'Linked to Giveth'}});
      continue;
    }
    if (node.kind !== 'creator') continue;
    for (const j of record.journey) {
      const note = report(j);
      if (note) timeline.push({...note,author:node.name,authorId:node.id});
      const item = sighting(j), link = linked(j);
      if (!item && !link) continue;
      const id = item?.id || link?.id;
      if (id && !projects.get(id)) continue;
      const target = id ? projectId(id) : targetFor(item.website);
      if (!id) add(target,item.kind,item.name,{websiteUrl:item.website,sourceLabel:'Community suggestion · not independently verified'});
      if (item?.role === 'spotted') continue;
      add(node.id,'creator',node.name,{image:node.image,websiteUrl:`?view=1&entity=${node.id}&details=1`,
        sourceLabel:'Signed creator · self-reported connections',status:'published'});
      edge(node.id,target,link ? 'Linked a Canopy project · not proof of ownership' : roles[item.role]);
    }
  }
  if (!radar) return {projects:list,associations:graph.associations};
  edge('radar:one-army','radar:precious-plastic','Lists as a project');
  for (const n of directory) if (n.fundingVia) edge(n.id,n.fundingVia,'Funds builders through');
  add(contract,'contract','Giveth · Base donations',{sourceLabel:'Base · USDC donation handler',
    websiteUrl:`https://basescan.org/address/${HANDLER}`,description:'This contract routes a checkout to one or more recipients. Radar checks each donation against the corresponding USDC transfer, not an approval or a wallet login.'});
  edge(home,contract,'Routes donations through');
  for (const note of timeline.sort((a,b)=>b.date.localeCompare(a.date))) {
    const target = targetFor(note.website);
    add(target,'organization',note.name,{websiteUrl:note.website,sourceLabel:'Community report · not independently verified'});
    const node = nodes.get(target);
    if (note.tag==='opportunity' && node.track==='Radar' && node.kind==='organization' && !node.organization) {
      node.track = FUNDING;
      node.tags.push(FUNDING);
      node.fundingStatus = 'unverified';
      node.radarLabel = 'Funding · unverified';
      node.sourceLabel = `${FUNDING} · unverified · community lead`;
    }
    (node.reports ||= []).push(note);
  }
  const resolved = new Set();
  for (const source of projects.values()) {
    if (!source) continue;
    const target = projectId(source.id);
    const {recipients,...publicProject} = source;
    add(target,'project',source.name,{source:publicProject,description:source.description || '',image:source.image,
      websiteUrl:source.website,sourceLabel:`Giveth #${source.id} · ${source.unavailable ? 'Refresh unavailable' : 'Public listing'}`});
    edge(home,target,'Listed on Giveth');
    for (const address of recipients || []) if (matches(address,projects)) resolved.add(targetKey(eth,address));
  }
  for (const hash of new Set(unknown)) if (!resolved.has(hash) && /^0x[a-f0-9]{64}$/.test(hash)) {
    const id = `radar:unknown:${hash}`;
    add(id,'mystery',`Unidentified recipient · ${hash.slice(2,6)}`,{status:'unidentified',
      description:'A Giveth checkout reached this recipient. A matching public Base address can put a name here.',sourceLabel:'Base · identity unknown'});
    edge(contract,id,'Unidentified Giveth recipient');
  }
  associations.push(...edges.values());
  return {projects:[...nodes.values()],associations};
}
