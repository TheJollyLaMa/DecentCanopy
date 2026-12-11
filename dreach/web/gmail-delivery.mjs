import {RECIPIENT_MAX} from './campaign-message.mjs';

const SEND_SCOPE='https://www.googleapis.com/auth/gmail.send';
const USERINFO='https://openidconnect.googleapis.com/v1/userinfo';
const SEND='https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
export const MAX_GMAIL_MIME=16*1024*1024;
export const gmailReceipt=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
export const isHolder=user=>user?.holder===true||user?.authMode==='holder';
const paths=new Set(['project-send','bundle-send','review/campaign-send']);
const normalized=s=>typeof s==='string'?s.trim().toLowerCase():'';

function requestToken(accounts,clientId){
  return new Promise((resolve,reject)=>{
    const client=accounts.oauth2.initTokenClient({
      client_id:clientId,scope:`openid email ${SEND_SCOPE}`,include_granted_scopes:false,
      callback:r=>{
        if(r.error||!r.access_token||!accounts.oauth2.hasGrantedAllScopes(r,SEND_SCOPE)){
          reject(Error('Gmail send access was not granted. No messages were prepared.'));return;
        }
        resolve(r.access_token);
      },
      error_callback:()=>reject(Error('Gmail authorization did not finish. Allow the Google popup to authorize your sending mailbox.')),
    });
    // Called in the Play click handler. Never reuse a previous tab/account grant.
    client.requestAccessToken({prompt:'select_account'});
  });
}

/** Google requests use native fetch, never the studio's authenticated fetch wrapper. */
export async function playGmail({accounts,clientId,user,current,api,googleFetch=fetch},path,data){
  const {id,email}=user,mailbox=normalized(email),recipients=data.recipients;
  if(!paths.has(path)||data.approved!==true||!Array.isArray(recipients)||!recipients.length||recipients.length>RECIPIENT_MAX)
    throw Error('Review and confirm the campaign recipients before sending.');
  const sameWorkspace=()=>{
    const u=current();
    if(!mailbox||u?.id!==id||normalized(u.email)!==mailbox||isHolder(u)&&!u.googleVerified)
      throw Error('The workspace mailbox changed. Reload and authorize Gmail for this workspace.');
  };
  sameWorkspace();
  const token=await requestToken(accounts,clientId);
  const options={credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'};
  const headers={Authorization:`Bearer ${token}`};
  const identity=await googleFetch(USERINFO,{...options,headers,signal:AbortSignal.timeout(15000)});
  if(!identity.ok)throw Error('Google could not verify the sending mailbox. Nothing was prepared.');
  const profile=await identity.json();
  if(profile.email_verified!==true||normalized(profile.email)!==mailbox)
    throw Error(`Choose the Google account for ${email}. Nothing was prepared.`);

  const call=(fields)=>api(path,{id:data.id,delivery:'gmail',mailbox,...fields},{'x-workspace':id});
  const results=[];
  for(const [index,email] of recipients.entries()){
    sameWorkspace();
    const reply=await call({step:'prepare',index,approved:true,recipients,voice:data.voice===true,...(data.name?{name:data.name}:{})});
    const row=reply.results?.[0];
    if(reply.results?.length!==1||row?.email!==email)throw Error('The prepared recipient changed. Reload to check the delivery record.');
    if(row.state!=='prepared'){
      if(!['already sent','reserved','uncertain'].includes(row.state))throw Error('Unexpected delivery state. Reload to check the delivery record.');
      results.push(row);continue;
    }
    let gmailId;
    try{
      sameWorkspace();
      if(!row.attempt||typeof row.raw!=='string'||!row.raw.length||row.raw.length>Math.ceil(MAX_GMAIL_MIME*4/3))
        throw Error('Invalid prepared message.');
      const r=await googleFetch(SEND,{...options,method:'POST',headers:{...headers,'Content-Type':'application/json'},
        body:JSON.stringify({raw:row.raw}),signal:AbortSignal.timeout(90000)});
      if(r.ok){const sent=await r.json();if(gmailReceipt(sent?.id))gmailId=sent.id;}
    }catch{/* A lost Gmail response is ambiguous. Never replay the message. */}
    let done;
    try{
      done=await call({step:'complete',attempt:row.attempt,...(gmailId?{outcome:'sent',gmailId}:{outcome:'uncertain'})});
    }catch{
      throw Error(`Could not confirm the delivery record for ${email}. Check Gmail Sent and reload; this address will not be retried.`);
    }
    if(!gmailId||done.results?.[0]?.state!=='sent'||done.results[0].email!==email)
      throw Error(`Delivery to ${email} is unconfirmed. Check Gmail Sent; no further messages were attempted.`);
    results.push({email,state:'sent'});
  }
  return {results};
}
