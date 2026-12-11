import {labelHint,labelNames,matchesLabels} from './google-contacts.mjs';
import {RECIPIENT_MAX} from './campaign-message.mjs';

export function mountLabelFilter(slot,labels,title,change){
  slot.replaceChildren();
  if(!labels.length){slot.textContent=labelHint;return;}
  const field=document.createElement('fieldset'),legend=document.createElement('legend'),chips=document.createElement('div');
  legend.textContent=title;chips.className='chips';field.append(legend,chips);slot.append(field);
  for(const name of labels){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.value=name;label.className='chip';label.append(input,' '+name);chips.append(label);
  }
  field.onchange=e=>{e.stopPropagation();change(new Set([...field.querySelectorAll('input:checked')].map(n=>n.value)));};
}

export function mountAudienceLabels(slot,contacts,choose){
  const eligible=contacts.filter(c=>c.email);
  mountLabelFilter(slot,labelNames(eligible),'Target imported Google labels (any match)',selected=>{
    const matches=selected.size?eligible.filter(c=>matchesLabels(c,selected)):contacts;
    const auto=selected.size>0&&matches.length<=RECIPIENT_MAX;
    note.textContent=!selected.size?'Label selection cleared. Choose recipients individually.':
      `${matches.length} matching contacts. ${auto?'Review the selected recipients before saving.':`Choose up to ${RECIPIENT_MAX}; none were selected automatically.`}`;
    choose(matches,auto,selected.size>0);
  });
  const note=document.createElement('p');note.setAttribute('role','status');
  if(slot.querySelector('fieldset'))note.textContent='Uses the labels last imported for these contacts. A label does not mean someone agreed to receive email.';
  slot.append(note);
}
