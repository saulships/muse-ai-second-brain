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
| reuseCount | int | manual "I used this" counter (v0.3) |
| extra | object | fields from foreign/legacy imports kept verbatim (v0.3) |

### review_attempts
`id, noteId, grade (again|hard|easy), reviewedAt`

### use_events
`id, noteId, context, usedAt`

## 3. Actions (publish exactly these names, lowercase)

v0.3 adds actions on top of this table; see the v0.3 section at the end of
this file. The v0.2 names, inputs and outputs below are unchanged.

| Action | Input | Output |
|---|---|---|
| `addnote` | note fields (title, body, topic, tags, source, sourceType, question, answer, favorite, isDemo, status) | created note |
| `updatenote` | `{id, patch}` | updated note |
| `deletenote` | `{id}` | note with status=trash (soft delete; remembers `prevStatus` = inbox \| active — v0.7) |
| `restorenote` | `{id}` | note with status=`prevStatus` (inbox → 待整理, otherwise active) — v0.7 |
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
Link semantics (v0.4, 对齐 Obsidian): `[[目标]]`、`[[目标|显示文本]]`、
`[[目标#标题]]`、`[[目标#^块ID|显示文本]]`、`![[嵌入]]` 全部解析、渲染、
可点；`[[` 补全下拉模糊匹配并高亮命中字符，`[[笔记#` 列出该笔记标题；
悬停链接弹出目标预览；改名弹出「更新链接」对话框（总是更新 / 仅此一次 /
不做更新），只改精确标题；点断链直接创建目标笔记。AI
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

## v0.3 增补（与旧验收冲突时以本节为准）

目标：把只读卡片库变成可写、可检索、可维护的第二大脑。v0.2 的动作名、
出入参与既有测试全部保持不变，v0.3 只做加法。

### 新增动作

| Action | Input | Output |
|---|---|---|
| `importjson` | `{json}` | `{added, skipped, total}` — 旧字段（`star`/`dueAt`/`checkedAt`/`typedLinks`/`source_type`）自动映射，未知字段进 `extra`，按标题去重，id 冲突时改发新 id |
| `notedetail` | `{id, limit?, suggestLimit?, potentialLimit?}` | `{note, links, typedLinks, backlinks, unlinked, potential, refs, suggestions, outline, words, rendered}` |
| `backlinks` | `{id}` | `[{noteId, title, topic, type, context, count, mentions[], typed[]}]` — 按来源分组，`mentions` 每条带 `context` / `para` / `line` / `raw` |
| `unlinkedmentions` | `{id, limit?}` | `[{noteId, title, context, index, line}]` — 每次提及一条，可单独转链 |
| `linkmention` | `{id, target, index?}` | 源笔记 — 把正文里的纯文本提及改成 `[[target]]`；给 `index` 只链那一处 |
| `linkrefs` | `{id}` | `{files, links, byNote[]}` — 改名会牵动多少文件与链接 |
| `linkpreview` | `{title}` | `{id, title, topic, words, rendered}` 或 `null` — 悬停预览 |
| `potentiallinks` | `{id, limit?}` | `[{noteId, title, count, context, index}]` — 正文里提到但没链的标题 |
| `graph` | `{center?, depth?, topic?, tag?, includeDemo?}` | `{nodes:[{id,title,topic,tags,deg,favorite,hasQuestion,due,orphan}], edges:[{source,target,type}]}` |
| `healthcheck` | `{}` | `{issues:[{kind,noteId,title,detail,fix}], counts, total, checkedAt}` |
| `listtopics` | `{}` | `[{name, count}]` |
| `listtags` | `{}` | `[{name, count}]` |
| `snoozereview` | `{id, days?}` | 笔记 — 不打分，只推迟 |
| `reviewstats` | `{}` | `{due, mistakes, reviewedToday, streak}` |
| `processinbox` | `{id, discard?, topic?, tags?, question?}` | 笔记 — 入库或丢弃到回收站 |
| `exportnote` | `{id}` | `{markdown}` |
| `libraryreport` | `{}` | `{notes, personal, demo, inbox, trash, withQuestion?, typedLinks, wikilinks, reviewAttempts?, useEvents}` (`inbox` added in v0.7) |

