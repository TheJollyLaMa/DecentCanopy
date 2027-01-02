# 🤝 Your Canopy introductions · 2026-W53

## 🪞 Your repos, as we read them

📚 33 repos read: 1219 capabilities (🧪 754 tested · 🔗 236 used · 📄 188 documented · 🏷️ 41 names only) and 241 needs.

**Strongest offers**

- [Public fund and payment indexers](https://github.com/TheJollyLaMa/DecentBusking/blob/77dbf70d62480c84310dcc6d860e731256c7bf2f/discord-bot/fund-ledger.js) · DecentBusking · 🧪 tested in 76 files, used by 13 more
- [Signed public project/repository discovery](https://github.com/TheJollyLaMa/DecentCanopy/pull/35) · DecentCanopy · 🧪 tested in 19 files, used by 37 more
- [ERC-1155 escrow sales](https://github.com/TheJollyLaMa/DecentMarket/blob/2942cf84692bc6752039b68fb425711703fe4927/contracts/DecentEscrow_v001.sol) · DecentMarket · 🧪 tested in 22 files, used by 24 more

**Where you're heading**

- “DecentCalendar v1 blueprint: paid time, presence and knowledge on Base” ([A-Decent-Agency/a-decent-agency.github.io #15](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/15)) · 🐛 open issue
- “📜⚸ 🎰 🎶 Juke the Squid 🦑” ([A-Decent-Agency/DecentJukebox #1](https://github.com/A-Decent-Agency/DecentJukebox/issues/1)) · 🐛 open issue
- “Validate a deployed DHearse worker and genuine second host” ([A-Decent-Agency/DHearse #4](https://github.com/A-Decent-Agency/DHearse/issues/4)) · 🐛 open issue

**Worth a second look**

- 💤 [uni v2 lp](https://github.com/TheJollyLaMa/jolly-sim-siddhi/blob/9d2ab578e71a9c6cf8357e3f391f98420ce07b05/server/scripts/UniV2_LP.py) in jolly-sim-siddhi: 26 functions/classes that no other file or test uses.

<sub>Read-only for now. If we read something wrong, the note link at the bottom helps the next reading.</sub>

---

🌱 **2 introductions for TheJollyLaMa this week**, from 55 public repos on the Canopy map. Suggestions only: keep what helps, ignore the rest.

1. 🧩 [bertux](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c&details=1) has **[NameNFT contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol)** (🧪 tested in 16 files, used by 17 more) → fits your “ENS directory: resolve Agency contracts and sites by name instead of hard-coding them” ([A-Decent-Agency/a-decent-agency.github.io #39](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39))
2. 🧩 [Coi](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0xacd59e854adf632d2322404198624f757c868c97&details=1) has **[TokenDistributor contract](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol)** (🧪 tested in 2 files, used by 24 more) → fits your “v0.2: share basket resale royalties with the creators whose tokens are inside” ([TheJollyLaMa/DecentBaskets #1](https://github.com/TheJollyLaMa/DecentBaskets/issues/1))

---

## Why these fit

### 1. 🧩 bertux · NameNFT contract

**Why you two** · Your open issue “ENS directory: resolve Agency contracts and sites by name instead of hard-coding them” ([A-Decent-Agency/a-decent-agency.github.io #39](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39)) is close in meaning to bertux's NameNFT contract in [bertux/decent-names](https://github.com/bertux/decent-names) (match 0.75).

**Evidence** · theirs: 🧪 tested in 16 files, used by 17 more · yours: 🐛 open issue · strength 0.75 (meaning × the weaker evidence)

**What exists**

> A simple, ownerless namespace on Ethereum named after gwei — the unit Ethereum gas is priced in. GNS is an ownerless, neutral fork of wei-names. It keeps everything that made wei-names good and remove

- [`NameNFT`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L20) extends `ERC721, ReentrancyGuard` · NameNFT ENS-style naming system for .gwei TLD with ERC721 ownership Token ID = uint256(namehash). ENS-compatible resolution. Unicode Support
- [`_beforeTokenTransfer`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L120) · Blocks transfers of inactive tokens, but allows mint (from==0) and burn (to==0) This matches ENS behavior: expired names cannot be traded
- [`computeNamehash`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L448) · Compute namehash for a full name (e.g. "sub.name.gwei" or "name") This function is intentionally permissive - it lowercases and hashes any i
- [`isAvailable`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L487) · Check if a label is available for registration For subdomains, returns false if subdomain exists and is active, even though the parent owner
- [`normalize`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L572) · On-chain normalization (lowercases ASCII only) For full Unicode normalization, use ENSIP-15 library off-chain
- Read at commit [`c0f4bd3`](https://github.com/bertux/decent-names/tree/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20) · 1 file · [README section](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/README.md#L5)

**What it could change** · Theirs is Solidity contract code and yours is mostly browser page, so this is more likely a port, a small service or shared ideas than a copy.

**License** · ![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f) Permissive: reuse, change and share freely; keep their copyright and license notice with the code.

**Also**

- 🧩 their [SubdomainRegistrar contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/SubdomainRegistrar.sol) (🧪 tested in 13 files, used by 9 more) → your “Gift newcomers a free decentagency.eth subname, not only a paid .eth”
- 🧩 their [HumanRegistrar contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/HumanRegistrar.sol) (🧪 tested in 6 files, used by 2 more) → your “Agency contracts: show their .eth names on BaseScan with Base primary names”

**Not checked yet** · whether it runs today, how well it is tested, and whether bertux wants it reused. Only a conversation answers the last one.

### 2. 🧩 Coi · TokenDistributor contract

**Why you two** · Your open issue “v0.2: share basket resale royalties with the creators whose tokens are inside” ([TheJollyLaMa/DecentBaskets #1](https://github.com/TheJollyLaMa/DecentBaskets/issues/1)) is close in meaning to Coi's TokenDistributor contract in [cauetomaz/capsula](https://github.com/cauetomaz/capsula) (match 0.71).

**Evidence** · theirs: 🧪 tested in 2 files, used by 24 more · yours: 🐛 open issue · strength 0.71 (meaning × the weaker evidence)

↪️ [cauetomaz/capsula](https://github.com/cauetomaz/capsula) is a fork of [greenpillbr/capsula](https://github.com/greenpillbr/capsula), so credit may belong upstream too.

**What exists**

> TokenDistributor Owner-managed reward-token distribution events: each event is claimable once per user inside a snapshotted block window \[startBlock, startBlock + period\].

- [`TokenDistributor`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L11) extends `Ownable` · TokenDistributor Owner-managed reward-token distribution events: each event is claimable once per user inside a snapshotted block window \[s
- [`ConfigUpdated`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L33)
- [`CreatorAdded`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L34)
- [`CreatorRemoved`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L35)
- [`DistributionCreated`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L36)
- Read at commit [`6f03167`](https://github.com/cauetomaz/capsula/tree/6f031677de08ea02b968a934fd6a3dbb126b1a1f) · 1 file

**What it could change** · Theirs is Solidity contract code and yours is mostly browser page, so this is more likely a port, a small service or shared ideas than a copy.

**License** · ![License: none](https://img.shields.io/badge/license-none-lightgrey) No license: all rights stay with the creator by default. Ask them before reusing any code; ideas and conversation are free.

**Also**

- 🧩 their [configure panels (distributor admin)](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/web-app/app/%5Bcommunity%5D/distributor-admin/ConfigurePanels.tsx) (🔗 used by 1 other file) → your “Add bounded creator self-service minting”

**Not checked yet** · whether it runs today, how well it is tested, and whether Coi wants it reused. Only a conversation answers the last one.

---

## 🔍 Go deeper

<details><summary>1. bertux · suggested issues and agent brief</summary>

**📝 Issue draft for A-Decent-Agency/a-decent-agency.github.io**

Title: Explore bertux's NameNFT contract for: ENS directory: resolve Agency contracts and sites by name instead of hard-coding

```text
Canopy introduction suggestion. bertux has NameNFT contract (https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol) that may help with: ENS directory: resolve Agency contracts and sites by name instead of hard-coding them (https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39).

License: MIT. Permissive: reuse, change and share freely; keep their copyright and license notice with the code.

Reuse decision (fill in): donor file/symbol/commit · reuse / adapt / extract / build new · incompatibilities (runtime, auth, storage, chain, license).

- [ ] Acceptance test: ENS directory: resolve Agency contracts and sites by name instead of hard-coding them, working in A-Decent-Agency/a-decent-agency.github.io, with credit as the license asks.
```

**📝 Issue draft for bertux/decent-names**

Title: Could NameNFT contract help TheJollyLaMa? (ENS directory: resolve Agency contracts and sites by name instead of hard-cod

```text
Hi bertux, the Canopy's weekly reading suggested your NameNFT contract (https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol) could help TheJollyLaMa with: ENS directory: resolve Agency contracts and sites by name instead of hard-coding them (https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39).

Only a suggestion: would you be open to it being reused or adapted? Any notes on how it works, or what to keep in mind, are welcome.

- [ ] bertux says yes / no / "let's talk"
```

**🤖 Brief for your own AI agent** (copy as is)

```text
You are helping TheJollyLaMa explore one Canopy introduction. It is a suggestion: check the fit honestly and ask before changing anything.

Goal: ENS directory: resolve Agency contracts and sites by name instead of hard-coding them in A-Decent-Agency/a-decent-agency.github.io (https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39).
Candidate donor: bertux's NameNFT contract: https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol (commit c0f4bd3). License: MIT. Permissive: reuse, change and share freely; keep their copyright and license notice with the code.
Entry points:
  - NameNFT (src/NameNFT.sol:20) https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L20
  - _beforeTokenTransfer (src/NameNFT.sol:120) https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L120
  - computeNamehash (src/NameNFT.sol:448) https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L448
  - isAvailable (src/NameNFT.sol:487) https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L487
  - normalize (src/NameNFT.sol:572) https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L572

Steps:
1. Read the donor at the pinned commit and the receiving project. Say plainly if it does not fit.
2. Decide: reuse as-is, adapt, extract, or build new. Note runtime, auth, storage, chain (Base only) and license differences.
3. If it fits, draft a small change in A-Decent-Agency/a-decent-agency.github.io only, with credit as the license asks. Never push to or file issues in bertux's repositories; hand TheJollyLaMa a drafted note for them instead.
4. Prove it with one acceptance test: ENS directory: resolve Agency contracts and sites by name instead of hard-coding them.

Report back: the reuse decision (donor file/symbol/commit, choice, incompatibilities, test result).
```

</details>

<details><summary>2. Coi · suggested issues and agent brief</summary>

**📝 Issue draft for TheJollyLaMa/DecentBaskets**

Title: Explore Coi's TokenDistributor contract for: v0.2: share basket resale royalties with the creators whose tokens are insi

```text
Canopy introduction suggestion. Coi has TokenDistributor contract (https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol) that may help with: v0.2: share basket resale royalties with the creators whose tokens are inside (https://github.com/TheJollyLaMa/DecentBaskets/issues/1).

License: none. No license: all rights stay with the creator by default. Ask them before reusing any code; ideas and conversation are free.

Reuse decision (fill in): donor file/symbol/commit · reuse / adapt / extract / build new · incompatibilities (runtime, auth, storage, chain, license).

- [ ] Acceptance test: v0.2: share basket resale royalties with the creators whose tokens are inside, working in TheJollyLaMa/DecentBaskets, with credit as the license asks.
```

**📝 Issue draft for cauetomaz/capsula**

Title: Could TokenDistributor contract help TheJollyLaMa? (v0.2: share basket resale royalties with the creators whose tokens a

```text
Hi Coi, the Canopy's weekly reading suggested your TokenDistributor contract (https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol) could help TheJollyLaMa with: v0.2: share basket resale royalties with the creators whose tokens are inside (https://github.com/TheJollyLaMa/DecentBaskets/issues/1).

Only a suggestion: would you be open to it being reused or adapted? Any notes on how it works, or what to keep in mind, are welcome.

This repository has no license yet, so nobody may reuse the code without asking you. Adding one (for example MIT or Apache-2.0) would make that clear.

- [ ] Coi says yes / no / "let's talk"
```

**🤖 Brief for your own AI agent** (copy as is)

```text
You are helping TheJollyLaMa explore one Canopy introduction. It is a suggestion: check the fit honestly and ask before changing anything.

Goal: v0.2: share basket resale royalties with the creators whose tokens are inside in TheJollyLaMa/DecentBaskets (https://github.com/TheJollyLaMa/DecentBaskets/issues/1).
Candidate donor: Coi's TokenDistributor contract: https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol (commit 6f03167). License: none. No license: all rights stay with the creator by default. Ask them before reusing any code; ideas and conversation are free.
Entry points:
  - TokenDistributor (smart-contracts/contracts/TokenDistributor.sol:11) https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L11
  - ConfigUpdated (smart-contracts/contracts/TokenDistributor.sol:33) https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L33
  - CreatorAdded (smart-contracts/contracts/TokenDistributor.sol:34) https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L34
  - CreatorRemoved (smart-contracts/contracts/TokenDistributor.sol:35) https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L35
  - DistributionCreated (smart-contracts/contracts/TokenDistributor.sol:36) https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L36

Steps:
1. Read the donor at the pinned commit and the receiving project. Say plainly if it does not fit.
2. Decide: reuse as-is, adapt, extract, or build new. Note runtime, auth, storage, chain (Base only) and license differences.
3. If it fits, draft a small change in TheJollyLaMa/DecentBaskets only, with credit as the license asks. Never push to or file issues in Coi's repositories; hand TheJollyLaMa a drafted note for them instead.
4. Prove it with one acceptance test: v0.2: share basket resale royalties with the creators whose tokens are inside.

Report back: the reuse decision (donor file/symbol/commit, choice, incompatibilities, test result).
```

</details>

---

## 🌫️ Maybe

Weaker matches: one side is only described so far, not seen in used code. Worth a glance, not a plan.

- 📄 [bertux](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c&details=1): [decent-names](https://github.com/bertux/decent-names) (repo description only) ↔ your “Free off-chain ENS subnames for Canopy creators (name.decentcanopy.eth)” · match 0.75

---

<sub>🙅 Not useful? Ignore it; nothing happens unless you act. A one-line [note](https://github.com/TheJollyLaMa/DecentCanopy/issues/new?title=Introductions%202026-W53%3A%20feedback%20from%20TheJollyLaMa) about a wrong pairing or a wrong reading helps the next one.<br>📖 How this was made: the Agency read each repo's latest commit (functions, classes, comments, imports, and which files and tests mention them), grouped files into capabilities and compared them by meaning with a small local model (Snowflake/snowflake-arctic-embed-xs). Strength is meaning × the weaker side's evidence. No code was run and nothing was sent to an AI service. This report is public.</sub>
