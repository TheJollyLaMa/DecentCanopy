'use strict';

const { id, verifyMessage } = require('../relay/node_modules/ethers');
const Records = require('./creator-records');

const REPO = 'TheJollyLaMa/DecentCanopy';
const HEAD_URL = `https://api.github.com/repos/${REPO}/commits/main`;

async function loadPublicIndex(fetchImpl = fetch) {
  const { loadPublicIndex: load } = await import('./published-creator.mjs');
  return load(fetchImpl);
}

function verifyPublicProject(index, wallet, key) {
  const projectId = Records.projectId(wallet, key);
  const verified = Records.verifyPublicIndex(index, verifyMessage);
  const selected = verified.creators.find(item => item.record.wallet === wallet.toLowerCase());
  if (!selected) throw new Error('Creator wallet was not found in the public index.');
  const project = selected.record.projects.find(item => item.key === key);
  if (!project) throw new Error("Project key was not found in this wallet's public profile.");
  return {
    creator: {
      wallet: selected.record.wallet,
      recordRevision: selected.record.revision,
      publishedAt: selected.entry.publishedAt,
      cid: selected.entry.cid,
    },
    project: { id: projectId, hash: id(projectId), key: project.key, name: project.name, status: project.status },
    indexUpdatedAt: index.updatedAt,
  };
}

async function prepare(wallet, key, fetchImpl = fetch) {
  const snapshot = await loadPublicIndex(fetchImpl);
  const result = verifyPublicProject(snapshot.index, wallet, key);
  return {
    status: 'public-self-report-verified',
    source: snapshot.source,
    revision: snapshot.revision,
    observedAt: snapshot.observedAt,
    ...result,
    proposedApproval: {
      method: 'setCreatorProjectApproval',
      args: [result.creator.wallet, result.project.id, true],
    },
    limitations: [
      'The wallet signed this self-report; this does not independently establish project ownership.',
      'The CID format is checked, not the availability or content of the IPFS object.',
      'The index can change after this check. Recheck before approval and manually revoke when needed.',
      'No contract, chain, wallet, signature, or transaction is selected or sent by this tool.',
    ],
  };
}

if (require.main === module) {
  if (process.argv.length !== 4) {
    console.error('Usage: node scripts/prepare-supporter-approval.js <creator-wallet> <project-key>');
    process.exitCode = 1;
  } else {
    prepare(process.argv[2], process.argv[3])
      .then(result => console.log(JSON.stringify(result, null, 2)))
      .catch(error => {
        console.error(`[supporter-approval] ${error.message}`);
        process.exitCode = 1;
      });
  }
}

module.exports = { HEAD_URL, loadPublicIndex, verifyPublicProject, prepare };
