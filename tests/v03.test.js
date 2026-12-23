"use strict";
/* v0.3 acceptance tests: editing-safe import, real search, graph, health,
   rendering safety and the new published actions. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const core = require("../space/js/core.js");
const { createActions } = require("../space/server/actions.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");

ok("legacy fields map onto the model, unknown fields survive", () => {
  const n = core.normalizeIncoming({
    id: 7, title: "旧卡", body: "正文", star: true,
    dueAt: 1797865518745, checkedAt: 1797779118748,
    typedLinks: [{ target: "A", type: "支持" }],
    source_type: "课程", level: 2, lastGrade: "easy", reuseCount: 3
  });
  assert.strictEqual(n.id, 7);
  assert.strictEqual(n.favorite, true);
  assert.strictEqual(n.nextReviewAt, new Date(1797865518745).toISOString());
  assert.strictEqual(n.lastCheckedAt, new Date(1797779118748).toISOString());
  assert.deepStrictEqual(n.links, [{ target: "A", type: "支持" }]);
  assert.strictEqual(n.sourceType, "课程");
  assert.strictEqual(n.reuseCount, 3);
  assert.strictEqual(n.extra.level, 2);
  assert.strictEqual(n.extra.lastGrade, "easy");
});

ok("links and typedLinks merge instead of shadowing each other", () => {
  const n = core.normalizeIncoming({
    title: "x",
    links: [{ target: "A", type: "相关" }],
    typedLinks: [{ target: "A", type: "支持" }, { target: "B" }]
  });
  assert.deepStrictEqual(n.links, [
    { target: "A", type: "相关" },
    { target: "A", type: "支持" },
    { target: "B", type: "相关" }
  ]);
});

ok("import never collides with an existing id and dedupes by title", () => {
  const existing = [core.createNote({ id: "note_1", title: "甲" })];
  const res = core.importJSON(JSON.stringify({
    notes: [{ id: "note_1", title: "乙" }, { id: "note_1", title: "甲" }]
  }), existing);
  assert.strictEqual(res.added.length, 1);
  assert.strictEqual(res.skipped, 1);
  assert.notStrictEqual(res.added[0].id, "note_1");
});

ok("the synthetic 58-card fixture imports whole", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "library.json"), "utf8"));
  const res = core.importJSON(JSON.stringify(raw), []);
  assert.strictEqual(res.added.length, 58);
  assert.strictEqual(res.skipped, 0);
  assert.strictEqual(new Set(res.added.map((n) => n.title)).size, 58);
  assert.ok(res.added.every((n) => n.body && n.question));
});

ok("search syntax: tag:, -tag:, is:star, limit", () => {
  const notes = [
    core.createNote({
      title: "Linux 进程", body: "进程调度", tags: ["示例"], topic: "Linux",
      question: "q", favorite: true,
      nextReviewAt: new Date(Date.now() - 1000).toISOString()
    }),
    core.createNote({ title: "示例 矛盾", body: "主要矛盾", tags: ["示例"], topic: "哲学示例" }),
    core.createNote({ title: "孤立卡", body: "没有标签", tags: [], topic: "Inbox" })
  ];
  assert.strictEqual(core.searchAdvanced(notes, "is:star").length, 1);
  assert.strictEqual(core.searchAdvanced(notes, "tag:示例").length, 2);
  assert.strictEqual(core.searchAdvanced(notes, "-tag:示例").length, 1);
  assert.strictEqual(core.searchAdvanced(notes, "topic:哲学示例").length, 1);
  assert.strictEqual(core.searchAdvanced(notes, "", { limit: 2 }).length, 2);
  const hit = core.searchAdvanced(notes, "矛盾")[0];
  assert.strictEqual(hit.note.title, "示例 矛盾");
  assert.ok(hit.reasons.length > 0);
  assert.ok(hit.snippet.includes("矛盾"));
  assert.ok(hit.terms.length > 0);
});

ok("link details keep alias, heading and inline type", () => {
  const d = core.extractLinkDetails("见 [[A|别名]] 和 [[B#小节]]\n- [[C]] `反驳`");
  assert.strictEqual(d.length, 3);
  assert.strictEqual(d[0].target, "A");
  assert.strictEqual(d[0].alias, "别名");
  assert.strictEqual(d[1].target, "B");
  assert.strictEqual(d[2].type, "反驳");
});

ok("backlinks, unlinked mentions and mention-to-link", () => {
  const target = core.createNote({ title: "目标笔记", body: "" });
  const plain = core.createNote({ title: "来源", body: "这里提到目标笔记，但没链接" });
  const linked = core.createNote({ title: "已链", body: "见[[目标笔记]]" });
  const pool = [target, plain, linked];
  const back = core.backlinkDetails(pool, target);
  assert.strictEqual(back.length, 1);
  assert.strictEqual(back[0].note.title, "已链");
  const un = core.unlinkedMentions(pool, target);
  assert.strictEqual(un.length, 1);
  assert.strictEqual(un[0].note.title, "来源");

  const store = { notes: pool.slice(), reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  a.linkmention({ id: plain.id, target: "目标笔记" });
  assert.ok(plain.body.includes("[[目标笔记]]"));
  assert.strictEqual(core.unlinkedMentions(store.notes, target).length, 0);
});

ok("graph: global and local by depth, orphan flags", () => {
  const n1 = core.createNote({ id: "n1", title: "A", body: "[[B]]" });
  const n2 = core.createNote({ id: "n2", title: "B", body: "[[C]]" });
  const n3 = core.createNote({ id: "n3", title: "C", body: "" });
  const n4 = core.createNote({ id: "n4", title: "D", body: "" });
  const all = [n1, n2, n3, n4];
  const g = core.graphData(all, {});
  assert.strictEqual(g.nodes.length, 4);
  assert.strictEqual(g.edges.length, 2);
  assert.ok(g.nodes.find((n) => n.id === "n4").orphan);
  assert.strictEqual(core.graphData(all, { center: "n1", depth: 1 }).nodes.length, 2);
  assert.strictEqual(core.graphData(all, { center: "n1", depth: 2 }).nodes.length, 3);
  // v0.7: default topic is 未分类 (was Inbox)
  assert.strictEqual(core.graphData(all, { topic: "未分类" }).nodes.length, 4);
});

ok("health check finds broken links and orphans", () => {
  const a = core.createNote({ title: "断链卡", body: "见[[不存在的笔记]]" });
  const b = core.createNote({ title: "无题卡", body: "正文" });
  const h = core.healthCheck([a, b]);
  assert.ok(h.counts.broken >= 1);
  assert.ok(h.counts.orphan >= 1);
  assert.strictEqual(h.total, h.issues.length);
  assert.ok(h.issues.every((i) => i.noteId && i.title && i.detail && i.fix));
});

ok("markdown rendering escapes and wires wikilinks and tags", () => {
  const html = core.renderMarkdown(
    "# 标题\n<script>alert(1)</script>\n见[[A]] 与 [[缺失]] #期末",
    { exists: (t) => t === "A" }
  );
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes('data-link-title="A"'));
  assert.ok(html.includes("sb-wikilink-missing"));
  assert.ok(html.includes('data-tag="期末"'));
  assert.ok(html.includes("<h1>"));
});

ok("outline and word count", () => {
  const o = core.outline("# 一\n## 二\n正文");
  assert.deepStrictEqual(o.map((x) => x.text), ["一", "二"]);
  assert.strictEqual(o[1].level, 2);
  const w = core.wordCount("你好 hello");
  assert.strictEqual(w.cjk, 2);
  assert.strictEqual(w.words, 1);
  assert.strictEqual(w.total, 3);
});


ok("v0.3 actions: importjson, notedetail, export, report", () => {
  const store = { notes: [], reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const imp = a.importjson({
    json: JSON.stringify({
      notes: [{ id: 1, title: "甲", body: "[[乙]]", star: true, dueAt: 1797865518745 }]
    })
  });
  assert.strictEqual(imp.added, 1);
  const n = store.notes[0];
  const d = a.notedetail({ id: n.id });
  assert.ok(d.rendered.includes('data-link-title="乙"'));
  assert.ok(d.words.total >= 0);
  assert.ok(Array.isArray(d.outline));
  assert.ok(a.healthcheck().counts.broken >= 1);
  // v0.7: a note without a topic lands in 未分类 (was Inbox)
  assert.deepStrictEqual(a.listtopics().map((t) => t.name), ["未分类"]);
  assert.deepStrictEqual(a.listtags(), []);

  assert.ok(a.exportnote({ id: n.id }).markdown.includes("甲"));
  assert.strictEqual(a.libraryreport().personal, 1);
  // v0.8: dangling links show up as unresolved virtual nodes unless hidden
  assert.strictEqual(a.graph({}).nodes.length, 2);
  assert.strictEqual(a.graph({}).nodes.filter((x) => x.type === "unresolved").length, 1);
  assert.strictEqual(a.graph({ hideUnresolved: true }).nodes.length, 1);
  assert.strictEqual(a.searchnotes({ query: "", limit: 1 }).length, 1);
  assert.strictEqual(a.backlinks({ id: n.id }).length, 0);
  assert.strictEqual(a.unlinkedmentions({ id: n.id }).length, 0);
});

ok("updatenote cannot rewrite identity or creation time", () => {
  const store = { notes: [], reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const n = a.addnote({ title: "原题", body: "b" });
  const created = n.createdAt;
  a.updatenote({
    id: n.id,
    patch: { id: "hack", createdAt: "2000-01-01T00:00:00.000Z", body: "新正文" }
  });
  assert.strictEqual(store.notes[0].id, n.id);
  assert.notStrictEqual(n.id, "hack");
  assert.strictEqual(n.createdAt, created);
  assert.strictEqual(n.body, "新正文");
});

ok("schema and client assets carry the v0.3 additions", () => {
  const sql = fs.readFileSync(path.join(root, "space", "server", "schema.sql"), "utf8");
  [/links\s+TEXT/, /dismissed_links\s+TEXT/, /extra\s+TEXT/, /reuse_count\s+INTEGER/,
   "idx_notes_topic", "idx_review_attempts_note"].forEach((k) => {
    const hit = k instanceof RegExp ? k.test(sql) : sql.includes(k);
    assert.ok(hit, "schema.sql 缺少 " + k);
  });
  const html = fs.readFileSync(path.join(root, "space", "index.html"), "utf8");
  assert.ok(html.includes("js/graph.js"));
  const css = fs.readFileSync(path.join(root, "space", "css", "app.css"), "utf8");
  ["--sb-line", "--sb-text", "--sb-muted", "--sb-accent", ".sb-md", ".sb-palette"]
    .forEach((k) => assert.ok(css.includes(k), "app.css 缺少 " + k));
});

console.log("\n" + passed + " tests passed");
