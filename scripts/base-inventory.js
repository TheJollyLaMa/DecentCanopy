(function (root) {
  'use strict';
  const STEWARD = '0x807061df657a7697c04045da7d16d941861caabc';
  const kinds = {deployment:'Deployment record', use:'Configured use', edition:'Supporter edition', historical:'Historical contract'};
  const times = ['Deployment','Replacement','Mint','Listing','Verification','Funding','Observation','Retirement'];
  const repo = /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9_.-]*$/;
  const addr = /^0x[0-9a-f]{40}$/, hash = /^0x[0-9a-f]{64}$/;
  const text = (v,max) => typeof v==='string' && !!v.length && v.length<=max && !/[\x00-\x1f]/.test(v);
  const date = v => typeof v==='string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v));
  const assert = (ok,what) => { if (!ok) throw new Error(`Invalid Base ledger inventory: ${what}.`); };
  const unique = xs => new Set(xs).size===xs.length;
  function validate(d) {
    assert(d?.format==='decentcanopy-base-inventory' && d.version===1 && d.chainId===8453 && date(d.reviewedAt),'header');
    assert(Array.isArray(d.projects) && d.projects.length<=1024 && unique(d.projects.map(p=>p.id)),'project list');
    for (const p of d.projects) assert(text(p.id,140) && (p.repo===null || repo.test(p.repo)) && (!p.note || text(p.note,220)),'project identity');
    const ids=new Set(d.projects.map(p=>p.id));
    assert(Array.isArray(d.sources) && d.sources.length<=2048 && unique(d.sources.map(s=>s.url)),'source list');
    for(const s of d.sources) {
      assert(repo.test(s.repo) && text(s.url,450) && date(s.asOf) && /^[0-9a-f]{64}$/.test(s.sha256),'dated source');
      const prefix=`https://github.com/${s.repo}/`;
      assert(s.url.startsWith(prefix) && /^(?:blob\/[a-f0-9]{40}\/[\w./-]+|releases\/download\/v[\w.-]+\/supporter-(?:evidence|minted)\.json)$/.test(s.url.slice(prefix.length)) &&
        !s.url.includes('/../') && !s.url.includes('/./'),'public evidence URL');
    }
    assert(Array.isArray(d.links) && d.links.length<=8192,'associations');
    for(const l of d.links) assert(ids.has(l.project) && addr.test(l.address) && l.address!=='0x'+'0'.repeat(40) &&
      Object.hasOwn(kinds,l.kind) && text(l.name,100) && text(l.role,160) && Number.isInteger(l.source) && !!d.sources[l.source] &&
      (!Object.hasOwn(l,'at') || date(l.at)) && (!Object.hasOwn(l,'block') || Number.isSafeInteger(l.block) && l.block>0) &&
      (!Object.hasOwn(l,'tx') || hash.test(l.tx)) &&
      (l.at || l.block || l.tx ? times.includes(l.when) : !l.when),'contract association');
    return d;
  }
  // JSON object order is not part of a steward's attestation; array order is.
  const canonical = v => Array.isArray(v) ? '['+v.map(canonical).join(',')+']' : v!==null && typeof v==='object' ?
    '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}' : JSON.stringify(v);
  function message(d,eth) {
    validate(d);
    return ['DecentCanopy | Public Base ledger inventory | v1','Application: TheJollyLaMa/DecentCanopy','Chain: 8453',
      `Reviewed: ${d.reviewedAt}`,`Projects: ${d.projects.length}; source records: ${d.sources.length}; associations: ${d.links.length}`,
      `Catalog keccak256: ${eth.id(canonical(d))}`,'I attest to this index of public sources. Not proof of ownership, an on-chain event, or authorization to transact.'].join('\n');
  }
  function verify(envelope,eth) {
    const msg=message(envelope?.inventory,eth);
    assert(/^0x[0-9a-f]{130}$/i.test(envelope.signature || '') && eth.verifyMessage(msg,envelope.signature).toLowerCase()===STEWARD,'steward signature');
    return envelope.inventory;
  }
  async function load(eth) {
    const r=await fetch('data/base-ledger-inventory.json',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok) throw new Error(`Ledger inventory HTTP ${r.status}.`);
    return verify(await r.json(),eth);
  }
  const api={STEWARD,kinds,validate,message,verify,load};
  if(typeof module!=='undefined' && module.exports) module.exports=api; else root.CanopyBaseInventory=api;
}(globalThis));
