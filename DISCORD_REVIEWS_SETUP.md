# Private Discord review notifications

GitHub Pages serves the shop files but cannot safely keep a Discord webhook secret. The review form therefore posts to the Cloudflare Worker in `worker/index.js`; only that Worker sends the embed to Discord. The webhook URL is held in the Worker secret `DISCORD_WEBHOOK` (with `DISCORD_WEBHOOK_URL` accepted as a backward-compatible fallback) and is not part of the website source.

## 1. Replace the exposed webhook

The webhook URL pasted into chat should be treated as compromised. In Discord, open the channel's **Edit Channel → Integrations → Webhooks**, delete/regenerate that webhook, and use the newly generated URL only when setting the Cloudflare secret below. Do not paste it into a source file, GitHub Pages settings, or a public issue.

## 2. Create the Cloudflare D1 database

Install/use Wrangler from a terminal, then:

```sh
npx wrangler d1 create xk-shop-reviews
```

Copy the returned database ID into `wrangler.toml`, replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`. Apply the schema:

```sh
npx wrangler d1 execute xk-shop-reviews --remote --file=worker/schema.sql
```

The table stores only request IDs and delivery state, not review content. Old IDs are cleaned up after 30 days. It prevents a repeated request ID from posting a second Discord message.

## 3. Set Worker configuration and deploy

In the Cloudflare dashboard, open **Workers & Pages → xk-online-shop → Settings → Variables and Secrets**. Add:

- Secret `DISCORD_WEBHOOK`: the newly regenerated Discord webhook URL. The Worker also accepts the legacy secret name `DISCORD_WEBHOOK_URL` as a fallback.
- Variable `ALLOWED_ORIGIN`: the exact origin of your GitHub Pages site, such as `https://kledis-memphis.github.io`. Do not include a project path or trailing slash. Multiple origins can be comma-separated if needed. The repository's `wrangler.toml` sets the GitHub Pages origin for this project.

Deploy from the project directory:

```sh
npx wrangler deploy
```

To reduce spam against the public Worker endpoint, add a Cloudflare rate-limiting rule for `/api/reviews` (for example, 5 requests per minute per IP) in the zone/security rules used by the Worker hostname. Keep the limit generous enough for shared networks and adjust after observing normal traffic.

Cloudflare prints a Worker URL such as `https://xk-online-shop.<account>.workers.dev`.

## 4. Point the GitHub Pages form at the Worker

The review form and shared JavaScript target `https://xk-online-shop.kledistanaj353.workers.dev/api/reviews`. Keep the form action and `WORKER_URL` in `script.js` in sync if the Worker hostname changes. Commit and push the website changes so GitHub Pages publishes them.

## 5. Test the integration

1. Open the deployed site from its normal GitHub Pages/custom-domain origin. Submit a review with test details. The page should show success only after the Worker reports Discord accepted the message, and the private channel should show an embed titled **New XK Online Shop Review** with the fields and timestamp.
2. Double-click Submit Review while a request is in progress. The button disables during submission. To exercise server-side idempotency, resend the same JSON request with the same `requestId`; the Worker returns `duplicate: true` and does not post a second message.
3. Try an invalid rating or blank required field. The browser and Worker both reject invalid data; no Discord message should be created.
4. Temporarily set an invalid webhook secret in a test Worker to confirm the page shows an error and not success, then restore the valid secret. Avoid testing against the production webhook if you do not want test messages in the real channel.
5. Check Worker logs in the Cloudflare dashboard if any request fails. The Worker does not return the webhook URL or Discord response body to the browser.

For a direct API test, use a fresh UUID and the deployed Worker URL. Set `Origin` to the exact configured site origin:

```sh
curl -i 'https://YOUR-WORKER.workers.dev/api/reviews' \
  -H 'Origin: https://your-name.github.io' \
  -H 'Content-Type: application/json' \
  --data '{"name":"Test Customer","email":"test@example.com","rating":"5","title":"Test review","comment":"Checking the private review notification.","requestId":"550e8400-e29b-41d4-a716-446655440000"}'
```

An accepted delivery returns HTTP 200 with `{"ok":true,"duplicate":false}`. Repeating the identical request ID returns `duplicate:true` and does not send another Discord message. Invalid fields return HTTP 400; a Discord delivery failure returns an error response so the website displays failure.