`searchnotes` 升级为 BM25（字段加权：标题3 / 标签2 / 领域2 / 复习题2 /
答案1 / 来源1 / 正文1）+ 过滤语法 + 命中原因 + 片段，返回
`[{note, score, reasons, snippet, terms}]`，`limit` 对空查询同样生效。

过滤语法：`tag:x`、`-tag:x`、`topic:y`、`is:star|due|orphan|stale|noreview|empty|inbox`。

### 编辑

详情页可编辑标题、领域、标签、来源、复习题、答案与正文；`[[` 输入时
补全已有标题；`Ctrl/Cmd+S` 保存；重命名仍走 `renamenote` 同步所有引用。
`updatenote` 屏蔽 `id` 与 `createdAt`，不允许改身份。

### 图谱

`space/js/graph.js`（Canvas 力导向，无依赖）：拖节点、拖空白平移、滚轮
缩放、悬停高亮邻居、点击打开笔记；按领域着色，按关系类型给边着色，
孤立节点空心，待复习外环，收藏金环；支持以某篇为中心按 1–3 跳出局部图。

### 知识体检

只报事实、不自动改库：孤立、断链、缺复习题、无标签、空正文、超30天未
核对、逾期、未入库、疑似重复；每条给出可执行修复（标记已核对 / 创建
断链目标 / 去复习 / 去处理 / 打开编辑）。

### 数据安全

- 导入 JSON 前自动留快照；彻底删除、清空示例、恢复快照前同样留快照，
  最多保留 3 份，可在「数据与备份」一键恢复。
- 读取失败的数据写入 `:corrupt-backup`，绝不覆盖。
- 彻底删除必须二次确认，且只对回收站内的笔记生效。
- 导入不覆盖同名笔记；`extra` 保证旧字段不丢。
- 浏览器里从没存过库时，首次打开自动导入随包示例数据 `space/demo/demo-notes.json`；一旦存过，
  只认用户自己的库，不再自动导入。
- 多标签页：其他标签页写入后本页自动同步；本页版本落后于磁盘时拒绝覆盖，
  本次改动另存快照并提示（`muse-ai-second-brain:rev` 单调递增）。

### 复习

今日进度条与目标、连续天数、错题本、推迟（稍后提醒）、答案区显示
正文渲染结果与来源、到期卡片外环。

### 命令面板与快捷键

`Ctrl/Cmd+K` 命令面板，`Ctrl/Cmd+O` 快速切换，`Ctrl/Cmd+N` 新建，
`/` 聚焦搜索，`Esc` 关闭浮层。

### v0.3 验收

- [ ] 编辑标题/正文/标签/复习题后刷新仍在，双链同步更新
- [ ] `importjson` 导入合成夹具（58 张）后数量、标题、正文、双链、复习
      时间全部一致，`npm run verify:data` 通过
- [ ] 搜索 `tag:`、`is:star`、`is:orphan` 结果正确，命中带原因与片段
- [ ] 图谱可拖拽缩放，局部图按跳数收敛，孤立与到期节点可辨识
- [ ] 体检每条都能一键处理，处理后该项消失
- [ ] 收件箱可入库也可丢弃，丢弃进回收站
- [ ] 彻底删除有二次确认且自动留快照，可从快照恢复
- [ ] 首次打开（浏览器无本地数据）自动出现 8 张示例卡；开两个标签页改一个，
      另一个自动同步
- [ ] 390px 无横向溢出，深色无亮色残留，控制台无报错

## v0.5 增补（与旧验收冲突时以本节为准）

