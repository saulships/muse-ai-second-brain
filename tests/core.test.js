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

console.log("\n" + passed + " tests passed");
