const configured=globalThis.DREACH_STUDIO_ORIGIN||location.origin;
const studio=new URL(configured);
if(studio.protocol!=='https:'&&studio.hostname!=='localhost'&&studio.hostname!=='127.0.0.1')
  throw Error('The DReach studio endpoint must use HTTPS.');

export const STUDIO_ORIGIN=studio.origin;
export const EMBEDDED=STUDIO_ORIGIN!==location.origin;
const tokenKey=`dreach-embed-session:${STUDIO_ORIGIN}`;

export function storeEmbedSession(session){
  if(EMBEDDED&&typeof session.embedToken==='string'&&/^[A-Za-z0-9_-]{43}$/.test(session.embedToken))
    sessionStorage.setItem(tokenKey,session.embedToken);
}
export function clearEmbedSession(){if(EMBEDDED)sessionStorage.removeItem(tokenKey);}
export function studioFetch(path,options={}){
  const url=new URL(path,`${STUDIO_ORIGIN}/`);
  if(url.origin!==STUDIO_ORIGIN)throw Error('The DReach request must stay on the configured studio origin.');
  const headers=new Headers(options.headers||{});
  const token=EMBEDDED?sessionStorage.getItem(tokenKey):'';
  if(token)headers.set('Authorization',`Bearer ${token}`);
  return fetch(url,{...options,headers,...(EMBEDDED?{mode:'cors'}:{})});
}