目标：只留「笔记」和「问答」两个页签，只做双链、整理与查证。去掉「今日」
「收件箱」「复习」三个模块及其直接牵连；双链能力（v0.4）与数据模型不动。

### 移除的动作

- 核心层：`suggestCapture`、`gradeReview`、`reviewQueue`、`stats`、
  `snoozeReview`、`reviewStats`。
- 服务端：`suggestcapture`、`reviewqueue`、`gradereview`、`snoozereview`、
  `reviewstats`、`processinbox`、`stats`。

上文 3 节动作表里出现这 7 个名字的行作废，其余动作的入参出参不变。

### 变更

- 页面：只剩 **Notes** 与 **Ask**；默认页签为笔记（`#page-title` 初值为
  「笔记」）。Today / Inbox / Review 三个页面不存在。
- 搜索过滤：`is:due`、`is:noreview`、`is:inbox` 作废；保留 `tag:x`、
  `-tag:x`、`topic:y`、`is:star|orphan|stale|empty`。
- 知识体检：`noreview`、`overdue`、`inbox` 三类作废；保留孤立（orphan）、
  断链（broken）、无标签（untagged）、空正文（empty）、未核对（stale）、
  疑似重复（duplicate）。孤立项文案：没有任何双链，很难被其他笔记找到。
- 图谱节点：`{id, title, topic, tags, deg, favorite, orphan}`，去掉
  `hasQuestion` 与 `due`；不再画「待复习」外环，保留收藏金环与孤立空心。
- `libraryreport` 返回 `{notes, personal, demo, trash, typedLinks, wikilinks,
  useEvents}`，去掉 `withQuestion` 与 `reviewAttempts`。
- 详情页编辑表单只剩标题、领域、标签、来源、正文；只读态不再显示「复习题」
  卡片。列表行与标题旁不再有「待复习」「收件箱」标记；命令面板去掉
  「快速捕获」「今日复习」。
- 数据页去掉「有复习题 / 复习记录 / 每日复习目标」；`prefs.dailyGoal` 不再
  使用。

### 不变

- 数据模型字段不动：`question`、`answer`、`nextReviewAt`、`reviewCount`、
  `lapses`、`lastCheckedAt`、`reuseCount` 继续保留、导入导出；`status` 枚举
  仍为 `inbox | active | trash`；`topic` 默认值仍为 `Inbox`。
- 存储数组 `reviewAttempts`、`useEvents` 保留；`markreused`、`markchecked`、
  `linkrefs`、`linkpreview`、`potentiallinks`、`notedetail`、`backlinks`、
  `unlinkedmentions`、`linkmention`、`renamenote`、`addlink`、`removelink`、
  `dismisslink`、`suggestlinks`、`graph`、`healthcheck`、`listtopics`、
  `listtags`、`exportnote`、`importjson`、`importmarkdown`、`exportmarkdown`、
  `exportjson`、`exportnote`、`importdemo`、`cleardemo`、`askquestion` 不变。
- `searchAdvanced` 仍对 `question` 字段加权并给出「回忆题命中」理由。
- `schema.sql` 不变（`review_attempts` 表与 `idx_review_attempts_note` 仍在）。

### v0.5 验收

- 导航只有「笔记」「问答」；打开直接进笔记列表，没有今日/收件箱/复习入口。
- 58 张卡的 74 条双链、别名、标题、块引用、反链分组、未链接提及、
  潜在链接、悬停预览、`[[` 补全、改名对话框全部照旧可用。
- `npm run verify:data` 通过：58 张卡、字段、双链与复习时间无丢失。
- `npm test` 46 项全过。

## v0.6 增补（与旧验收冲突时以本节为准）

目标：在 v0.5 的基础上新增一个独立的 **双链** 页签（页序：笔记 → 双链 → 问答），
把全库链接结构和单篇双链面板放到一个专属页面。数据模型、动作入参出参与 v0.5
的其余能力一律不变。

### 动作

