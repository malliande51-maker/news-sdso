# News SDSO — correction prompts / Phase 2 prompts

Run these against the existing project, not a new separate UI mockup. Use Git commits and preserve the D1 data and article URLs. Do not invent results. Complete and test one prompt at a time.

## 1. Production source reliability
Audit actual enabled direct XML endpoints from deployed Worker logs. For each source document legal permission covering commercial editorial use or licensed external headline links, approved URL, attribution, cache/retention and image rules. Disable unverified sources. Preserve source publication and retrieval time independently. If stale, display actual last-success time. Use ETag/Last-Modified, bounded responses, per-source intervals, retry/backoff; support all configured feeds within intended budget. Distinguish fully reviewed original Telugu article pages from linked headlines. Do not auto-publish high-risk content. Add feed fixture regression tests and test the real deployed endpoint. Never replace failing sources with demo data.

## 2. Optional AI draft assistance
Add an optional server-side provider integration only after owner chooses provider, model, budget, and API terms. Use an encrypted Cloudflare secret; no key in client or Git. Require editor-supplied verified fact notes and links, not whole copyrighted articles. Produce a structured Telugu draft, distinguish verified and unverified facts, preserve source publication dates/attributions, refuse if facts insufficient. Save as pending review, no automatic publication. Track input/output cost, rate limit calls, log only non-sensitive metadata, allow edit/reject and human approval. Test missing key fallback. Keep manual workflow working.

## 3. Public news quality, SEO and indexing
Audit SSR HTML on deployed URL using a crawler. Keep permanent article slugs, true HTTP status codes, unique metadata, accurate NewsArticle dates and authors, breadcrumbs, real images and captions. Expand /sitemap.xml into a sitemap index when the canonical URL count grows; split news sitemap into groups of <=1000 recent entries. Verify no drafts, unapproved link pages, expired news, admin pages or thin searches indexed. Add content and category index criteria. Improve search with an appropriate indexed tokenizer for Telugu/English and query suggestions; measure D1 row scans. Add proper prev/next pagination. No fabricated stories or guarantees.

## 4. AdSense / privacy
Only after genuine original reporting and approval, add Google-provided AdSense tags and approved ad-unit IDs to existing ad slots. Implement consent management for applicable jurisdictions and integrate required policy disclosures. Keep ads off copied/low-value/unreviewed pages, avoid layout shift and false clicks. Add current business contact and privacy/terms reviewed by owner, newsletter opt-in/unsubscribe and email delivery if desired. Test ads.txt matches actual AdSense publisher ID; never invent IDs or claim approval.

## 5. Security and operation
Run dependency security review, real Workerd/runtime testing, R2 validation, mobile/Lighthouse and Cloudflare CPU profiling. Protect /admin using WAF or Cloudflare Access, add Turnstile to contact/login as appropriate, verify CSRF/session rotation and permissions for both roles, prevent SSRF with an explicit approved publisher-host allowlist. Add transaction-safe article/review updates, user roles management, author edits, per-feed scheduling, backup/restore drills and audit retention. Keep permissions, source and payment/API secrets in Cloudflare secrets. Ensure test fixtures never get published.

## 6. Media
Extend photo/video category templates with galleries and authorized video embedding only from cleared sources with captions, accessibility and upload validation. No scraping copyrighted images/videos; no stock photo falsely identified as a news event. Add WebP/AVIF transformation and responsive srcset via a configured image service with clear costs.
