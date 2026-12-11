# SPECIFICATION DOCUMENT — Miss Club Model SA Website

**Document Version:** 1.0.0
**Build:** v1.0.0 #90
**Last Updated:** 2026-12-01T09:00:00+02:00 (SAST), Admin candidate edit covers every submitted field; declined/deleted candidates removed from public API (build number and time are stamped by `node scripts/build-info.js` at deploy)
**Commit:** branch fix/events-nav-admin-columns (hash in build-info.json at build time)
**Branch:** master
**Repository:** https://github.com/elihsa/miss-club-model-sa
**Live URL:** https://missclubmodel.vercel.app/

---

## Change log (latest first)

- **2026-12-08 15:10 SAST, free OCR and current-location pre-fill on public forms (Eli voice 15:01 and 15:03, all apps).** New `assets/assist.js` (loaded on `index.html`, tag MC-ASSIST). (1) Apply form and Venue Partner form get a "Use my current location" button: browser location permission, then a free OpenStreetMap Nominatim lookup fills address, city and province (venue: address and "City, Province"). Always editable, nothing stored by the helper, refusal shows a plain message. POPIA note: only coordinates go to OpenStreetMap, only after the visitor taps and allows. (2) Venue floor plan: when an image is attached a "Read text from a document photo" button reads it on the device (Tesseract.js vendored in `vendor/tesseract`, no upload, no paid service), shows the text and offers "Fill empty fields" for capacity, manager phone, manager email and website; never overwrites a filled field; check-before-submitting warning shown. PDFs are not read. Not applicable: applicant headshot, full-body and video uploads are photos and video, not documents; the Apply form collects no ID or proof-of-age document, so no OCR there (revisit if one is added). Decisions log: free options only, on-device OCR, location button is opt-in.
- **2026-12-06 17:45 SAST, standing table rule: every data table sorts, hides columns and reorders (Eli, all apps).** Rule: every data table is sortable by header click, its columns can be shown or hidden, and reordered by drag. Skipped by rule: privacy-policy tables, email tables, key-value tables. Miss Club mapping: Applicants = Candidate Applications; Attendees = Event Registrations, Event Interest List, Ticket Orders and Waitlist; Check-in = Door Check (a code-entry form, no table) and Door List. All admin data tabs render through the one admin table, which already had this natively (header-click sort, Columns picker with up/down arrows and drag, saved per table in localStorage), so the shared helper is NOT layered on top of it (it would fight the re-render). The Door List table, which was a plain static table, now uses the shared helper `assets/coltools-core.js` (`enhanceTables(wrap, 'missclub-admin')`, state saved in localStorage per column set), with styles at the end of `assets/admin-polish.css`. The printable door-list window is a print sheet, not a screen table, and is left as is. New tables in any page must follow this rule.

- **2026-12-06 14:10 SAST, Site Builder second factor, undo and open-live-site (Eli voice note, items 3-5).** (3) Admin login alone no longer opens the Site Builder. On opening `/design-system` the page is covered by a PIN screen: "Email me a PIN" sends a 6-digit one-time PIN to the signed-in admin's own address through the existing Resend setup (free). The PIN is stored only as an HMAC, expires in 10 minutes, allows 5 wrong tries, is single use, and PIN requests are rate-limited (30 s apart, 3 per 15 minutes). A correct PIN returns a builder token (HMAC-signed, bound to that admin's user id, 60 minutes) kept in `sessionStorage`, so it dies with the tab. The server enforces it: publishing design tokens, reading history, undo and restore all return 403 `builder_pin_required` without a valid token, on top of the normal admin session check. Code: `lib/builderGuard.js`, routed through `/api/settings` actions (`builderOtpRequest`, `builderOtpVerify`, `builderCheck`, `builderHistory`, `builderUndo`, `builderRestore`); no new serverless function and no new table (state lives in `site_settings` rows `builder_otp_<userId>` and `design_tokens_history`). Limits: the builder HTML itself is a static public file, so the gate is a screen in front of it; what is truly protected is every write and read of builder data. No free phone/SMS route exists, so email is the only channel. Resend's free sender only delivers to elihsa@gmail.com until a domain is verified, so other admins cannot receive a PIN until then (known launch blocker). (4) Undo: every publish is stored in `design_tokens_history` (newest last, capped at 30; the design live before the first tracked publish is seeded so even the first publish can be undone). "Undo last publish" drops the newest published state and makes the one before it live; a "Published versions" list below the button shows who published what and when, with Restore on older versions (restoring adds a new history entry, so history only grows). (5) After a successful publish (and after undo-restore) the live site opens straight away in a new tab; the tab is opened inside the click so pop-up blockers allow it and is closed again if the publish fails. Unit test `tests/unit/builder-guard.spec.js` covers the token.

- **2026-12-06 13:50 SAST, nested-modals return everywhere + readable names instead of ids (Eli voice note, two items).** (1) Modal flow audited site-wide. The only nested modal pair is admin detail modal -> Edit modal: saving already returned to the same record, and now cancelling (Cancel button or backdrop click) returns to the same record too instead of dropping back to the table. Status actions inside a modal already stayed on the record (13:00 entry). All other admin modals (Create Event, Add Sponsor, Add Admin User, Compose Email, Columns, Forgot Password) and all public modals (Tell Me More on home and events pages, the ticket purchase modal) are top-level only - nothing opens them from inside another modal, so no other return path was needed; the ticket modal's own steps keep their Back links. (2) Ids are back-end values; people see names. Admin tables and detail modals now resolve event_id to the event name and favorite_candidate to the candidate's name (new candidateCache beside the existing eventCache; an unresolved uuid shows as blank, never as a raw hash). The standard detail view (Venue Partners, Event Registrations, Promo Codes, Waitlist, Admin Users) no longer prints the record's internal id and prettifies its labels. Every data table's column picker gains an optional "ID" column, hidden by default, for debugging; it is excluded from edit forms. Admin Users keeps its existing optional User ID column.

- **2026-12-06 13:35 SAST, /api/candidates public field set confirmed against the live pages (Eli via Instinct: "tighten, but keep what the public pages need").** Reviewed every public consumer of the endpoint: the home gallery/Spotlight and Tell Me More dropdowns use id, full_name, city, province, platform, essay, headshot_url, event_id, event_name, status; the public profile page (/candidate?id=...) additionally renders occupation, education, height, talent, the Instagram handle and the full-length photo. Every field the API returns is displayed on a public page, so nothing could be removed without blanking profile-page sections. The true applicant PII (dob, email, phone, address, emergency contacts, intro video, terms/media_release consents, file metadata) is not selected and stays server-side; only approved candidates are returned. This supersedes the narrower display-field list in the 2026-12-01 09:25 entry: the profile page (built later) is the deliberate public display of the pageant-profile fields. The API contract test's private-field list updated to match; the endpoint code is unchanged.

- **2026-12-06 13:20 SAST, events View modal fix, individually twinkling stars, submitter auto-replies (Eli notes 7.1-7.3).** (1) The View modal on the Events tab's Event Registrations rows (and Venue Partners rows) did nothing: the standard detail branch referenced `schema` without defining it, so `viewRecord` died with a ReferenceError before the modal opened. Fixed (`const schema = tableSchemas[currentTable]`); applications, events, sponsors, ticket orders and the interest list were unaffected. (2) The star field no longer breathes as a whole: the two tiled `body::before/::after` layers are now a static base sky, and new `assets/stars.js` (loaded with defer on every polished page, admin included) spawns ~60 individual stars (~26 on phones), each flickering on its own duration, delay and minimum brightness (`.mc-star` in `assets/polish.css` and `assets/admin-polish.css`). `prefers-reduced-motion` users get the static sky only. (3) Every public form now sends a confirmation/auto-reply to the email the person supplied: candidate application (`api/submit.js`), venue partner (`api/organizers.js`), event registration (`api/interested_parties.js`), event interest list (`api/event-interest.js`), contact form (`lib/contactHandler.js`, previously sent nothing to the sender) and newsletter subscribe (`api/subscribe.js`). Shared helper `lib/autoReply.js`: subject and body are CMS-editable via sheet keys `emailConfirmApplySubject/Body`, `emailConfirmVenueSubject/Body`, `emailConfirmRegisterSubject/Body`, `emailConfirmInterestSubject/Body`, `emailConfirmContactSubject/Body`, `emailConfirmSubscribeSubject/Body` with `{name}`, `{event}`, `{venue}`, `{date}`, `{location}`, `{candidate}` placeholders (per form); fallbacks ship in code. Reply-To is the site's contact email (CMS `contactEmail`, fallback elihsa@gmail.com) so replies reach the team; From stays the verified Resend sender. Admin notifications unchanged. CMS sheet values are read server-side by `lib/cmsContent.js` (same published CSV as /api/cms, 5-minute cache). Unit tests updated (contact now expects the extra auto-reply; 45 pass). Note: Resend's free sender only delivers to the account owner's address until a sending domain is verified - a known launch blocker, unchanged.

