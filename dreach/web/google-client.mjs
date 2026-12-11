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
