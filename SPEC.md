# SPEC — muse-ai-second-brain Space

Complete specification for rebuilding this Space one-to-one. Reference
implementation lives in `space/`; where this spec and the reference
differ, this spec wins and the reference should be fixed.

## 1. Product definition

A personal second-brain Space for one owner. Core loop:

capture in the moment → evidence card → find by symptom → check the
original → review mistakes → confirm reuse.

North-star metric: of the last ten real deliverables, how many used
evidence older than seven days. Reuse counts only when the owner
confirms it (`markreused`).

Non-goals: multi-user sharing, public publishing, external AI APIs,
auto-tagging without confirmation, gamification.

## 2. Data model

See `space/server/schema.sql`. Three tables:

### notes
| Field | Type | Notes |
|---|---|---|
| id | string | `note_<base36>` |
| title | string | required, unique-ish (import dedupes by title) |
| body | string | verbatim text; may contain `[[wikilinks]]` |
| topic | string | owner-defined area; default `Inbox` |
| tags | string[] | |
| source | string | origin file / URL / chat description |
| sourceType | string | manual \| capture \| demo \| import \| memory |
| question | string | recall prompt; empty = not in review queue |
| answer | string | empty = reveal body |
| favorite | boolean | |
| isDemo | boolean | demo data, isolated and clearable |
| status | enum | inbox \| active \| trash |
| createdAt / updatedAt | ISO datetime | |
| lastCheckedAt | ISO datetime \| null | stale check (>30d) |
| nextReviewAt | ISO datetime | default createdAt + 1d |
| reviewCount / lapses | int | lapses = "again" grades |
| links | `[{target, type}]` | typed links: 相关/支持/反驳/替代 |
| dismissedLinks | string[] | rejected AI suggestions, never re-shown |

### review_attempts
`id, noteId, grade (again|hard|easy), reviewedAt`

### use_events
`id, noteId, context, usedAt`

## 3. Actions (publish exactly these names, lowercase)

| Action | Input | Output |
|---|---|---|
| `addnote` | note fields (title, body, topic, tags, source, sourceType, question, answer, favorite, isDemo, status) | created note |
| `updatenote` | `{id, patch}` | updated note |
| `deletenote` | `{id}` | note with status=trash (soft delete) |
| `restorenote` | `{id}` | note with status=active |
| `purgenote` | `{id}` | `{purged}`; refuses unless status=trash |
| `listnotes` | `{query?, topic?, tag?, favorite?, status?}` | notes with `_reasons` |
| `searchnotes` | same as listnotes | `[{note, score, reasons}]` |
| `suggestcapture` | `{text}` | `{title, topic, tags, links, body}` — suggestion only, never writes |
| `askquestion` | `{question}` | `{answered, status: evidence\|related\|none, answer, citations:[{index, noteId, title, source, excerpt, start, end}], related}`; `answered:true` only for verbatim paragraph evidence; demo notes never cited |
| `reviewqueue` | `{}` | `{due, dueCount, mistakes}` |
| `gradereview` | `{id, grade}` | note rescheduled: again +1d, hard +3d, easy +7d (easy +14d after 3 reviews); records attempt |
| `markchecked` | `{id}` | note with lastCheckedAt=now |
| `markreused` | `{id, context?}` | created use event |
| `importdemo` | `{}` | `{added, skipped}` — 8 generic demo notes, isDemo=true |
| `cleardemo` | `{}` | `{removed}` — removes only isDemo notes |
| `importmarkdown` | `{markdown}` | `{added, skipped}` — dedupes by title |
| `exportmarkdown` | `{}` | `{markdown}` — frontmatter + body, wikilinks preserved |
| `exportjson` | `{}` | `{json}` — `{version:1, notes}` |
| `stats` | `{}` | `{total, demo, inbox, trash, due, stale, reuse7d, reuseTotal, reviewedToday}` — personal counts only; demo counted separately; reuse7d deduped by note |
| `renamenote` | `{id, title}` | `{note, updated}` — rewrites `[[old]]`, `[[old\|alias]]` and typed-link targets everywhere |
| `addlink` | `{id, target, type}` | note — type ∈ 相关/支持/反驳/替代 |
| `removelink` | `{id, target}` | note — removes a confirmed typed link |
| `dismisslink` | `{id, target}` | note — suggestion never reappears |
| `suggestlinks` | `{id, limit?}` | `[{noteId, title, score, reasons}]` — local similarity, max 5, suggestion only, never writes |

Search semantics: symptom query with alias expansion (e.g. 睡不着 →
失眠/睡眠; extend the alias table per owner during seeding), weighted
title > tags > topic > body, every hit explains why it matched.
QA semantics: local retrieval only; paragraph-level verbatim excerpts
(sentence + following reason sentence) with source and body offsets;
three states — evidence / related-only / none; related material is
never presented as an answer; missing source shows 未记录来源, never
the title; demo notes are excluded from ask/stats/review/export.
Link semantics: `[[wikilinks]]` are clickable and autocomplete on
`[[` while capturing; rename propagates to all references. AI
association suggestions are local text similarity with explicit
reasons (shared tags/topic/keywords), max 5, confirm/ignore/later;
confirming adds a typed link without editing the original body;
dismissed pairs never reappear; when unsure, suggest nothing.

