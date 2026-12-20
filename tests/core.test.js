"use strict";
const assert = require("assert");
const core = require("../space/js/core.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const now = Date.parse("2026-01-01T00:00:00Z");

const notes = [
  core.createNote({ title: "睡眠不足会放大焦虑", body: "睡不好时情绪调节下降。见 [[睡前一小时降刺激]]。",
    topic: "健康", tags: ["睡眠"], question: "为什么睡不好更焦虑？", source: "示例" }, now),
  core.createNote({ title: "睡前一小时降刺激", body: "失眠时调暗灯光，放下手机。",
    topic: "健康", tags: ["睡眠", "习惯"], question: "睡前做什么？" }, now),
  core.createNote({ title: "间隔复习为什么有效", body: "主动回忆延长记忆保持。",
    topic: "学习", tags: ["记忆", "复习"], question: "复习节奏？" }, now)
];

ok("symptom search hits with reasons", () => {
  const hits = core.searchNotes(notes, "焦虑");
  assert.strictEqual(hits[0].note.title, "睡眠不足会放大焦虑");
  assert.ok(hits[0].reasons.length > 0);
});

ok("alias expansion: 睡不着 -> 失眠/睡眠", () => {
  const hits = core.searchNotes(notes, "睡不着");
  assert.ok(hits.length >= 2);
});

ok("wikilinks and backlinks", () => {
  assert.deepStrictEqual(core.extractLinks(notes[0].body), ["睡前一小时降刺激"]);
  const backs = core.backlinks(notes, "睡前一小时降刺激");
  assert.strictEqual(backs.length, 1);
  assert.strictEqual(backs[0].title, "睡眠不足会放大焦虑");
});

ok("capture suggestion is only a suggestion", () => {
  const s = core.suggestCapture("健康 睡眠不足会放大焦虑 #睡眠 #情绪\n正文", notes);
  assert.strictEqual(s.topic, "健康");
  assert.deepStrictEqual(s.tags, ["睡眠", "情绪"]);
  assert.ok(s.links.includes("睡眠不足会放大焦虑"));
});

ok("three-grade review scheduling", () => {
  const again = core.gradeReview(notes[0], "again", now);
  const hard = core.gradeReview(notes[0], "hard", now);
  const easy = core.gradeReview(notes[0], "easy", now);
  assert.strictEqual(new Date(again.nextReviewAt) - now, 1 * core.DAY);
  assert.strictEqual(new Date(hard.nextReviewAt) - now, 3 * core.DAY);
  assert.strictEqual(new Date(easy.nextReviewAt) - now, 7 * core.DAY);
  assert.strictEqual(again.lapses, 1);
});

ok("grounded QA cites sources and refuses without evidence", () => {
  const res = core.askQuestion(notes, "失眠怎么办");
  assert.strictEqual(res.answered, true);
  assert.ok(res.citations.length > 0 && res.citations[0].source);
  const none = core.askQuestion(notes, "量子纠缠实验步骤");
  assert.strictEqual(none.answered, false);
  assert.strictEqual(none.citations.length, 0);
});

ok("markdown round-trip keeps fields and wikilinks", () => {
  const md = core.exportMarkdown(notes);
  const back = core.importMarkdown(md, now);
  assert.strictEqual(back.length, 3);
  assert.strictEqual(back[0].title, notes[0].title);
  assert.deepStrictEqual(back[0].tags, notes[0].tags);
  assert.ok(back[0].body.includes("[[睡前一小时降刺激]]"));
  assert.strictEqual(back[0].question, notes[0].question);
});

ok("json round-trip dedupes by title", () => {
  const json = core.exportJSON(notes);
  const res = core.importJSON(json, notes, now);
  assert.strictEqual(res.added.length, 0);
  assert.strictEqual(res.skipped, 3);
  const fresh = core.importJSON(json, [], now);
  assert.strictEqual(fresh.added.length, 3);
});

ok("xss escaping and safe highlight", () => {
  const evil = "<script>alert(1)</script> 睡眠";
  const out = core.highlight(evil, "睡眠");
  assert.ok(!out.includes("<script>"));
  assert.ok(out.includes("<mark>睡眠</mark>"));
});

ok("stats are real counts", () => {
  const s = core.stats(notes, [{ usedAt: new Date(now).toISOString() }], now + 2 * core.DAY);
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.due, 3);
  assert.strictEqual(s.reuse7d, 1);
  assert.strictEqual(s.trash, 0);
});


