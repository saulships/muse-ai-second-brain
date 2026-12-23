<div align="center">

# muse-ai-second-brain

**A second-brain Space template for Muse — send this repo to your Muse, it builds the Space and seeds it from your memory.**

[简体中文](README.zh-CN.md) · [Live preview](https://saulships.github.io/muse-ai-second-brain/) · [Install guide](INSTALL.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/saulships/muse-ai-second-brain)](https://github.com/saulships/muse-ai-second-brain/releases)
[![CI](https://github.com/saulships/muse-ai-second-brain/actions/workflows/ci.yml/badge.svg)](https://github.com/saulships/muse-ai-second-brain/actions/workflows/ci.yml)
[![Pages](https://github.com/saulships/muse-ai-second-brain/actions/workflows/pages.yml/badge.svg)](https://saulships.github.io/muse-ai-second-brain/)

<img src="assets/screenshot-notes.png" width="200" alt="Notes">
<img src="assets/screenshot-graph.png" width="200" alt="Knowledge graph">
<img src="assets/screenshot-inbox.png" width="200" alt="Pending inbox">
<img src="assets/screenshot-ask.png" width="200" alt="Ask with sources">

</div>

Most knowledge-base templates ship empty folders and wait for you to fill them. This one ships a working Space plus everything your Muse needs to rebuild it in your account — then populate it from what your Muse already knows about you: goals, projects, materials and preferences, turned into evidence cards you can search by symptom, follow through wikilinks, and reuse in real work.

## Quick start

Send your Muse this one line:

> Read https://github.com/saulships/muse-ai-second-brain and build me this second-brain Space, then seed it from my memory following SEED-FROM-MEMORY.md.

Your Muse reviews the code first (no network calls, no secrets, no dependencies), builds the full-stack Space from `SPEC.md` + `space/`, runs the acceptance checklist in `INSTALL.md`, and only then asks what it may seed from your memory. Sensitive material is never imported without your confirmation.

No Muse handy? [Open the live preview](https://saulships.github.io/muse-ai-second-brain/) or run it locally:

```bash
node scripts/serve.js   # then open http://127.0.0.1:4173/space/
npm test                # core + action tests
```

## Features

| | |
| --- | --- |
| **Knowledge graph** | Obsidian-aligned force graph (Canvas2D + Web Worker, zero dependencies): wikilink edges, unresolved dashed nodes, 1–5 hop local graphs, topic colours, live physics panel |
| **Wikilinks & backlinks** | `[[Target]]`, aliases, headings, block refs, embeds; grouped backlinks, unlinked mentions, rename with link update, click a dead link to create it |
| **Pending inbox** | Cards your Muse writes wait for your confirmation before joining the library, graph and counts |
| **Ask, with receipts** | Answers only from your own notes, with numbered excerpts and clickable sources; refuses when there is no evidence |
| **Health check** | Orphans, broken links, untagged, stale and near-duplicates — every finding has a one-tap fix |
| **Search** | BM25 with alias expansion, hit reasons and snippets; `tag:` / `topic:` / `is:` filters |
| **Data & backup** | JSON/Markdown import & export, snapshots with restore, trash with restore |
| **Seeded from memory** | `SEED-FROM-MEMORY.md` turns what your Muse knows into evidence cards, behind consent gates |

## How it works

Capture in the moment → evidence card (verbatim text + source) → find it by symptom, not by folder → check the original → follow its wikilinks → confirm reuse. The north-star metric: of your last ten real deliverables, how many used evidence older than seven days?

## Repository layout

| Path | What it is |
| --- | --- |
| `SPEC.md` | Complete Space specification: data model, actions, pages, UI numbers, acceptance checklist |
| `INSTALL.md` | Step-by-step build instructions for the receiving Muse |
| `SEED-FROM-MEMORY.md` | How your Muse turns memory into evidence cards — with consent gates |
| `space/` | Reference implementation: client UI, core logic, server actions, schema |
| `space/demo/` | 8 generic demo notes, clearly marked, clearable in one tap |
| `scripts/` · `tests/` | Local preview, data verification, core + action tests |

<details>
<summary><b>Detailed feature notes (version history)</b></summary>

## How to install

Send your Muse this one line:

> Read https://github.com/saulships/muse-ai-second-brain and build me this second-brain Space, then seed it from my memory following SEED-FROM-MEMORY.md.

Your Muse will review the code (no network calls, no secrets, no dependencies), create a full-stack Space from `SPEC.md` + `space/`, publish the actions, run the acceptance checklist in `INSTALL.md`, and only then ask what it may seed from your memory. Sensitive material is never imported without your confirmation.

## What you get

- **Knowledge graph (v0.9, Obsidian-aligned)** — Still Canvas2D + Web Worker (no PIXI, WebGL2 or WASM). Graph edges come only from wiki links and embeds; targets resolve by vault path (case-insensitive, optional `.md`, `./` and `../` relative paths, same-folder then shortest-path tie-break). Node radii use Obsidian's `max(8, min(3 * sqrt(weight + 1), 30))` — hop weights locally, degree globally; an A↔B pair draws one line; `showOrphans:false` also removes an isolated local focus; filters and jump depth update through `setData()` without rebuilding the canvas or resetting positions. The note sheet's 局部图谱 has five independent switches (forward, backward, neighbour interlinks, orphans, unresolved). Force simulation parameters match Obsidian's sim.js; a collapsible 力学 panel tunes them live. Unresolved links render as dashed hollow nodes.
- **Pending inbox (v0.8.3)** — Muse writes new cards with `addnote({..., status: "inbox"})`; they wait on the top-level 待整理 tab (sidebar group, bottom tab bar with a count badge, command palette) and stay out of the active library, graph, health and topic counts. Each card shows a snippet, chips, source and how many existing notes it cites via `[[...]]`; confirm one (or a batch) with 整理 / 确认入库, or delete to trash and restore back to the inbox. 新建 opens a blank draft sheet and only writes on save (default topic 未分类); the duplicate header + button is gone, and the tag row no longer repeats topics or all-covering tags.
- **Unified UI (v0.6.1)** — one control scale for buttons, inputs, selects and chips (custom select arrow); rebuilt secondary menus (`[[` picker clamped to the editor, hover preview, rename dialog, grouped command palette); custom scrollbars in light and dark; top back bar on every sub-page; graph labels avoid collisions instead of piling up, and the layout holds together on phone-sized canvases.
- **Links** — the whole-library view lives in the Knowledge graph (edges and unresolved nodes) and Health check (broken links with one-tap create); each note sheet keeps its outgoing links, grouped backlinks, unlinked mentions, potential links and association suggestions.
- **Wikilinks (v0.4, matched against desktop Obsidian 1.15.1)** — `[[Target]]`, `[[Target|alias]]`, `[[Target#Heading]]`, `[[Target#^block]]` and `![[embed]]`; outgoing-links pane with target folder and context; backlinks grouped by source note with one card per mention, highlighted mention, filter / sort / show-more-context; "mentions of this file" and "potential links in this note" sections that link one mention at a time; hover preview; fuzzy `[[` picker with keyboard navigation and `[[Note#` heading mode; rename pops the "更新链接" dialog (always / once / never); clicking a dead link creates the note.
- **Notes** — BM25 search with alias expansion, hit reasons, snippets and highlighting; `tag:` `topic:` `is:star|orphan|stale|empty` filters; topic / tag / favorite chips; `[[wikilinks]]`, backlinks, unlinked mentions turned into links in one tap, typed links and association suggestions; rendered Markdown; full editing; trash with restore.
- **Graph** — draggable, pannable, zoomable; coloured by topic; hollow orphans; dashed unresolved nodes; 1–5 hop local graphs with five switches.
- **Health** — orphans, broken links, untagged, empty, stale, near-duplicates; every finding has a one-tap fix.
- **Ask** — answers only from your own notes, with clickable numbered excerpts and sources; refuses when there is no evidence. No external API key.
- **Data & backup** — JSON/Markdown import and export, snapshots with restore, library report; legacy fields are mapped, unknown fields are preserved.
- **Demo data** — 8 generic example notes, imported manually, clearly marked, clearable in one tap. An empty library is honestly empty.

The navigation has four tabs — Notes, Knowledge graph, Pending inbox and Health check — and opens straight into the Notes list. Ask stays a sub-page of Notes (the 问答 button in the notes action row or the command palette; a back bar returns to Notes). The sidebar Tools group holds Data & backup and Trash; both open as sub-pages with a back bar.

## Design idea: the evidence-card loop

Capture in the moment → evidence card (verbatim text + source) → find it by symptom, not by folder → check the original → follow its wikilinks → confirm reuse. The north-star metric: of your last ten real deliverables, how many used evidence older than seven days? Reuse only counts when you confirm it.

## Repository layout

| Path | What it is |
|---|---|
| `SPEC.md` | Complete Space specification: data model, every action's inputs/outputs, pages, UI numbers, acceptance checklist |
| `INSTALL.md` | Step-by-step build instructions for the receiving Muse |
| `SEED-FROM-MEMORY.md` | How your Muse turns your memory into evidence cards — with consent gates |
| `space/` | Reference implementation: client UI, core logic, server actions, schema |
| `space/js/graph.js` | Interactive knowledge graph (Canvas2D + Worker, no dependencies) |
| `space/js/graph-worker.js` | Force-simulation worker (same parameters as Obsidian sim.js) |
| `space/demo/` | 8 generic demo notes |
| `scripts/` | `serve.js` local preview, `verify-data.js` data check, `check-css-sync.js` |
| `tests/` | Core logic and action tests (`npm test`, 84 checks) |

## Preview without Muse

```
node scripts/serve.js      # then open http://127.0.0.1:4173/space/
npm run verify:data        # proves the synthetic test fixture imports without losing a field
npm test                   # 84 checks
```

Live preview: https://saulships.github.io/muse-ai-second-brain/. The reference build stores data in `localStorage`; the real Space stores it server-side through the published actions. The bundled demo notes can be imported in one tap from the Data & backup page; no personal data ships in this repo.

## UI

Muse-style interface following the [muse-ai-ui](https://github.com/saulships/muse-ai-ui) design system (MIT): mobile route-page header, icon tab bar, desktop sidebar, bottom sheets, dark mode, 36/44px single-line buttons.

## License and disclaimer

MIT © saulships. Unofficial community project — not affiliated with or endorsed by Meta. "Muse" and "Space" refer to Meta's Muse product; this template contains no Meta brand assets. See `NOTICE.md`.

</details>

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © saulships. Unofficial community project — not affiliated with or endorsed by Meta. See [NOTICE.md](NOTICE.md).
