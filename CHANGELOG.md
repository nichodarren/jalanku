# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (`0.x` until the first stable release).

Each release PR moves entries from **Unreleased** into a new version section; categories: *Added, Changed, Deprecated, Removed, Fixed, Security*.

## [Unreleased]

### Added
- JakLapor replication, part 1 (CR #120): new `tindak_lanjut` (follow-up) status. Officers submit a follow-up with an after-repair photo and an optional comment instead of closing reports themselves; Admin validates it (accept → done, or return to in progress with a reason) from a new "Tindak lanjut" segment on `#/admin` (`GET /api/admin/tindak-lanjut`, `POST /api/admin/laporan/{nomor}/validasi`).
- Officers can set an estimated completion date (`POST /api/petugas/laporan/{nomor}/estimasi`); it appears as an "Estimasi selesai" entry in the report timeline.
- Reporters can reopen a done report (done → in progress, with a reason); the UI follows with citizen ratings.
- JakLapor replication, part 2 (CR #120 R2–R6): the report flow has four steps (photo → location → details → review). The location step offers "same as photo location" / "set location myself", shows the street address from OpenStreetMap Nominatim (server-side, at most one request per second, cached), and takes an optional landmark (≤ 100 characters). The description is required (20–2000 characters) with writing tips and phrase chips. The review step shows the "Jalan" category, a Public (default) / Private choice, and a required declaration that the report is true; Send stays locked until it is ticked.
- Private reports are visible only to the reporter, Admin, and officers of the responsible agency: they are hidden from the map, not offered as duplicates, cannot be supported by others, and their photos are never cached publicly. They still count in aggregate statistics.
- JakLapor replication, part 3 (CR #120 R7–R9): the centre Lapor button opens a "Laporan Warga" landing page (create a report, a how-to sheet for first-time reporters, and links to explore). A new community feed `#/umpan` (`GET /api/laporan-warga`) lists public reports "near you" (within 5 km) or "latest", with Support and Save actions. Saved reports (`PUT`/`DELETE /api/laporan/{nomor}/tanda`, `GET /api/saya/ditandai`) appear under a new "Ditandai" segment of the renamed "Aktivitas" page; saves are deleted with the account.
- JakLapor replication, part 4 (CR #120 R10–R13): after a report is done, its reporter can rate the repair (1–5 stars, optional comment, once; `POST /api/laporan/{nomor}/penilaian`) or choose "Belum beres" to reopen it with a reason (`POST /api/laporan/{nomor}/buka-ulang`; not after rating). The rating appears on the report page without identity. The report page shows the history newest first (three entries, then "see all"), the agency name on officer entries, an "officer comment" label, follow-up photos inside their entry, a copy-number button, and Save. The reporter tab bar follows JAKI: Beranda · Aktivitas · Lapor · Kabar · Akun. The privacy policy covers saved reports and ratings.
- Migrations can opt out of foreign-key enforcement with a `-- fk: off` first line, so a table can be rebuilt without cascading deletes; the runner checks `PRAGMA foreign_key_check` before committing.

### Changed
- `POST /api/laporan` now requires `keterangan` (20–2000 characters) and `pernyataan=true`, and accepts `detail_alamat` and `visibilitas`; `POST /api/lokasi` returns `alamat`. The privacy policy mentions Nominatim and private reports.
- The progress tracker has six steps (Dikirim, Diperiksa, Diteruskan, Proses, Tindak lanjut, Selesai); after-repair photo checks (BR-08, US-31) now happen at the follow-up step; notifications cover follow-up, return and reopen.

### Fixed
- The officer "Kirim tindak lanjut" form no longer overflows the screen on phones: the file input shrinks to the width of the sheet. The close button of every sheet is round again instead of oval.

## [1.0.0] - 2026-12-17

### Added
- Modular-monolith foundation: `core` (config, SQLite with per-module migrations, in-process events, errors, security headers, CSRF guard, rate limiting, file storage) and ten feature modules with contract-complete stubs.
- Locked contracts: OpenAPI and module public-interface snapshots in `app/kontrak/`, enforced by architecture tests.
- Report domain (`laporan`): numbering, status machine, timeline, supports, visibility rules, public detail endpoint.
- Build-free PWA shell with hash router, shared UI helpers, Leaflet base map, and per-module pages.
- CI (lint, format, architecture, tests with coverage, dependency audit, JavaScript syntax), Dependabot, issue/PR templates, CODEOWNERS.
- Community files: README (EN/ID), CONTRIBUTING, SECURITY, CODE_OF_CONDUCT.
- Status transition preconditions (BR-03): Admin verification requires a damage level, rejection requires a reason (≥ 5 chars), merging requires an active parent report, appeals are allowed once and only against AI rejections, and closing as done requires an after-repair photo when configured (TS-02).
- Region data preparation: normalises district names and builds a local GeoJSON of the 42 districts in the five Jakarta administrative cities (TS-04, #16); `python -m jalanku.modules.wilayah.data.setup_wilayah` downloads the source boundaries with a pinned SHA-256 and runs it (#17).
- District, city and Sudin Bina Marga lookup from coordinates using an STRtree spatial index; points on shared borders resolve deterministically, and missing or corrupt region data returns 503 (US-07, #17).
- Map data endpoint `GET /api/peta` with `aktif` and `riwayat` modes and multi-value city/level filters (US-15, US-16, #18).
- Clustered bubble map pages `#/peta` and `#/riwayat`: colour by damage level, worst-level cluster colour, filters, live summary, legend, district boundaries and a SIMULATION badge (US-15, US-16, #20).
- Officer dashboard API `GET /api/petugas/laporan` scoped to the officer's region, and status updates to in progress / done with an after-repair photo (US-18, US-19, #37).
- Officer page `#/petugas`: per-status summary, filter, map, "start work" action, and a "mark done" form with camera photo and note (US-18, US-19, #40).
- Report detail page `#/laporan/:nomor`: before/after photos, timeline labelled by actor, responsible agency with its official channel, a small map, a SIMULATION badge and a friendly 404 (US-17, #35).
- Tamper-evident audit trail: each timeline entry stores a SHA-256 hash chained to the previous entry; `GET /api/laporan/{nomor}/jejak` recomputes the chain and also checks that its last entry matches the current status; the detail page shows a "verified history" badge (US-32, BR-09, #36).
- In-app notifications: reporters and supporters receive a message when a report's status changes (excluding the reporter's own actions and users who opted out), with list, mark-as-read, and `GET`/`PUT /api/notifikasi/pengaturan` endpoints and a `#/kabar` page; notifications are deleted with the account (US-25, #38).
- When a report is merged, its supporters and reporter become supporters of the parent report in the same transaction, keeping the original support time and never making the parent's reporter a supporter of their own report; new public function `laporan.jumlah_dukungan_massal` counts supports for many reports in one query (CR #23, #34).
- OpenStreetMap tile proxy `GET /api/tile/{z}/{x}/{y}.png` limited to zoom 10–19 inside the Jakarta bounding box, with PNG validation, a 7-day disk cache and per-client then global rate limits (#22, #31, #39).
- `JALANKU_PROXY_TEPERCAYA` setting so the server reads the real client IP behind a trusted reverse proxy (default `127.0.0.1`) (#39).
- Admin moderation queue `GET /api/admin/antrean` with verify, reject (reason of at least 5 characters) and merge actions (US-12, #10).
- Per-Sudin statistics `GET /api/statistik?hari=` and a public `#/statistik` page: reports per status, median hours to start and to finish shown only when n ≥ 5 (BR-04), and the share of reports decided by AI (US-23, #70).
- Account flow: sign-up with mandatory privacy consent, a one-time email verification link valid for 24 hours (token stored hashed), resend, and sign-in with argon2id passwords and at most 10 failed attempts per IP per 15 minutes (IP stored hashed), with sign-up, sign-in and verification forms (US-01, #79).
- `python -m jalanku peran EMAIL admin|petugas|pelapor [--instansi ID]` changes a user's role from the command line; the change applies immediately to active sessions (US-01, CR #51, #79, #81).
- Report submission `POST /api/laporan`: 1–3 photos, region lookup, duplicate check within 25 m, AI check, and a limit of 10 reports per hour (US-03, #53).
- Location preview `POST /api/lokasi`: district and responsible Sudin, a pin confirmation when GPS accuracy is worse than 50 m (BR-01), and active reports within 25 m offered for support, without identities or photos (US-04, US-09, #54).
- Supporting an active report with `POST /api/laporan/{nomor}/dukung`: one support per account, never one's own report, rate-limited (US-10, #55).
- "My reports" `GET /api/saya/laporan`, newest first, with the first photo and whether an appeal is still possible (US-11, #56).
- Three-step report page `#/lapor` (photo with AI preview, location from photo EXIF, phone GPS or a pin, then submit) and the `#/saya` page, with SP4N-LAPOR! guidance outside Jakarta, an offer to support a report within 25 m, and a safety note before the first report (US-03, US-04, US-08, US-09, US-11, #72).
- The report detail page records an anonymous `buka_status` event for hypothesis metric A3 (US-24, #80).
- Per-report AI decision from per-photo results following BR-07: the damage level follows the most severe accepted photo, and reports go to the Admin queue while the model is off (US-06, #95).
- Admins can edit an agency's official channel with `PATCH /api/admin/instansi/{id}` and the `#/admin/instansi` page; links must be http(s), saving without changes leaves the record untouched, and every change is logged with the old and new values (US-26, #82, #100).
- Reporters can delete their account with `DELETE /api/akun/saya`: the account becomes an anonymised tombstone, sessions and tokens are removed, reports stay without a link to the person, and supports and notifications are deleted; the deletion event is published exactly once (US-02, #85, #101).
- Officers can sort their list by the BR-05 priority score (`urut=prioritas`); the score and its formula are shown on the officer page (US-20, #88).
- Production Dockerfile and a CI workflow that builds the image and smoke-tests the health check and data volume (TS-03, #64).
- `python -m jalanku backup` writes a SQLite snapshot and the photos into a ZIP archive under `<JALANKU_DATA>/backup/` (TS-03, #87).
- `python -m jalanku pulihkan ARSIP` restores a backup into an empty data folder and `backup --simpan N` keeps only the newest archives; `app/compose.yaml` runs the app with a daily backup, `app/OPERASIONAL.md` is the runbook, and CI now checks ≥ 70% coverage for the four core modules plus restart persistence and restore in the container (TS-03, #49).
- Reporters can appeal an AI rejection once per report with `POST /api/laporan/{nomor}/banding`; the report returns to awaiting verification at the top of the Admin queue, and other users get 404 so the rejection does not leak (US-13, #65).
- `POST /api/statistik/kejadian` records anonymous `buka_status` events (no user id, at most 30 per minute per IP), and `GET /api/statistik` gains an optional `metrik_a3` field with the share of reports opened by their reporter and the average support per report (US-24, FR-STAT-02, #96).
- Browser system tests in `app/tests/sistem/` (`pytest -m sistem`, not part of CI): axe-core WCAG 2.2 AA on 16 core pages per role in light and dark at 390 and 1280 px, reflow at 320 px, and the main flows with the real CSP (keyboard map, sheets, reporting, out-of-area US-08, supporting from detail, Admin queue, offline). axe-core 4.14.1 is vendored under MPL-2.0.
- Admin AI performance page `#/admin/ai`: share of reports decided by AI, Admin–AI agreement, appeals granted and level corrections from `GET /api/admin/ai/metrik`, plus a labelled-photo zip without reporter identity from `GET /api/admin/ai/ekspor`; sample data is excluded (US-22, #92).

### Changed
- Visual design v2 "Aspal & Marka" (asphalt black + Indonesian road-marking yellow), building on the navigation and home page proposed in #114:
  - home page `#/beranda` as the first tab: illustrated header, city-wide status counts, shortcuts, the signed-in citizen's latest report with a status tracker, and the most severe reports; "Lapor" is a raised yellow button in the middle of the tab bar for guests and citizens; My reports opens from the home and account pages with a back button;
  - new "Marka J" app icon, Plus Jakarta Sans (OFL, full licence text included), theme-aware inline SVG illustrations (empty states, report flow, success screen) instead of image files, and yellow used only as a fill, never as text on light backgrounds;
  - a five-step status tracker (sent, checked, forwarded, in progress, done) replaces status paragraphs on the detail page, the home page and the report confirmation screen; rejected reports stop at "checked" with the reason shown, merged reports link to the parent report;
  - map panel floats above the tab bar; the legend counts reports in progress; marker meanings, the "verified reports only" note, the SIMULATION note and map sources sit behind one (i) button;
  - detail page facts (supports, report date, checked by) in one three-column strip; explanations of supporting and of the verified history open from (i) buttons; the timeline lists only steps that happened;
  - Admin verify buttons carry the status glyph instead of two identical yellow buttons; the officer priority formula and the statistics reading notes open from (i); the DATA UJI/SIMULASI label stays visible (BR-04);
  - about 40% fewer words visible on the main screens (1,331 to 791 on eleven screens), rechecked with axe-core `wcag22aa` on 16 pages for four roles at 360 and 1280 px in light and dark mode.
  The privacy page names every place where photos are public, and the display-name help text no longer suggests names are shown publicly.
- Report descriptions longer than 280 characters are now rejected instead of silently truncated (TS-02).
- On screens narrower than 720 px the main menu becomes a fixed bottom bar; the active item is marked with `aria-current` and scrolled into view (#32, #39).
- Redesigned the whole interface after Apple's Human Interface Guidelines and rechecked it against WCAG 2.2 AA (axe-core `wcag22aa`: 0 violations on every core page, light and dark, 390 and 1280 px):
  - design tokens for light, dark and increased-contrast themes using Apple system colours in their increased-contrast variants, a system-font type scale, 4 px spacing, continuous radii, layered shadows and a frosted-glass material whose opacity is computed for the worst case;
  - a floating glass tab bar with at most five destinations per role and no overflow menu (replaces the "Lainnya" panel from #98); "Lapor" is an action button on the map, in My reports and in the wide-screen header, not a tab;
  - full-screen map with an Aktif | Selesai segment, glass map controls, keyboard-operable markers, neutral numbered clusters with a severity ring, and one non-modal panel that switches between summary + legend, a report preview and an accessible list view; filters open in a bottom sheet;
  - report flow in three steps ("Langkah N dari 3") with separate camera and gallery buttons, per-photo AI hints, a fixed centre pin, a "check your answers" summary and a designed confirmation screen with the report number and what happens next;
  - report detail with a swipeable photo gallery (before | after), a next-actor status note, iOS-style info rows, directions link and a status timeline that also shows upcoming steps; signed-in citizens can now support an active report directly from its detail page (US-10), guests are invited to sign in;
  - Admin queue (#67, #68) restyled with the shared components: photos open full size, reject/forwarding package/correction forms open in sheets, and focus moves to the next report after each decision;
  - status and damage level always shown as colour + icon + label with the same badges on every page; skeleton loading, empty states, error states, an offline banner that says when the data on screen was last loaded, network errors in Indonesian instead of the browser's "Failed to fetch", and a permanent live region for announcements;
  - a keyboard hint on the map that appears only when the map or a marker has keyboard focus; module cards keep visible borders in Windows high-contrast (forced colours) mode; the officer sort control wraps at 200% text;
  - Lucide icons (ISC) as an SVG sprite, a new app icon with PNG and maskable icons for installation, and service-worker caching of static files for offline start;
  - interface copy now addresses users as "Anda", with labels in sentence case and without "silakan/mohon/tolong" (also in server messages), guarded by a test.
- `python -m jalanku contoh-data` stops with a clear message and exit code 1 when region data has not been set up (#33).
- CI prepares the region GeoJSON before running tests (TS-03, #19).
- Setup docs (README, CONTRIBUTING, PR template) now include the region data step and use the `Closes #N` keyword so issues close automatically (#42).
- The map endpoint fetches support counts for all points in one query instead of one query per report (CR #23, #94).
- The `dev` extra includes `pytest-playwright` for browser system tests, which run separately with `pytest -m sistem` and are excluded from the default test run (#69).

### Fixed
- Bug and change-request issue templates did not appear because comma-containing labels were unquoted (#30).
- Base map tiles were blocked by OpenStreetMap ("Access blocked") in Codespaces; tiles are now served through the proxy and the CSP allows images only from the app itself (#22, #31).
- Rejection notifications now go only to the reporter, not to supporters, so a rejected report no longer leaks through a notification link (BR-06, US-25, #58).

### Security
- Report photos are validated by content (JPEG/PNG/WebP only, max 10 MB), re-encoded as JPEG ≤ 1 MB, and stripped of all EXIF metadata including GPS before storage (TS-02).
- Photos of non-public reports (awaiting verification, rejected) are served with `Cache-Control: private, no-store`; photos of public reports with `public, max-age=86400` (BR-06, TS-02).
- Report visibility (BR-06) is covered by a full status × viewer test matrix for details, photos and AI results; a report whose reporter account was deleted is visible only to Admin (TS-02).
- Sign-in takes the same time whether or not the email is registered, closing an account-enumeration timing gap (US-01, #86).
