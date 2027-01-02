#!/usr/bin/env node
// Deploys this run's uploaded Pages artifact, like actions/deploy-pages but with a build version that is unique per
// run attempt. GitHub Pages treats a repeated pages_build_version (deploy-pages always sends GITHUB_SHA) as the same
// deployment and keeps the old files, so a beta push identical to main, a beta branch deletion (which runs on main's
// SHA) or a manual rerun would otherwise publish nothing.
//
// Env: ARTIFACT_ID (actions/upload-pages-artifact output), GH_TOKEN (pages: write), id-token: write, standard GITHUB_*.
// Writes page_url to GITHUB_OUTPUT. Usage: node tools/deploy-pages.mjs [version-suffix]
import crypto from 'node:crypto';
import fs from 'node:fs';

const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: attempt = '1' } = process.env;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const api = process.env.GITHUB_API_URL || 'https://api.github.com';
// Same wording as actions/deploy-pages, which scripts/ci-watch.mjs recognises ("try again later", "Timeout reached").
const FINAL_ERRORS = {
  deployment_failed: 'Deployment failed, try again later.',
  deployment_perms_error: 'Deployment failed. Please ensure that the file permissions are correct.',
  deployment_content_failed: 'Artifact could not be deployed (hard links, symlinks or over the size limit).',
  deployment_cancelled: 'Deployment cancelled.',
  deployment_lost: 'Deployment failed to report final status.',
};
const TIMEOUT_MS = 10 * 60 * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(method, url, body, auth = `Bearer ${token}`) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: auth, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'decent-canopy-pages-deploy', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw Object.assign(new Error(`${method} ${url} → ${response.status} ${text.slice(0, 300)}`), { status: response.status });
  return text ? JSON.parse(text) : {};
}

async function main() {
  const artifactId = Number(process.env.ARTIFACT_ID);
  if (!repo || !sha || !runId || !token || !artifactId) throw new Error('Needs GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_RUN_ID, GH_TOKEN and ARTIFACT_ID');
  if (!process.env.ACTIONS_ID_TOKEN_REQUEST_URL) throw new Error('Needs permissions: id-token: write');
  // Pages answers 404 unless the version looks like a commit SHA, so hash the unique run identity to 40 hex characters.
  const runKey = [sha, runId, attempt, process.argv[2]].filter(Boolean).join('-');
  const version = crypto.createHash('sha1').update(runKey).digest('hex');
  const { value: oidc } = await request('GET', process.env.ACTIONS_ID_TOKEN_REQUEST_URL, null, `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`);
  const deployment = await request('POST', `${api}/repos/${repo}/pages/deployments`, { artifact_id: artifactId, pages_build_version: version, oidc_token: oidc });
  console.log(`Created Pages deployment ${deployment.id} (build version ${version} = sha1 of ${runKey}).`);

  const started = Date.now();
  let errors = 0;
  while (Date.now() - started < TIMEOUT_MS) {
    await sleep(5000);
    try {
      const { status } = await request('GET', `${api}/repos/${repo}/pages/deployments/${encodeURIComponent(deployment.id)}`);
      errors = 0;
      if (status === 'succeed') {
        console.log(`Deployed ${deployment.page_url || ''}`);
        if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `page_url=${deployment.page_url || ''}\n`);
        return;
      }
      if (FINAL_ERRORS[status]) throw Object.assign(new Error(FINAL_ERRORS[status]), { final: true });
      console.log(`Current status: ${status}`);
    } catch (error) {
      if (error.final || ++errors >= 10) throw error;
      console.warn(`::warning::${error.message}`);
    }
  }
  await request('POST', `${api}/repos/${repo}/pages/deployments/${encodeURIComponent(deployment.id)}/cancel`).catch(() => {});
  throw new Error('Timeout reached, aborting! Cancelled the Pages deployment.');
}

main().catch(error => {
  console.error(`::error::${error.message}`);
  process.exit(1);
});
