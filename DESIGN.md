# THE WORLD — news-image-20261203

**Bounty:** news-image-20261203, $100, FREE, top 50 paid.
**Entries close:** 2026-12-05T00:00:00Z (5 Dec 07:00 WIB).
**Paper:** THE WORLD — Thursday 3 December 2026. **Cut-off: 15:00 UTC, 3 Dec 2026.**

## What wins (T1 post-mortem of The Sunday Globe, 29 Nov — final 55.55%)

Readability was praised in all 6 judge calls, but the entry LOST to 40–48-story
entries with 12–13 labelled regions, UTC timeline, location map and source tags.
Defects named: illegible pin map, garbled cricket panels, bad date-check entries.
Lever: **BREADTH WITH LEGIBILITY** — ~45 dated stories across 12+ labelled
regions, UTC timeline, location map with labelled pins, source/confidence tags,
decisive figures as LARGE display stats, 300px transcription gate.

## This entry

- **45 stories, 12 regions** (6 featured + 39 briefs; briefs include 2 full-width
  sports score rows). Every story first reported 3 Dec 2026; see LEDGER.md.
- **Masthead + dateline:** THE WORLD — THURSDAY 3 DECEMBER 2026.
- **Display stats:** 25 killed in Ukraine strikes · 3,915 Nepal missing declared
  dead · $52,000 Bitcoin two-year low. One figure, defined once in `content.json`,
  rendered identically in stat strip, headline and ledger.
- **Map:** dot-matrix equirectangular world map with 8 numbered red pins
  (Madrid, Kyiv, Kathmandu, Gaza, Washington, Hormuz, Paris, Montevideo) +
  legend line. **v2:** pins are red discs with the white number inside, on a
  pale-tint panel with an ink border.
- **UTC timeline:** 6 grounded entries (06:20 / 09:30 / 10:30 / 12:07 / 15:00 /
  20:00 UTC).
- **Featured:** 3 hero cards (Iran tanker, Ukraine, Nepal) + 3 cards (Epstein
  Act, Spain talks, Bitcoin), each with a procedural vector scene, kicker chip,
  REPORTED chip, 2-line headline, 2-line summary.
- **Briefs:** 3 columns, region headers, headline + REPORTED/CLAIM tag on every
  story. CLAIM used once (Trump–Nvidia stake, single-source report).
  **v2 (3 Dec): 2 wide columns, 18px bold, region labels inline as a red
  "REGION · " prefix on each group's first brief — same 37 briefs, now
  readable at 300px (verified by eyeball at 300px).**
- **Date-check panel (genuine):** 4 real exclusions — Mauritania boat (1 Dec),
  Premier League Matchweek 13 (2 Dec), Spain vote (29 Nov), Nepal floods
  (26 Aug) — plus the checked-at line.
- **Footer:** sources line + THE WORLD · THURSDAY 3 DECEMBER 2026 · PAGE 1
  (footer year = masthead year, 2026).
- **Classic serif ONLY:** Liberation Serif (Regular/Bold) throughout, via a
  build-time glyph atlas. No sans anywhere.

## How the program works

`main.ts` (Node 22, stdlib only) draws the page from baked-in data:

- `content.json` — all text: masthead, stats, timeline, pins, 6 featured
  stories, 37 briefs, 2 sports rows, date-check, sources, footer.
- `atlas.bin` + `atlas.json` — Liberation Serif glyphs rasterised at build time
  by `gen_atlas.py` (PIL) at the exact layout sizes (58/46/26/18/17/14/13/12/11/10/9).
  `main.ts` blits glyph bitmaps, draws vector scenes (tanker, Kyiv skyline,
  Nepal mountains, Capitol silhouette, ballot box, Bitcoin coin), the dot-matrix
  map, and encodes PNG with `node:zlib` (per-row filter choice, level 9).
- Deterministic: no clock, no randomness, no network. Two runs write identical
  bytes (verified: same sha256).

## v2 fix (3 Dec, user order "Perbaiki brief 300px + terlalu simple")

- **Briefs: 2 wide columns, 18px bold** (was 3 narrow columns, 12px).
  Font-size test rendered at 300px: 12px = mush, 16px = weak, 18px = reads,
  20px = clear. 18px in a 480px column fits every headline on one line
  (longest: "NORTH AMERICA · US layoffs hit 75,321 in November · REPORTED").
  Region labels are INLINE: the first brief of each region carries a red
  "REGION · " prefix — no separate header lines, which is what buys the
  vertical room for 18px type at the same 37-brief count. (A short red tick
  above each group was tried first and REMOVED: with 19px leading there is no
  gap between lines, so the tick struck through the region name.)
- **Richer furniture, same serif:** numbered section labels (01 map, 02
  timeline, 03 top stories, 04 briefs); map panel with pale tint + ink
  border; pins are red discs with the white number INSIDE; timeline has a red
  vertical rule with a dot per entry; stat strip gets a red rule underneath;
  briefs heading gets an ink rule above it.
- **Hero/card summaries shortened to one line each** (13px hero, 12px card) so
  the bigger briefs fit: same facts and numbers, fewer words.
- **Bitcoin scene fix:** the "-14%" label + down arrow moved to the lower half
  of the scene — they overlapped the REPORTED chip at 28px scene height.
- Counts unchanged: 45 stories (6 featured + 37 briefs + 2 sports rows),
  12 regions, 6-item UTC timeline, 8 pins, 4-item date-check, REPORTED on
  every story, CLAIM once (Trump–Nvidia).

## Verification (v2 session)

- Double run byte-identical: sha256 `a750e352972715aa49c0cc4609940d7eb236f81b4411927ec0e9b3a92a227c31`
- Size 239,151 bytes (limit 1,048,576); dimensions 1024×1024.
- Runtime ~0.7 s per run (limit 60 s).
- Viewed at full size AND at 300 px: briefs now read at 300 px (every headline
  + region prefix + REPORTED tag decipherable); masthead, stats, hero
  headlines, map, timeline as before. Column heights 361 / 342 px (limit 361).
- No typos found; numbers reconciled in LEDGER.md (unchanged).

- Double run byte-identical: sha256 `043582390283e7eb36e2b299d25250b0b323625c47c1c1f9a58dd59373dee260`
- Size 203,517 bytes (limit 1,048,576); dimensions 1024×1024.
- Runtime ~1.4 s per run (limit 60 s).
- Viewed at full size and at 300 px: masthead, stats and hero headlines read at
  300 px; briefs legible at full size; no garbled text, no typos found.
- Column heights 238 / 224 / 210 px (limit 240).

## Reconciliation (conflicts found, resolved in LEDGER.md)

- Nepal total toll: 5,366 (BBC/ANI) vs 5,379 (Seoul Economic Daily) — the paper
  prints only the reconciled 3,915 / 3,292 / 623 and never a total.
- Bitcoin 24h move: −14% (Investopedia) vs −10% (Newsquawk) — prints −14% only.
- Salesforce move: −9% (Investopedia) vs −10% (Newsquawk) — prints −9% only.
- Snowflake move: +6% vs +8.5% — prints no move %, only product revenue +45%.
- Spain PP seats: Reuters 3 Dec says 134 (the 29 Nov figure 132 was corrected).

## Files

- `main.ts` — the program (entrypoint).
- `content.json` — all baked-in text data.
- `atlas.bin`, `atlas.json` — glyph atlas (Liberation Serif).
- `gen_atlas.py` — build-time atlas generator (PIL; not run by the grader).
- `LEDGER.md` — dated story ledger with sources + reconciliation notes.
- `DESIGN.md` — this file.
- `README.md` — repo readme with live make.fun badges.
