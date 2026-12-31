# On The Radar

[Explore the map](https://thejollylama.github.io/DecentCanopy/?canopy=radar) · [Creators](Creators-and-Archive.md)

Choose **Map → On The Radar** and connect the Base wallet holding at least one [DecentCanopy Supporter #79](https://thejollylama.github.io/DecentMarket/?supporters=1&chainId=8453&nftContract=0xe63EC9f8228720bAAC2fD528C0A6d06B3Dc5439B&tokenId=79). A referral gift counts. Opening the map, including a shared view, needs no signature or creator profile.

If the balance is zero, you can change accounts, buy one copy in the popup at the verified price plus Base gas, or return to Whole Canopy. A purchase may require a USDC approval. The map opens automatically after the balance check, not on an approval or receipt alone. A failed check offers a retry, not a purchase.

This gates the interactive map and Radar reminders, **not** the public sources, snapshots or signed IPFS records. A published creator profile is still required to share. The publisher checks the signing wallet's Base balance before pinning new or changed Radar connections and reports. Keeping or removing existing entries, publishing an ordinary project and linking your own Giveth project in the creator editor do not require #79.

Use **View** to isolate a group or **Explore discoveries** to open a blip. A listing is not an endorsement.

| Group | What to look for |
| --- | --- |
| **Intellectual wealth** · violet | [Precious Plastic](https://www.preciousplastic.com/) shares a [recycling Academy](https://community.preciousplastic.com/academy/intro.html) and a [map of local recyclers](https://community.preciousplastic.com/map). [One Army](https://www.onearmy.earth/community-platform) shares tools for organizing communities and [lists Precious Plastic as a project](https://www.onearmy.earth/project/precious-plastic). Canopy hasn't identified a funding route for either. [IPFS](https://ipfs.tech/) makes the open-source content-addressing tools behind every Canopy record; the non-profit [IPFS Foundation](https://ipfsfoundation.org/) stewards them and hosts a monthly [CID Congress](https://luma.com/cid-congress). Its panel opens the 📡 Pinner Canopy, our expression of IPFS, in place. |
| **Monetary funding** · gold | [Giveth](https://docs.giveth.io/createproject) is a verified route for project donations on Base, not a promise of a grant. [GoodDollar](https://www.gooddollar.org/) is an **unverified** project funding lead (dashed rim). [IPFS Grants](https://ipfsgrants.io/) is a verified grants program. It funds 1–3 months of open-source IPFS tooling with $5,000–25,000, and its [first year](https://ipfsfoundation.org/ipfs-data-utilities-grants-year-1-primitives-in-motion/) funded 9 grants worth $200,000. No round was open in December 2026. The Winter 2026 requests for proposals closed on 15 March, and the foundation expected the next round in late 2026. [Octant](https://octant.app/) is the Golem Foundation's verified public-goods funding program. Participants direct a matching pool to Ethereum projects in quadratic funding rounds, and projects [apply through Atlas](https://docs.octant.app/docs/projects/apply-for-funding/) with an invitation from the Octant team. The foundation [reported](https://golem.foundation/blog/next-chapter-for-octant) 5,273 ETH in grants over 13 epochs by July 2026. Its rounds run on Ethereum mainnet, not Base. Canopy could not confirm an open round in December 2026; check the [voting app](https://epoch.octant.app/). |
| **Other discoveries** · teal | Includes community suggestions, creators, governance, funding infrastructure and individual projects. Giveth's donation contract is separate from its projects. A **?** is an unidentified recipient, not a warning. |

Grouping isn't a connection. Funding sources aren't linked just because they're in the same group; IPFS links to IPFS Grants because the IPFS Foundation publishes the program as its own. The [Radar directory](../scripts/radar.mjs) keeps these public resources separate from the hourly scan. A new member, signed observation or wallet interaction alone cannot verify funding. Share public evidence of a project funding route for review before changing a lead to verified.

## Add a funding source

1. Drop a single public HTTPS link on the Radar map or **＋ Funding**. On a phone or keyboard, open **＋ Funding** and paste the link.
2. Use the organization's homepage for **Organization website**. Add its name, what it funds and, if available, a program or round link. Include dates so a closed round doesn't look like a current invitation. A matching homepage adds a report to the existing blip. Drop the exact Filecoin call below to try it: the form fills in Filecoin and keeps the call as evidence. A different page on the same domain isn't a match by itself.
3. **Sign & share funding lead** publishes one public creator journey update and opens the source on the map. Dropping a link or closing the form never publishes it. New community leads appear under **Monetary funding · unverified**. A **Funding opportunity** report on a community organization also puts it there. Reports never change a reviewed resource's classification or verify a lead.

Two examples in **Monetary funding**:

- [Karma](https://www.karmahq.org/) helps organizations manage grants and track impact. [Search funding opportunities](https://www.karmahq.org/funding-map) and check the individual sponsor's terms. Karma is listed for discovery, not verified as a direct grantmaker.
- [Filecoin ProPGF](https://www.filpgf.io/propgf/) is a verified milestone-based program. The [$2 million Batch 3 call](https://filecoin.io/blog/ProPGF-Batch-3-Call-for-Builders) [closed](https://app.filpgf.io/programs/1479) on 16 June 2026. Its [2026 network strategy](https://filecoin.io/blog/the-2026-filecoin-network-strategy) describes priorities, not another application window.

## Bring a project or a connection

- **Your Giveth project:** use the project card or paste its public link in **Start a project**. For an existing Canopy project, paste the link in **Edit project**. Review and sign as usual. No extra account, write to Giveth or transfer of ownership is involved.
- **Another project or organization:** use **+ Add** with its public HTTPS link. Choose **Spotted** to share a lead without claiming involvement. Code, introductions, support and participation are distinct connections. The public suggestion is part of your signed creator journey.
- **For You:** connected holders with published profiles can check a possible match, suggest another link, keep it private on this browser or sign to share. Viewing or dismissing never publishes. The signature publishes a new version of your existing public profile, not an endorsement by the other party. IPFS copies can persist.
- **Community history:** open an organization to share a learning resource, dated opportunity, welcoming experience, change, concern or follow-up. Include a public source where possible. Describe what happened, not guesses about motives. Reports are signed accounts, not independent findings. The latest public profiles supply the timeline; editing or removing a journey entry can change it. A follow-up can sit alongside an earlier concern. There is no permanent safety score.

## What updates

On map load, Canopy reads the listed project's stable ID, title, summary, artwork, link and Base receiving address from [Giveth](https://giveth.io/). Round parameters are not identities. A project-scoped signed journey link records the original field fingerprints. The map and project cards follow refreshed values only for unchanged fields; editing a field in Canopy takes priority. The signature, project key, payout address and mint permissions never change on refresh. Remove the link in **My creator → Journey** and publish to disconnect.

Inactive or unlisted projects drop out of the discovery list. If the service is unavailable, the map marks the lookup unavailable and keeps the signed Canopy version. The initial public examples are [Digital Street Musician](https://giveth.io/project/digital-street-musician-doing-free-live-concerts) and [Huottoja University](https://giveth.io/project/huottoja-university-of-ancestral-knowledge). A public listing with a unique matching Base receiving address can identify a mystery. A creator's personal address is not a substitute.

## What the scanner can and cannot see

The hourly [workflow](../.github/workflows/radar.yml) checks the latest 36,000 finalized Base blocks against signing wallets in the verified public creator index. It does **not** crawl every token transfer, score participants or assume all wallets behind one name are equivalent.

| Source | Qualifying evidence |
| --- | --- |
| [Giveth handler](https://basescan.org/address/0x7a5d2a00a25b95fd8739bc52cd79f8f971c37ca1) | A successful canonical receipt pairs a watched sender's Base USDC transfer with the adjacent [DonationMade](https://github.com/Giveth/donation-handler-foundry/blob/main/src/contracts/DonationHandler.sol) for that recipient, asset and amount. The [platform's own recipient](https://giveth.io/project/the-giveth-community-of-makers) is not counted as another project. |
| [Gitcoin Allo](https://github.com/allo-protocol/allo-v2/blob/d262e7e16cd73d05c81e5a283e5ebbc4c1ea720b/scripts/deployments/allo.deployment.json) | A direct `fundPool` call from a watched wallet and matching `PoolFunded` event on the Base proxy. This is funding infrastructure, not proof of a Gitcoin grant or recipient endorsement. |
| [Nouns Builder](https://github.com/BuilderOSS/nouns-protocol/blob/bba8f2f6faf9edb18364e5830d834a6eccc67940/addresses/8453.json) | A positive-weight [vote](https://github.com/BuilderOSS/nouns-protocol/blob/bba8f2f6faf9edb18364e5830d834a6eccc67940/src/governance/governor/IGovernor.sol) by a watched wallet. The Base manager must identify that governor for its token at the event block. Token names are not proof of identity or trustworthiness. |

The [snapshot](../data/radar.json) retains public organization details, a check date and unresolved recipient fingerprints. No donor list, private match feed, vote choice, receipt hash, individual amount or per-event time is published by the scanner. The chain is public; people can independently correlate records. A recipient fingerprint is for deduplication, not encryption.

For You uses browser-side public RPC reads, including a bounded lookback of up to one million blocks for the connected creator and known Giveth recipients. RPC services can see the filters. Scans may miss older activity, delayed runs, new or unsupported contracts, relayed funding calls or events outside the window. A failed scheduled run leaves the previous snapshot intact. Missing history does not mean no activity.

For detected DAO and Allo treasuries, compare two adjacent 18,000-block windows of outgoing Base USDC. The largest destination share is the amount to that address divided by total outflow in that window. A distributor, exchange, bridge or multisig may represent many people. The comparison excludes other assets, self-transfers and burns. Follow the explorer link for the underlying public accounts; a concentration figure cannot explain intent.
