# News SDSO — Telugu news portal (Cloudflare Worker)

**Target:** https://news.sdso.in (configurable). React 19 + TypeScript server rendering, Tailwind CSS 4, Cloudflare Workers + D1, optional R2 and scheduled RSS ingestion. All public pages have real HTML, not a client-only SPA. The project is intentionally empty on first deployment: it does not contain fabricated headlines, authors, photos or dates.

## 1. Architecture

```
Reader → Cloudflare Worker → server-rendered React → D1 published articles
                             ↘ static assets / licensed R2 images
Cron */5 minutes → approved XML feeds → validate → deduplicate → editorial inbox
                                                      ↘ licensed external-link mode
Editor → authenticated dashboard → draft → administrator approval → HTML + sitemaps
```

- `src/worker.tsx` routes, HTTP status, public REST endpoint, XML sitemaps, robots, SSR and scheduled handler.
- `src/views.tsx` public newspaper layout, categories, districts, article page, search, statutory/editorial pages.
- `src/admin.tsx` admin and editor views, article workflows, sources, feed inbox, authors, media, redirects, ad slots, social links, analytics.
- `src/core.ts` XML parsing, URL normalization, classification, freshness, DB helpers.
- `src/ingest.ts` fetch timeouts, bounded XML, conditional HTTP requests, duplicate checks, failure/backoff logging, scheduled lease.
- `src/auth.ts` PBKDF2 password hashing, expiring hashed sessions, role checks, request rate limits, audit logs.
- `migrations/0001_initial.sql` D1 database tables, indexes, initial categories and source candidates.
- `public/` local licensed Noto fonts, CSS, client clock and link-copy helper; no remote image hotlinks.
- `tests/` unit + local database integration tests without production data.

## 2. Deploy from Windows (recommended for Mallikarjun / SDSO)

**This is not a static HTML ZIP.** Cloudflare Pages drag-and-drop uploads cannot run scheduled Workers, D1 migrations or protected admin actions. Use Workers with a GitHub repository or Wrangler CLI. Do not delete the old news.sdso.in service until the new Worker works.

1. Extract ZIP. Open the extracted folder containing package.json and wrangler.jsonc in VS Code. Install Node.js 22+ (Node 24 tested). In Terminal / PowerShell:
   ```powershell
   npm ci
   npm run build
   npm test
   npm run test:integration
   npx wrangler login
   ```
2. Create D1 database:
   ```powershell
   npx wrangler d1 create news-sdso-db
   ```
   Copy the returned database_id into wrangler.jsonc in place of the all-zero placeholder. Keep binding DB.
3. For image uploads: in Cloudflare Dashboard go to R2 Object Storage and enable R2 if desired (billing terms may apply). Then:
   ```powershell
   npx wrangler r2 bucket create news-sdso-media
   ```
   Uncomment the `r2_buckets` line in wrangler.jsonc. Make sure the binding is MEDIA. Do not make the R2 bucket public; the Worker serves licensed media.
4. Configure SITE_URL with your intended HTTPS canonical hostname. Set CONTACT_EMAIL to your real monitored business email. Leave ADSENSE_PUBLISHER_ID blank until provided by Google. Keep NEWSLETTER_ENABLED false until email delivery, consent and unsubscribe procedures are ready.
5. Apply migrations to the remote database:
   ```powershell
   npm run db:remote
   ```
6. Create the first administrator. On your private computer run:
   ```powershell
   npm run hash-password
   ```
   Enter your real email and a unique strong password (16+ characters; utility input is visible, so do this privately). Copy **only the generated SQL INSERT** into Cloudflare D1 > news-sdso-db > Console and run it. The database stores a salted hash, not a plaintext password. Do not share the SQL or screenshot of the generated hash. Create editor users similarly, replacing role_id 1 with 2; never give admin access to unknown users. Rotate passwords via fresh hash and revoke sessions in D1 if needed.
7. Deploy:
   ```powershell
   npm run deploy
   ```
   The Worker deploy command includes Cron configuration in wrangler.jsonc, not a separate Pages static deployment.
