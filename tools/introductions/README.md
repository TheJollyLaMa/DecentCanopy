# 🤝 Canopy introductions (step 0)

A weekly suggestion session ([#223](https://github.com/TheJollyLaMa/DecentCanopy/issues/223)). It reads every public repo on the Canopy map and suggests introductions between people. An introduction means someone else already has working code that fits where you are heading.

```sh
npm ci --prefix tools/introductions
GITHUB_TOKEN=$(gh auth token) node tools/introductions/run.mjs   # --keep --week 2026-W53 --min-score 0.7
```

It writes `reports/introductions/<week>/<member>.md` and `data/introductions.json` (`published: false`). The **Canopy Introductions** workflow runs this every Monday and opens a PR for the steward. Merging the PR sets `published: true`. Every listed member then gets a 🤝 For You card (`scripts/introductions-for-you.mjs`) that opens the in-app Introductions panel (`scripts/introductions-panel.mjs`, deep link `?open=introductions`). Beta builds (`window.DECENT_BETA`) also show unpublished weeks, add 👀 View as (`&member=<slug>`) and 🤝 suggested map lines, and fall back to the labelled sample week in `data/introductions/sample/` while no real week is present.

## How it reads

| Step | File | What it does |
| --- | --- | --- |
| Collect | `collect.mjs` | Shallow sparse clone of each repo at HEAD. Records the commit SHA for permalinks and the SPDX license. Repos over 500 MB are read from their description only. |
| Code | `read-code.mjs`, `python-symbols.py` | Reads functions, classes (+extends), exports, doc comments and imports. Uses `@babel/parser` for JS/TS/JSX and inline `<script>`, Python `ast`, and regex signatures for Solidity. |
| Capabilities | `capabilities.mjs` | Groups a file into its only importer's capability and names each group. Evidence tier comes from which other files and tests mention it. |
| Intent | `intent.mjs` | Needs come from open issues, README roadmap/todo lines, needs on the agency map and project plans. Offers come from map offers and README features. |
| Match | `match.mjs`, `embedder.mjs` | Local embeddings with `Snowflake/snowflake-arctic-embed-xs`. Only pairs across different people, with a mutual top-5 filter. |
| Report | `report.mjs` | Top-down and minimal: your repos as we read them → one line per introduction → why → go deeper (issue drafts, agent brief) → maybe. |

**Evidence tiers.** Offers are `tested` > `used` > `code-observed` > `documented` > `name-only`. Needs are `issue-reported` > `roadmap` > `documented`.

**Strength.** Strength = similarity × the weaker side's weight (`evidence.mjs`). Only `used` or `tested` code reaches the headline. Documented matches go to "Maybe", and name-only matches are dropped.

All dependencies here are permissive: `@babel/parser` (MIT), `@huggingface/transformers` (Apache-2.0) and the model (Apache-2.0). No code is run and nothing is sent to an AI service. Tests: `node --test test/introductions.test.mjs` (fake embedder).
