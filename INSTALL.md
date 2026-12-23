# INSTALL — instructions for the receiving Muse

You are the owner's Muse. The owner sent you this repository and asked
you to build this second-brain Space in their account. Follow these
steps in order. Do not skip the review or the acceptance checklist.

## 1. Review before you build

- Read `SPEC.md`, `space/js/core.js`, `space/js/app.js`,
  `space/js/graph.js`, `space/server/actions.js`, and
  `space/demo/demo-notes.json`.
- Verify: no external network requests (the reference preview only fetches
  the bundled `space/demo/demo-notes.json` and the repository's own
  `space/demo/demo-notes.json`, both by relative path), no external CDN or analytics,
  no secrets or API keys, no personal data, demo notes are generic.
- If anything contradicts this, stop and tell the owner what you found
  instead of building.

## 1b. Self-check the reference build

```
npm test              # 55 checks: core, actions, v0.3, v0.4, v0.6, v0.7
npm run verify:data   # synthetic fixture imports with zero field loss
node scripts/serve.js # preview at http://127.0.0.1:4173/space/
```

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

1. `libraryreport` readback on empty library: all zeros.
2. `importdemo` → 8 notes; symptom search "睡不着" (or "insomnia")
   hits with reasons; open a note, check wikilinks and backlinks.
3. Markdown export → import into a cleared library → round-trip
   intact; second import adds 0.
4. Soft delete → restore; purge refuses a non-trash note.
5. Ask a question the demo data can answer (citations present) and
   one it cannot (explicit refusal).
6. 390px viewport: no horizontal overflow, buttons single-line, no
   console errors. Dark mode: no light remnants.
7. If available, run muse-ai-ui's `check_content_rules.py` on the
   page: 0 errors.
8. `cleardemo`, then `libraryreport` readback: back to honest zeros.
9. v0.3 additions (see the v0.3 section at the end of `SPEC.md`):
   editing persists, `importjson` keeps every field, search filters
   work, the graph is interactive, health findings are fixable, purge
   confirms and snapshots.
10. v0.4 / v0.5 (see the v0.5 note at the end of `SPEC.md`): no Today /
    Inbox / Review pages exist (v0.6 adds the 双链 tab on top of the two
    tabs below); alias, heading, block and embed links resolve;
    backlinks are grouped per source;
    unlinked mentions and potential links can be linked one at a time;
    rename shows the link-update dialog.
11. v0.6 (see the v0.6 section at the end of `SPEC.md`): the tab bar and
    sidebar have three tabs — 笔记, 双链, 问答; the 双链 tab shows the
    summary line and every note's outgoing / backlink counts; opening
    a row shows outgoing links, backlinks, unlinked mentions, potential
    links and association suggestions (no outline there, outline still
    in the note sheet); tapping a link inside that page switches to
    that note's view; no horizontal overflow at 390px.
12. v0.7 (see the v0.7 section at the end of `SPEC.md`): new cards written
    with `addnote({..., status: "inbox"})` show up on the 待整理 page
    (sidebar tool badge / notes action row / command palette) and not in
    the notes list, links page, graph, health or topic counts; 整理 opens
    the editor with 确认入库 and moves the card to active; 删除 moves it to
    trash and 恢复 sends it back to the inbox; batch select works;
    新建 opens a blank sheet and creates nothing until save (default topic
    未分类); the header has no second + button; the tag row drops topics
    and all-covering tags; no horizontal overflow at 390px, dark mode clean.

Report the checklist results to the owner with the Space card. If any
item fails, fix and re-run; do not present a half-built Space as done.

## 4. Seed from the owner's memory

Only after acceptance passes, follow `SEED-FROM-MEMORY.md`. Seeding
is a separate, consent-gated step — never bundle it into the build.
