# Decent OutReach in Canopy

The DReach panel is a public static browser client under `web/`; private workspace data and server code stay on the DReach studio. The client calls the HTTPS studio at the origin set in `web/config.mjs`. The studio must allow `https://thejollylama.github.io` in `STUDIO_EMBED_ORIGINS`.

The current endpoint is a temporary Cloudflare quick tunnel. It changes on restart, so update `web/config.mjs` and the studio's `STUDIO_PUBLIC_ORIGIN` together. The widget asks each person for their email and private invitation code on first use; it keeps its short-lived bearer session in tab-scoped storage.

Pages and the IPFS site backup publish this entire `dreach/` directory. Keep studio configuration secrets, participant records, and private media outside it.

The parent page and widget share the Canopy Pages origin so MetaMask wallet requests use Canopy's reputation and existing wallet permission. Wallet challenges remain signed and verified by the private studio. This pilot does not add Gmail sign-in or send email from a project owner's mailbox.