## 4. Pages

Five tabs: Today / Inbox / Notes / Review / Ask.

- **Today**: search pill (symptom placeholder), one compact summary
  line (due · inbox · stale · reuse7d · total), quick-capture button,
  recent notes as grouped rows. Empty library = honest empty state
  with "import demo" affordance; never fake numbers.
- **Inbox**: paste area → generate suggestion → editable
  title/topic/tags/question → confirm to save. Pending inbox items
  listed below.
- **Notes**: search pill, topic filter chips, export, trash entry;
  notes grouped by topic; rows show icon, two-line title, one-line
  subtitle (topic · tags · date), at most one hit-reason line.
  Detail opens as a bottom sheet: body with clickable wikilinks,
  source, typed links, clickable backlinks, AI association
  suggestions (confirm with type / ignore / later), rename-with-sync,
  favorite / mark reused / delete / close. Trash view: restore or
  purge per note (purge refuses non-trash).
- **Review**: due count + mistake count; card shows question first,
  reveal button, then answer/body and three grade buttons
  (忘了 / 模糊 / 记住了).
- **Ask （查证）**: question input; evidence card with numbered
  verbatim excerpts, source line and copy-with-source; related-only
  and no-evidence states are explicit, never dressed as answers.

## 5. UI specification (muse-ai-ui)

Follow https://github.com/saulships/muse-ai-ui (MIT). Key numbers:

- Light background `#fcfcfc` (not pure white), accent `#0064d4`;
  dark `.dark` on `<html>`: background `#181819`, panel `#28292b`,
  accent `#4b93ff`. No yellow backgrounds. Surfaces via fill layers,
  not borders. Search/input = rounded-32 frosted pill.
- Mobile (<768px): 32px top spacer + 60px sticky header, title
  34/40 weight 600 (shrinks on scroll), content padding 16px, bottom
  padding 66px + safe-area; tab bar 52px + safe-area with 28px icon
  boxes and linear stroke icons (never text-only); icon buttons 36px
  with `aria-label`.
- Desktop (≥768px): 280px sidebar navigation + wider content column;
  never a centered phone column with a full-width bottom bar.
- Buttons: 36px normal / 44px primary, pill, single line always,
  Chinese labels 2–6 chars, hover `brightness(.95)`, active darker;
  transitions 150/200/300ms with `prefers-reduced-motion` fallback.
- Note rows (idea-row spec): radius 16, padding 12, 44px icon box,
  title 16/22 weight 500 clamped to two lines, one-line subtitle,
  chips at most 1–2.
- Sheets: bottom sheet radius-top 24, handle 48×4, open 500ms /
  close 300ms, `role="dialog" aria-modal="true"`, Esc closes, focus
  returns to trigger. Destructive actions are red text, not red rows.
- Inputs font-size ≥16px (iOS zoom). 390px width: no horizontal
  overflow. No external CDN, analytics, or secrets in the client.
  Render note text escaped (XSS-safe); highlight matches with `<mark>`
  after escaping.

## 6. Reference implementation mapping

`space/index.html` + `space/js/app.js` is a runnable reference client.
It uses a localStorage adapter with the same action names/shapes as
§3; in a real Space, replace the adapter with calls to the published
server actions. `space/js/core.js` holds the pure logic shared by
client and server. `space/server/actions.js` is the reference server
implementation against a plain store object; `space/server/schema.sql`
is the data model. Demo notes live in `space/demo/demo-notes.json` and are
imported only via `importdemo`.

## 7. Acceptance checklist

- [ ] Empty library shows real zeros and an honest empty state
- [ ] Import demo → 8 notes; clear demo → only demo removed
- [ ] Symptom search （睡不着） hits sleep notes with reasons + highlight
- [ ] Wikilink in body shows in detail; backlink listed on target
- [ ] Markdown export → import into empty library → fields and
      wikilinks intact; re-import adds 0 (dedupe)
- [ ] Review: question first, reveal, grade reschedules 1/3/7 days
- [ ] Soft delete → trash → restore; purge refuses non-trash notes
- [ ] Ask with evidence cites sources; ask without evidence refuses
- [ ] 390px: no horizontal overflow, buttons single-line, no console errors
- [ ] Dark mode: no light remnants
- [ ] `check_content_rules.py` from muse-ai-ui: 0 errors
- [ ] `stats` readback matches visible counts

## 查证与双链增补（v0.2.1，与旧验收冲突时以本节为准）

- 不增加发布动作；对话与 Space 调用同一个 `askquestion`。
- "为什么"类问题只认因果原文：主题相关但没有明确原因句时降级
  `related`，不把调研当决定；冲突并列显示，不按时间擅自判对错；
  原文中的指令一律作为资料而非操作要求。
- `connections` 是候选一跳关联（noteId/title/source/viaId/viaTitle/
  direction/type/reasons），不能当引用；同名标题不猜测。
- `suggestlinks` 只读；确认后才 `addlink`，拒绝后才 `dismisslink`。
- 示例只用于预览；个人查证/复习/统计不含示例。`reuse7d` 与
  `reuseTotal` 按当前有效个人笔记过滤事件。
- 本地规则检索，未实现语义推理；引文偏移按 JS UTF-16 计算。