8. Confirm the returned workers.dev URL. Log in at /admin/login. Verify the Worker app, admin dashboard, header navigation, source list and D1 contents. For development before custom-domain setup, use the actual workers.dev URL as SITE_URL so the canonical tags match; change to the real HTTPS domain before indexing.
9. Worker dashboard → Settings → Domains & Routes → Add → Custom Domain → news.sdso.in. Your sdso.in zone must be active in Cloudflare. If old news.sdso.in already has a CNAME, first record the old configuration and remove/replace only that conflicting subdomain during the cutover, not the main sdso.in DNS. Cloudflare provisions the certificate. Confirm <https://news.sdso.in/> works.
10. Verify Cron under Worker Settings → Triggers, should show `*/5 * * * *`. Dashboard source status will change only after actual successful retrieval. Use Admin > Feeds > Run feeds now for troubleshooting. Cron execution is scheduled, not a guaranteed publisher delivery SLA.
11. Go to admin/authors and add your **real** author name/profile. Add authorized sources, write original Telugu article drafts, review, and publish. Never insert fake demo items into production.
12. Add Google Search Console property. Submit /sitemap.xml and /news-sitemap.xml, inspect a real published article. Do not apply for AdSense until original useful reporting, navigation, contact/legal pages and rights/consent are reviewed.

### GitHub / Workers Builds alternative

Create a GitHub repository, upload the extracted project contents (package.json at root, not the ZIP itself). Do not upload node_modules, .wrangler, .dev.vars, or passwords. In Workers & Pages choose Workers → Connect repository (Workers Builds), select the repo, use build command `npm run build` and deploy command `npx wrangler deploy`. D1 and optional R2 need creation and migrations **before** the first deployment; edit wrangler.jsonc to use the actual IDs. Use CLI or dashboard for account-specific steps. Do not overwrite a production Worker before testing a staging Worker/database.

Local development:
```bash
npm ci
npm run db:local
npm run dev
# browse http://localhost:8787
# test trigger:
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=*/5%20*%20*%20*%20*"
```
Use a separate local/staging admin; the test integration script uses an in-memory SQLite DB and DEMO fixture exclusively.

## 3. News source policy and freshness

The default **PIB press releases** source is enabled for the private editorial inbox only. Its exact published XML endpoint is:
https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1
PIB RSS directory: https://www.pib.gov.in/ViewRss.aspx?lang=1&reg=1
PIB copyright policy: https://www.pib.gov.in/ContentPage.aspx?lang=1&menuid=597&reg=20
PIB permits accurate reproduction of its own material with attribution but excludes third-party items. Verify individual releases and image rights; press releases may be in English and need genuine Telugu editorial work. Endpoint was documented by PIB; live fetch success from your deployed Worker must be checked (network and publisher access vary).

Candidates:
- ABP Desam RSS directory: https://telugu.abplive.com/rss
- ABP AP XML feed: https://telugu.abplive.com/andhra-pradesh/feed
- ABP Visakhapatnam XML: https://telugu.abplive.com/andhra-pradesh/visakhapatnam/feed
- ABP terms: https://telugu.abplive.com/disclaimer — restricted republication without specific authorization.
- Samayam Telugu directory: https://telugu.samayam.com/rss ; Times Internet RSS terms prohibit commercial RSS usage without permission: https://economictimes.indiatimes.com/rss.cms
- Oneindia Telugu directory: https://telugu.oneindia.com/rss ; commercial syndication permission not verified here.
- These candidates remain disabled until you have publisher-specific rights. The Oneindia and Samayam candidate URLs are not verified XML endpoints; replace with a direct XML URL after confirming permission.

Admin > Sources: enter publisher, exact direct XML endpoint, fallback category, license/permission evidence and terms URL, confirm permission, enable. Review mode is private and safe default. Links mode automatically displays explicitly licensed external headline links with publisher and real date (not SDSO articles; political, health, business categories excluded). Even link mode needs careful rights and safety review; source mode is not a guarantee of licensing or truth. Disable problematic feeds immediately. Never allow arbitrary user-submitted feed URLs; only administrator-controlled public HTTPS endpoints, with no redirects. If a publisher redirects to its canonical feed, separately verify the target and update the configured URL.