ok("ask returns paragraph evidence, related, or none", () => {
  const kb = [
    core.createNote({ title: "春季版范围评审", source: "4月8日项目会议纪要",
      body: "其他议题。".repeat(40) + "\n本期暂缓离线同步。原因是多设备冲突还没有可靠的处理方案，先保证在线编辑稳定。下次评审再决定。" }, now),
    core.createNote({ title: "离线同步调研", body: "收集了三家竞品的离线功能" }, now),
    core.createNote({ title: "示例", isDemo: true, body: "本期暂缓离线同步。原因是示例。" }, now)
  ];
  const res = core.askQuestion(kb, "我们上次为什么没做离线同步？");
  assert.strictEqual(res.status, "evidence");
  assert.strictEqual(res.citations[0].title, "春季版范围评审");
  assert.ok(res.citations[0].excerpt.includes("暂缓离线同步"));
  assert.ok(kb[0].body.slice(res.citations[0].start, res.citations[0].end)
    === res.citations[0].excerpt);
  const rel = core.askQuestion([kb[1]], "我们上次为什么没做离线同步？");
  assert.strictEqual(rel.status, "related");
  assert.strictEqual(rel.answered, false);
  assert.strictEqual(core.askQuestion(kb, "为什么").status, "none");
});

ok("recent sorts newest first; demo excluded from stats/ask", () => {
  const old = core.createNote({ title: "旧", body: "x" }, now);
  const fresh = core.createNote({ title: "新", body: "x" }, now + core.DAY);
  assert.strictEqual(core.searchNotes([old, fresh], "")[0].note.title, "新");
  const demo = core.createNote({ title: "示例", isDemo: true, body: "秘密事实" }, now);
  assert.strictEqual(core.stats([demo], [], now).total, 0);
  assert.strictEqual(core.stats([demo], [], now).demo, 1);
  assert.strictEqual(core.askQuestion([demo], "秘密事实").answered, false);
});

ok("suggestLinks with reasons, dismiss sticks, typed links", () => {
  const a = core.createNote({ title: "产品反思", topic: "产品", tags: ["产品"],
    body: "做产品总是在不断增加功能，忽略用户最核心的需求，要减少不必要的功能。" }, now);
  const b = core.createNote({ title: "MVP最小可行产品", topic: "产品", tags: ["产品"],
    body: "MVP强调减少不必要的功能，先验证用户核心需求。" }, now);
  const c = core.createNote({ title: "红烧肉", topic: "生活", body: "五花肉焯水炒糖色。" }, now);
  const sg = core.suggestLinks(a, [a, b, c]);
  assert.strictEqual(sg.length, 1);
  assert.ok(sg[0].reasons.length > 0);
  core.dismissSuggestion(a, b.title);
  assert.strictEqual(core.suggestLinks(a, [a, b, c]).length, 0);
  core.addTypedLink(a, b.title, "替代");
  assert.deepStrictEqual(a.links, [{ target: b.title, type: "替代" }]);
  assert.ok(core.backlinks([a, b], b.title).includes(a));
});

ok("rename propagates to wikilinks, aliases and typed links", () => {
  const a = core.createNote({ title: "旧名", body: "正文" }, now);
  const d = core.createNote({ title: "引用", body: "见[[旧名]]和[[旧名|别名]]" }, now);
  core.addTypedLink(d, "旧名", "支持");
  const r = core.renameNote([a, d], a.id, "新名");
  assert.strictEqual(r.updated, 1);
  assert.ok(d.body.includes("[[新名]]") && d.body.includes("[[新名|别名]]"));
  assert.strictEqual(d.links[0].target, "新名");
});


ok("why-question needs causal passage; connections one hop", () => {
  const kb = [
    core.createNote({ id: "a", title: "范围评审",
      body: "离线同步竞品调研。" + "其他议题。".repeat(50) +
        "本期暂缓离线同步。原因是多端冲突尚未解决。[[项目风险]]" }, now),
    core.createNote({ id: "b", title: "项目风险", body: "[[下一步]]" }, now),
    core.createNote({ id: "c", title: "下一步", body: "计划" }, now),
    core.createNote({ id: "d", title: "周报", body: "[[范围评审]]" }, now),
    core.createNote({ id: "e", title: "示例", isDemo: true, body: "[[范围评审]]" }, now)
  ];
  const r = core.askQuestion(kb, "我们上次为什么没做离线同步？");
  assert.strictEqual(r.status, "evidence");
  assert.ok(r.citations[0].excerpt.includes("多端冲突"));
  assert.deepStrictEqual(r.connections.map((x) => x.noteId).sort(), ["b", "d"]);
  const topicOnly = core.askQuestion(
    [core.createNote({ title: "调研", body: "离线同步有三个竞品。" }, now)],
    "我们上次为什么没做离线同步？");
  assert.strictEqual(topicOnly.status, "related");
  assert.strictEqual(topicOnly.answered, false);
});

console.log("\n" + passed + " tests passed");
