# Sasquatch Laser Shoppe

Tyler Morrison’s engraving portfolio and agent-assisted Design Studio. The shop service saves customer messages, artwork, private carts and quote requests. Tyler handles pricing and payment directly.

## Live shop

- [Open Design Studio](https://sasquatchlaser.com/studio.html) to choose a product and start a design.
- [Add the shop to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Sasquatch%20Laser%20Shoppe&connectorUrl=https%3A%2F%2Fsasquatchlaser.com%2Fmcp). The setup link contains only the public name and URL.
- Connect an agent using Streamable HTTP at `https://sasquatchlaser.com/mcp`. No API key is needed. This endpoint accepts MCP POST requests. Opening it in a browser sends a GET and returns HTTP 405.
- Choose [Login](https://sasquatchlaser.com/requests.html) and sign in with the shop email and password to review quotes and messages from [Get in Touch](https://sasquatchlaser.com/#contact).

## Work locally

Use Node 22.13+ (24 recommended) and npm. Run `npm ci`, then `npm run dev`. Open the printed address and choose **Design Studio**. The same server handles the website, MCP and cart API.

- `npm run build` generates the static files in `dist/`.
- `npm run preview` serves the last build with the shop API locally.
- `npm start` serves the built site and service on `http://127.0.0.1:3000` by default.
- `npm test` builds and tests in installed Google Chrome with a separate in-memory shop. It checks the original site and QR codes, both MCP protocol generations, mobile setup, approvals, private carts, conflicting edits, quotes and owner access. A temporary database tests restarts. The agent navigation tests intercept outbound links locally.

## Design with an agent

1. Choose a piece and material in the studio. The first time, select **Set up** beside your agent and confirm the connection. Account and workspace permissions may affect availability.
   - Claude fills in the server details. Choose **Continue** → **Confirm and add** → **Connect**.
   - [ChatGPT](https://chatgpt.com/plugins) opens Plugins. Choose **Add** → **Add custom MCP server**, enter Sasquatch Laser Shoppe, paste the copied URL and choose **No authentication**. Review the notice, then choose **Create as a plugin** → **Connect**.
   - [Grok](https://grok.com/connectors) opens Connectors. Choose **Add a custom connector**, enter Sasquatch Laser Shoppe, paste the Server URL, leave headers blank and choose **Add MCP**.
2. Return to the studio and select **Start design** beside your agent. Send the starter. In Grok, choose **+** → **Connectors** → **Sasquatch Laser Shoppe** when sending your idea. If ChatGPT opens a saved draft, use **Copy starter** in the studio and paste it in a new chat. You can also choose **Try in chat** in the installed plugin. Use **Manual setup** for another agent. The customer’s agent draws the design. Studio samples are illustrations.
3. Review the private preview and confirm in chat. The agent adds the approved version to a cart and returns a private link. To group several pieces, ask it to reuse the cart in the same conversation.
4. Open the cart link, adjust quantities and send the quote request. This locks the cart and puts the request in Tyler’s inbox. There is no automatic email, charge or production order.

### MCP tools

Local development serves `/mcp`, for example `http://127.0.0.1:3000/mcp` after `npm start`. Use the manual setup dialog for local clients. All hosted agent shortcuts point to the public shop. The server uses the official SDK's stateless HTTP handler for both the 2026-07-28 `server/discover` exchange and older `initialize` clients.

| Tool | Purpose |
| --- | --- |
| `get_constraints` | Omit `product` for all three or select `cutting_board`, `earrings` or `necklace`. Returns supported materials, laser, blank, usable area, minimum sizes, geometry rules and shop references. |
| `preview_design` | Send `product`, `material`, `title`, `quantity` and `artwork`. Returns a private preview URL and separate draft ID. A revision gets a new ID. |
| `submit_design` | Pass the approved `draftId` and `confirmed: true`. Supply a previous `cartKey` only for that same customer. Retrying a draft is idempotent. Returns the private cart URL and key. |

The agent is responsible for obtaining explicit approval. The service checks the confirmation flag and binds it to an immutable draft. It cannot read the chat. Customers separately authorize the quote on the website.

Example `preview_design` arguments for a pair of matching earrings

```json
{
  "product": "earrings",
  "material": "brass",
  "title": "Mountain monogram",
  "quantity": 1,
  "artwork": [
    { "type": "circle", "x": 5, "y": 5, "radius": 4.6, "stroke": 0.2 },
    { "type": "line", "points": [[2, 4.5], [4.5, 2], [6, 3.5], [7, 3], [8, 4.5]], "stroke": 0.25 },
    { "type": "text", "text": "M", "x": 5, "y": 6.5, "size": 2.5, "width": 3 }
  ]
}
```

All dimensions are millimeters. The engraving area sits at the center of the blank. Coordinates start at its upper left. Each design holds up to 80 marks in a 64 KB request. A cart holds up to 20 designs of 1–25 units each. Earrings count as pairs.

**Provisional limits** live in [src/design.js](src/design.js). Verify blanks, materials, dimensions and minimum features with Tyler before production. The service checks declared geometry and generates SVG from validated primitives. The SVG is artwork for review. Text uses live fonts, so verify glyphs and convert to paths in the shop’s design software before manufacturing.

## Tyler’s inbox and storage

Open the [shop dashboard](https://sasquatchlaser.com/requests.html) to review submitted designs, download SVGs and read customer messages. Check both inboxes regularly. Neither contact messages nor quote requests send automatic emails.

**Get in Touch** saves the sender’s name, reply email, topic, selected gallery piece (if any) and project details under **Customer messages**. Choose **Refresh** there to fetch the latest messages. Select an email address to reply in your mail app and check **Read** to clear the New label. The form posts to `/api/contact` and receives only a confirmation. Retrying an unchanged submission reuses its ID. Only the signed-in owner can read messages or change their read status via `/api/messages`.

The **Quote mailbox** marks unreviewed quotes as **New**. Use **Feature or change request** below the mailbox to suggest a website update. **Send request** emails Sam directly. Only the typed message is included, up to 750 characters. If sending fails, the message stays in the form for a retry. Signing out clears the form.

For email sign-in, provision one confirmed user in Supabase Auth with the custom Auth role `sasquatch_inbox`. Keep that role unmapped in Postgres. Do not create a database role of that name or grant it to the authenticator. The shop uses only the Auth API. Supabase data and private storage requests using this identity must fail, including after a session refresh. The shop's database, requests and artwork stay separate. Supabase project administration, Auth configuration and quotas are shared.

Configure the following runtime settings on the worker. Keep them separate from the public Vite build.

| Setting | Purpose |
| --- | --- |
| `SHOP_AUTH_REF` | Supabase project reference |
| `SHOP_AUTH_PUBLISHABLE_KEY` | Browser-safe `sb_publishable_` key. Never use an admin key here. |
| `SHOP_OWNER_ID` | UUID of the single authorized, confirmed Auth user. Keep this setting server-side. |
| `SHOP_FEEDBACK_EMAIL` | Sam’s address, the only recipient for website requests. |
| `SHOP_RESEND_API_KEY` | Private Resend key with sending access limited to `christensen-solutions.com`. Keep it in the worker’s secret settings. |

The owner-only `POST /api/feedback` endpoint uses [Resend](https://resend.com/docs/api-reference/emails/send-email) with a fixed sender (`sasquatch@christensen-solutions.com`) and the shop’s public address for replies. The browser reuses a [request ID](https://resend.com/docs/dashboard/emails/idempotency-keys) when retrying an unchanged message. The shop stores no feedback history. Both email settings are server-only. Leave the key unset for local development to prevent real delivery. The quote mailbox works independently.

Deploy the service and storefront together. The browser signs in directly with Supabase and keeps the session in the current tab. The service asks Supabase to verify the user and checks the configured ID before every inbox read or change. A partial configuration locks the inbox. No sign-up, invitation or automated password reset is offered. The owner can **Change password** after signing in. For a lost password, manage that account from Supabase Auth.

For local development without Supabase, leave all three sign-in settings unset. Node accepts an independent `SHOP_ADMIN_KEY` of at least 24 characters. Save `SHOP_ADMIN_KEY=` followed by the output of `openssl rand -hex 32` in the ignored `.env.local` file. The local worker test uses `SASQUATCH_ADMIN_KEY` on loopback only. A configured Supabase login always disables key access.

Production uses a dedicated D1 database. Local Node stores data in `.shop-data/shop.sqlite`. Treat preview and cart links as secrets. A preview link can view a design. A cart link allows editing until the quote is requested. The browser remembers the most recent cart key locally. The cart API omits customer contact details. Unsubmitted drafts expire after 24 hours and unsent carts after 30 days of inactivity. The hosted worker deletes expired records on the next preview. Node cleans up at startup and hourly. Submitted quotes and contact messages, including sender details, remain until the shop removes them.

## Publish

The Vercel project `sasquatch-laser-shoppe` publishes the Vite build to [sasquatchlaser.com](https://sasquatchlaser.com/) on pushes to `main`. Squarespace hosts DNS. The root A record points to Vercel and the `www` CNAME points to the project's Vercel target. Vercel redirects `www` to the root domain. Keep the root domain primary for the studio, cart, and inbox.

[vercel.json](vercel.json) sets `VITE_MCP_URL=/mcp` for the connection dialog and rewrites that path directly to the existing service. The browser uses the public `VITE_SHOP_SERVICE` address for the contact, cart and inbox APIs. Keep `VITE_STUDIO_URL` unset. The [Pages workflow](.github/workflows/pages.yml) also builds a static copy that advertises the same public MCP URL. Keep DNS pointed at Vercel so agents can POST to that URL.

The [design service](https://sasquatch-laser-shoppe.sam858.chatgpt.site) runs separately on Sites. Its source repository owns the worker entry point, hosting manifest, D1 migrations and deployment history. For backend releases, update the existing Sites project `appgprj_6b2e9ff5aedc8191ae72b38b523979d3` with the matching `server/{edge,d1,api,design,mcp}.js` and `src/design.js` from this repository. Keep the upstream endpoint at `/design/mcp` and the D1 binding `DB` so existing agents and carts keep working. This repository keeps reference copies of the [initial schema](server/d1-schema.sql) and the [customer messages migration](server/d1-messages.sql). Apply future schema changes as new Sites migrations.

After a deployment run `node scripts/check-service.js https://sasquatch-laser-shoppe.sam858.chatgpt.site/design https://sasquatchlaser.com/mcp`. The check connects through the public route, reads the preview and cart through the API, verifies the approval gate, then removes the test item. It checks that anonymous inbox reads and invalid contact submissions are rejected. It sends no live quote or message.

### Alternative Node hosting

To run the full site, deploy this repository on a Node host with a persistent disk. Use one instance, run `npm ci && npm run build` and launch `npm start`. Serve from the domain root behind HTTPS, preserve the public Host header and forward `/mcp`, `/api/*` and the site to the same process. Configure these runtime variables on the host.

| Variable | Value |
| --- | --- |
| `PUBLIC_ORIGIN` | Exact public origin, e.g. `https://studio.example.com`. Defaults to local loopback origins only. |
| `HOST`, `PORT` | Defaults are `127.0.0.1` and `3000`. Set `HOST=0.0.0.0` when required by the hosting platform. |
| `SHOP_DB` | Persistent SQLite file outside web roots, e.g. `/data/shop.sqlite`. Back up using SQLite-aware tooling. |
| `SHOP_AUTH_REF`, `SHOP_AUTH_PUBLISHABLE_KEY`, `SHOP_OWNER_ID` | Supabase settings described above. |
| `SHOP_FEEDBACK_EMAIL`, `SHOP_RESEND_API_KEY` | Website request delivery settings described above. |

To keep the existing Pages storefront, host the complete Node service on a second origin and set the GitHub Actions repository variable `VITE_STUDIO_URL` to the full hosted studio URL, e.g. `https://studio.example.com/studio.html`. Rebuild Pages. The portfolio links will open that studio, which handles its own API, MCP and private links. Verify a test request reaches the inbox before announcing the service.

The contact details and original product photos come from the January 2025 guide. Prices were left out. The large images are illustrations, including the event scene and gallery previews. The project dialogs and memorial section identify the original photos.

## Print more QR codes

1. In [Login](https://sasquatchlaser.com/requests.html), sign in and choose **Print more QR codes**. Pick Home, Design Studio, a specific piece or a shop section. Scan the preview to check the destination. These codes always use the public shop domain.
2. Match the Avery number on the box to the US Letter layout. For a partial sheet, choose the first unused sticker and the quantity. Positions run across each row from the top left. **Full sheet** fills every position again.
3. Choose **Print sheet** or **Download PDF**. Print at actual size (100%) without margins, scaling, headers or footers. Hold a plain-paper test against the sheet to check alignment. The outlines in the preview stay off the printed sheet.
4. Use **Download QR only** for a standalone PNG or **Sticker PNG** for one finished label. Use the PDF for exact physical sizing.

| Avery template | Label size in inches | Stickers per sheet |
| --- | --- | --- |
| [18262](https://www.avery.com/templates/18262) / 5162 / 8162 | 4 × 1⅓ | 14 |
| [5160](https://www.avery.com/templates/5160) / 8160 | 2⅝ × 1 | 30 |
| [5163](https://www.avery.com/templates/5163) / 8163 | 4 × 2 | 10 |
| [5164](https://www.avery.com/templates/5164) / 8164 | 4 × 3⅓ | 6 |
| [22806](https://www.avery.com/templates/22806) / 22816 | 2 square | 12 |
| [22807](https://www.avery.com/templates/22807) / 22817 | 2 round | 12 |

The label maker uses a fixed list of public destinations in `src/labels.js`. Keep private previews, carts, account links and customer details out of the list. The browser creates the codes and PDFs locally.

## Packaging

The landing link for families is the published site address followed by `#memorials`. Keep this anchor stable for printed stickers.

1. Visit `sticker.html` beside the published home page. The tool is separate from the visitor navigation.
2. Choose the memorial page and verify the final HTTPS address. A local preview defaults to an email QR code. A [ready-to-use email sticker](docs/email-sticker.png) is included.
3. Scan the code with a phone to verify the destination. The site checks the address format but cannot confirm a site is live.
4. Download a 900 × 450 PNG or print ten 3 × 1½ inch labels at actual size on US Letter full-sheet sticker paper. Turn off browser headers and footers. The dotted lines are cutting guides.

## Update

- Edit the home page and direct contact links in `index.html`. Keep the navigation consistent across `index.html`, `studio.html` and `requests.html`. Changing Tyler’s email or phone also requires updating `src/sticker.js`, the sticker page, the tests and any exported stickers.
- Edit the project descriptions and categories in `src/projects.js`. The gallery uses `public/images/<id>.webp` for each preview. For projects with an original photo, the dialog uses `public/images/originals/<id>.png` and its description from the `original` field. Additional memorial photo buttons in `index.html` use matching project IDs.
- Update the illustration captions and alt text when replacing generated previews with Tyler’s own photography. The page colors and breakpoints live in `src/style.css`. The two local fonts include their licenses in `public/fonts/`.
