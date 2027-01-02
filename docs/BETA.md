# 🧪 Beta builds

One live site, many testable features. `main` is the live site; every `beta/<name>` branch is published next to it as
**main + that feature**, so a small testing team can try it in Chrome or Brave before it ships.

## 🚀 Put a branch in beta

```sh
git push origin HEAD:beta/<name>
```

1. 🌿 Start the branch from current `main` (older branches lack the publishing workflow and will not trigger a build).
2. ⏳ **Publish Canopy Site** runs (about 5 minutes). It merges the latest `main` into your branch for the build; if
   that conflicts, it builds your branch as-is and the hub marks it ⚠️.
3. 🔁 Push again to update it. Pushing to `main` refreshes every beta too.

## 🔗 Links

| What | Where |
| --- | --- |
| 🧪 One beta | `https://thejollylama.github.io/DecentCanopy/beta/<slug>/` |
| 🗂️ All betas | https://thejollylama.github.io/DecentCanopy/beta/ |
| 🤖 Machine list | https://thejollylama.github.io/DecentCanopy/beta/index.json |
| ↩ Live | https://thejollylama.github.io/DecentCanopy/ |

`<slug>` is the part after `beta/`, lowercased, with anything other than `a-z` and `0-9` turned into `-`
(`beta/Intro_Flow` → `intro-flow`). Prefer simple one-level names like `beta/intro-flow`.

Beta pages show a black-and-yellow **🧪 BETA · slug · ↩ Live** ribbon (bottom-left, lifted above any controls there),
are marked `noindex`, and expose `window.DECENT_BETA = { slug, branch, sha, pr, liveUrl, mergedWithMain }` for
beta-only UI.

## 📣 Send testers the link

1. 🔀 Open a PR from the `beta/<name>` branch; its title and link appear on the hub and in the ribbon.
2. ✉️ Send the `/beta/<slug>/` link with what to try, and ask for feedback on the PR.
3. 🌐 Testers use Chrome or Brave; a hard refresh picks up new pushes (GitHub Pages caches for up to 10 minutes).

## 🧹 Retire a beta

- ✅ **Shipped:** merge the PR into `main`, then delete the `beta/<name>` branch.
- 🗑️ **Dropped:** delete the branch (`git push origin --delete beta/<name>`).

Deleting a `beta/*` branch redeploys the site without it.

## 🗄️ Archive

Rename a finished or paused idea to `archive/<name>` to keep it without publishing it. Archived branches are listed
(linked to GitHub) on the hub and in `index.json`.

## ⚠️ Caveats

- 💸 **Real everything:** betas use the same relay (`api.decentagency.space`), real Base contracts and real funds.
- 🗃️ **Shared browser storage:** betas share the live site's origin, so localStorage, IndexedDB and wallet
  connections are shared. Keep stored data formats compatible with live, or give beta-only keys a distinct name.
- 🔢 **Cap of 10:** only the 10 most recently updated betas are published (the rest are listed as skipped in the
  workflow run summary). Each beta is a full copy of the site.
- 🔒 The `github-pages` environment allows deploys from `main` and `beta/*`; the live root always comes from `main`.

Build: [`tools/build-beta-sites.mjs`](../tools/build-beta-sites.mjs), run by
[`publish-site.yml`](../.github/workflows/publish-site.yml).