- **2026-12-06 13:00 SAST, admin column fixes, site-matched admin buttons, modal actions return to the record (Eli notes 5 and 6).** Columns modal: it always re-rendered in schema order, so after a drag the list snapped back and the reorder looked broken even where the table itself had moved; the modal now lists visible columns in their saved order with hidden columns below. Every row gains ↑ ↓ move buttons that reorder the table immediately (drag-and-drop stays for desktop; the arrows work on touch screens, where HTML5 drag-and-drop never fires). Required columns keep their locked checkbox but are now clearly labelled "always shown" with a tooltip, instead of a dead checkbox that read as broken visibility. Admin palette: action buttons now follow the site's dark/gold styling - Approve is solid gold (primary action), View is dark with a gold-dark border, Edit is a gold outline, Decline is a muted grey outline, Delete is a restrained red outline, and Logout is a neutral dark/gold outline instead of bright red. Candidate detail modal (and order detail modal): status actions (Approve/Decline/Delete; Mark Paid/Refunded/Cancel on orders) applied from inside the modal reload the data and re-open the same record's modal with the fresh state instead of dropping the admin back to the list; an Edit opened from the modal lands back on the same record after saving.

- **2026-12-03 16:50 SAST, ticketing extras (Eli: "all").** All offered extras built: per-event online sales cutoff (`events.sales_cutoff_hours`, enforced in `purchase_tickets`); attendee names per ticket (checkout asks one name per ticket, shown on confirmations, Manage My Tickets and the Door List); partial cancellation (per-ticket cancel on `/manage.html` via `cancel_ticket`, proportional promo-aware refunds tracked in `refunded_cents`); promo codes (`promo_codes` table, admin Promo Codes sub-tab, Apply box on the review step quoting via `price_check`, atomic redemption in `purchase_tickets`); waitlist for sold-out tiers (join form in the ticket modal, automatic email when a cancellation frees a ticket, admin Waitlist sub-tab); ticket transfer (Manage My Tickets re-assigns a ticket to a new attendee and emails them the code); printable Door List admin sub-tab (no-signal fallback); POPIA retention rule documented in the privacy policy and implemented as the `anonymize_ticket_buyers` RPC (buyer/attendee PII anonymised 24 months after the event). Wallet passes not included: Apple/Google wallet passes require paid/onboarded developer accounts; the QR ticket page covers that need for now. Migration: `CREATE_TICKETING_EXTRAS.sql`. Still simulated payments.

- **2026-12-03 16:30 SAST, ticketing hardening (Eli voice note).** Audit + hardening of the ticket workflow: one unique unguessable ticket code per seat (`tickets` table, `T-XXXXXXXXXXXX`, 72 bits of randomness) with a QR code shown on the confirmation screen and linked in the confirmation email; **venue capacity** is now asked at event creation (`events.venue_capacity`) and tier capacities are validated so they cannot exceed it (server-side on create and edit); purchases run in a single Postgres transaction (`purchase_tickets` RPC) that locks the event and tier rows, so concurrent buyers cannot oversell a tier; an idempotency key per checkout session prevents duplicate orders from double-clicks or retries; a fraud guard caps each email address at 10 paid tickets per event; buyers can look up and cancel their own order at `/manage.html` (full simulated refund up to 7 days before the event, enforced in `cancel_order`); door redemption via the admin **Door Check** sub-tab (enter or scan a code, first scan admits and marks the ticket used, second scan shows when it was used, cancelled/refunded tickets are rejected) and a public verification page `/ticket.html?c=CODE` that any QR scanner opens. Migration: `CREATE_TICKETING_HARDENING.sql`. Still simulated payments.

- **2026-12-03 15:00 SAST, event ticketing with simulated payments (Eli voice note).** Events can now sell tickets: each event has any number of ticket tiers (name, price in Rand, optional capacity, optional description) managed from the admin event create/edit forms. Launched events with tiers show a **Buy Tickets** button beside Register Interest / Tell Me More on `/events.html` and on the homepage event cards (homepage links into `events.html?buy=<id>`). The purchase flow is tiers with quantity steppers -> buyer details -> review -> confirm; see Section 17 for the full design and the research it follows. **Payments are simulated** (no charge, orders stored as `payment_provider='simulated'`) until real payment keys are provided. New tables `ticket_tiers`, `ticket_orders`, `ticket_order_items` (`CREATE_TICKETING.sql`). New admin sub-tab **Ticket Orders** under Events (view orders, mark paid/refunded/cancelled, revenue stat). Confirmation + admin notification emails via Resend. No new serverless function: purchases route through `/api/submit?form=tickets` (12-function limit).

