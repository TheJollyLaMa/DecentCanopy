export const emailOK=/^[A-Z0-9_+'%.-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i;
export const walletOK=/^0x[0-9a-f]{40}$/i;
export const ensOK=/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+eth$/i;
export function text(value,max){
  if(typeof value!=='string'||value.trim().length>max)throw Error('Invalid field length.');
  return value.trim();
}
export function contactData(x){
  const data=Object.fromEntries(Object.entries({name:80,email:254,phone:32,ens:255,wallet:42}).map(([k,max])=>[k,text(x[k]??'',max)]));
  data.email=data.email.toLowerCase();data.phone=data.phone.replace(/[ ().-]/g,'');
  if(!data.name||!(data.email||data.phone)||data.email&&!emailOK.test(data.email)||
    data.phone&&!/^\+[1-9]\d{7,14}$/.test(data.phone)||data.wallet&&!walletOK.test(data.wallet)||data.ens&&!ensOK.test(data.ens))
    throw Error('Check name, email, international phone (+country code), wallet or ENS name.');
  data.art=Boolean(data.ens&&x.art===true);return data;
}

export function googleLabels(labels){
  if(!Array.isArray(labels)||labels.length>256||labels.some(v=>typeof v!=='string'||!v.trim()||v.length>256))
    throw Error('A contact has an invalid Google label or too many labels (maximum 256 of 256 characters).');
  return [...new Set(labels)].sort();
}

export function importIndex(book){
  const emails=new Map(),phones=new Map();
  const add=c=>{if(c.email)emails.set(c.email,c);if(c.phone)phones.set(c.phone,c);};
  book.forEach(add);
  return {add,match(data,google){
    const email=emails.get(data.email),phone=phones.get(data.phone);
    if(!email&&!phone)return 'new';
    const same=email&&(!phone||phone===email)?email:!data.email&&!phone?.email?phone:null;
    if(google&&same&&JSON.stringify(data.googleLabels)!==JSON.stringify(same.googleLabels||[]))return same;
    return 'duplicate';
  }};
}
