// Fictional event snapshots. The event identity, not today's latest template,
// identifies a run and its deduplication keys.
export const campaigns = [
  { id:'busk', project:'DecentBusking', title:'Porch Light listening circle', event:'Song published', run:'track-porch-light-v1', icon:'play', primary:'voice',
    audience:['2','8','7'], subject:'First listen: Porch Light', note:'The new track, Porch Light, is ready for its first listen.', invite:'Open the listening circle in DecentBusking and leave the artist a note.' },
  { id:'canopy', project:'DecentCanopy', title:'A new pin on the map', event:'Supporter series minted', run:'base-demo-101', icon:'canopy', primary:'voice',
    audience:['1','2','3','6'], subject:'Your Supporter series is on the map', note:'The new Supporter series is on the Canopy map.', invite:'Open the project pin to meet its neighboring projects and see what they are making.' },
  { id:'office', project:'Planning Office', title:'First open office', event:'Planning session opened', run:'open-office-01', icon:'calendar', primary:'email',
    audience:['1','4','7'], subject:'Bring one idea to open office', note:'The community planning board is open for its first session.', invite:'Add one idea to the board, or join as a listener.' },
  { id:'discord', project:'Agency Discord', title:'Community listening room', event:'Room announced', run:'listening-room-01', icon:'book', primary:'email',
    audience:['2','4','6'], subject:'The listening room is open', note:'A listening room has opened in the Agency Discord.', invite:'Visit the community events channel to join the conversation.' },
  { id:'bignuten', project:'BigNuten', title:'Private check-in', event:'Requested reminder due', run:'private-reminder-01', icon:'shield', primary:'email',
    audience:['5','7'], subject:'Your requested reminder', note:'This is the reminder you asked for.', invite:'Open your private app when it suits you. There is nothing to share or reply to here.' },
  { id:'market', project:'DecentMarket', title:'Meet the makers', event:'Supporter series minted', run:'base-demo-102', icon:'market', primary:'voice',
    audience:['4','5','7','8'], subject:'Meet the makers of the new edition', note:'The new Supporter edition is on the project shelf.', invite:'Open DecentMarket to explore the release notes from its makers.' },
];

// Separate from project membership, wallet flags and the CLI's consent bit.
const preferences = {
  1:{ alias:'Cedar', grants:{ canopy:['sms','voice','email'], office:['email'] } },
  2:{ alias:'Finch', grants:{ canopy:['sms','voice'], busk:['voice','email'], discord:['email'] } },
  3:{ alias:'Moss', grants:{ canopy:['sms','voice'] } },
  4:{ alias:'Orbit', grants:{ market:['sms','voice'], office:['email'], discord:['email'] } },
  5:{ alias:'River', grants:{ market:['sms','voice'], bignuten:['email'] } },
  6:{ alias:'Ash', grants:{} }, 7:{ alias:'Lark', grants:{} },
  8:{ alias:'Wren', grants:{ market:['sms','voice'], busk:['email'] } },
};
export const profile = c => preferences[c.id] ?? { alias:c.name, grants:{} };
export const campaign = id => {
  const found = campaigns.find(p => p.id === id);
  if (!found) throw new Error('Unknown campaign.');
  return found;
};
export const isSeries = id => id === 'canopy' || id === 'market';
export function hold(p, c, channel) {
  if (!p.audience.includes(c.id)) return 'Outside project list';
  if (c.opt_out || c.status === 'opted_out') return 'Opted out';
  if (['replied','needs_human'].includes(c.status)) return 'Conversation paused';
  if (c.consent !== true || !profile(c).grants[p.id]?.includes(channel)) return `No ${channel} opt-in`;
  return '';
}
export function channelFor(p, c) {
  return profile(c).grants[p.id]?.includes(p.primary) ? p.primary :
    profile(c).grants[p.id]?.includes('email') ? 'email' : p.primary;
}
export function compose(p, c, channel) {
  if (!p.audience.includes(c.id)) throw new Error('Contact not on this project list.');
  const salutation = `Hi ${profile(c).alias},`;
  const content = `${p.note} ${p.invite}`;
  if (channel === 'email') return { subject:p.subject, body:`${salutation}\n\n${content}\n\nA Decent Agency\nReply STOP to opt out of outreach.` };
  if (channel === 'sms') return { body:`${salutation} ${p.note} ${p.invite} Reply STOP to opt out.` };
  if (channel === 'voice') return { script:`${salutation} this is a generated message from A Decent Agency. ${content}` };
  throw new Error('Unknown outreach channel.');
}
export function envelope(p, c, channel) {
  const reason = hold(p,c,channel);
  if (reason) throw new Error(reason);
  return { campaign_id:p.id, event_id:p.run, channel, idempotency_key:`${p.id}:${p.run}:${c.id}:${channel}`,
    to:channel === 'email' ? c.email : c.phone, ...compose(p,c,channel) };
}
// The stock-voice generator accepts only these two reviewed readings.
// Playback uses an exact script match so changes never play a stale personalization.
export const examples = [
  { campaign:'busk', contact:'2', file:'busk-finch.mp3', script:'Hi Finch, this is a generated message from A Decent Agency. The new track, Porch Light, is ready for its first listen. Open the listening circle in DecentBusking and leave the artist a note.' },
  { campaign:'canopy', contact:'1', file:'canopy-cedar.mp3', script:'Hi Cedar, this is a generated message from A Decent Agency. The new Supporter series is on the Canopy map. Open the project pin to meet its neighboring projects and see what they are making.' },
];
export function clipFor(p, c, script) {
  return examples.find(e => e.campaign === p.id && e.contact === c.id && e.script === script)?.file;
}