- 新增 `linkreport`（入参：无）。等价于 `core.linkReport(notes)`，只统计非回收站
  笔记，按标题解析 `[[双链]]` 与类型关联：

  ```json
  {
    "notes": 58, "links": 74, "typed": 0, "covered": 57,
    "orphans": [{ "id": "…", "title": "…" }],
    "broken": [{ "target": "…", "count": 1 }],
    "per": {
      "<noteId>": {
        "out": [{ "target": "…", "count": 1, "exists": true, "topic": "…" }],
        "typed": 0, "mentions": 2,
        "inSources": ["来源笔记标题"], "inMentions": 3,
        "outN": 2, "inN": 11
      }
    }
  }
  ```

  `links` 是正文双链出现次数；`covered` 是有出链或有反链的笔记数；`orphans`
  在库内多于 1 篇时才列入；`outN = out.length + typed`；`inN = inSources.length`。
- 上文 3 节动作表没有 `linkreport` 行，以本节为准。

### 页面

- 导航：底部页签与桌面侧栏为 **笔记 / 双链 / 问答** 三项，默认仍为笔记。
  命令面板新增「双链」命令，选中后切到该页签。
- 双链页总览（未选中笔记时）：
  - 摘要行：全库 N 篇 · 双链 M 处，覆盖 K 篇（p%）· 类型关联 · 断链 · 孤立。
  - 筛选框 `#lk-q`：按笔记标题、链接目标名或来源标题实时过滤。空结果文案
    「没有匹配「关键词」的笔记或链接。」
  - 排序芯片：反链最多（默认）/ 出链最多 / 按标题。
  - 列表：每篇一行 `button.sb-lk-row[data-links-pick="<id>"]`，显示标题、
    「领域 · 出链 n · 反链 m」、`→ 前三个链接目标（超过 3 个写「等 N 个目标」）`、
    `← 前三篇来源（超过 3 篇写「等 N 篇」）`，孤立 / 断链各带一枚标记。
- 单篇双链视图（点任意一行进入，`state.linksPick` 非空）：
  - 顶部：「← 全部双链」「打开笔记」、笔记标题、芯片（领域 / 出链 / 反链 /
    未链接提及 / 潜在链接）。
  - 面板与笔记弹层同构：当前笔记中的链接、链接当前文件（反链）、提到当前文件名
    （未链接提及）、当前笔记中潜在的链接、关联建议（确认后才写入）。双链页不
    显示大纲；笔记弹层仍显示大纲。
  - 页内点链接目标直接切到该目标的双链视图；悬停预览、反链筛选 / 排序 /
    全部折叠 / 显示更多上下文、转双链、关联建议按钮与弹层行为一致。

### 内部约定

- `linkPanelHtml(d, n, opts)`：`opts.outline === false` 时不渲染大纲分区。
- 反链筛选输入框与宿主容器改用 `data-bl-filter` / `data-bl-host`（不再用 id），
  由 `bindLinkPanel` 在传入的 `root` 内查询 `[data-bl-filter]`、监听 `input`
  重绘 `[data-bl-host]`，所以双链页与笔记弹层同时在 DOM 时互不干扰。
- 链接面板的交互绑定统一走 `bindLinkPanel(root, ctx)`，返回清理函数；笔记弹层
  与双链页都调用它，`ctx = { d, n, refresh, visit, visitById, tag }`。

### v0.6 验收

- 底栏与侧栏出现「双链」；点开是 58 行总览，摘要为「全库 58 篇 · 双链 74 处，
  覆盖 57 篇（98%）· 类型关联 0 · 断链 0 · 孤立 1」。
- 筛选「Linux」剩 23 行；三个排序可切换（出链最多时「Linux · 示例来源甲」
  排第一）。
- 点进任意一篇：出链、反链分组、未链接提及、潜在链接、关联建议五个分区齐全，
  没有大纲；页内点出链目标直接切到目标篇；「← 全部双链」可返回；「打开笔记」
  弹出详情弹层（含大纲）。
