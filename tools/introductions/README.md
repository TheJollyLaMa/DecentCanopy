# 🤝 Canopy introductions

A weekly suggestion session ([#223](https://github.com/TheJollyLaMa/DecentCanopy/issues/223)). It reads every public repo on the Canopy map and suggests introductions between people. An introduction means someone else already has working code that fits where you are heading.

```sh
npm ci --prefix tools/introductions
GITHUB_TOKEN=$(gh auth token) node tools/introductions/run.mjs   # --keep --week 2026-W53 --min-score 0.7
```

It writes `reports/introductions/<week>/<member>.md`, `data/introductions/<week>/<member>.json`, `data/introductions/<week>/connections.json` and `data/introductions.json` (`published: false`, `version: 3`). The index lists every member on the map, with `count`, `fresh` and the paths to their `detail` JSON and `report`. The **Canopy Introductions** workflow runs this every Monday and opens a PR for the steward. Merging the PR sets `published: true`. Every listed member then gets a 🤝 For You card (`scripts/introductions-for-you.mjs`) that opens the in-app Introductions panel (`scripts/introductions-panel.mjs`, deep link `?open=introductions`) built from their detail JSON. Beta builds (`window.DECENT_BETA`) also show unpublished weeks, add 👀 View as (`&member=<slug>`) and 🤝 suggested map lines.

## How it reads

| Step | File | What it does |
| --- | --- | --- |
| Collect | `collect.mjs` | Shallow sparse clone of each repo at HEAD. Records the commit SHA for permalinks, the SPDX license and the homepage. Repos over 500 MB are read from their description only. |
| Readiness | `readiness.mjs` | Per repo: license, a README that states a purpose, tests, CI, open issues and a live site (score 0–6). Offers from unlicensed repos carry "⚖️ No license yet — ask <owner> before reusing". |
| Code | `read-code.mjs`, `python-symbols.py` | Reads functions, classes (+extends), exports, doc comments and imports. Uses `@babel/parser` for JS/TS/JSX and inline `<script>`, Python `ast`, and regex signatures for Solidity. |
| Capabilities | `capabilities.mjs` | Groups a file into its only importer's capability and names each group. Evidence tier comes from which other files and tests mention it. |
| Intent | `intent.mjs` | Needs come from open issues, README roadmap/todo lines, needs on the agency map and project plans. Offers come from map offers and README features. `needParts` splits each need into parts: open checklist items and acceptance criteria, else headed sections, else bullets, else sentences (boilerplate skipped, ticked items counted as done). |
| Match | `match.mjs`, `embedder.mjs` | Local embeddings with `Snowflake/snowflake-arctic-embed-xs`. Only pairs across different people, with a mutual top-5 filter. Adds part coverage and partial solves (below). |
| Fresh code | `fresh.mjs` | Human PRs merged in the last 7 days on map repos, read through the capabilities their files changed, matched against open needs in other repos. The same member's other repos count (`sameMember: true`); the same repo never does. At most 3 per member. |
| Report | `report.mjs` | Top-down and minimal: your repos as we read them (with readiness) → one line per introduction (coverage, savings, license flag) → 🔔 fresh code → why → go deeper (prefilled issue links, agent brief) → maybe. The same content goes to the member JSON for the UI. |

**Evidence tiers.** Offers are `tested` > `used` > `code-observed` > `documented` > `name-only`. Needs are `issue-reported` > `roadmap` > `documented`.

**Strength.** Strength = similarity × the weaker side's weight (`evidence.mjs`). Only `used` or `tested` code reaches the headline. Documented matches go to "Maybe", and name-only matches are dropped.

**Parts and coverage.** Part similarities run lower and noisier than whole needs (2026-W53: best part match on the whole map 0.746). So a part counts as covered ("covers 2 of 5 parts") only when the offer, or another used/tested capability of the same person, is the closest used/tested code on the map to that part and reaches `partMin` 0.66. A need below `minScore` 0.70 as a whole is introduced through one part only when the part reaches `partQualify` 0.75, the offer is that part's closest on the map and ranks it in its own top 3, and the whole need still reaches `partFloor` 0.62. That strength is discounted × 0.9. Fresh code uses `minScore` and the mutual top 5 too.

**Savings.** "≈ 420 lines · 12 functions · 9 tests already written" comes from the offer's own files: non-blank, non-comment lines, functions/classes, and the test cases in other files that mention its distinctive names. It estimates work, not money.

## v3: discovery and connections

**Off the map.** `discover.mjs` lists each member's GitHub accounts (the map's repo owners people() resolves to them, plus any `github.com/<login>` in their own creator record that no one else owns). Their public, non-fork, non-archived repos pushed in the last 2 years and not on the map are read the same way (at most 15 per member, newest first, 80 in all, none over 200 MB) and marked `onMap: false`. Their code can be an offer and their open issues count as needs (no README roadmaps). The mirror and readiness stay about repos on the map; the rest are listed in the member file's `offMap[]`. The index gives each member `github` (accounts read) and `offMap` (repos read off the map).

**Strands.** `connections.mjs` writes `data/introductions/<week>/connections.json`: one connection per pair of members, with its strands. Strong strands are introductions (the thresholds above, unchanged). Medium strands are partial solves and fresh code from someone else (up to 12 fresh matches per member feed the map; member files keep 3). Faint strands are maybes: documented offers ≥ 0.70, or used/tested code whose whole match reaches `faintFloor` 0.62 with the mutual top-5, or that is a part's closest used/tested code at `faintPart` ≥ 0.70 (at most `faintPerOffer` 2 faint threads per offer, so one broad helper cannot fill the map). Code from a repo that is not on the map yet becomes `bring-to-map` (next step: its owner adds the repo). There are at most 12 strands per pair and 150 in all, strongest kept. Same-member threads go to `self`: fresh code, and off-map code of yours that matches a need in another of your repos. Each strand has ≤ 3 purpose tags, project names from the agency map, project details and creator records, a ≤ 160-character brief and one next step.

**States.** GitHub search finds traffic between members: for each direction and each personal account, `involves:<login> user:<the other's accounts>` and `<login> in:title,body user:<…>`. That is at most 60 searches, 2.1 s apart, and a 403 stops the rest with a note. Repo collaborator lists are read where the token may (an owner is skipped after its first 403). A pair is `connected` after any issue, PR, comment or mention across the two in the last 365 days, or a listed collaborator. It is `bonded` after any merged PR across the two (by the other side, or citing the other's repo), or ≥ 3 recent items each way. Otherwise it is `suggested`. Pairs with traffic but no strands are listed with `count: 0`. Searches and collaborator lists are cached in the kept snapshot, so `--snapshot` re-runs make no GitHub calls.

**Wanted.** At most 10 open issues that no strand touches, with clear titles, most recently updated first and members taking turns. Each asks "Have code for this, even private? Comment on the issue." Each member file has up to 5 of its own in `wanted[]`, and `bringToMap[]` lists its off-map repos that others could use.

All dependencies here are permissive: `@babel/parser` (MIT), `@huggingface/transformers` (Apache-2.0) and the model (Apache-2.0). No code is run and nothing is sent to an AI service. Tests: `node --test test/introductions.test.mjs test/introductions-connections.test.mjs` (fake embedder, no network).
