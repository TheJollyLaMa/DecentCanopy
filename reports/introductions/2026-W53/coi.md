# 🤝 Your Canopy introductions · 2026-W53

## 🪞 Your repos, as we read them

📚 13 repos read: 569 capabilities (🧪 94 tested · 🔗 254 used · 📄 33 documented · 🏷️ 188 names only) and 2 needs.

**Strongest offers**

- [praca auth](https://github.com/cauetomaz/praca-social/blob/19c27f38ae105f3a16391652542a91a7e564cdb3/lib/praca-auth.ts) · praca-social · 🧪 tested in 3 files, used by 58 more
- [path](https://github.com/cauetomaz/gpbr-toolkit-credit-coomitments-sarafu/blob/4a273309182b763b1033486d52eb422c4d75ada8/quartz/util/path.ts) · gpbr-toolkit-credit-coomitments-sarafu · 🧪 tested in 2 files, used by 45 more
- [TokenDistributor contract](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol) · capsula · 🧪 tested in 2 files, used by 24 more

**Where you're heading**

- “GreenPill Brasil: Regenerative Coordination Infrastructure Who we are GreenPill Brasil is a Brazilian community connecting…” ([Coi's Canopy profile · GreenPill Brasil](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0xacd59e854adf632d2322404198624f757c868c97&details=1)) · 📄 written on the Canopy
- “growecosystems: we build the tools and economies that sustain the people doing the work in between” ([Coi's Canopy profile · growecosystems](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0xacd59e854adf632d2322404198624f757c868c97&details=1)) · 📄 written on the Canopy

**Worth a second look**

- 💤 [worker entry](https://github.com/cauetomaz/exergiasol/blob/1cbdc9ef9345e023d2e04e21ad563684a687ce6c/worker/index.mjs) in exergiasol: 35 functions/classes that no other file or test uses.
- 💤 [grow observer entry](https://github.com/cauetomaz/grow-observer/blob/87b9ccba9159ced5f01dcf801707a33fe4c0b228/src/app.js) in grow-observer: 21 functions/classes that no other file or test uses.
- 💤 [combobox (ui)](https://github.com/cauetomaz/praca-social/blob/19c27f38ae105f3a16391652542a91a7e564cdb3/components/ui/combobox.tsx) in praca-social: 16 functions/classes that no other file or test uses.

<sub>Read-only for now. If we read something wrong, the note link at the bottom helps the next reading.</sub>

---

🌱 **1 introduction for Coi this week**, from 55 public repos on the Canopy map. Suggestions only: keep what helps, ignore the rest.

1. 🎁 [TheJollyLaMa](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x807061df657a7697c04045da7d16d941861caabc&details=1) is heading toward “v0.2: share basket resale royalties with the creators whose tokens are inside” ([TheJollyLaMa/DecentBaskets #1](https://github.com/TheJollyLaMa/DecentBaskets/issues/1)) → your **[TokenDistributor contract](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol)** (🧪 tested in 2 files, used by 24 more) fits

---

## Why these fit

### 1. 🧩 TheJollyLaMa · TokenDistributor contract

**Why you two** · TheJollyLaMa is heading toward “v0.2: share basket resale royalties with the creators whose tokens are inside” ([TheJollyLaMa/DecentBaskets #1](https://github.com/TheJollyLaMa/DecentBaskets/issues/1)), and your TokenDistributor contract in [cauetomaz/capsula](https://github.com/cauetomaz/capsula) already does something close (match 0.71).

**Evidence** · theirs: 🐛 open issue · yours: 🧪 tested in 2 files, used by 24 more · strength 0.71 (meaning × the weaker evidence)

↪️ [cauetomaz/capsula](https://github.com/cauetomaz/capsula) is a fork of [greenpillbr/capsula](https://github.com/greenpillbr/capsula), so credit may belong upstream too.

**What exists**

> TokenDistributor Owner-managed reward-token distribution events: each event is claimable once per user inside a snapshotted block window \[startBlock, startBlock + period\].

- [`TokenDistributor`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L11) extends `Ownable` · TokenDistributor Owner-managed reward-token distribution events: each event is claimable once per user inside a snapshotted block window \[s
- [`ConfigUpdated`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L33)
- [`CreatorAdded`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L34)
- [`CreatorRemoved`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L35)
- [`DistributionCreated`](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/smart-contracts/contracts/TokenDistributor.sol#L36)
- Read at commit [`6f03167`](https://github.com/cauetomaz/capsula/tree/6f031677de08ea02b968a934fd6a3dbb126b1a1f) · 1 file

**What it could change** · Theirs is Solidity contract code and yours is mostly JavaScript, so this is more likely a port, a small service or shared ideas than a copy.

**License** · ![License: none](https://img.shields.io/badge/license-none-lightgrey) No license: all rights stay with the creator by default. Ask them before reusing any code; ideas and conversation are free.

**Also**

- 🔁 your [configure panels (distributor admin)](https://github.com/cauetomaz/capsula/blob/6f031677de08ea02b968a934fd6a3dbb126b1a1f/web-app/app/%5Bcommunity%5D/distributor-admin/ConfigurePanels.tsx) (🔗 used by 1 other file) → their “Add bounded creator self-service minting” ([Canopy map · DecentMarket](https://github.com/TheJollyLaMa/DecentMarket/issues/47))

**Not checked yet** · whether it runs today, how well it is tested, and whether TheJollyLaMa wants it reused. Only a conversation answers the last one.

---

## 🔍 Go deeper

<details><summary>1. TheJollyLaMa · suggested issues and agent brief</summary>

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

<sub>🙅 Not useful? Ignore it; nothing happens unless you act. A one-line [note](https://github.com/TheJollyLaMa/DecentCanopy/issues/new?title=Introductions%202026-W53%3A%20feedback%20from%20Coi) about a wrong pairing or a wrong reading helps the next one.<br>📖 How this was made: the Agency read each repo's latest commit (functions, classes, comments, imports, and which files and tests mention them), grouped files into capabilities and compared them by meaning with a small local model (Snowflake/snowflake-arctic-embed-xs). Strength is meaning × the weaker side's evidence. No code was run and nothing was sent to an AI service. This report is public.</sub>
