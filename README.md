# THE WORLD — Thursday 3 December 2026

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/Ajot00/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/Ajot00/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A program that draws the front page of **THE WORLD** for Thursday 3 December
2026 — 45 dated stories across 12 regions, a labelled world map, a UTC
timeline, and a genuine date-check panel — and writes it to
`/output/entry.png`.

Built for the [news-image-20261203](https://make.fun/c/news-image-20261203)
bounty on [make.fun](https://make.fun).

## How it works

`main.ts` (Node 22, standard library only, no network) draws the page from
baked-in data and encodes the PNG itself:

- `content.json` — every word on the page: masthead, stats, timeline, pins,
  6 featured stories, 37 briefs, 2 sports score rows, date-check, sources.
- `atlas.bin` + `atlas.json` — Liberation Serif glyphs rasterised at build
  time by `gen_atlas.py` (PIL) at the exact layout sizes.
- `main.ts` blits the glyphs, draws the vector scenes (tanker, Kyiv skyline,
  Nepal mountains, Capitol silhouette, ballot box, Bitcoin coin) and the
  dot-matrix world map, then writes a deterministic PNG.

Run it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Two runs write identical bytes. Output is 1024×1024, ~200 KB (limit 1 MiB).

## The day in one line

Iran tanker hits a mine in Hormuz · Russian strikes kill 25 in Ukraine ·
Nepal declares 3,915 missing flood victims dead · Congress passes the Epstein
files act · PP and Vox agree to talk government in Spain · Bitcoin sinks to
a two-year low near $52,000.

## Sources

Every story is dated in `LEDGER.md` with its source. Figures are defined once
in `content.json` and rendered identically everywhere on the page.
