import {contactData,googleLabels,importIndex} from './contact-data.mjs';
import {internationalPhone} from './phone.mjs';

function csvRows(text){
  const rows=[];let row=[],word='',quoted=false,closed=false;
  const cell=()=>{row.push(word.trim());word='';closed=false;};
  const line=()=>{cell();if(row.some(Boolean))rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){word+='"';i++;}
      else if(c==='"'){quoted=false;closed=true;}else word+=c;
    }else if(c===',')cell();
    else if(c==='\n'||c==='\r'){line();if(c==='\r'&&text[i+1]==='\n')i++;}
    else if(c==='"'&&!word&&!closed)quoted=true;
    else if(c==='"'||closed&&c.trim())throw Error('Invalid CSV quoting. Export the sheet again as comma-separated values.');
    else word+=c;
    if(rows.length>501||row.length>512)throw Error('Use a sheet with up to 500 contacts and 512 columns.');
  }
  if(quoted)throw Error('Unclosed quoted field in CSV.');
  line();return rows;
}
export function csvContacts(text){
  const [headers,...rows]=csvRows(text.replace(/^\uFEFF/,''));
  const keys=(headers||[]).map(v=>v.toLowerCase().replace(/[^a-z0-9]/g,''));
  const email=k=>/^(?:email(?:address|\d*(?:value)?)?|primaryemail|homeemail|workemail)$/.test(k);
  const phone=k=>/^(?:phone(?:number|\d*(?:value)?)?|tel|mobile(?:phone)?|(?:home|business|work|primary)phone)$/.test(k);
  if(!keys.some(k=>email(k)||phone(k)))
    throw Object.assign(Error('CSV needs an Email or Phone column. Apple/Google/Outlook export headers are also supported.'),{code:'csv-headers'});
  return rows.map(row=>{
    const at=match=>row.find((v,i)=>v&&match(keys[i]))||'',one=(...names)=>at(k=>names.includes(k));
    const name=one('name','displayname','fullname','fileas')||
      [one('firstname','givenname'),one('middlename','additionalname'),one('lastname','familyname','surname')].filter(Boolean).join(' ');
    return {name,email:at(email).split(' ::: ')[0],phone:at(phone).split(' ::: ')[0],wallet:one('wallet'),ens:one('ens','ensname')};
  });
}
const unescapeCard=v=>v.replace(/\\([nN,;\\])/g,(_,c)=>c.toLowerCase()==='n'?' ':c);
export function vcardContacts(text){
  const rows=[];let card=null;
  const unfolded=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'');
  const lines=unfolded.split('\n');
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(/^BEGIN:VCARD$/i.test(line)){if(card)throw Error('Incomplete vCard. Export the contacts again.');card={};continue;}
    if(/^END:VCARD$/i.test(line)){
      if(!card)throw Error('Invalid vCard.');
      rows.push({name:card.FN||card.N||'',email:card.EMAIL||'',phone:card.TEL||''});card=null;
      if(rows.length>500)throw Error('Import up to 500 contacts at a time.');continue;
    }
    if(!card)continue;
    const m=/^(?:[\w-]+\.)?(FN|N|EMAIL|TEL)((?:;[^:]*)?):(.*)$/i.exec(line);
    if(!m)continue;
    const key=m[1].toUpperCase(),params=m[2];let v=m[3];
    if(/ENCODING=QUOTED-PRINTABLE/i.test(params)){
      while(v.endsWith('=')&&i+1<lines.length)v=v.slice(0,-1)+lines[++i];
      const bytes=Uint8Array.from(v.match(/=[a-f0-9]{2}|./gi)||[],s=>s.length===3?parseInt(s.slice(1),16):s.charCodeAt(0));
      v=new TextDecoder(/CHARSET=([^;]+)/i.exec(params)?.[1]||'utf-8').decode(bytes);
    }
    if(key==='N'){const [last,first,middle]=v.split(/(?<!\\);/);v=[first,middle,last].filter(Boolean).join(' ');}
    v=unescapeCard(v.trim()).replace(key==='TEL'?/^tel:/i:/^mailto:/i,'');
    if(v&&(!card[key]||/\bpref(?:=1)?\b/i.test(params)))card[key]=v;
  }
  if(card||!rows.length)throw Error('Choose a complete vCard (.vcf) exported from Contacts.');
  return rows;
}
export function importPreview(rows,book,country,google=false){
  if(!rows.length||rows.length>500)throw Error('Choose between 1 and 500 contacts.');
  const index=importIndex(book);
  return rows.map(row=>{
    try{
      const data=contactData({...row,name:row.name||row.email||row.phone||'',phone:internationalPhone(country,row.phone)});
      if(google)data.googleLabels=googleLabels(row.googleLabels);
      const match=index.match(data,google);
      if(match==='duplicate'||row.labelsOnly&&match==='new')return {name:data.name,reason:'Duplicate email or phone'};
      if(match!=='new'){data.labelsOnly=true;index.add({...match,googleLabels:data.googleLabels});return {data,update:true};}
      index.add(data);return {data};
    }catch(err){return {name:row.name||row.email||row.phone||'Unnamed contact',reason:err.message};}
  });
}
