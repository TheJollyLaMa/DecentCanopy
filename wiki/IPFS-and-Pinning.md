# IPFS & community pinning

[Wiki home](Home.md) · [Admin playbook](Admin-Playbook.md)

## Three kinds of records

- **Creator records:** each wallet signs its own portable profile. The publication workflow pins the signed envelope and updates the discovery index.
- **The whole site:** [Pin Canopy Site to IPFS](../.github/workflows/pin-site-ipfs.yml) pins the website as one folder after each Pages publish. Open `https://<cid>.ipfs.inbrowser.link/` using the CID in [ipfs-site.json](../ipfs-site.json) or the header IPFS popover. Use a subdomain gateway so wallets and publishing work. The archive, bundled signed creators and Rabbit Hole (`/rabbit-hole/`) work from that copy; the relay, newest index, Pinata, PeerJS and RPCs are still servers. See [the README](../README.md#the-whole-canopy-on-ipfs).
- **Agency project content:** [Pin Agency Project CIDs](../.github/workflows/pin-agency-cids.yml) uses the same community secret for other Agency projects. Give it a static-site repository and ref to upload that site as one folder straight from GitHub (no personal node needs to stay online), and/or existing CIDs to pin by hash. Results, including the source commit, are recorded in `data/agency-pins.json`. Pin first, then point an ENS `contenthash` at the recorded CID; only a `pinned` row means Pinata confirmed it holds the content.
- **Canopy backup:** [Pin Canopy Data to IPFS](../.github/workflows/pin-ipfs-backup.yml) packages the public dataset, creator index, archive manifest and reward settings. The IPFS header popover shows its CID/status.
- **Canopy pin manifest:** [Refresh Canopy pin manifest](../.github/workflows/canopy-pin-manifest.yml) rebuilds [canopy-pin-manifest.json](../data/canopy-pin-manifest.json) every six hours. It merges every CID Canopy knows: site and data backups, Agency pins, ENS sites/avatars/banners, signed creator records and media, Base Supporter DNFT metadata/artwork/media from the v0.2 collection (shown under DecentMarket, which mints and lists them), and DecentBusking's pinner manifest. Each CID is listed once with its kinds, apps, projects and sources. If Busking or the Base RPC is unavailable, the previous entries are kept. The Canopy pinner network on the Busking worker reads this file from GitHub and probes random entries. It is kept out of the published site because it records the site's own CID. It is a list to pin recursively, not a guarantee that anyone holds them.

The original frozen Artizen archive is preserved unchanged. A separate [all-seasons capture](../data/artizen-comprehensive-capture.json) records the public catalog and Season 0–7 financial tables, retrieval dates, source hashes and coverage gaps. Compressed original responses live in [source captures](../data/artizen-source-captures/) and are included in the whole-site IPFS snapshot; the JSON data backup includes the parsed comprehensive capture and earlier Season 7 capture. Empty tables and absent rows are not zero balances. This preserves the returned public evidence, not a guarantee that upstream Artizen records are complete or current.

The October 10 capture contains 3,251 distinct projects, including all 3,116 frozen catalog projects and curated/supplemental projects. 1,823 have at least one financial row; 1,428 have none. Returned financial rows by season: 0–3: zero rows, 4: 89, 5: 95, 6: 1,025, 7: 1,212. The public catalog is still dated September 7 and contains 250 funds and 9,547 relationships. These counts describe the available sources, not certified completeness of Artizen’s underlying records.

The community `PINATA_JWT` belongs in GitHub Actions secrets. It is never committed or supplied to the browser. A CID identifies content; it does not guarantee someone will keep serving it.

## Pin your own copy

1. Open **IPFS -> Storage providers · verify / recover**. To pin every Canopy record and earn from pinner campaigns, use the [Pinner Canopy](#canopy-pinner-network) instead.
2. Choose **Pinata** or **IPFS Desktop / local Kubo**, then **Use provider**. Choosing a provider uploads nothing. Pinata retrieval needs no wallet or credentials; pinning needs your own JWT with `pinByHash` permission. No shared repository secret is exposed.
3. Choose **Verify published backup** to retrieve the latest published manifest and compare the returned byte length and SHA-256, then check the backup format/version and complete public file list. The limit is 20 MiB. Failures, wrong bytes and unavailable providers are errors, not successful pins.
4. To retain a public copy, check the explicit consent box and choose **Verify & pin public backup**. Verification happens before the pin request and again afterwards. Pin acceptance plus matching retrieval is not proof of durable retention, independent storage, reward qualification or payment.
5. The personal JWT is held only in the shared storage session for this tab, sent directly to Pinata and cleared when the dialog closes or the provider is reapplied. It is never saved in browser storage, a profile, issue or repository. A pin request already submitted may finish after closing; check your provider before retrying.
6. Manual fallback: copy the CID or `ipfs pin add <CID>` command and use Desktop/Kubo yourself. Keep your node/account available and pin updated backup CIDs. Signed creator exports can be independently pinned too.

### Local Kubo setup

The browser talks only to `http://127.0.0.1:5001`; it never sends Pinata credentials there. Start Kubo/IPFS Desktop with its API bound to loopback. Allow the exact Canopy origin in `API.HTTPHeaders.Access-Control-Allow-Origin` and POST in `API.HTTPHeaders.Access-Control-Allow-Methods`, then restart the daemon. For example, an origin is `https://thejollylama.github.io` (no repository path). The [pinner network setup](#canopy-pinner-network) shows the full block; DecentBusking uses the same origin, so one setup serves both. Preserve other deliberate origin entries; do not use `*` or expose the API publicly. Browser local-network permissions or HTTPS mixed-content rules may prevent direct access: the manual pin command remains available and errors are displayed.

### Public backup recovery

**Verify & download recovery JSON** retrieves and verifies the exact published backup and downloads those original bytes. It does not overwrite the live creator index, re-sign profiles, publish records, replace the frozen Artizen archive, or restore anything to browser storage. Recovery is a portable dataset for offline inspection or steward-controlled repository recovery. Individual signed creator imports retain their separate signature-verification flow.

Only the existing allowlisted public datasets are included. Unpublished creator drafts, wallet secrets and local preferences are excluded. The shared file list is used by both the backup publisher and browser validator. The browser's hash comparison trusts the repository's published manifest, not an independent signature or a live-chain audit.

New backups also include the public repository-activity snapshot. Earlier backups without
that newly added file remain recoverable; all original required datasets are still required.
The whole-site snapshot includes cached official Supporter artwork previews. Activity can
be regenerated from public sources and is not a credential or an independently verified
capability claim. See [build activity and freshness](Creators-and-Archive.md#public-build-activity-and-release-freshness).

The storage session and host capability interface are pinned, unmodified DecentHead v2.0.0 modules (`072a5206489d0e4a3f2576c56f8debb729d933c9`). Canopy supplies its own public-backup validation and UI; this does not replace its Header renderer or claim the full Header consumer migration milestone.

## Canopy pinner network

📡 **IPFS → Pinner Canopy** (also in the right ankh menu and About) shows who holds the Canopy. Every app's data hangs from the trunk: the thickest webs run to 🎸 DecentBusking (audio, albums, playlists) and 🛍️ DecentMarket (Supporter DNFT metadata, art and media), then Canopy's own creator records, ENS art and sites. Stars on the outer ring are pinners.

1. 🔗 Connect the wallet that should receive rewards.
2. 🌱 Publish a signed [Canopy creator record](Creators-and-Archive.md). Only published creators can enroll.
3. 🖥️ Run [IPFS Desktop](https://docs.ipfs.tech/install/ipfs-desktop/) and let this site reach it. In **Settings → IPFS Config**, keep your other entries and set:

   ```json
   "API": {
     "HTTPHeaders": {
       "Access-Control-Allow-Origin": ["https://thejollylama.github.io", "http://127.0.0.1:5001", "https://webui.ipfs.io"],
       "Access-Control-Allow-Methods": ["PUT", "POST", "GET"]
     }
   },
   ```

   Restart IPFS, and allow local-network access if the browser asks. Never add `"*"` or expose port 5001. The checker must reach your node from the internet; see DecentBusking's [reachability guide](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#3-check-that-the-internet-can-reach-you).
4. 📌 **Pin the Canopy** pins every CID in the [Canopy pin manifest](#three-kinds-of-records), in batches of up to 1,000, to your node. Your own Pinata account can hold a copy too, but only a checked IPFS Desktop node earns.
5. ✍️ **Join** signs an enrollment and pins your private ownership marker. **Check my setup** asks the verifier to probe your node.
6. ⚸ A steward approves the node. Approvals and suspensions are owner-signed in the same dialog.

The shared verifier on the DecentBusking worker (`/api/canopy/pinners`) checks about hourly: the ownership marker plus random manifest CIDs, fetched directly from your peer. A **campaign day** is a full New York day with at least 20 checks and 90% passing. Active pinners join open pinner campaigns automatically.

Rewards come from Canopy campaigns paid from the `dcanopy-pinners` router fund. Rewards are in ETH for now, with USDC, Ommm and Supporter NFTs as options. Enrollment, a passing check or a qualifying day is not a payment. Paid rewards depend on a published campaign, a funded pot and settlement on Base. Probes show availability, not exclusive storage; sybil resistance is limited to the creator gate and steward approval.

### Fund Us

**⚸ ✨ Fund Us ✨ ⚸** (ankh menu, About, or the pot chip in the Pinner Canopy) shows each Canopy fund's live balances on the [settlement router](https://basescan.org/address/0x8ecca903e2a6Daa8CCbB933700e4F2C58C44A4B5):

| Fund | Pays for |
| --- | --- |
| 📌 `dcanopy-pinners` | Pinner campaign rewards |
| 🤝 `dcanopy-referral` | Referral rewards when a referred creator mints their own Supporter series |
| 🎉 `decentcanopy-promotionals` | Onboarding and other promotional campaigns |

Anyone can contribute ETH, USDC or Ommm on Base. The panel checks the network, fund, asset approval and balance, simulates the call, then journals the transaction hash until the router's `FundFunded` event proves it. An unresolved contribution blocks another send until **Check** resolves it. A contribution is a public, final transfer to the router fund, not a purchase or an investment.

### Where Supporter data lives

A Supporter DNFT's on-chain `uri()` points to IPFS metadata that names its artwork and media. DecentMarket mints and lists tokens; it does not store their data. Canopy refreshes [supporter-dnfts.json](../data/supporter-dnfts.json) every six hours and scans the DNFT registry. Every metadata, image and media CID enters the Canopy pin manifest under DecentMarket. Pinners holding the Canopy hold those copies too.

### Legacy $0.10 USDC program (retired)

The weekly gateway checks and $0.10 USDC queue are retired. [Community Pinning Rewards](../.github/workflows/pinning-rewards.yml) no longer runs on a schedule. Existing queue entries remain settleable, and the legacy request backend will be removed separately.

## Limits

### Proposed expanded profiles

The [expanded profile design](Expanded-Profiles.md) separates small signed discovery
records from larger, self-pinned public JSON sections. The chosen qualification
requires approved pinner status, a DecentData pass within eight days, and availability
checks of referenced profile content. **Design only:** no capacity allowance has
been chosen, no larger profiles are enabled, and reward amounts/caps are unchanged.
Pinning a backup does not automatically pin content referenced by CID inside it.

Gateway availability is not proof of independent storage or unique participants. A gateway that fetches on demand can appear to serve a pin it does not retain. Prefer a dedicated pinned-content gateway or Kubo `Gateway.NoFetch = true`; sybil resistance and cryptographic storage proofs are not implemented.

Backing up JSON does not preserve every remotely hosted image or historical website. Public profiles and older revisions may persist forever; pin only data that was intended for publication.
