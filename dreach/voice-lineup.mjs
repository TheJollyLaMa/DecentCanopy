import { campaign, compose, profile } from './campaigns.mjs';

// Seven campaign previews and an alternate listening-party invitation.
export const lineup = [
  ['busk','2'], ['canopy','1'], ['canopy','2'], ['canopy','3'],
  ['market','4'], ['market','5'], ['market','8'],
].map(([project,id]) => ({
  key:`${project}-${id}`, title:`${campaign(project).project} · ${profile({id}).alias}`,
  script:compose(campaign(project),{id},'voice').script,
}));
lineup.push({ key:'busk-encore', title:'DecentBusking · Finch (encore)',
  script:'Hi Finch, this is a generated message from A Decent Agency. The artist is playing an acoustic encore of Porch Light. Come back to the listening circle if you would like to hear it.' });
export const characters = lineup.reduce((n,r) => n + r.script.length,0);
