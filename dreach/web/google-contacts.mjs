import {googleAccess} from './google-client.mjs';
import {internationalPhone} from './phone.mjs';

const primary=fields=>fields?.find(v=>v.metadata?.primary)||fields?.[0];
export const labelHint='Create a label in Google Contacts, add people to it, then import those contacts here to target a campaign by label.';
export const labelNames=rows=>[...new Set(rows.flatMap(r=>r.googleLabels||[]))].sort((a,b)=>a.localeCompare(b));
export const matchesLabels=(row,chosen)=>row.googleLabels?.some(label=>chosen.has(label));

// Include old members when reviewing a label, so removal can be reviewed just like addition.
export function googleImportRows(rows,book,chosen,country){
  const saved=new Map(book.filter(c=>c.googleLabels?.length).map(c=>[c.email||c.phone,c]));
  const visible=[];
  for(const row of rows){
    let key=row.email;
    if(!key&&row.phone){
      try{key=internationalPhone(country,row.phone);}catch{key=row.phone;} // Preview reports the invalid phone.
    }
    const old=saved.get(key);saved.delete(key);
    if(!chosen.size||matchesLabels(row,chosen))visible.push(row);
    else if(old&&matchesLabels(old,chosen))visible.push({...row,labelsOnly:true});
  }
  for(const old of saved.values()){
    if(!chosen.size||matchesLabels(old,chosen))visible.push({...old,googleLabels:[],labelsOnly:true});
  }
  return visible;
}

export async function readGoogleContacts({accounts,clientId,email,signal,googleFetch=fetch}){
  const options=await googleAccess({accounts,clientId,email,googleFetch,signal,
    scope:'https://www.googleapis.com/auth/contacts.readonly',purpose:'read-only Google Contacts'});
  async function pages(path,params,key){
    const url=new URL(`https://people.googleapis.com/v1/${path}`);
    url.search=new URLSearchParams({pageSize:'1000',...params});
    const rows=[],seen=new Set();
    for(;;){
      const timeout=AbortSignal.timeout(30000);
      const r=await googleFetch(url,{...options,signal:signal?AbortSignal.any([signal,timeout]):timeout});
      if(!r.ok)throw Error(`Google Contacts returned ${r.status}. ${r.status===403?'Check that the People API is enabled and contact access is allowed.':r.status===429?'Google is rate limiting this request; try later.':'Reopen the import and try again.'} Nothing was imported.`);
      const data=await r.json();
      if(data[key]!==undefined&&!Array.isArray(data[key]))throw Error('Unexpected Google Contacts response.');
      rows.push(...(data[key]||[]));
      if(!data.nextPageToken)return rows;
      if(typeof data.nextPageToken!=='string'||seen.has(data.nextPageToken))throw Error('Google Contacts pagination did not finish. Nothing was imported.');
      seen.add(data.nextPageToken);url.searchParams.set('pageToken',data.nextPageToken);
    }
  }
  const groups=await pages('contactGroups',{groupFields:'name,groupType'},'contactGroups');
  const names=new Map(groups.filter(g=>g.groupType==='USER_CONTACT_GROUP').map(g=>[g.resourceName,g.name]));
  const people=await pages('people/me/connections',{personFields:'names,emailAddresses,phoneNumbers,memberships',sources:'READ_SOURCE_TYPE_CONTACT',sortOrder:'FIRST_NAME_ASCENDING'},'connections');
  const rows=[],byEmail=new Map();
  for(const person of people){
    const email=(primary(person.emailAddresses)?.value||'').trim().toLowerCase(),phone=primary(person.phoneNumbers);
    const googleLabels=[...new Set((person.memberships||[]).map(m=>names.get(m.contactGroupMembership?.contactGroupResourceName)).filter(Boolean))].sort();
    const existing=email&&byEmail.get(email);
    if(existing){existing.googleLabels=[...new Set([...existing.googleLabels,...googleLabels])].sort();continue;}
    const row={name:primary(person.names)?.displayName||email||phone?.value||'',email,phone:phone?.canonicalForm||phone?.value||'',googleLabels};
    rows.push(row);if(email)byEmail.set(email,row);
  }
  return {rows,labels:[...names.values()].sort((a,b)=>a.localeCompare(b))};
}
