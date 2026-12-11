import {requireStudioOrigin} from './studio-url.mjs';
import {walletOK} from './contact-data.mjs';

// Public holdings describe which UI to show; they are not a workspace credential.
export async function holderStatus(address){
  if(!walletOK.test(address||''))throw Error('Connect a wallet in Canopy first.');
  const url=new URL('/api/holder-status',requireStudioOrigin());
  url.searchParams.set('wallet',address);
  const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error(`Supporter check unavailable (${r.status}).`);
  const result=await r.json();
  if(['studio','campaigns','brainstorm'].some(k=>typeof result?.[k]!=='boolean'))
    throw Error('The studio returned an invalid Supporter check.');
  return result;
}
export const canEnter=status=>!!(status&&(status.studio||status.campaigns||status.brainstorm));
