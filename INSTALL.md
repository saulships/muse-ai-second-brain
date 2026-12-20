# INSTALL — instructions for the receiving Muse

You are the owner's Muse. The owner sent you this repository and asked
you to build this second-brain Space in their account. Follow these
steps in order. Do not skip the review or the acceptance checklist.

## 1. Review before you build

- Read `SPEC.md`, `space/js/core.js`, `space/js/app.js`,
  `space/server/actions.js`, and `space/demo/demo-notes.json`.
- Verify: no external network requests (the reference preview's only
  fetch is the bundled `space/demo/demo-notes.json` by relative path), no
  external CDN or analytics, no secrets or API keys, no personal
  data, demo notes are generic.
- If anything contradicts this, stop and tell the owner what you found
  instead of building.

## 2. Build the Space

- Create a **full-stack** Space (server actions + database). Name it
  in the owner's language, e.g. "Second Brain" / 「第二大脑」 — ask
  only if the owner has a naming preference on record.
- Implement the data model in `space/server/schema.sql` (adapt types
  to your runtime; keep table and field names).
- Publish exactly the actions listed in `SPEC.md` §3, lowercase names,
  same inputs/outputs. Reuse `space/js/core.js` logic server-side.
- Build the client from `space/index.html` + `space/js/app.js`,
  replacing the localStorage adapter with calls to the published
  actions. Keep the UI numbers in `SPEC.md` §5 (muse-ai-ui system).
- Ship with an **empty** library. Do not auto-import demo data.

## 3. Acceptance (all must pass before you report done)

Run through `SPEC.md` §7 on the built Space, in a sandbox or with
demo data you clear afterwards:

1. Stats readback on empty library: all zeros.
2. `importdemo` → 8 notes; symptom search "睡不着" (or "insomnia")
   hits with reasons; open a note, check wikilinks and backlinks.
3. Markdown export → import into a cleared library → round-trip
   intact; second import adds 0.
4. Review flow: question first, reveal, grade, reschedule 1/3/7 days.
5. Soft delete → restore; purge refuses a non-trash note.
6. Ask a question the demo data can answer (citations present) and
   one it cannot (explicit refusal).
7. 390px viewport: no horizontal overflow, buttons single-line, no
   console errors. Dark mode: no light remnants.
8. If available, run muse-ai-ui's `check_content_rules.py` on the
   page: 0 errors.
9. `cleardemo`, then `stats` readback: back to honest zeros.

Report the checklist results to the owner with the Space card. If any
item fails, fix and re-run; do not present a half-built Space as done.

## 4. Seed from the owner's memory

Only after acceptance passes, follow `SEED-FROM-MEMORY.md`. Seeding
is a separate, consent-gated step — never bundle it into the build.
