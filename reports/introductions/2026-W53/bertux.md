# 🤝 Your Canopy introductions · 2026-W53

## 🪞 Your repos, as we read them

📚 3 repos read: 92 capabilities (🧪 33 tested · 🔗 41 used · 📄 7 documented · 🏷️ 11 names only) and 2 needs.

**Strongest offers**

- [NameNFT contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol) · decent-names · 🧪 tested in 16 files, used by 17 more
- [networks (scaffold eth)](https://github.com/bertux/CalangoHackTeam-ETH-LATAM-Hackathon-2025/blob/9945302be8c64435318945a48de2a7a163f8c846/packages/nextjs/utils/scaffold-eth/networks.ts) · CalangoHackTeam-ETH-LATAM-Hackathon-2025 · 🔗 used by 17 other files
- [format](https://github.com/bertux/cookie-claim/blob/76631bc0394a8aca0483f59a99b8ab6dbeb641b9/src/utils/format.ts) · cookie-claim · 🔗 used by 3 other files

**Where you're heading**

- “Test on Fuji testnet” ([bertux/decent-names #1](https://github.com/bertux/decent-names/issues/1)) · 🐛 open issue
- “Good Name Service: Ownerless, neutral fork of gwei-names: .good names on every EVM chain you can imagine. Fixed length-based fees, burned…” ([bertux's Canopy profile · Good Name Service](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x476e2651bf97de8a26e4a05a9c8e00a6efa1390c&details=1)) · 📄 written on the Canopy

<sub>Read-only for now. If we read something wrong, the note link at the bottom helps the next reading.</sub>

---

🌱 **1 introduction for bertux this week**, from 55 public repos on the Canopy map. Suggestions only: keep what helps, ignore the rest.

1. 🎁 [TheJollyLaMa](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x807061df657a7697c04045da7d16d941861caabc&details=1) is heading toward “ENS directory: resolve Agency contracts and sites by name instead of hard-coding them” ([A-Decent-Agency/a-decent-agency.github.io #39](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39)) → your **[NameNFT contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol)** (🧪 tested in 16 files, used by 17 more) fits

---

## Why these fit

### 1. 🧩 TheJollyLaMa · NameNFT contract

**Why you two** · TheJollyLaMa is heading toward “ENS directory: resolve Agency contracts and sites by name instead of hard-coding them” ([A-Decent-Agency/a-decent-agency.github.io #39](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/39)), and your NameNFT contract in [bertux/decent-names](https://github.com/bertux/decent-names) already does something close (match 0.75).

**Evidence** · theirs: 🐛 open issue · yours: 🧪 tested in 16 files, used by 17 more · strength 0.75 (meaning × the weaker evidence)

**What exists**

> A simple, ownerless namespace on Ethereum named after gwei — the unit Ethereum gas is priced in. GNS is an ownerless, neutral fork of wei-names. It keeps everything that made wei-names good and remove

- [`NameNFT`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L20) extends `ERC721, ReentrancyGuard` · NameNFT ENS-style naming system for .gwei TLD with ERC721 ownership Token ID = uint256(namehash). ENS-compatible resolution. Unicode Support
- [`_beforeTokenTransfer`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L120) · Blocks transfers of inactive tokens, but allows mint (from==0) and burn (to==0) This matches ENS behavior: expired names cannot be traded
- [`computeNamehash`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L448) · Compute namehash for a full name (e.g. "sub.name.gwei" or "name") This function is intentionally permissive - it lowercases and hashes any i
- [`isAvailable`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L487) · Check if a label is available for registration For subdomains, returns false if subdomain exists and is active, even though the parent owner
- [`normalize`](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/NameNFT.sol#L572) · On-chain normalization (lowercases ASCII only) For full Unicode normalization, use ENSIP-15 library off-chain
- Read at commit [`c0f4bd3`](https://github.com/bertux/decent-names/tree/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20) · 1 file · [README section](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/README.md#L5)

**What it could change** · Theirs is Solidity contract code and yours is mostly JavaScript, so this is more likely a port, a small service or shared ideas than a copy.

**License** · ![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f) Permissive: reuse, change and share freely; keep their copyright and license notice with the code.

**Also**

- 🔁 your [SubdomainRegistrar contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/SubdomainRegistrar.sol) (🧪 tested in 13 files, used by 9 more) → their “Gift newcomers a free decentagency.eth subname, not only a paid .eth” ([A-Decent-Agency/a-decent-agency.github.io #42](https://github.com/A-Decent-Agency/a-decent-agency.github.io/issues/42))
- 🔁 your [HumanRegistrar contract](https://github.com/bertux/decent-names/blob/c0f4bd377f8253a8f9eb53ada55fb88b0fcbae20/src/HumanRegistrar.sol) (🧪 tested in 6 files, used by 2 more) → their “Agency contracts: show their .eth names on BaseScan with Base primary names” ([TheJollyLaMa/DecentCanopy #166](https://github.com/TheJollyLaMa/DecentCanopy/issues/166))

**Not checked yet** · whether it runs today, how well it is tested, and whether TheJollyLaMa wants it reused. Only a conversation answers the last one.

---

## 🔍 Go deeper

<details><summary>1. TheJollyLaMa · suggested issues and agent brief</summary>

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

---

## 🌫️ Maybe

Weaker matches: one side is only described so far, not seen in used code. Worth a glance, not a plan.

- 📄 your [decent-names](https://github.com/bertux/decent-names) (repo description only) ↔ [TheJollyLaMa](https://thejollylama.github.io/DecentCanopy/?view=1&entity=decent-creator:0x807061df657a7697c04045da7d16d941861caabc&details=1)'s “Free off-chain ENS subnames for Canopy creators (name.decentcanopy.eth)” ([TheJollyLaMa/DecentCanopy #99](https://github.com/TheJollyLaMa/DecentCanopy/issues/99)) · match 0.75

---

<sub>🙅 Not useful? Ignore it; nothing happens unless you act. A one-line [note](https://github.com/TheJollyLaMa/DecentCanopy/issues/new?title=Introductions%202026-W53%3A%20feedback%20from%20bertux) about a wrong pairing or a wrong reading helps the next one.<br>📖 How this was made: the Agency read each repo's latest commit (functions, classes, comments, imports, and which files and tests mention them), grouped files into capabilities and compared them by meaning with a small local model (Snowflake/snowflake-arctic-embed-xs). Strength is meaning × the weaker side's evidence. No code was run and nothing was sent to an AI service. This report is public.</sub>