Cron starts every five minutes. Processes at most five due sources per run in least-recently-attempted order. On larger source lists, some sources therefore have a longer interval. Conditional ETag / Last-Modified, max 35 entries per source, 1.5MB XML cap, 12-second fetch timeout, exponential retry with cap and recent-title similarity checks. A story lacking a valid original published date is kept in private inbox and not treated as fresh. A source's fetch time is distinct from its original publication time; Cron can only fetch what publishers make available. Stale source, dead XML, block or rate limit will show real logged errors; no fake content. Latest page only shows original SDSO articles published in the last 24 hours. Breaking expires after one hour when marked and is never shown for articles over 24 hours old. Older stories remain in normal categories with honest dates. The original source date is shown with references, while News SDSO's original publication and last modification dates are separate.

## 4. Editorial workflow and AI

Admin > Feeds shows source, original date, retrieved links, summary and classification confidence. Create editorial draft creates an explicitly labeled headline shell, empty body/summary and source reference. The publisher's copy must not be re-used in full. Replace draft headline, write original story, add real author and sources, add license-confirmed image if available, submit review. Only administrator can approve and publish, with factual/rights verification checkbox; editor can draft/submit. An original News SDSO article gets its own permanent slug, published time, updated time, schema, RSS and sitemap. Older original-source time is retained with the source reference.

AI is opt-in **manual-assisted workflow** in this release: flag AI-assisted and the admin must verify and approve. No live AI provider/key or automatic article generator is wired, to avoid cost and unverified claims. See CORRECTION-PROMPTS.md for an optional API implementation specification; add it only when an account, provider, key, terms and budget are chosen. Never send credentials or confidential content to AI. Never automatically publish inferred claims.

## 5. SEO / monetization

