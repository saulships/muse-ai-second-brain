# muse-ai-second-brain

**A second-brain Space template for Muse — send this repo to your Muse, it builds the Space and seeds it from your memory.**

[简体中文](README.zh-CN.md)

<p><img src="assets/screenshot-today.png" width="240" alt="Today"> <img src="assets/screenshot-note.png" width="240" alt="Note detail"> <img src="assets/screenshot-review.png" width="240" alt="Review"></p>
Most knowledge-base templates ship empty folders and wait for you to fill them. This one ships a working Space plus the instructions your Muse needs to rebuild it in your account — then populate it from what your Muse already knows about you: your goals, projects, materials, and preferences, turned into evidence cards you can search by symptom, review before you forget, and reuse in real work.

## How to install

Send your Muse this one line:

> Read https://github.com/saulships/muse-ai-second-brain and build me this second-brain Space, then seed it from my memory following SEED-FROM-MEMORY.md.

Your Muse will review the code (no network calls, no secrets, no dependencies), create a full-stack Space from `SPEC.md` + `space/`, publish the actions, run the acceptance checklist in `INSTALL.md`, and only then ask what it may seed from your memory. Sensitive material is never imported without your confirmation.

## What you get

- **Today** — real counts (due reviews, inbox, stale notes, reuse in the last 7 days), symptom search, quick capture.
- **Inbox** — paste anything; rule-based suggestions for title / topic / tags / links; nothing enters the library until you confirm.
- **Notes** — symptom search with alias expansion, hit reasons and highlighting; topic / tag / favorite filters; `[[wikilinks]]`, backlinks, graph; trash with restore; Markdown and JSON import/export round-trip.
- **Review** — recall first, reveal second; three-grade scheduling (1d / 3d / 7d+); mistake list.
- **Ask** — answers only from your own notes, with numbered excerpts and sources; refuses when there is no evidence. No external API key.
- **Demo data** — 8 generic example notes, imported manually, clearly marked, clearable in one tap. An empty library is honestly empty.

## Design idea: the evidence-card loop

Capture in the moment → evidence card (verbatim text + source + recall question) → find it by symptom, not by folder → check the original → review the mistakes → confirm reuse. The north-star metric: of your last ten real deliverables, how many used evidence older than seven days? Reuse only counts when you confirm it.

## Repository layout

| Path | What it is |
|---|---|
| `SPEC.md` | Complete Space specification: data model, every action's inputs/outputs, pages, UI numbers, acceptance checklist |
| `INSTALL.md` | Step-by-step build instructions for the receiving Muse |
| `SEED-FROM-MEMORY.md` | How your Muse turns your memory into evidence cards — with consent gates |
| `space/` | Reference implementation: client UI, core logic, server actions, schema |
| `space/demo/` | 8 generic demo notes |
| `tests/` | Core logic and action tests (`npm test`) |

## Preview without Muse

Live preview: https://saulships.github.io/muse-ai-second-brain/ — or open `space/index.html` locally (serve the repo root, e.g. `python3 -m http.server`). The reference build stores data in `localStorage`; the real Space stores it server-side through the published actions.

## UI

Muse-style interface following the [muse-ai-ui](https://github.com/saulships/muse-ai-ui) design system (MIT): mobile route-page header, icon tab bar, desktop sidebar, bottom sheets, dark mode, 36/44px single-line buttons.

## License and disclaimer

MIT © saulships. Unofficial community project — not affiliated with or endorsed by Meta. "Muse" and "Space" refer to Meta's Muse product; this template contains no Meta brand assets. See `NOTICE.md`.
