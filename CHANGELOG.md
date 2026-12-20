# Changelog

## [0.2.1] — 2026-12-20

- Why-questions require a causal passage: topic-only matches degrade
  to `related`, never evidence.
- `askquestion` returns one-hop `connections` (wikilink/typed-link
  neighbours, ambiguous titles skipped) as exploration hints.
- Reuse stats filter events to current personal notes;
  `suggestlinks` stays within the same demo/personal scope.

## [0.2.0] — 2026-12-20

Trust fixes from external product review, plus full wikilinks and
typed/AI-suggested associations.

### Changed
- CI workflow (Node 20/22, `npm test`) and GitHub Pages live preview.
- Demo notes moved to `space/demo/demo-notes.json`, so `space/` is
  self-contained: the client fetch and the server `importdemo` no longer
  reach outside the folder a receiving Muse copies. `INSTALL.md`,
  `SPEC.md`, `README.md`, `README.zh-CN.md` and `NOTICE.md` updated.
- Pages now publishes only `index.html` and `space/` instead of the whole
  repository; `tests/`, `.github/` and the docs are no longer served.
- CI gained explicit `permissions: contents: read` and a `check:css` job
  (`npm run check:css`) that fails when the vendored
  `space/css/muse-ai-ui.min.css` drifts from the pinned upstream
  `muse-ai-ui@v0.1.0` build. The comparison normalises line endings and
  `.gitattributes` pins the vendored file to LF, so a Windows checkout
  with `core.autocrlf=true` cannot report a false drift.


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