- **2026-12-01 17:30 SAST, dropdown theme (Eli voice note).** Every form `<select>` on the public pages, admin and Site Builder is black with cream text and a gold-dark border (gold on focus); the open list is dark (`color-scheme: dark`, black options), hovered options are gold on black text, the selected option is dark gold with a light gold label. Block at the end of `assets/polish.css` and `assets/admin-polish.css`. Native popups are drawn by the browser/OS, so hover colours can vary slightly on iOS/Android pickers. Revert: delete the 'Dropdowns (selects)' block in both files.
- **2026-12-01 16:15 SAST, portraits for the pending applicants (Eli).** The four undecided applicants (Kayla Naidoo, Refilwe Molefe, Sarah Louw, Ilse Venter) had drawn placeholder avatars (`assets/demo/p13` to `p16`); the declined applicant (Jodie Marais) reused p13. All five now have their own fictional AI-generated portraits from the same free generator (Pollinations, no account), watermark cropped, modest high-neck tops: p13 Indian, p14 Black, p15 white, p16 white, p17 coloured. Files are `assets/demo/p13..p17-head|full.webp`; Jodie now points to p17. Demo data only: no real people, replace before launch. Confirmed by Eli: Information Officer is Kiyano Schoonraad (privacy page already says so); kiyanoschoonraad98@gmail.com stays Admin; tester account stays Admin.
- **2026-12-01 16:00 SAST, admin loading state.** `/admin` no longer flashes the login form for a signed-in admin: the page starts with a neutral spinner (`#authLoading`), and `showLogin()` / `showDashboard()` replace it once the session check finishes. A plain script shows the login form after 8s if the main script never starts.
- **2026-12-01 15:45 SAST, sponsor delete button.** `deleteSponsor` and `modalDeleteSponsor` were never exposed on `window` (the admin script is a module), so the Delete button did nothing at all. Both are now exposed.
- **2026-12-06 12:55 SAST, sponsor click-through logging.** Sponsor logos link through `/api/sponsor-click?id=<uuid>&page=home` (rewrite to `/api/submit?form=sponsor-click`, `lib/sponsorClickHandler.js`, stays under the 12-function cap): the click is recorded server-side in the new `sponsor_clicks` table (sponsor_id, clicked_at, ip, user_agent, referrer, page; RLS on, service-role only) and the visitor is 302-redirected to the sponsor's `website_url` (http/https only; anything else falls back to the homepage). Admin Sponsors tab gains "Export Sponsor Clicks (CSV)" (`/api/admin?action=exportSponsorClicks`, joins sponsor names, proof for sponsors) and "Purge Clicks Older Than 90 Days" (`purgeSponsorClicks`). POPIA: privacy policy Section 7 notices the logging and Section 10 sets 90-day retention.
- **2026-12-06 12:45 SAST, venue partner form expanded + general-application fix.** Venue form gains: venue manager name/phone/email, Instagram/Facebook/TikTok handles, a floor plan upload (JPG/PNG auto-resized to 1200px, or PDF up to 10MB) and a venue photo (auto-resized) or short video (max 50MB) upload. Uploads go to the `videos` bucket under `venue-partners/` (application/pdf added to the bucket allowlist; bucket stays private, admin re-signs URLs). `event_organizers` gained instagram, facebook, tiktok, manager_name, manager_phone, manager_email, floor_plan_url, floor_plan_name, media_url, media_name, media_type (SQL editor ALTER TABLE). The admin notification email includes the manager, socials and upload links; the admin detail view links the upload URLs. New labels/placeholders are CMS keys (venueLabel*/venuePlaceholder*/venueText*). Fix: Apply form's "All Events (General Application)" submitted event_id 'all' to a uuid column and was rejected (22P02); `/api/submit` now stores NULL for 'all' and skips the event-name lookup.
- **2026-12-06 12:40 SAST, review overlay fixed-position fix + favourite-candidate name in Tell Me More.** Review overlay moved from inside `.form-section.reveal` to body level: a transformed ancestor makes `position: fixed` resolve against that container, so the modal rendered off-viewport. Confirm button width corrected inside the flex action row. Tell Me More (home and events pages): the favourite-candidate dropdown sends the candidate's real name instead of the internal candidate id (which read as a hash code in the confirmation/admin emails and the admin interest list).
- **2026-12-06 12:35 SAST, review-before-submit on the application form.** Submitting the Apply form now opens a review overlay first: a summary of every field (all personal details, event, platform/essay/talent text, photo thumbnails with file names and sizes, video name/size, emergency contact, and the three consents marked Agreed), with Back to edit (or Escape) returning to the filled form and Confirm and submit running the upload and submit. POPIA: the summary is built entirely in the browser from the form itself; nothing is sent until the applicant confirms. The 18+ age check moved to the review-open step so an ineligible entry never reaches the summary. Review copy (title, note, both buttons) is CMS-editable via `reviewTitle`, `reviewNote`, `reviewBtnBack`, `reviewBtnConfirm`; row labels reuse the existing field-label CMS keys.
- **2026-12-05 15:35 SAST, real contact details everywhere placeholders appeared.** CMS sheet `contactEmail` changed from a placeholder Gmail to elihsa@gmail.com (`contactPhone` already held 074 148 8883); the sheet now serves the real contact email live. Homepage footer fallback contact card changed from contact@missclubmodelsa.co.za / +27 XX XXX XXXX to elihsa@gmail.com / +27 74 148 8883, wrapped in mailto:/tel: links. The CMS fetcher linkifies `contactEmail` and `contactPhone` (mailto:/tel:, 0-prefixed numbers become +27), so whatever the sheet holds renders clickable. Contact page email/phone items are now mailto:/tel: links. Form notification defaults already used elihsa@gmail.com; hero stats and demo data left as is per Eli's dashboard note (2026-12-05).
- **2026-12-01 15:35 SAST, sponsor delete.** Deleting a sponsor did nothing in the dashboard: it deleted straight from the browser with the public key, which the database refuses. It now goes through `/api/admin` `deleteRecord` with the admin session token, like the other tables.
- **2026-12-01 15:20 SAST, sponsor website field.** The Add Sponsor website input was `type=url`, so the browser rejected bare domains like `sponsor.co.za` before our normaliser ran. It is now a text input with a URL keyboard; `cleanWebsiteUrl` (client) and the server check turn it into `https://...`.
- **2026-12-01 15:05 SAST, Pulse retest fixes.** `GET /api/settings` no longer exposes notification emails, global email, contact email or signatures to signed-out callers: public gets only `site_name` (and design tokens via `?key=design_tokens`); a valid admin session token gets the full email settings (the admin dashboard now sends its token when loading them). Contact page details are unaffected (they come from the CMS sheet). Sponsor website URLs are validated on the server: new `createRecord` action in `/api/admin` (sponsors only; the add form no longer inserts straight from the browser) and a check in `updateRecord`; only http/https with a real hostname is accepted, `sponsor.co.za` becomes `https://sponsor.co.za`, `javascript:` and similar are rejected with 400. Admin UI: Columns modal scrollbar and checkboxes are themed black and gold; Events sub-tab row wraps and fits 390px.
- **2026-12-01 14:50 SAST, copy and mobile admin leftovers.** `/api/cms` now tidies the Google Sheet copy (`tidyCopy` in `api/cms.js`): adds the missing space after commas and semicolons before a letter (About, Vision, Venue Partner and form placeholders; tags and URLs untouched) and removes stray quotes around the venue terms links. Fix the sheet itself later and this becomes a no-op. Admin: Events sub-tabs (Events, Event Registrations, Event Interest List) are smaller on phones (`@media 768px` in `admin.html`). The footer build number is fetched from `/build-info.json` (absolute path) on every page. Live footer already showed the current build; the old #118 was a stale local copy.
- **2026-12-01 14:40 SAST, stars instead of flares (Eli voice note 14:12).** The side flares are removed from every page. `assets/polish.css` and `assets/admin-polish.css` now draw a subtle twinkling gold star field: two fixed, tiled layers of 1-1.6px dots on `body::before` and `body::after` that fade at 4.5s and 6.5s (opacity only, no JS, no images). Static under `prefers-reduced-motion`; second layer off on phones. Revert: delete the 'Twinkling gold stars' block at the end of both files.
- **2026-12-01 14:30 SAST, admin QA fixes (Pulse admin/builder report).** SECURITY: `/api/admin` only checked that an Authorization header existed, so any "Bearer x" request could list, create and delete admin users with the service key. It now verifies the Supabase session token (`getAdminUser` in `lib/requireAdmin.js`), requires owner/admin/manager, and only owner/admin may create, change or delete users. The dashboard sent the literal `Bearer admin-session` in many calls; it now sends the real session token. Server also refuses: deleting your own account, deleting the owner, assigning the owner role. UI: Remove hidden on the owner row and own row; Owner removed from Add Admin User roles; sponsor "Active" defaults off; sponsor website validated and normalised to https; mobile header compact and sticky; mobile tables and tabs no longer overflow; ISO timestamps formatted; role dropdown and Actions column no longer clipped; Email Settings label in plain English; Compose Email "Highlight" typo fixed, event picker lists launched events only; "Undecided" now reads "Pending" everywhere; empty-state row; Stats button toggles; sponsors status filter; toolbars hidden on Email Settings and User Management; Create Event only on the Events tab; Columns modal themed. Deleted the four QA DUMMY test rows (2 events, 2 sponsors). Demo candidate dates (3-5 Dec 2026) are seeded demo data. The Site Builder page now redirects signed-out visitors to /admin (MC-BUILDER-GATE); saving is also enforced server-side. Current user comes from the live session, not stale sessionStorage.
- **2026-12-01 13:30 SAST, polish round 2 (Eli voice note 13:24).** In `assets/polish.css`: (1) hero photo removed, hero is black with a soft gold glow behind the logo; (2) the thin gold gradient separator used between Events and Spotlight now sits above every section; (3) vertical "MISS CLUB MODEL SA" side text is back at 1024px and wider (slimmer, no body offset, so content and nav stay centred); (4) flares restored (the black html/body background had hidden them) and made richer: five layered gold/amber glows, soft blur; (5) Venue Partner: framed intro block (`.venue-intro`) hidden, the plain subtitle above stays. Revert: remove the Round 2 block.
- **2026-12-01 13:10 SAST, alignment and colour polish (Eli voice note).** New `assets/polish.css` (loaded after fx.css by an `MC-POLISH` line in every page). (1) Background is pure black (`--black`, `--darker` #000, `--dark` #070707), also on contact and candidate pages (were #1a1a1a). (2) Flares are all gold in layers (rose and the pink end of the progress bar removed). (3) Top banner: the 72px left offset from the vertical-logo rule is cancelled, the nav is full width with content centred; the vertical side logo now only shows at 1700px and wider. (4) Event-card buttons (Register Interest, Apply, Tell Me More) are one size, 48px high, same font, no wrapping. (5) One font size for labels, inputs, nav links and card text. Revert: remove the `MC-POLISH` lines.
- **2026-12-01 09:25 SAST, public-site QA fixes (Pulse tester report).** (1) `GET /api/candidates` now returns approved candidates only (new applications are 'undecided' and were public at once; POPIA); the Finalist Spotlight no longer falls back to unapproved candidates. (2) Removed the public "Admin" nav button from home, events, contact and candidate pages; /admin and /admin.html still work by direct URL. (3) `handleImageUpload`, `handleVideoUpload` and `formatWebsiteUrl` are exposed on `window` (they were module-scoped, so inline onchange/oninput handlers failed). (4) Event name, description, location, time and poster are HTML-escaped on home and events pages; Tell Me More buttons use data attributes. (5) Home-page Tell Me More now fills the Favorite Candidate dropdown (approved candidates of that event). (6) Venue "Available Dates" is a free-text field (was a single date picker) and its success message stays on screen. (7) Minimum age 18 enforced in the Apply form and in `api/submit.js` (T&Cs and privacy policy state 18+). (8) `/api/candidates` and the admin dashboard return/use 1-hour signed URLs for applicant photos, so the `videos` bucket can be made private without breaking images; the bucket itself is still public until the flip is done. (9) Added 404.html, favicon (logo), robots.txt (blocks /admin and /api), sitemap.xml. (10) Apply-form photo hints said 'max 5MB' (stored CMS text) while the limit is 50MB; the page now shows 'max 50MB, auto-resized'. (11) Mobile menu background is now solid (was 92% opaque, page showed through). (12) Build number fixed: Vercel's shallow clone made it read #10; it now takes the real commit count from the GitHub API (fallback build-counter.json, last known 131). (13) Demo content: all earlier data was test data, so the database was cleared and repopulated with fictional demo events, candidates, venue partners and sponsors. Generated illustrated portraits (no real people) live in assets/demo/ (p01..p16 head/full .webp) and sponsor wordmark SVGs as assets/demo/sponsor-*.svg. Nothing there is real; replace before launch. (14) Contact details: privacy policy, terms and contact page now use elihsa@gmail.com and +27 74 148 8883 (interim, Eli will replace; the Information Regulator phone +27 (0)10 023 5200 is the regulator's real number and stays). Hero stats are no longer invented: they load live from the data (approved candidates, events, distinct candidate provinces, sponsors), with 12/6/7/4 as fallback. Labels: Candidates Featured, Events Scheduled, Provinces Represented, Sponsors and Partners. (16) Deputy Information Officer in the privacy policy is now 'Eli Haimov' (was 'Elihsa Admin'). Open: Information Officer is named 'Kiyano Schoonraad' in the privacy policy. (15) Demo candidate portraits are now AI-generated fictional faces (Pollinations free image generator, free tier, no account; watermark cropped), 3 white, 3 black, 3 coloured, 3 Indian across the 12 approved candidates. Each portrait is used for both headshot and full-length. The 4 pending applicants and 1 declined still use the earlier illustrated avatars (p13-p16). Not changed (superseded): placeholder privacy phone and @missclubmodelsa.co.za addresses (need real values from Eli); photo-size text (code and bucket allow 50 MB for all files; the 5 MB wording came from stored CMS text, now corrected on display).
- **2026-12-05 15:21 SAST, easier navigation.** Eli (5 Dec 2026, 15:13 voice): wants a dark theme, easy navigation and more ergonomic layouts across his apps. The site was already black and gold, so the dark theme is unchanged. New `assets/ux.js` (loaded after `polish.css` on every public page, not admin): the phone menu closes after a tap or a tap outside it, and a round Back to top button appears after scrolling 900 px (the home page is very long). Menu links get 14 px of vertical padding for easier tapping on phones and tablets. Front end only, no data or API change.
- **2026-12-01 09:00 SAST, admin candidate edit covers every submitted field; declined/deleted candidates leave the public site.** Eli (1 Dec 2026, WhatsApp voice note): (1) the admin candidate Edit form must allow editing every field the candidate submitted; (2) declining a candidate must remove her from the public site - she still showed. Fix 1: the `applications` schema in `admin.html` listed only 12 columns (including `age` and `location`, which are not real columns) so the Edit modal could not reach most submitted fields. It now lists every submitted field: full_name, dob, email, phone, event, address, city, province, height, occupation, education, instagram, platform, essay, talent, headshot/full-body/video URLs, emergency contact name and phone, terms and media_release checkboxes, status and created_at. The Edit modal gained date (dob), number (height), textarea (essay) and checkbox (terms, media_release) inputs; unchecked checkboxes save as `false`. Fix 2: `GET /api/candidates` returned all rows regardless of status, so declined (and deleted) applicants stayed in the public gallery, Spotlight and profile pages. It now excludes `declined` and `deleted` server-side; admin reads are unchanged (dashboard reads Supabase directly). Verified live before/after (Section 16).
- **2026-12-01 06:10 SAST, visual refresh (Pulse-style).** New `assets/fx.css` and `assets/fx.js`, loaded from `index.html`, `events.html` and `contact.html` by two lines marked `MC-FX`. Visual only. Fully transparent section/card panes over a slow gold (left) and rose (right) colour flare; mouse spotlight (desktop only) plus a highlight inside panes; scroll progress bar; glass menu; hero entrance and clip/sheen section titles; staggered card entrances. Respects reduced-motion. Form fields keep a faint dark tint for readability; modals unchanged. No IDs, forms, links or API calls changed. **Revert:** git tag `pre-restyle-2026-12-01` (commit 2d1c830) holds the previous version; to switch the effect off quickly, delete the two `MC-FX` lines from the three pages.
- **2026-11-29 23:31 SAST, Sponsors top-menu link, sponsors data layer live, build footer repaired.** The top menu on all three public pages now ends with **Sponsors** after Contact, matching the home page section order (`#sponsors` on `index.html`, `/#sponsors` from `events.html` and `contact.html`; CMS key `navSponsors`). The hamburger collapse breakpoint moved from 1100px to 1200px so the nine links plus Admin do not wrap on tablets. Ran `CREATE_MISSING_TABLES.sql` on the live Supabase project: created the `sponsors`, `interested_parties`, `event_organizers` and `events` tables with their RLS policies, and added `image/webp` to the `videos` bucket allowlist. Created the public `sponsors` storage bucket (5 MB, jpeg/png/webp/svg) and its two `storage.objects` policies (see Section 5). Verified end to end on the live site: a sponsor added in Admin > Sponsors appeared in the home page "Our Sponsors" section with its logo served from the bucket. Build footer fix: removed a leftover duplicate `#buildInfo` div ("Build info pending") and its reference to the root `/build-info-runtime.js`, which fetched the non-existent `/api/build-info` and overwrote the footer with "Build info unavailable". The single footer line is filled by `scripts/build-info-runtime.js` reading the static `build-info.json`. The root `/build-info-runtime.js` is now unreferenced and is a deletion candidate.

