# Decent OutReach in Canopy

The DReach panel is a public static browser client under `web/`; private workspace data and server code stay on the DReach studio. The client calls the HTTPS studio at the origin set in `web/config.mjs`. The studio must allow `https://thejollylama.github.io` in `STUDIO_EMBED_ORIGINS`.

This client connects to the managed studio at `https://dreach-studio.onrender.com`, not the pilot tunnel. If the service moves, verify its `/healthz`, `/api/google-config` and Pages-origin preflight before changing `DREACH_STUDIO_ORIGIN` in `web/config.mjs`. Users open DReach from Canopy; the Render URL is the API endpoint, not a Google redirect URI.

Pages and the IPFS site backup publish this entire `dreach/` directory. Keep studio configuration secrets, participant records, and private media outside it.

The toolbar reuses Canopy's selected wallet and primary ENS lookup. Both the toolbar and the panel check public holdings without a signature. #83 opens Contacts and Projects, #84 opens Campaigns; building a campaign from private projects and contacts uses both. Browsing and starting a draft need no invitation or new wallet connection. Opening private data or saving it requires one time-limited proof from the selected wallet. Existing invited pilot workspaces are not automatically linked.

Link the campaign email using Google's sign-in button. Gmail send authorization is separate and stays in the owner's browser; the studio prepares the approved MIME and records its delivery status. Only a Google Web client ID belongs in the studio's configuration. No Gmail send token, mail password, or OAuth client secret belongs in Canopy.

**Import Gmail contacts** requests a separate, browser-only `contacts.readonly` grant for that mailbox (enable the Google People API in the studio's Cloud project). Review a batch before saving it. Campaigns can target the union of imported Google Contacts labels; only the last reviewed memberships count, never Gmail message labels or public token activity. Create labels in Google Contacts and reimport to refresh them. A label does not authorize email. Play still requires review and permits at most ten recipients. Deploy the matching studio import handler before publishing this client.