- 总览与单篇视图均无横向溢出。
- `npm test` 50 项全过（core 12、actions 8、v03 14、v04 12、v06 4）；
  `npm run verify:data` 输出 58 张卡 / 74 条双链 / 0 断链不变。

## v0.6.1 增补（界面统一）

不改数据模型、动作与页面结构，测试仍为 50 项。以浏览器实际呈现为准：

- 控件尺寸：`.sb-btn` / `.sb-btn-primary` 40px，`.sb-btn-sm` 32px，`.sb-iconbtn`
  36px，`.sb-chip` 28px；`.sb-input` 44px，`.sb-select` 40px、`.sb-select-sm`
  32px（`appearance: none` + 内联 SVG 箭头）。同一行并排的按钮高度一致。
- 自绘滚动条：`::-webkit-scrollbar`（10px、透明边框、圆角滑块）+ Firefox 的
  `scrollbar-width: thin`；深色模式单独配色；`.sb-scrollrow` 横向滚动并隐藏滚动条。
- 二级菜单：命令面板分「命令 / 笔记」两组（`.sb-palette-head`），无结果显示
  `.sb-palette-empty`，方向键跳过分组头；`[[` 补全下拉按 textarea 可见区域钳制
  位置，最大高度 `min(220px, 100% - 8px)`；悬停预览头部纵向排列；反链排序为
  `.sb-seg` 分段控件并同步 `aria-pressed`；更新链接弹窗说明为 `.sb-modal-note`。
- 子页（图谱 / 体检 / 数据 / 回收站）顶部统一 `.sb-subhead` + `#btn-back`
  （返回笔记），页底不再放返回按钮；侧栏只在对应页签 / 子页高亮。
- 列表行 `.sb-row` 使用 `white-space: normal`，标题与摘要最多 2 行、超出省略；
  双链行的目标 / 来源单行省略。
- 知识图谱 `graph.js`：节点坐标限制在画布内；斥力与边距随画布面积缩放；
  标签只对 `deg >= 3`（或放大 > 1.55 倍）的节点绘制，按悬停优先、度数降序，
  在节点下 / 上 / 右 / 左四个候选位里取第一个不与节点圆和已放标签相撞的位置，
  带底色描边（浅色 #f2f2f3、深色 #2a2a2b），悬停邻域强制显示。
## v0.7 增补（待整理）

不改数据模型（仍为 `inbox | active | trash` 三个状态，不加表），测试增至 55 项。

### 云端 Muse 写库约定

- 新生成的卡片一律 `addnote({ title, body, topic?, tags?, source?, sourceType?, status: "inbox" })`，
  `topic` 可为建议领域或留空（留空即「未分类」），`createdAt` 由服务端生成。
- 待整理卡片尚未进入笔记库：不出现在 active 搜索、双链页 / `linkreport` /
  `notedetail` 目标解析 / `linkpreview`、图谱、体检、领域与标签计数中；
  `exportJSON` 与 Markdown 导出仍包含它们（备份不丢数据）。
- 用户确认 = `updatenote({ id, patch: { ..., status: "active" } })`；
  删除 = `deletenote({ id })`（进回收站，记 `prevStatus: "inbox"`）；
  `restorenote` 按 `prevStatus` 恢复（inbox 回待整理，active 回笔记库）。
- `updatenote` 只接受 `["inbox", "active", "trash"]` 的状态值；改成 inbox / active
  时清除 `prevStatus`；active 笔记的领域为空时自动归「未分类」。
- `libraryreport` 返回 `{ notes, personal, demo, inbox, trash, typedLinks, wikilinks, useEvents }`。
- `searchnotes` / `core.searchAdvanced` 不传 `status` 时默认只返回 active；
  传 `{ status: "inbox" }` 读待整理，传 `{ status: "all" }` 取全部非回收站。

### 页面口径