- **2026-11-29 16:55 SAST, rotate the leaked Supabase service key.** The legacy `service_role` key was committed to this repo on 20 Nov (GitGuardian alert) and stayed valid in git history. The site's serverless functions now use a new Supabase secret key (`sb_secret_…`, name `missclub_vercel_server` in the Supabase project's API keys) instead of the legacy JWT. `SUPABASE_SERVICE_KEY` was updated in Vercel for Production (edited in place) and Development (deleted and re-added as a Secret-type variable). After this deploy is verified live, the legacy `service_role` key is deleted in Supabase, which revokes the leaked copy. No code, behaviour or data changed; `SUPABASE_URL` and `SUPABASE_ANON_KEY` are untouched, and the admin dashboard still signs in with the anon key plus Supabase Auth. No other project uses this key (checked every repo for the project ref and the key itself).

- **2026-11-29 16:35 SAST, close public applicant-data exposure and unauthenticated settings writes.** `GET /api/candidates` previously returned every column of `applications` to anyone, including dob, email, phone, address, Instagram, height, occupation, education, emergency contacts, media URLs and file metadata (POPIA risk; flagged 21 Nov). It now returns only the display fields the public candidate gallery and Spotlight use: id, full_name, city, province, event_id, event_name, status, platform, essay, headshot_url, created_at. Full applicant records remain available to the signed-in admin dashboard, which reads Supabase directly. `POST`/`PUT /api/settings` were open to anyone (verified live: an unauthenticated PUT returned 200); they now require an admin session token via `lib/requireAdmin`, the same guard as event mutations, and the admin Email Settings save sends its token. `GET /api/settings` stays public (site configuration only, no applicant data). Event writes were re-tested live and were already closed (401 without a token). Live verification after deploy: `/api/candidates` returns no PII fields, unauthenticated `POST /api/settings` and `POST /api/events` return 401, and the home page gallery/Spotlight still render. Contract tests added for all three.

