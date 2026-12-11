let loading;

/** Load the public Google Identity Services script, without requesting either identity or Gmail access. */
export async function loadGoogle(){
  if(globalThis.google?.accounts)return globalThis.google.accounts;
  return loading??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const fail=()=>{
      clearTimeout(timer);script.remove();loading=undefined;
      reject(Error('Google authorization could not load. Check your connection or browser settings.'));
    };
    const timer=setTimeout(fail,15000);
    script.src='https://accounts.google.com/gsi/client';script.async=true;
    script.onload=()=>{clearTimeout(timer);globalThis.google?.accounts?resolve(globalThis.google.accounts):fail();};
    script.onerror=fail;
    document.head.append(script);
  });
}

export async function googleAccess({accounts,clientId,scope,email,purpose,googleFetch=fetch,signal}){
  const token=await new Promise((resolve,reject)=>{
    const client=accounts.oauth2.initTokenClient({
      client_id:clientId,scope:`openid email ${scope}`,include_granted_scopes:false,
      callback:r=>{
        if(r.error||!r.access_token||!accounts.oauth2.hasGrantedAllScopes(r,scope))
          reject(Error(`${purpose} access was not granted.`));
        else resolve(r.access_token);
      },
      error_callback:()=>reject(Error(`Google authorization did not finish. Allow the popup to authorize ${purpose}.`)),
    });
    client.requestAccessToken({prompt:'select_account'});
  });
  const options={credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',headers:{Authorization:`Bearer ${token}`}};
  const timeout=AbortSignal.timeout(15000);
  const identity=await googleFetch('https://openidconnect.googleapis.com/v1/userinfo',{...options,signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!identity.ok)throw Error('Google could not verify the mailbox.');
  const profile=await identity.json();
  if(profile.email_verified!==true||typeof profile.email!=='string'||profile.email.trim().toLowerCase()!==email.trim().toLowerCase())
    throw Error(`Choose the Google account for ${email}.`);
  return options;
}
