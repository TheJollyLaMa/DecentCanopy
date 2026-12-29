# 📌 Pinner's guide

**Keep the Agency's public data alive on your own computer, and earn for it.**

[📡 Pinner Canopy](https://thejollylama.github.io/DecentCanopy/?pinning=decentcanopy) · [🎸 Busking: My node](https://thejollylama.github.io/DecentBusking/?pinning=mine) · [Wiki home](Home.md)

One IPFS node serves every branch. IPFS stores each file once, however many programs list it.

```mermaid
flowchart LR
  A["🖥️ Run IPFS"] --> B["🔓 Allow the apps"] --> C["🌐 Be reachable"] --> D["📡 Join"]
  D --> E["📌 Pin"] --> F["⚸ Approved"] --> G["✓ Hourly checks"] --> H["💰 Rewards"]
```

## 🧭 Pick a program, or both

| | 🌳 Canopy | 🎸 Busking |
| --- | --- | --- |
| **Open** | [📡 Pinner Canopy](https://thejollylama.github.io/DecentCanopy/?pinning=decentcanopy) | [📡 My node](https://thejollylama.github.io/DecentBusking/?pinning=mine) |
| **You need** | 🌱 A signed [Canopy creator record](Creators-and-Archive.md) | 💬 Your wallet linked to Discord in **Profile**, as a member of the [community Discord](https://discord.gg/SCtcBggHPa) |
| **You hold** | Creator records, ✦ Supporter DNFT metadata and media, project sites | Songs, albums and DBusk DNFTs |
| **You earn** | 🎁 Pinner campaigns: Ξ ETH, and 💵 USDC, 🕉️ Ommm or ✦ NFTs when offered | 💵 A weekly Base USDC share, plus 🎁 Pin Reward Campaign bonuses |

> ⓘ The same node and wallet can join both. Each program has its own signature and ownership marker. Each CID is rewarded by one program only.

## 🪜 Step by step

### 1 · 🖥️ Run IPFS

Install [IPFS Desktop](https://docs.ipfs.tech/install/ipfs-desktop/), or Kubo, on a computer that stays on. Turn on **Launch at login** and stop the computer sleeping. Leave room for the catalogues to grow ([disk space](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#disk-space)).

### 2 · 🔓 Let the apps reach your node

Both apps share one web origin, so one setting covers both. Use the [setup helper](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#2-let-decentbusking-talk-to-your-node), or in IPFS Desktop open **Settings → IPFS Config** and set the `API` section, keeping your other entries:

```json
"API": {
  "HTTPHeaders": {
    "Access-Control-Allow-Origin": ["https://thejollylama.github.io", "http://127.0.0.1:5001", "https://webui.ipfs.io"],
    "Access-Control-Allow-Methods": ["PUT", "POST", "GET"]
  }
},
```

Restart IPFS. If the browser asks to reach devices on your local network, allow it.

> ⚠️ Never add `"*"`, and never open port 5001 to the internet. Port 5001 controls your node.

### 3 · 🌐 Make sure the internet can reach you

About 10 minutes after IPFS starts, run:

```sh
curl -s -X POST http://127.0.0.1:5001/api/v0/swarm/addrs/autonat
```

Look for `"reachability":"Public"`. Otherwise turn on UPnP in your router or forward port 4001 (TCP and UDP). Hotspots and carrier-grade NAT need an [always-on box](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#path-2-an-always-on-box). [More ↗](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#3-check-that-the-internet-can-reach-you)

### 4 · 📡 Join

- 🌳 Connect the wallet that should be paid, open the 📡 Pinner Canopy, then press **📡 Join with this node**.
- 🎸 In **Profile**, sign for a code and run `/creator-link code:…` in the Discord. Then open **IPFS → 📡 My node** and press **Join with this node**.

Joining is a free signature with no gas. It pins a tiny private *ownership marker* on your node. 🗺️ **Your star appears on the map now**, marked *pending*.

### 5 · 📌 Pin

- 🌳 **📌 Pin the Canopy** pins every CID in the Canopy manifest. CIDs no node offers yet come from the Filebase or Pinata gateway, hash-checked by your node. When the Canopy updates, only the blocks your node lacks are fetched, so pinning again takes seconds. Run it again when the checklist says *Canopy updated · pin again*.
- 🎸 **🎵 Pin the music → My node → Pin music to my node**, or run the [sync helper](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#the-sync-helper) to pin new music every 15 minutes.

### 6 · ⚸ Get approved

Tell a steward in the [Discord](https://discord.gg/SCtcBggHPa) that you've joined. They check your marker and approve your node. Stuck? **🩺 Check my setup** dials your node and says what is missing ([fixes](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md#ownership-verification-failed-check-my-setup)).

### 7 · ✓ Stay online

About every hour the verifier fetches your marker and random manifest CIDs straight from your node, even with the page closed. After a power cut, reopen IPFS, wait for `Public`, then **Check my setup**. Keep your marker.

### 8 · 💰 Get paid

| | |
| --- | --- |
| 💵 **Busking weekly** | The week closes Monday 00:00 New York time. Qualify with 20+ checks, 90%+ passing and a pass in the last 24 hours. Qualified pinners split 100% of the unreserved pot by passed checks, in Base USDC through owner-signed payroll. The pot gets 8% of every song payment and an equal fifth of each DMTv radio fee after the creator's share. |
| 🎁 **Campaigns** | Approved nodes join open pinner campaigns automatically. A qualifying day is a full New York day with 20+ checks and 90%+ passing. Finish the required days inside the window; claims are reviewed and paid on Base. Find offers in 🎸 **right ankh → DCal** and 🌳 **🎁 Campaigns**. |

> ⓘ Joining, a passing check or a qualifying day is not a payment. Payment needs a funded pot or a published campaign, review and settlement on Base.

## 🗺️ Your star on the map

The 📡 Pinner Canopy draws one star per enrolled wallet, from the Canopy and every live branch. Lines show what a node holds, not traffic or location.

| Star | Meaning |
| --- | --- |
| *pending* | Joined; waiting for a steward |
| *verified · 24h* | Approved and passed a check in the last day |
| *degraded* · *unverified* | Approved, but the last check failed or none passed in 24 hours |
| *paused* | Suspended by a steward |

## ⚡ Fast path for terminal users

Mac or Linux with [Node.js](https://nodejs.org/) 22+, [`jq`](https://jqlang.org/) and the [`ipfs` command](https://docs.ipfs.tech/install/command-line/). No `npm install` or keys are needed.

```sh
git clone --depth 1 https://github.com/TheJollyLaMa/DecentBusking.git && cd DecentBusking
node discord-bot/community-pinner-client.js --setup     # then restart IPFS
node discord-bot/community-pinner-client.js --diagnose  # want: Public
# Pin every CID both programs list. Safe to rerun; it never unpins.
for m in canopy/pinners pinners; do
  curl -s "https://decentbusking.onrender.com/api/$m/manifest" | jq -r '.entries[].cid'
done | sort -u | xargs -n1 ipfs --timeout=5m pin add
```

Then press **Join** in each app: the wallet signature and the ownership marker go through the browser.

> ⓘ A CID that no node offers yet times out here; the in-app pin buttons fetch it from a gateway instead. `--watch` keeps the music current.

## 📚 More

- 🎸 [Earn by pinning](https://github.com/TheJollyLaMa/DecentBusking/blob/main/wiki/Earn-by-Pinning.md): sync helper, always-on boxes, privacy and troubleshooting
- 🌳 [IPFS & pinning](IPFS-and-Pinning.md#canopy-pinner-network): Canopy branches, Fund Us and campaigns
- 🔧 [Pinner network design](https://github.com/TheJollyLaMa/DecentBusking/blob/main/docs/PINNER-NETWORK.md): verifier, weekly terms and evidence