- 独立子页「待整理」（`state.sub === "inbox"`，`renderInbox()`）：入口为侧栏
  「工具」组（带数量徽标）、笔记页操作行「待整理 N」与命令面板；底栏仍只有
  笔记 / 双链 / 问答。
- 卡片：复选框、标题（可点开整理面板）、两行摘要、领域与标签芯片（标签与领域
  同名时不重复显示）、「引用 N 篇已有笔记」（正文 `[[...]]` 对照 active 标题去重）、
  来源与日期、「整理」「删除」。批量条「已选 N 条 · 入库 / 删除」。
- 整理面板即编辑弹层加 `{ organize: true }`：主按钮文案「确认入库」，隐藏
  「返回查看 / 收藏」，保存即改 active 并回到待整理页；改名仍走「更新链接」。
- 新建笔记不再预写库：点头部/列表的「新建」只打开空白草稿弹层，保存时才创建，
  标题与正文都空则提示且不创建；头部不再保留第二个新建图标按钮。

### v0.7 验收

- 58 张真实卡：`npm test` 55 项全过，`verify:data` 仍为 58 张 / 74 双链 / 0 断链。
- 向浏览器库写入 3 张 `status: "inbox"` 卡：笔记页仍显示 58 条、领域计数不变、
  侧栏「待整理」徽标为 3；待整理页 3 张卡；批量入库 1 张后剩 2 张且该卡可被
  双链页计入；删除 1 张进回收站，恢复后回到待整理；整理 1 张改名/改领域后
  点「确认入库」回到待整理页、笔记库多 1 篇；390px 无横向溢出，深色模式无浅色残留。

### v0.8.1 导航口径（覆盖 v0.7 中「底栏仍只有笔记 / 双链 / 问答」的说法）

- 主导航 3 项：笔记 / 双链 / 知识图谱（`TABS`）；桌面侧栏「第二大脑」组与移动端底栏同源。
- 知识图谱为一级页（`state.tab === "graph"`，`renderGraph()`），页面无「返回笔记」返回条；
  侧栏点击「知识图谱」清空 `graphCenter` 回全局；笔记弹层「局部图谱」切到 graph 页签并带中心笔记。
- 问答为笔记页子页（`state.sub === "ask"`，`renderAsk()`）：入口为笔记页操作行「问答」按钮
  `#btn-qa`、命令面板「查证问答」；顶部有返回条 `#btn-back` 回到笔记列表；此时侧栏「笔记」高亮、
  页面标题「问答」；查证按钮 id 仍为 `#btn-ask`。
- 工具组：待整理（inbox 徽标）/ 知识体检 / 数据与备份；回收站仍为笔记页二级页。
- 路由顺序：`sub` 子页优先（inbox / ask / trash / health / data），再 `tab`（graph / links / notes）；
  离开 graph 页签即 `graph.stop()` 释放 Worker 与动画帧。
- 验收：`tests/v09.test.js` 3 项 + 全量 68 项；浏览器实测导航高亮、问答子页进出、局部图谱跳转、命令面板入口。

### v0.8.2 去小字注释口径

- 页面顶部不再放解释性说明段；空状态只写一句结论（如「没有待整理的内容。」「还没有笔记。」「回收站是空的。」「没有发现问题。」）。
- 计数、元数据、领域/标签、图例、悬停信息、错误与确认弹窗属于功能信息，保留。
- 知识图谱：`#graph-tip` 默认空，`:empty` 隐藏，仅悬停节点显示 `标题 · 领域 · N 条双链` 或 `标题 · 未解析链接`；摘要行只留 `N 个节点（含 M 个未解析）· K 条双链`；力学面板只留滑块与「恢复默认」。
- 编辑器：去掉 `[[` 补全语法提示条，字数行只留「字数 N」；占位符只写短标签。
- 验收：`tests/v10.test.js` 4 项 + 全量 72 项。

### v0.8.3 导航口径（覆盖 v0.8.1 中「笔记 / 双链 / 知识图谱」的三项说法）

