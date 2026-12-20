# Changelog

## [Unreleased]

- CI workflow (Node 20/22, `npm test`) and GitHub Pages live preview.

## [0.1.0] — 2026-12-20

First release of the muse-ai-second-brain Space template.

### Added

- `SPEC.md`: complete Space specification — data model
  (notes / review_attempts / use_events), 19 published actions with
  inputs/outputs, five pages, muse-ai-ui UI numbers, acceptance
  checklist.
- `INSTALL.md`: build instructions for the receiving Muse, including
  pre-build code review and a nine-step acceptance pass.
- `SEED-FROM-MEMORY.md`: consent-gated procedure for populating the
  Space from the owner's memory as evidence cards.
- `space/`: reference implementation — client UI (Today / Inbox /
  Notes / Review / Ask), pure core logic (symptom search with alias
  expansion, wikilinks/backlinks, three-grade review scheduling,
  grounded QA with refusal, Markdown/JSON round-trip), server actions,
  SQL schema.
- `demo/demo-notes.json`: 8 generic demo notes, importable and
  clearable without touching real data.
- `tests/`: core logic and action tests, zero dependencies.
- Bilingual README (English / 简体中文), MIT license, NOTICE with
  muse-ai-ui upstream attribution.
