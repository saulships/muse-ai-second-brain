"use strict";
/* v0.6 acceptance tests: the 双链 page index — whole-library link report,
   per-note neighborhoods (out / in / mentions), broken targets, typed links,
   orphans, and the published linkreport action on the synthetic 58-card fixture. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const core = require("../space/js/core.js");
const { createActions } = require("../space/server/actions.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");

function loadReal() {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "library.json"), "utf8"));
  return (raw.notes || raw).map((n) => core.normalizeIncoming(n));
}

ok("link report on an empty library is zeros", () => {
  const r = core.linkReport([]);
  assert.strictEqual(r.notes, 0);
  assert.strictEqual(r.links, 0);
  assert.strictEqual(r.typed, 0);
  assert.strictEqual(r.covered, 0);
  assert.deepStrictEqual(r.orphans, []);
  assert.deepStrictEqual(r.broken, []);
  assert.deepStrictEqual(r.per, {});
});

ok("link report counts out, in, mentions, broken targets and orphans", () => {
  const a = core.createNote({ id: "a", title: "A", body: "见[[B]] 和 [[B|别名]]，还有 [[缺失]] [[缺失#小节]]" });
  const b = core.createNote({ id: "b", title: "B", body: "回到 [[A]]" });
  const c = core.createNote({ id: "c", title: "C", body: "没有链接" });
  const d = core.createNote({ id: "d", title: "D", body: "[[B]]" });
  core.addTypedLink(d, "A", "支持");
  const r = core.linkReport([a, b, c, d]);
  assert.strictEqual(r.notes, 4);
  assert.strictEqual(r.links, 6); // A 4 处 + B 1 处 + D 1 处
  assert.strictEqual(r.typed, 1);
  assert.strictEqual(r.covered, 3);
  assert.strictEqual(r.per.a.outN, 2);      // 去重后的目标：B 与 缺失
  assert.strictEqual(r.per.a.inN, 2);       // B 的正文链接 + D 的类型关联
  assert.deepStrictEqual(r.per.a.inSources.slice().sort(), ["B", "D"]);
  assert.strictEqual(r.per.b.outN, 1);
  assert.strictEqual(r.per.b.inN, 2);       // A 与 D
  assert.strictEqual(r.per.b.inMentions, 3); // A 提到两次 + D 一次
  assert.strictEqual(r.per.c.outN, 0);
  assert.strictEqual(r.per.c.inN, 0);
  assert.deepStrictEqual(r.orphans.map((o) => o.title), ["C"]);
  assert.deepStrictEqual(r.broken, [{ target: "缺失", count: 2 }]);
  // 回收站里的笔记不进入报告
  const trashed = Object.assign({}, c, { status: "trash" });
  const r2 = core.linkReport([a, b, d, trashed]);
  assert.strictEqual(r2.notes, 3);
  assert.strictEqual(r2.per.c, undefined);
});

ok("link report on the synthetic 58-card fixture", () => {
  const notes = loadReal();
  const r = core.linkReport(notes);
  assert.strictEqual(r.notes, 58);
  assert.strictEqual(r.links, 74);
  assert.strictEqual(r.broken.length, 0);
  assert.strictEqual(r.covered, 57);
  assert.strictEqual(r.orphans.length, 1);
  assert.strictEqual(r.orphans[0].title, "示例总览 · 孤立卡");
  assert.strictEqual(Object.keys(r.per).length, 58);
  const byTitle = {};
  notes.forEach((n) => { byTitle[n.title] = n; });
  const hub = r.per[byTitle["Linux · 示例枢纽"].id];
  assert.strictEqual(hub.outN, 1);
  assert.strictEqual(hub.inN, 2);
  assert.ok(hub.inSources.includes("Linux · 示例来源甲"));
  assert.ok(hub.inSources.includes("Linux · 示例来源乙"));
  const src = r.per[byTitle["Linux · 示例来源甲"].id];
  assert.strictEqual(src.outN, 3);
  assert.strictEqual(src.inN, 0);
});

ok("linkreport action agrees with notedetail and drops trash", () => {
  const store = { notes: loadReal(), reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const r = a.linkreport();
  assert.strictEqual(r.notes, 58);
  assert.strictEqual(r.links, 74);
  const hub = store.notes.find((n) => n.title === "Linux · 示例枢纽");
  const d = a.notedetail({ id: hub.id });
  assert.strictEqual(r.per[hub.id].inN, d.backlinks.length);
  let mentions = 0;
  d.backlinks.forEach((b) => { mentions += b.count; });
  assert.strictEqual(r.per[hub.id].inMentions, mentions);
  assert.strictEqual(r.per[hub.id].out.length, d.links.length);

  const moved = store.notes.find((n) => n.title === "Linux · 示例来源甲");
  moved.status = "trash";
  const r2 = a.linkreport();
  assert.strictEqual(r2.notes, 57);
  assert.strictEqual(r2.per[moved.id], undefined);
  // 它的出链也不再算进目标的入链
  assert.strictEqual(r2.per[hub.id].inN, 1);
});

console.log("\n" + passed + " tests passed");