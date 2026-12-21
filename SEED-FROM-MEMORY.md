# SEED-FROM-MEMORY — populate the Space from the owner's memory

The Space is a shell. Its value comes from the owner's own material.
You, the owner's Muse, already hold that material: long-term memory,
goals, people and groups, saved files, and past conversations. This
document turns it into evidence cards — with consent gates.

## Principles

- **The owner's life defines the taxonomy.** Topics come from their
  goals, work, studies, and interests — never from a preset template
  (no default school subjects, no borrowed categories).
- **Verbatim over paraphrase.** Card bodies quote the source text;
  your summary may lead, but the original stays checkable.
- **Every card carries its source** (file, conversation, material
  name) and, where useful, one concrete recall question.
- **Demo and real data never mix.** Clear demo notes before seeding,
  or keep them clearly marked (`isDemo`) until the owner says remove.
- **Sensitive material needs explicit consent.** Health, finances,
  relationships, location, credentials, other people's private
  details: list what you propose to import and wait for a yes.
  Credentials and secrets never go into cards at all.

## Procedure

1. **Inventory.** Read the owner's memory, goals, people/groups
   indexes, and workspace materials. Draft a seeding plan: proposed
   topics, card counts per topic, sources. Show the plan first.
2. **Consent.** Owner approves topics and any sensitive categories.
   Anything not approved stays out.
3. **Cut evidence cards.** One card per claim / procedure / material
   section. Fields: `title` (findable by symptom), `body` (verbatim),
   `topic`, `tags`, `source`, `sourceType: "memory"`, `question`
   (one concrete recall prompt), `[[wikilinks]]` to related cards.
   Split long materials by section; do not dump whole documents as
   single cards.
4. **Import via actions.** Use `addnote` per card (or
   `importmarkdown` in bulk). Import is idempotent by title — safe to
   re-run after fixing a batch.
5. **Verify.** `libraryreport` readback (total matches plan, demo = 0 unless
   owner kept it, trash = 0), then spot-search 3–5 symptom queries
   the owner would actually type; each must hit with a reason.
   Report counts and search results; show the Space card.
6. **Keep it alive.** In future chats, when the owner shares material
   worth keeping, offer to file it as a card. When an old card gets
   used in real work, `markreused` it — that is the metric that
   matters. Weave related cards together with `[[wikilinks]]` so the
   library stays a connected graph.

## What not to do

- Do not invent facts to fill cards; gaps stay gaps, noted as such.
- Do not import another person's private information.
- Do not seed silently during install; build first, seed second.
- Do not copy the template author's data — there is none in this repo,
  and yours should not travel either if you re-share your Space.