- **2026-11-29 16:13 SAST, function limit fix.** The Hobby plan allows 12 serverless functions and `api/` had 13, so every deploy since 25 Nov failed. `api/contact.js` was moved to `lib/contactHandler.js` (not a function) and is now served by `api/submit.js`: `vercel.json` rewrites `/api/contact` to `/api/submit?form=contact`, and `submit.js` hands that request to the contact handler. Behaviour, recipient rules and responses are unchanged. `api/` now holds 12 functions. Build line shows the deploy time and commit (the build number is the commit count, which is 10 on Vercel's shallow clone). Verified on the live site: `/events` lists events, Contact form sends and shows the success message.
- **2026-11-25 15:03 SAST, shared site navigation.** `events.html` and `contact.html` now use the same top menu, Admin button, left vertical logo and fonts as `index.html` (Home, About, Gallery, Events, Candidates, Apply, Venue Partner, Contact, Admin). Section links on those pages point to the home page anchors (`/#about`, `/#apply`, etc.), so the former dead `/apply` link is gone. `index.html` keeps `#section` links below the fixed menu (scroll padding = menu height) and re-aligns deep links while the layout settles after load (ResizeObserver, max 3 s, cancelled by any user scroll/touch/key). The menu collapses into the hamburger below 1100px on all three pages (it wrapped to 4 lines on tablets). Home now has a single build footer (removed the duplicate that called the missing `/api/build-info`). `contact.html` restyled to match the site: site fonts, dark bordered form controls like the Apply form, dark custom Subject select, inline SVG icons, gold footer links (Privacy now links to /privacy), build line inside the footer. Content and placeholder contact details unchanged. New `api/contact.js` (POST, public): validates name/email/message, honeypot field, sends one escaped email with reply-to. Recipient is editable in Admin > Email Settings > "Contact Form Email" (`contact_email` in the existing `email_settings` record; `global_email` is used instead when "Send all to same" is on). Fallbacks if the setting is missing/invalid: `CONTACT_RECIPIENT_EMAIL` env var, then elihsa@gmail.com (approved by Eli 25 Nov 2026 for now). 503 only when no mail provider key is configured. Admin Email Settings form now always shows every setting (a saved column config can no longer hide a field). Nothing stored. Unit tests in `tests/unit/contact.spec.js` use a stub mailer. Added `design-system.html` redirect to `/design-system-builder` because the `/design-system` rewrite returned 404 live. No data, API or form behaviour changed. Verified locally only until deployed.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Environment & Credentials](#2-environment--credentials)
3. [Deployment](#3-deployment)
4. [Supabase Database Schema](#4-supabase-database-schema)
5. [Supabase Storage](#5-supabase-storage)
6. [API Endpoints](#6-api-endpoints)
7. [Frontend Pages](#7-frontend-pages)
8. [Design System — Colors, Gradients & Fonts](#8-design-system--colors-gradients--fonts)
9. [CMS (Google Sheets)](#9-cms-google-sheets)
10. [Email System — Resend](#10-email-system--resend)
11. [Rebuild / Portability Guide](#11-rebuild--portability-guide)
12. [Build Number & Date Tracking](#12-build-number--date-tracking)
13. [Dependencies](#13-dependencies)

---

## 1. Project Overview

Full-stack static website + serverless API for a beauty pageant/events platform.
- **Frontend:** Plain HTML, CSS, vanilla JavaScript (no framework)
- **Backend API:** Vercel serverless functions (`/api/*.js`)
- **Database + Storage + Auth:** Supabase
- **Email:** Resend
- **CMS:** Google Sheets (published as CSV)
- **Deployment:** Vercel

---

## 2. Environment & Credentials

| Variable | Purpose | Where Used |
|---|---|---|
| `SUPABASE_URL` | Supabase project REST URL | All `/api/*.js` |
| `SUPABASE_ANON_KEY` | Public (browser-side) Supabase key | HTML pages (`supabase.createClient`) |
| `SUPABASE_SERVICE_KEY` | Server-side admin key (RLS bypass) | All `/api/*.js` |
| `RESEND_API_KEY` | Resend email API key (`re_...`) | `/api/submit.js`, `/api/admin.js`, `/api/organizers.js`, `/api/interested_parties.js`, `/api/subscribe.js` |
| `CANDIDATE_EMAIL` | Fallback recipient for candidate apps | `/api/submit.js` |
| `VENUE_EMAIL` | Fallback recipient for venue proposals | `/api/organizers.js` |
| `EVENT_EMAIL` | Fallback recipient for event registrations | `/api/interested_parties.js` |
| `GLOBAL_EMAIL` | Fallback when "send all to same" enabled | All email endpoints |

> **IMPORTANT:** NEVER commit these values to the repo. Store only in Vercel → Settings → Environment Variables (scope: `production`).

---

## 3. Deployment

**Platform:** Vercel
**Project:** `missclubmodel.vercel.app`
**Config:** `/vercel.json`
**Build Command:** `node scripts/build-info.js`
**Output Directory:** `.` (root — all static files are served directly)

### Deploy Steps (from repo)
```bash
cd /home/eli/Downloads/missclubmodel
git add -A && git commit -m "feat|fix|docs: description"
npx vercel --prod --force
```

---

## 4. Supabase Database Schema

Project ID: `ekvwgxnryasrvltyukvj`
URL: `https://ekvwgxnryasrvltyukvj.supabase.co`

### Table: `applications`
Candidate applications submitted via homepage form.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | Auto-generated |
| `full_name` | `text` | |
| `dob` | `date` | |
| `email` | `text` | |
| `phone` | `text` | |
| `address` | `text` | |
| `city` | `text` | |
| `province` | `text` | |
| `height` | `int` | cm |
| `occupation` | `text` | |
| `education` | `text` | |
| `instagram` | `text` | |
| `platform` | `text` | Required |
| `essay` | `text` | Required |
| `talent` | `text` | |
| `headshot_url` | `text` | Supabase Storage URL |
| `fullbody_url` | `text` | Supabase Storage URL |
| `video_url` | `text` | Supabase Storage URL |
| `emergency_name` | `text` | |
| `emergency_phone` | `text` | |
| `terms` | `boolean` | Default `false` |
| `media_release` | `boolean` | Default `false` |
| `status` | `text` | `undecided` / `approved` / `declined` / `deleted` |
| `created_at` | `timestamptz` | Default `NOW()` |

RLS:
- Allow anonymous `INSERT`
- Authenticated users can `SELECT`

### Table: `events`
Event definitions (created/managed via admin panel).

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `name` | `text` | |
| `event_date` | `date` | |
| `event_time` | `time` | Optional |
| `location` | `text` | |
| `description` | `text` | |
| `poster_url` | `text` | Supabase Storage URL |
| `status` | `text` | `pending` (hidden) / `launched` (visible) |
| `created_at` | `timestamptz` | |

### Table: `interested_parties`
Event registrations (waitlist / ticket interest).

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `full_name` | `text` | |
| `email` | `text` | |
| `phone` | `text` | |
| `event_id` | `uuid` (FK → `events.id`) | |
| `favorite_candidate` | `text` | Optional |
| `message` | `text` | Optional |
| `status` | `text` | `pending` / `approved` / `declined` / `confirmed` / `cancelled` |
| `created_at` | `timestamptz` | |

### Table: `event_organizers`
Venue partner submissions.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `venue_name` | `text` | |
| `contact_name` | `text` | |
| `email` | `text` | |
| `phone` | `text` | |
| `website_url` | `text` | |
| `location` | `text` | |
| `availability` | `text` | |
| `message` | `text` | |
| `status` | `text` | `pending` / `approved` / `declined` / `deleted` |
| `created_at` | `timestamptz` | |

### Table: `site_settings`
Key-value settings (JSONB values).

| Column | Type | Notes |
|---|---|---|
| `key` | `text` (PK) | e.g. `email_settings`, `design_tokens` |
| `value` | `jsonb` | Settings object |
| `description` | `text` | |
| `updated_at` | `timestamptz` | |

### Table: `candidates`
Approved candidates (promoted from `applications`).

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `name` | `text` | |
| `email` | `text` | |
| `status` | `text` | |
| `created_at` | `timestamptz` | |

### Table: `newsletter_subscriptions`
Newsletter signups.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `email` | `text` | |
| `created_at` | `timestamptz` | |

### Table: `sponsors`
Site sponsors, managed from the Admin dashboard "Sponsors" tab.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `name` | `text` (NOT NULL) | Sponsor / company name |
| `logo_url` | `text` | Public URL to uploaded logo (in `sponsors` bucket) |
| `website_url` | `text` | Link wrapped around the logo on the homepage |
| `tier` | `text` | `platinum`, `gold`, `silver`, `bronze`, or `partner` (drives size/emphasis) |
| `description` | `text` | Short blurb shown in the admin detail view |
| `contact_email` | `text` | Sponsor contact email (admin only) |
| `contact_phone` | `text` | Sponsor contact phone (admin only) |
| `is_active` | `boolean` | Default true; only active+in-date sponsors show publicly |
| `display_order` | `int` | Sort order within tier |
| `start_date` | `date` | Optional; sponsor only public from this date |
| `end_date` | `date` | Optional; sponsor only public until this date |
| `notes` | `text` | Internal notes (admin only) |
| `created_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

**RLS:** `authenticated` role gets full CRUD (admin). `anon` gets a read-only policy returning only rows where `is_active = true` AND within the `start_date`/`end_date` window — so the public homepage only ever shows active, currently-running sponsors.

---

### Table: `ticket_tiers`
Ticket types per event (General, VIP, ...), managed in the admin event create/edit forms.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `event_id` | `uuid` (FK → `events.id`) | Cascade delete |
| `name` | `text` (NOT NULL) | e.g. `General`, `VIP` |
| `description` | `text` | Shown under the tier name |
| `price_cents` | `int` (NOT NULL) | Price in cents (admin UI enters Rand) |
| `capacity` | `int` | NULL = unlimited; sold-out enforced against paid orders |
| `display_order` | `int` | Sort order in the purchase modal |
| `is_active` | `boolean` | Default true; removed tiers are deactivated, never deleted |
| `created_at` | `timestamptz` | |

RLS: `authenticated` full access (admin dashboard). No `anon` policy — the public site reads tiers through `/api/events?include=tiers` (service key).

### Table: `ticket_orders`
One row per purchase.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `reference` | `text` (unique) | `MC-XXXXXX`, shown to the buyer |
| `event_id` | `uuid` (FK → `events.id`) | |
| `buyer_name` / `buyer_email` / `buyer_phone` | `text` | name/email required |
| `items` | `jsonb` | Display snapshot: `[{tier_id, name, quantity, unit_price_cents}]` |
| `total_cents` | `int` | |
| `status` | `text` | `paid` / `cancelled` / `refunded` |
| `payment_provider` | `text` | `simulated` until a real gateway is connected |
| `terms_accepted` | `boolean` | Required at purchase |
| `created_at` | `timestamptz` | |

### Table: `ticket_order_items`
Relational rows per purchased tier, used for capacity counts.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` (PK) | |
| `order_id` | `uuid` (FK → `ticket_orders.id`) | Cascade delete |
| `tier_id` | `uuid` (FK → `ticket_tiers.id`) | |
| `quantity` | `int` (>0) | |
| `unit_price_cents` | `int` | Price at purchase time |

RLS on both order tables: `authenticated` SELECT only (admin dashboard). Purchases and status changes go through the service key (`/api/submit?form=tickets`, `/api/admin`); the public has no direct access.

---

## 5. Supabase Storage

| Bucket | Purpose | Public? | Max File Size | Allowed MIME Types |
|---|---|---|---|---|
| `videos` | Candidate headshots, full-body photos, intro videos | Yes | 50 MB | `video/mp4`, `video/webm`, `video/quicktime`, `image/jpeg`, `image/png` |
| `events` | Event poster images | Yes | — | `image/*` |
| `applications` | Candidate submission files | Yes | — | `image/*`, `video/*` |
| `sponsors` | Sponsor logos | Yes | 5 MB | `image/jpeg`, `image/png`, `image/webp`, `image/svg+xml` |

**Storage RLS policies (`storage.objects`):** the `sponsors` bucket carries `Allow authenticated manage sponsor logos` (ALL for the `authenticated` role, scoped to `bucket_id = 'sponsors'`, so signed-in admins can upload/replace/delete logos) and `Allow public read sponsor logos` (SELECT for `anon`, scoped the same way). Because the bucket is public, logo files are served on their public URLs without auth; the homepage only needs the `sponsors` table read (Section 4) plus these object reads.

---

## 6. API Endpoints

All under `/api/` (Vercel serverless functions).

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/api/submit` | `POST` | Public | Candidate application (uploads files + inserts record) |
| `/api/submit?form=tickets` | `POST` | Public | Ticket purchase: validates tiers/capacity, creates order (simulated payment), sends confirmation + admin emails |
| `/api/organizers` | `POST` | Public | Venue partner submission |
| `/api/interested_parties` | `POST` | Public | Event registration |
| `/api/subscribe` | `POST` | Public | Newsletter signup |
| `/api/contact` | `POST` | Public | Contact form: emails the Email Settings contact address |
| `/api/upload` | `POST` | Public | Generic file upload to Supabase Storage |
| `/api/events` | `GET`, `POST`, `PUT`, `DELETE` | Service key | Event CRUD. `?admin=true` includes `pending` events. `?include=tiers` attaches `ticket_tiers` with paid `sold` counts (public: active tiers only; admin: all) |
| `/api/events_create` | `POST` | Service key | Alternative event creation endpoint. Accepts `ticket_tiers: [{name, price, capacity?, description?}]` (price in Rand) created with the event |
| `/api/admin` | `POST` | Service key | Admin operations (`updateStatus`, `updateRecord`, `deleteRecord`, `sendBulkEmail`, `getEventFilter`) |
| `/api/settings` | `GET` (public), `POST`/`PUT` (admin session) | Service key | Get/update site settings (email config, signatures, site name) and design tokens (`?key=design_tokens`) |
| `/api/cms` | `GET` | Public | Fetch CMS content from published Google Sheet CSV |
| `/api/event-interest` | `GET`, `POST` | Service key | Event interest subscription management |
| `/api/candidates` | `GET` (public) | Service key | List candidates: public display fields only (no applicant PII); `declined` and `deleted` rows excluded; full records via the signed-in admin dashboard |

### Admin Actions (`/api/admin` POST body)
```json
{
  "action": "updateStatus|updateRecord|deleteRecord|sendBulkEmail|getEventFilter",
  "table": "applications|events|interested_parties|event_organizers|event_interest_subscriptions|ticket_orders|promo_codes|ticket_waitlist",
  "id": "<uuid>",
  "status": "<status>",
  "data": { ...fields... }
}
```

---

## 7. Frontend Pages

| File | URL | Purpose |
|---|---|---|
| `index.html` | `/` | Hero, about, gallery, events preview (each event has **Apply for this Event** + **Tell Me More** buttons), candidate application form, venue partner form, newsletter signup, **Our Sponsors** |
| `events.html` | `/events.html` | Event listings, event detail modals, registration/waitlist forms, **ticket purchase flow** (`?buy=<eventId>` opens the ticket modal directly) |
| `admin.html` | `/admin.html` | Full admin dashboard (analytics, candidates, venues, events, registrations, interest, email settings, **user management**, media, style builder) |
| `terms.html` | `/terms.html` | Terms & Conditions legal page |
| `privacy.html` | `/privacy.html` | Privacy Policy (POPIA compliant) |
| `contact.html` | `/contact.html` | Contact information |
| `design-system-builder.html` | `/design-system` | Visual style builder tool (via rewrite in `vercel.json`) |

### Event Interest — "Tell Me More"

Every event card on the **homepage** (`index.html`) and the **events page** (`events.html`) carries a **Tell Me More** button. Clicking it opens a modal that lets a visitor submit their contact details (email required, phone/favourite candidate/message optional) to be told more about that specific event.

- **Modal fields:** email (required), phone, favourite candidate (optional), message (optional), terms-acceptance checkbox (required)
- **POST** to `/api/event-interest` (writes an `event_interest_subscriptions` row linked to the event)
- Duplicate email + event returns `409` and the modal confirms "already on the list"
- The modal is styled with the shared `--gold`/`--dark` palette and is CMS-editable via the `modalTitle`, `modalIntro`, `modalLabel*`, `modalPlaceholder*`, `modalOption*`, `modalTextTerms`, `modalBtnSubmit` keys

### Our Sponsors (homepage)
A section at the bottom of `index.html` (above the footer) displays sponsor logos. It loads directly from the Supabase `sponsors` table using the publishable anon key — the RLS policy filters to active sponsors within their active date window, so no serverless function is required (keeps the Vercel Hobby 12-function limit).

- **Display:** responsive grid of logo cards. Platinum = largest/brightest, then Gold, Silver, Bronze, Partner (tier drives size/emphasis).
- **Linking:** if a sponsor has a `website_url`, the logo is wrapped in a link opening in a new tab.
- **No-logo fallback:** a sponsor without a `logo_url` shows its name as text.
- **Empty state:** when no active sponsors exist, it shows "Sponsor logos will appear here soon."
- **Titles:** `Our Sponsors` (heading) and `Proudly supported by our valued partners` (subtitle) — both CMS-editable via `sponsorsTitle` and `sponsorsSubtitle` keys.

### Admin Dashboard Tabs

The admin panel (`/admin.html`) provides the following management views:

| Tab | Description | Key Actions |
|---|---|---|
| Candidate Applications | Review and approve/decline candidate submissions | View, Approve, Decline, Delete |
| Event Registrations | Manage event attendee waitlist/registrations | Approve, Decline, Delete |
| Venue Partners | Review venue partnership proposals | View, Approve, Decline, Delete |
| Events | Create, edit, and launch events + manage ticket tiers | Create Event, Edit, Delete, ticket tiers (name/price/capacity) |
| Ticket Orders | View ticket purchases, revenue stat, payment status | Mark Paid, Mark Refunded, Cancel Order |
| Event Interest List | Manage bulk email subscriptions for events | Bulk Email |
| Sponsors | Manage site sponsors (logos + details) shown on homepage "Our Sponsors" | Add, View, Edit, Delete |

**Column configuration (all admin tables):** per-table hide/show, drag-reorder (required columns reorderable, hide stays locked) and drag-width resize; persisted in localStorage (`admin_column_config`, `admin_colwidths_<table>`).
| Email Settings | Configure email recipients and signatures | Update settings |
| **User Management** | **Create and remove admin staff users** | **Add Admin User, Remove** |

### User Management Feature

The **User Management** tab allows the main admin to create and remove staff accounts:

- **Add Admin User**: Opens a modal to create a new admin user with email and password
- New users are automatically added to the `ADMIN_EMAILS` whitelist and can sign in immediately
- **Remove**: Revokes admin access for a staff user (cannot remove the owner account `elihsa@gmail.com`)
- User list shows: Email, Role, Created date, Last Sign In, Email Confirmed date
- All user operations use the Supabase Admin API with the service role key

---

## 8. Design System — Colors, Gradients & Fonts

### CSS Custom Properties (Primary Palette)
| Variable | Value | Usage |
|---|---|---|
| `--gold` | `#c9a84c` | Primary gold (buttons, headings, accents) |
| `--gold-light` | `#f0d878` | Hover highlights, gold text |
| `--gold-dark` | `#8b6914` | Borders, dark gold elements |
| `--black` | `#0a0a0a` | Background |
| `--dark` | `#1a1a1a` | Cards, secondary background |
| `--darker` | `#121212` | Deep background, footers |
| `--cream` | `#f5f0e8` | Body text, primary text color |
| `--red` | `#e74c3c` | Error, declined badge |
| `--green` | `#27ae60` | Success, approved badge |
| `--blue` | `#3498db` | Info badges |
| `--warning` | `#f39c12` | Warning, pending badge |

### Editable Design Tokens (Site Builder)
The Site Builder (`/design-system`, admin nav "Site Builder") edits a superset of the design tokens and can **publish them live**. Saving posts the builder's `state` object to `POST /api/settings` with `{ key: 'design_tokens', value: { ...tokens } }` (admin session token required). Every public page loads `assets/design-tokens.js`, which fetches `/api/settings?key=design_tokens` and applies the mapped tokens to `:root` via inline CSS custom properties — overriding the hardcoded defaults **without a redeploy**.

The loader maps builder keys → live variables:
| Builder key | Live variable | Builder key | Live variable |
|---|---|---|---|
| `colorGold` | `--gold` | `colorGoldLight` | `--gold-light` |
| `colorGoldDark` | `--gold-dark` | `colorBlack` | `--black` |
| `colorDark` | `--dark` | `colorDarker` | `--darker` |
| `colorCream` | `--cream` | `colorCardBg` | `--card-bg` |
| `colorBorder` | `--border` | `fontHeading` | `--font-heading` |
| `fontBody` | `--font-body` | `fontButton` | `--font-button` |
| `containerMax` | `--container-max` | `sectionPy` | `--section-py` |
| `sectionPx` | `--section-px` | `radiusBtn` | `--radius-btn` |
| `radiusCard` | `--radius-card` | `transitionNormal` | `--transition-normal` |
| `shadowMd` | `--shadow-md` | `shadowGold` | `--shadow-gold` |
| `animFadeIn` | `--anim-fade-in` | `animSlideUp` | `--anim-slide-up` |

Tokens not mapped by the loader fall back to the page's hardcoded defaults. The `design_tokens` row is seeded by `CREATE_DESIGN_TOKENS.sql` (idempotent, run once in the Supabase SQL Editor).

### Fonts (Google Fonts CDN)
| Family | Weights | Usage |
|---|---|---|
| **Playfair Display** | 400, 500, 600, 700 | Headings (`h1`–`h4`), buttons |
| **Inter** | 300, 400, 500, 600 | Body text, paragraphs, labels |
| **Montserrat** | 300–800 | Admin panel headings |
| **Lora** | 400–700 | Legal pages (terms, privacy) |
| **DM Serif Display** | 400, italic 400 | Design System Builder |

Google Fonts URLs loaded in `<head>`:
```html
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&family=Playfair+Display:wght@400;500;600;700&family=Montserrat:wght@300;400;500;600;700&display=swap" rel="stylesheet">
```

### Spacing Scale (CSS Variables)
| Variable | Value |
|---|---|
| `--space-1` | `0.25rem` |
| `--space-2` | `0.5rem` |
| `--space-3` | `0.75rem` |
| `--space-4` | `1rem` |
| `--space-5` | `1.5rem` |
| `--space-6` | `2rem` |
| `--space-8` | `3rem` |
| `--space-10` | `4rem` |

### Border Radii
| Variable | Value |
|---|---|
| `--radius-sm` | `4px` |
| `--radius-md` | `8px` |
| `--radius-lg` | `12px` |
| `--radius-xl` | `16px` |
| `--radius-2xl` | `24px` |
| `--radius-full` | `9999px` |

### Transitions
| Variable | Value |
|---|---|
| `--transition-fast` | `150ms ease` |
| `--transition-normal` | `300ms ease` |
| `--transition-slow` | `500ms ease` |
| `--transition-bounce` | `300ms cubic-bezier(0.34, 1.56, 0.64, 1)` |

---

## 9. CMS (Google Sheets)

**Published CSV URL:**
`https://docs.google.com/spreadsheets/d/e/2PACX-1vTfyDuaZ3UGKmMCNsKGYwG0oqfADQJMcNnrWkt0qYjhjTuNWL0LTGpWM-WORdoz10AW7P1_QxJNW2G_/pub?gid=1299416052&single=true&output=csv`

**Endpoint:** `GET /api/cms`

**Local Mirror:** `cms-exact-match.csv`

Every text element on the site has a `data-cms-key` attribute. The frontend fetches `/api/cms`, parses the CSV, and replaces inner text of matching elements.

**To update:** Edit Google Sheet → File → Share → Publish to web → CSV → redeploy (or wait for cache).

---

## 10. Email System — Resend

**Provider:** Resend (`re_...` API key, v3: `const { Resend } = require('resend'); new Resend(key)`)
**Sender Domain:** `RESEND_FROM` env var (e.g., `noreply@missclubmodelsa.co.za` once verified); defaults to Resend shared test sender `onboarding@resend.dev`, which delivers only to the Resend account owner
**Serverless rule:** all email sends are awaited (`Promise.all`) before the response returns - unawaited sends are frozen when the function responds and never reach Resend
**Error handling:** Resend v3 returns `{ data, error }` and never throws on API errors - every send site checks `sendResult.error` and treats it as failure (honest logs; bulk email records per-recipient failed status)

| Trigger | Endpoint | Sends To |
|---|---|---|
| Candidate application | `/api/submit` | Admin (configurable), candidate (confirmation) |
| Venue proposal | `/api/organizers` | Admin, venue contact |
| Event registration | `/api/interested_parties` | Admin, registrant |
| Newsletter signup | `/api/subscribe` | Subscriber (welcome) |
| Bulk email | `/api/admin` (action: `sendBulkEmail`) | Selected registrants |

Signatures are stored in `site_settings` table (`email_settings` key) as JSON with `candidate_signature`, `venue_signature`, `event_signature` fields.

---

## 11. Rebuild / Portability Guide

### Prerequisites
1. Node.js 18+
2. Vercel account + project
3. Supabase account + project
4. Resend account + verified domain
5. Google account (for CMS Sheet)

### Step-by-Step Rebuild
1. Clone repo: `git clone https://github.com/elihsa/miss-club-model-sa.git`
2. Set Supabase project URL + keys in Vercel env vars
3. Set Resend API key in Vercel env vars
4. Run `setup_supabase.js` against new Supabase project (creates tables, storage buckets)
5. Recreate `site_settings` row with email config
6. Publish new Google Sheet → copy CSV URL → update `/api/cms.js`
7. Deploy: `npx vercel --prod --force`
8. Change `site_name` in `site_settings` to new brand name
9. Update Google Sheet keys (`navLogo`, `heroTagline`, `footerText`, etc.)
10. Swap gallery images in Google Sheet (`gallery1`–`gallery6` URLs)
11. (Optional) Customize CSS variables (`--gold`, `--black`, etc.) in HTML `<style>` blocks

---

## 12. Build Number & Date Tracking

**Generator:** `scripts/build-info.js`
- Runs on every Vercel build (see `vercel.json` `buildCommand`)
- Outputs `build-info.json` with build number (commit count), version, commit hash, branch, build time
- Read by `scripts/build-info-runtime.js` on every page load (fetches the static `build-info.json`; there is deliberately no `/api/build-info` endpoint, since another serverless function would exceed the Hobby 12-function limit)
- Renders at bottom of every page: `Built v1.0.0 #90 · 23 Nov 2026, 11:46:56 (SAST) · commit 777a333`

**To regenerate locally:** `node scripts/build-info.js`

---

## 13. Dependencies

| Package | Version | Purpose |
|---|---|---|
| `@supabase/supabase-js` | `^2.119.0` | Supabase client (backend + browser) |
| `busboy` | `^1.6.0` | Multipart form parsing (file uploads) |
| `resend` | `^3.2.0` | Email delivery |

---

## 14. Deployment Upload Hygiene (`.vercelignore`)

**Added 30 Nov 2026.** Root cause of the Vercel Deployment Storage overflow (100% of the 10 GB free tier on 30 Nov 2026): CLI deploys (`npx vercel --prod`, e.g. by the Hermes QA agent) uploaded the local working directory's Playwright test artifacts - hundreds of `.webm` test videos under `playwright-report/` plus `test-results/` - making every deployment multiple GB. These paths are gitignored, so GitHub (the backup) was never affected; only Vercel CLI uploads included them.

**Fix:** `.vercelignore` now excludes `tests/`, `test-results/`, `playwright-report/`, `coverage/`, `.agents/`, `.appcheck/`, `.github/`, `workspace/` and repeats the `.gitignore` entries (the CLI uses `.vercelignore` instead of `.gitignore` when present, so `node_modules/`, `.env*` etc. must be repeated there). A clean deployment is tens of MB, not GB.

**Rule:** never delete `.vercelignore`; any new local test/build artifact directory must be added to it.

Site media is NOT part of the build problem: the repo holds only ~3 MB of site images (`logo.png`, `assets/photos/`), and user-uploaded media (event posters, application photos/videos) is already stored in Supabase Storage buckets (`events`, `applications`, `videos`), served from Supabase URLs, not bundled in deployments.

**Update, 30 Nov 2026 (second pass).** `.vercelignore` also excludes root-level docs, dumps and dev/test tooling (`*.md`, `*.sql`, `*.csv`, `*.txt`, `*.gs`, utility/test scripts, JS configs) because Vercel serves every uploaded root file publicly: the SQL files exposed the full DB schema, `AUDIT_REPORT.md` listed security findings, `README.md` showed a partial Resend key prefix, and `test-events-ui.js` hardcoded an admin test password. All of these remain in GitHub (the backup); they just are not deployed or served. Same pass: the test sponsor row "Acme Test Sponsor" (logo_url pointed at a non-existent Storage object, showing a broken image on the homepage sponsors strip) was deleted from the `sponsors` table; with no active sponsors the strip shows the "Sponsor logos will appear here soon." placeholder.

---

## 15. Candidate Profile Pages (1 Dec 2026)

**Request:** Eli (1 Dec 2026, WhatsApp voice note): each candidate in the Candidates section should be clickable, opening the information the candidate submitted when joining - "a way to get to know them better" - presented nicely.

**What shipped:**
- New public page `candidate.html` (clean URL `/candidate?id=<uuid>`). Reads the candidate `id` from the query string, fetches `/api/candidates`, and renders the matching profile client-side: headshot, name, city/province, event and talent badges, platform teaser, Instagram link (handle validated to `[A-Za-z0-9._]`, linked to instagram.com), full essay ("Get to know <first name>"), platform section, facts list (occupation, education, height, talent, location, event), full-length photo, and CTAs back to Candidates / Apply. Unknown or missing id shows a friendly not-found state. Same nav, vertical logo, footer, build stamp and fx visual layer as the other pages (`.profile-card` added to the fx pane/entrance selectors).
- Candidate cards on the home page are now whole-card links to the profile (`<a class="candidate-card">`), with a "View profile" affordance and keyboard focus style.
- `/api/candidates` `PUBLIC_FIELDS` extended with `occupation, education, height, talent, instagram, fullbody_url` so the profile page has the get-to-know-you fields. Still 12 Vercel functions (no new endpoint; Hobby limit untouched).

**Public vs private (POPIA):** shown publicly - name, city, province, event, platform, essay, occupation, education, height, talent, Instagram handle, headshot and full-length photos (the pageant publicity material applicants submit for publication). Kept server-side - date of birth, email, phone, street address, emergency contacts, intro video and file metadata; the admin dashboard reads full records through Supabase as before. Eli was told this split in chat (1 Dec 2026) and can ask for more or less to be shown.

**Security while in the area:** candidate and spotlight rendering on the home page previously interpolated applicant-supplied fields (name, essay, platform, photo URLs) into `innerHTML` unescaped - stored XSS via the application form. Both renderers now escape all applicant text and only allow `https:` image URLs; `candidate.html` renders exclusively through `textContent`/validated attributes.

## 16. Admin Candidate Edit + Decline Visibility (1 Dec 2026)

**Request:** Eli (1 Dec 2026, WhatsApp voice note): the admin candidate Edit form must cover every field the candidate submitted, and declining a candidate must remove her from the public site.

**What shipped:**
- `admin.html` `applications` schema now mirrors the real `applications` columns (Section 4): dob, address, city, province, height, occupation, education, instagram, essay, talent, emergency_name, emergency_phone, terms and media_release added; `age` and `location` removed (no such columns; the form never collected them). The Edit modal renders dob as a date picker, height as a number, essay as a textarea, and terms/media_release as checkboxes (saved as real booleans). Saves still route through `/api/admin` `updateRecord`; unchanged fields round-trip, and empty optional fields are still left untouched (a field cannot be cleared to blank from this form - clear it in Supabase if ever needed).
- `api/candidates.js` adds a server-side filter excluding `status IN ('declined','deleted')`. The public gallery, Spotlight and `/candidate?id=` profile pages all read this endpoint, so a declined candidate disappears from all three at once; her profile URL shows the friendly not-found page. The admin dashboard is unaffected (direct Supabase read).

**Live verification (1 Dec 2026):** before the fix, `/api/candidates` returned 14 rows including 2 `declined` and 5 `deleted`. After: 7 rows, none declined/deleted; a declined candidate's profile URL returns the not-found state; approved candidates still render. Admin Edit modal screenshotted showing all fields; a test edit saved and persisted.

---

*END OF SPECIFICATION DOCUMENT*
*Updated with every major change. See `README.md` for functional user guide.*

---

## 17. Event Ticketing (3 Dec 2026)

Requested by Eli (voice note, 3 Dec 2026): sell tickets per event from the event section, with price tiers (VIP, General, and more) set when the event is created, plus a full purchase workflow.

### Design (what comparable sites do, and what we adopted)

Researched patterns (Quicket help centre "Set ticket prices", Howler event pages, Eventbrite ticket classes):

- **Ticket types per event, each with its own price.** Quicket: "Set a price for each paid ticket type ... Early Bird, General Admission, VIP, Adult, Child". Eventbrite calls these ticket classes. → `ticket_tiers` per event, free name + price, unlimited tiers.
- **Quantity stepper per type.** Howler shows each ticket type with a price and plus/minus quantity. → the purchase modal has −/+ steppers per tier (max 10 per tier per order).
- **Optional capacity per type with sold-out states.** → `capacity` column; blank = unlimited; "Sold out" / "N left" shown; enforced server-side against paid orders.
- **One checkout flow: select tickets → your details → review → pay → confirmation with order reference.** → four-step modal on `/events.html`, confirmation email with the `MC-XXXXXX` reference.

### Flow

1. Event cards (homepage + `/events.html`) show **Buy Tickets** when the launched event has at least one active tier. Homepage links to `events.html?buy=<eventId>`, which auto-opens the ticket modal.
2. **Step 1 - Tickets:** tier list with description, price, availability, quantity steppers, live total.
3. **Step 2 - Details:** full name, email (required), phone (optional), terms checkbox (required, POPIA).
4. **Step 3 - Review & Pay:** order summary + simulated-payment notice + Confirm.
5. **Step 4 - Confirmation:** order reference plus **one unique ticket code per seat** (`T-XXXXXXXXXXXX`, 72 bits random) each with a QR code; buyer confirmation email lists the codes with links; admin notification email via Resend.

### Payments: simulated until keys arrive

No real payment gateway is connected. Every order is stored with `payment_provider = 'simulated'` and marked `paid` immediately; the review step tells the buyer no charge is made. The data model and flow are gateway-ready: replacing the simulated step with Paystack/iKhokha only changes the confirm step and adds a webhook to mark orders paid.

### Hardening (3 Dec 2026, second voice note)

- **Unique ticket per seat.** Every purchased unit creates a `tickets` row with an unguessable code. The order reference only identifies the order; entry requires a ticket code.
- **Venue capacity.** `events.venue_capacity` is asked at event creation. Server-side validation (create + edit) requires every tier to have a capacity when a venue capacity is set, and the sum of tier capacities may not exceed it.
- **No overselling.** `purchase_tickets` RPC runs the whole purchase in one transaction: locks the event and tier rows, re-checks paid counts under the lock, then writes order + items + tickets. Concurrent purchases serialise on the locks.
- **Duplicates / fraud.** The checkout generates an idempotency key per modal session (`ticket_orders.idempotency_key`, unique): retries and double-submits return the original order. One email address may hold at most 10 paid tickets per event.
- **Buyer cancellation.** `/manage.html` (reference + email, both must match) shows the order and offers cancellation: full simulated refund up to 7 days before the event (`cancel_order` RPC), after which it asks the buyer to contact us. Cancellation marks the order `refunded` and voids its ticket codes; buyer + admin are emailed.
- **Door redemption.** Admin **Door Check** sub-tab: enter or scan a code, `check_in_ticket` marks it used exactly once; a second scan shows "Already used at <time>"; cancelled/refunded tickets are rejected. Public `/ticket.html?c=CODE` (what the QR encodes) shows event, tier and valid/used/cancelled with no buyer PII.

### Admin

- Event create/edit forms include the venue-capacity field and the tier editor (name, price in Rand, capacity, description; removed tiers are deactivated to preserve order history).
- **Ticket Orders** sub-tab (Events group): orders with buyer, tickets, total, payment provider, status; stats show total orders, paid count and simulated revenue; actions Mark Paid / Mark Refunded / Cancel Order (`/api/admin` `updateStatus`).
- **Door Check** sub-tab (Events group): single-use ticket redemption via `/api/admin` `doorCheck`.

### Extras (3 Dec 2026, Eli: "all")

- **Sales cutoff.** `events.sales_cutoff_hours` (admin create/edit form): online sales close that many hours before the event starts; after the cutoff (and in all cases after the event starts) `purchase_tickets` rejects with an "enquire at the door" message. Blank = sales open until the event starts.
- **Attendee names.** The checkout asks for one attendee name per ticket (first defaults to the buyer); stored as `tickets.attendee_name`, shown in the confirmation email, the ticket cards, Manage My Tickets and the Door List.
- **Partial cancellation.** `/manage.html` lists every ticket with its own **Cancel this ticket** action (`cancel_ticket` RPC): the ticket is voided, a proportional share of any promo discount is refunded (`ticket_orders.refunded_cents` accumulates), and the order closes to `refunded` when its last ticket is cancelled. Whole-order cancellation still works.
- **Promo codes.** `promo_codes` table (code, optional event, percent or Rand amount off, optional max uses, active flag). Admin **Promo Codes** sub-tab adds/deactivates codes; the review step has an **Apply** box (`price_check` RPC quotes the discount before purchase); `purchase_tickets` validates and redeems atomically (uses counted under a row lock).
- **Waitlist.** Sold-out tiers offer **Join the waitlist** (name + email, `ticket_waitlist`, one entry per email per tier). When a cancellation frees a ticket in that tier, everyone waiting is emailed automatically (`take_waitlist_notifications`, each entry emailed once). Admin **Waitlist** sub-tab lists entries.
- **Ticket transfer.** Manage My Tickets **Transfer** re-assigns one valid ticket to a new attendee name + email (`transfer_ticket` RPC); the new attendee is emailed the code and QR link. The code stays the same, so door redemption is unaffected; transfers of used/cancelled tickets are rejected.
- **Printed door list.** Admin **Door List** sub-tab (`/api/admin` `doorList`): pick an event, load all valid tickets (attendee, tier, code, already-in status) and **Print** a clean A4 list with tick boxes for venues with no signal.
- **POPIA retention.** Privacy policy Section 10 documents the rule: buyer/attendee names, emails and phones are anonymised 24 months after the event (order amounts and ticket codes are kept for accounting; waitlist entries deleted). Implemented by the `anonymize_ticket_buyers` RPC (service role), run periodically by an admin until a scheduler is connected.
- **Wallet passes: not included.** Apple Wallet passes require a paid Apple Developer account ($99/yr) and Google Wallet requires issuer onboarding, so neither is free today. The QR ticket page and codes serve the same purpose until the organisation has those accounts.

### End-to-end test fixes (11 Dec 2026)

Found by a full pass against build #172 (public pages plus every admin tab, signed in as the tester admin). Seven real defects fixed:

- **Door Check, second scan.** A ticket already used showed the green **ADMITTED** banner again, because the screen treated any `checked_in` result as a fresh admission. The database was always correct (`check_in_ticket` marks a ticket used once and returns "Already used at …"), so this is the message and the branch: a first scan shows **ADMITTED**, a repeat scan shows the time it was first used in amber with "do not admit again".
- **Door List event dropdown.** Every event read "(TBA)" because the cached event list only carried id and name. The cache now selects `event_date` and the dropdown shows the real date.
- **Phone validation.** The Apply form, the Venue Partner form and the event interest form accepted anything as a phone number ("12345", "abc-not-a-number"): the inputs were `type="tel"` with no rule, and the API stored whatever arrived. One rule now lives in `lib/validatePhone.js` (9-15 digits, optional leading +, common punctuation allowed, repeated single digits refused) and is enforced twice: in the browser before submitting, and in `/api/submit`, `/api/organizers`, `/api/interested_parties` and `/api/event-interest` before anything is stored or emailed. Phone stays optional where it was optional.
- **Event interest form had no name.** "Tell Me More" collected an email, an optional phone and a message, so the admin list could not say who was interested. The modal now asks for a required full name, the API requires it, and the admin Event Interest List shows **Name** and **Phone** columns by default.
- **Missing confirmations.** The Venue Partner confirmation appeared and hid itself after three seconds; the interest modal closed itself two seconds after success. Both now stay on screen with the button reset, matching what Contact and Apply already do.
- **Column resize.** Handles were present on every admin table but dragging them changed nothing: the table used the default auto layout with `width: 100%`, so the browser redistributed the space and the width set by the drag was ignored. The first resize (or the first load with saved widths) freezes the current column widths and switches the table to a fixed layout, so the drag takes effect and the saved width is honoured on reload.
- **Stale tab counts.** The statistics cards were only rewritten by the branches that knew about them, so switching from Event Interest List to Promo Codes left "Total Subscriptions" and its number on screen. Every card is now reset before the per-table branch, and Promo Codes and Waitlist have their own labels.

Reported during the same pass and re-tested as **not defects**, recorded here so they are not "fixed" later:

- The six forms on the home page are the six per-event join forms, one per event card, not duplicate copies of the contact form. No duplicate element IDs were found in the page.
- Newsletter Subscribe already returns a visible success or error message from `/api/subscribe`; the earlier report came from clicking a different Subscribe button on the page.

Known and deliberately not changed (product decisions for Eli): the "Register Interest" button opens a "Join the Waitlist" modal and saves an event registration; promo codes cannot be edited, deactivated or deleted in admin; contact messages are email-only with no database row or admin screen.
