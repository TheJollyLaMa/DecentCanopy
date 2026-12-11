const prefix='dreach-draft:';
export function draftBook(...scope){
  const key=name=>prefix+JSON.stringify([...scope,name]);
  return {
    get(name){const raw=sessionStorage.getItem(key(name));return raw===null?null:JSON.parse(raw);},
    put(name,value){if(value==null)sessionStorage.removeItem(key(name));else sessionStorage.setItem(key(name),JSON.stringify(value));},
  };
}
let database;
const ttl=7*24*60*60*1000;
function open(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('dreach-private-drafts',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('media').createIndex('expiry','expiry');};
    req.onerror=()=>reject(Error('Private browser storage is unavailable. Download your file before leaving.'));
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('media','readwrite'),expired=tx.objectStore('media').index('expiry').openCursor(IDBKeyRange.upperBound(Date.now()));
      expired.onsuccess=()=>{const c=expired.result;if(c){c.delete();c.continue();}};
      tx.oncomplete=()=>resolve(db);tx.onabort=()=>reject(Error('Private draft storage could not be opened.'));
    };
  });
  return database;
}
async function media(key,value,write){
  const db=await open(),tx=db.transaction('media',write?'readwrite':'readonly'),store=tx.objectStore('media');
  const q=write?(value?store.put({value,expiry:Date.now()+ttl},key):store.delete(key)):store.get(key);
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve(!write&&q.result?.expiry>Date.now()?q.result.value:null);
    tx.onabort=()=>reject(Error('Browser could not save the private draft. Check available storage and download your file.'));
  });
}
export const loadMedia=key=>media(key,null,false);
export const saveMedia=(key,value)=>media(key,value,true);
// ElevenLabs asks for about −23 to −18 dB RMS overall; with natural pauses, that is roughly −24 to −14 dB while speaking.
export const SPEECH_GATE=-50, SPEECH_TARGET=[-24,-14];
export const speechVerdict=(speech,peak)=>speech>SPEECH_TARGET[1]||peak>-1?'loud':speech>=SPEECH_TARGET[0]?'good':speech>SPEECH_GATE?'quiet':'idle';
/** Levels of a decoded take as a clone hears it: the louder channel, with pauses below the gate left out. */
export function takeLevels(channels,rate){
  const frame=2048,db=p=>10*Math.log10(p||1e-10),round=v=>Math.round(v*10)/10;
  const stats=channels.map(c=>{let total=0,frames=0,speech=0,heard=0,peak=0;
    for(let i=0;i+frame<=c.length;i+=frame){let sum=0;
      for(let j=i;j<i+frame;j++){const v=c[j];sum+=v*v;peak=Math.max(peak,Math.abs(v));}
      const p=sum/frame;total+=p;frames++;if(db(p)>SPEECH_GATE){speech+=p;heard++;}}
    return {level:db(total/(frames||1)),speech:heard?db(speech/heard):-100,peak:20*Math.log10(peak||1e-5)};});
  const voice=stats.reduce((a,b)=>b.level>a.level?b:a,stats[0]);
  return {seconds:(channels[0]?.length||0)/rate,speech:round(voice.speech),peak:round(voice.peak),
    level:speechVerdict(voice.speech,voice.peak),silentChannel:stats.some(s=>s!==voice&&s.level<-80&&voice.level>-60)};
}
/** A reading's audio container from its first bytes. Browsers type files by extension, and Chromium calls our own .webm “video/webm”. */
export function audioType(b){
  const text=(from,to)=>String.fromCharCode(...b.subarray(from,to));
  if(b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3)return 'audio/webm';
  if(text(0,4)==='OggS')return 'audio/ogg';
  if(text(0,4)==='RIFF'&&text(8,12)==='WAVE')return 'audio/wav';
  if(text(4,8)==='ftyp')return 'audio/mp4';
  // ID3 tag or MPEG audio frame. AAC (ADTS) shares the sync bits but uses the reserved layer 00.
  if(text(0,3)==='ID3'||b[0]===0xff&&(b[1]&0xe0)===0xe0&&(b[1]&0x06)!==0&&(b[1]&0x18)!==0x08)return 'audio/mpeg';
  return '';
}