- 主导航 4 项：笔记 / 知识图谱 / 待整理 / 知识体检（`TABS`）；桌面侧栏「第二大脑」组与移动端底栏同源，移动端底栏「待整理」带数量徽标。
- 删除独立「双链」页及 `linksPick` / `linksQ` / `linksSort` 状态与相关函数；全库链接看「知识图谱」，断链处理看「知识体检」，单篇双链面板留在笔记详情弹层；`core.linkReport` 保留作数据层口径。
- 待整理、知识体检是一级页（`state.tab === "inbox" | "health"`），无「返回笔记」返回条；页面标题取 `TABS` label。
- 工具组：数据与备份 / 回收站，仍为 `state.sub === "data" | "trash"` 的二级页，带返回条；问答仍为 `state.sub === "ask"`。
- 路由顺序：`sub` 子页（ask / trash / data）优先，再 `tab`（graph / inbox / health / notes）；离开 graph 页签即 `graph.stop()`。
- 验收：`tests/v11.test.js` 4 项 + 全量 76 项；390px 无横向溢出；控制台 0 报错。

### v0.9.0 图谱对齐口径（覆盖 v0.8.2 中「N 条双链」的图谱说法）

- 图谱边：`core.graphData()` 只读正文 `[[ ]]`、嵌入（含 frontmatter 中的 `[[ ]]`），不读 `typedLinks`；边 `type` 固定 `wiki`，`graph.js` 不再有类型配色。
- 路径解析：笔记路径取 `note.path`（其次旧字段 `filePath`，最后退回 `title`）；链接目标大小写不敏感、可省略 `.md`、支持 `./` 与 `../` 相对路径、路径后缀匹配；同名目标同目录优先，其次路径较短者；未解析节点标题去掉 `.md`。
- 自链：保留在图谱数据与度数中（节点权重按 forward + reverse 计 2），但不参与孤立连通判断；`showOrphans:false` 对全局节点、局部焦点和缺失焦点的 stub 一视同仁，只保留至少有一条非自环边连到其他保留节点的节点；返回边只包含最终保留节点之间的边。
- 渲染：节点半径统一为 Obsidian 的 `max(8, min(3 * sqrt(weight + 1), 30))`，局部图谱 `weight` 用跳数权重（焦点 30，按跳递减到 0），全局图谱用出入度（`deg`）；A↔B 双向边在渲染时按 `id.localeCompare` 只画一条，力学与悬停仍用完整有向边集。
- 增量更新：`Graph.prototype.setData(data)` 按 id 复用节点对象（保留坐标、速度、钉住状态、悬停/拖拽引用），新节点围绕已有邻居落点；Worker `data` 消息更新节点集合与连线并设 `alpha=0.3`，不重置存活节点；图谱页筛选、跳数、领域切换只调 `setData()`，不替换 `#graph-canvas`、不重置视口；全局↔局部切换仍重建页面与图谱实例。
- 开关与文案：全局 `graphShowOrphans` / `graphHideUnresolved` 与局部 `graphLocalShowOrphans` / `graphLocalHideUnresolved` 分离；局部视图显示五个开关：前向链接、后向链接、邻居互链、孤立笔记、未解析链接；全局视图显示孤立笔记、未解析链接。摘要行 `N个节点（M个未解析）· K条链接（P对节点）`（无双向对时省略括号），悬停 `标题 · 领域 · N条链接`（局部焦点追加 `· 局部中心`），未解析节点仍为 `标题 · 未解析链接`。
- 验收：`tests/v12.test.js` 8 项 + 全量 84 项；`verify:data` 58 张 / 74 条有向链接 / 0 断链 / 1 孤立；浏览器实测全局 58 节点 74 条链接（71对节点）、局部中心 4 节点 4 条链接（3对节点）、局部 0 节点空图与恢复、画布 DOM 全程不重建、控制台 0 报错。
