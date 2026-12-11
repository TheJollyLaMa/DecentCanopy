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
