import { projectEmblem } from './canopy-emblems.mjs';

// Summaries of the specific GitHub tags linked on the cards, not today's README.
const stories = {
  '70': 'This is the shared Decent header that brought wallet identity and IPFS controls together: connect with the fox, see your ENS name, and choose where to pin your work.',
  '71': 'This patch fixed the blank back of the Supporter card. Both faces now load before the storefront portrait is taken, and the back carries the release history in the same style as DecentHead.',
  '72': 'This jukebox follows the shared playlist position, including time remaining as a song settles. It freezes the Busking playback fixes for the first 100-edition series.',
  '73': 'The sponsor-ad widget keeps the Busking demo but removes its obsolete development-draft label. This patch superseded the unminted v0.2.0 design.',
  '74': 'The radio preloads the next track and checks more often between songs. This is the neon radio demo preserved for its first 100-edition series.',
  '75': 'The first operational town square brought radio, DJuke playlists, sponsor spots, collaborator splits and live-show scheduling into one experience.',
  '76': 'The personal-health release introduced Learn → Plan → Track → Check: turn a transcript into a personal protocol and compare your own entries before and after. It also added the gut-health tracker.',
  '77': 'The public calendar beta lets you draft private and public calendars locally, with wallet identity and IPFS controls in the header. It predates the paid-scheduling roadmap.',
  '78': 'The corrected sponsored-journey preview keeps “Decent Pilgrimages” readable on small screens and routes visitors to the actual app. This was a presentation fix, not the launch of journey payouts.',
  '79': 'The public preview put Agency projects and repositories on one map. Creators could publish their own profiles and discover existing Supporter editions. The illustrated buying orbits came later.',
  '80': 'Galactic Gauntlet was Voyager’s first numbered release: ten guest sectors, co-op and versus arenas, controller and mobile play, and IPFS saves with DBusk radio.',
  '81': 'The private rehearsal prototype pairs a musician’s room with a configurable audio worker and encrypted checkpoints. This patch explains when the worker is offline instead of letting people enter a silent room.',
  '82': 'The first TV widget follows the music video playing on DecentBusking’s community radio. Between videos it falls back to radio audio, and sound starts only after you press Play.',
};
export function editionStory(row, token, owner, records, model) {
  const emblem = projectEmblem(row), project = owner.projects.find(p => p.key === row.projectKey);
  const matches = token?.chainId === 8453 && token.contract?.toLowerCase() === row.collection.toLowerCase() &&
    token.tokenId === row.tokenId && row.metadataURI && model.mediaUrl(token.metadataUri) === model.mediaUrl(row.metadataURI);
  const props = matches ? token.properties || {} : {};
  const repo = emblem?.project || model.normalizeRepo(project?.repositories?.[0]);
  const repoURL = repo ? `https://github.com/${repo}` : '';
  const version = emblem?.version || (matches && token.metadataStatus === 'ok' && typeof props.version === 'string' ? props.version : '');
  const cid = props.site_cid;
  const site = model.httpsUrl(project?.website) || (/^bafy[a-z2-7]{20,110}$/.test(cid || '') ? `https://${cid}.ipfs.dweb.link/` : '');
  const pages = { '70': 'DecentHead', '71': 'DecentMarket', '80': 'DecentVoyager' }[emblem?.tokenId];
  const people = [{ name: owner.name, wallet: owner.wallet, avatar: owner.avatar, role: 'Edition creator' }];
  for (const r of records) {
    if (r.wallet === owner.wallet) continue;
    const related = project && (r.projects.some(p => p.related?.includes(`decent-project:${owner.wallet}:${project.key}`)) ||
      project.related?.some(id => id === `decent-creator:${r.wallet}` || r.projects.some(p => id === `decent-project:${r.wallet}:${p.key}`)));
    const sharesRepo = repo && r.projects.some(p => p.repositories?.some(url => model.normalizeRepo(url) === repo));
    if (related || sharesRepo) people.push({ name: r.name, avatar: r.avatar, wallet: r.wallet,
      role: related ? 'Linked project' : 'Also links this repo' });
  }
  return { version, repoURL, site: site || (pages ? `https://thejollylama.github.io/${pages}/` : ''), releaseURL: emblem ? `${repoURL}/releases/tag/${emblem.version}` : '',
    summary: emblem ? stories[emblem.tokenId] : matches && token.metadataStatus === 'ok' && token.description ? token.description :
      'The creator has not published notes for this edition yet.', people };
}