Public article pages are server-rendered with title, description, Open Graph, canonical, Twitter metadata, NewsArticle JSON-LD, source dates and author. Breadcrumb schema, sitemap, news sitemap (48 hours, max 1000 news URLs), RSS, robots, 404/500, category/district paths, noindex empty category and search/admin routes. Sitemap includes canonical published pages (max 49,000 articles; implement sitemap-index pagination before exceeding this release's limit). Article images are optional; no image is invented. Author and image quality are important for news discoverability. Telugu search supports keyword, category and IST date filters with SQL LIKE; upgrade to indexed full text / trigram search as archives grow.

Ads: all slots disabled initially. Admin > Settings stores ad units and controls placeholders in home top, in-feed, sidebar, article intro, mid and bottom. A placeholder is not an actual AdSense ad. Actual AdSense script and consent integration are deliberately not included. Only configure legitimate publisher ID (pub- plus 16 digits) in wrangler vars after receiving it from Google. Policy pages are editorial starter wording, not verified legal advice or a substitute for reviewing current business registration, privacy/consent and applicable laws. Google indexing, traffic and AdSense approval are never guaranteed.

Google sources:
- https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap
- https://support.google.com/publisherpolicies/answer/11190248
- https://developers.google.com/search/docs/appearance/structured-data/article

## 6. Operations, limitations and security

- Cloudflare Workers Free limits are shared by account (100,000 daily requests, five Cron triggers/account, CPU and subrequest limits); current docs: https://developers.cloudflare.com/workers/platform/limits/ . D1 quotas: https://developers.cloudflare.com/d1/platform/pricing/ . R2 billing: https://developers.cloudflare.com/r2/pricing/ . React SSR, XML parsing or PBKDF2 can exceed the tight Free CPU budget; check real metrics and use Workers Paid only if needed/approved. Do not assume unlimited hosting/feeds.
- Wrangler Cron docs: https://developers.cloudflare.com/workers/configuration/cron-triggers/ ; custom domain: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- Per-request cache-control provided (60s browsers/CDN); configure Cloudflare cache rule for public GET pages only if needed, and never cache admin, forms or private responses. Do not use "cache everything" across the whole domain. News sitemap/feeds update with publishing.
- Secure PBKDF2 hashes, HttpOnly secure cookies on HTTPS, SameSite Strict, origin validation on POST, DB-backed rate limiting and admin role checks. Use Cloudflare Access on a separate admin hostname/path or WAF rules for a stronger production posture; ensure public pages remain available. Turnstile keys are placeholders for future integration; not active in this release.
- DB export backup: `npx wrangler d1 export DB --remote --output=backup.sql`. Encrypt/store privately. Test restoration in separate staging database. Never commit database backups or session/password hashes. Back up R2 media separately. Keep security patches current (npm audit, review package lock).
- Contact form stores messages in D1/admin Analytics; does not send email. Newsletter signup (disabled) stores opt-in email only; no delivery provider, consent retention policy or unsubscribe token flow until configured. No comments, video embed player, or dedicated gallery slideshow yet: photo/video routes support articles categorized accordingly; media uploads support images only.
- Analytics counts article requests (not unique users). No fabricated views, no ad tracking. Placeholder ads only; no AdSense code. Manage categories (add), authors (add), sources (edit enable/disable), publishing (unpublish/reject) implemented; permanent deletion, author editing, user-management UI, full settings UI, multiple-source editing and full-text indexing are future improvements. Do not expose D1 Console to editors.
- Security review before public launch: validate deployment, review dependencies, verify permissions and WAF/Turnstile where appropriate; test login brute-force policy. R2 optional, configure before upload. No full end-to-end security audit, production testing, Core Web Vitals measurement or AdSense audit has been done.
- No live feed access or on-account deployment was performed here because credentials/actual Cloudflare resources were not provided. Live fetching, mobile visual inspection and performance must still be validated. Build, local migration, Node/D1-compatible integration tests, and Wrangler bundling dry-run are verified. Wrangler dev server blocked by execution environment's network-interface restriction; local SQLite test adapters exercise actual Worker fetch routing, not deployed workerd.

## 7. Pre-launch checklist

[ ] Real Cloudflare D1 database ID, local/staging migrations, optional R2
[ ] Real email and author, secure administrator; check editor role
[ ] Actual feed check timestamps and XML ingestion on deployed Worker
[ ] Source license and rights (including photos) verified per provider
[ ] Publish a real original Telugu article and inspect HTML metadata
[ ] Search/district routes, real linked story, sitemap/news sitemap/robots, 404, mobile
[ ] Custom domain and HTTPS; replace old redirects only after validation
[ ] Contact details and editorial/privacy/legal policies reviewed
[ ] Search Console; AdSense actual application only after substantial original reporting


## Automatic Telugu headline translation (Workers AI)

The Worker binds Workers AI using `"ai": {"binding": "AI"}` in `wrangler.jsonc`. After GitHub deploys the updated Worker, scheduled RSS runs translate up to 3 eligible English headlines per run and at most 60 attempted calls per UTC day using the dedicated Cloudflare-hosted AI4Bharat IndicTrans2 model (target_language: tel_Telu). Existing D1 site_settings stores cached original-linked translations, so no new database migration or API key is necessary. The original URL, headline, publication time, and article status remain unchanged. Only short first-party official PIB English and NASA headline links are eligible; other publishers, no-derivatives/review-only content, and sensitive headlines remain unmodified. Only native Telugu or validated Telugu translations appear in public source headline cards, categories and ribbons; untranslated originals stay in the editorial inbox; machine translations are labeled; clicking an AI-translated source headline opens Google Translate’s Telugu reading view in a separate tab. The direct original English link remains visible as a fallback; native Telugu and SDSO editorial article links remain unchanged. No full publisher text is stored or republished. External website translation can be unavailable for some publishers or regions. The system does not automatically publish full articles. If the AI call fails, untranslated links stay private in the editorial inbox and the service retries after a cooldown. An administrator can trigger a bounded manual run from the Dashboard; previously rejected Gemma translations can retry immediately under the new model. Admin Dashboard shows the AI binding, cached translation count and last run status. The project cap is not an account-wide billing guarantee: see https://developers.cloudflare.com/workers-ai/platform/pricing/ for the free allocation, monitor usage in Cloudflare, and do not upgrade to Paid unless desired.
