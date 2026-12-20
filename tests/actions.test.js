"use strict";
const assert = require("assert");
const { createActions } = require("../space/server/actions.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }

const store = { notes: [], reviewAttempts: [], useEvents: [] };
const a = createActions(store);

ok("empty store stats are honest zeros", () => {
  const s = a.stats();
  assert.deepStrictEqual(
    { total: s.total, demo: s.demo, trash: s.trash, due: s.due },
    { total: 0, demo: 0, trash: 0, due: 0 });
});

ok("importdemo adds 8 demo notes, cleardemo removes only demo", () => {
  const mine = a.addnote({ title: "我的笔记", body: "真实内容", topic: "工作" });
  const res = a.importdemo();
  assert.strictEqual(res.added, 8);
  assert.strictEqual(a.stats().demo, 8);
  const cleared = a.cleardemo();
  assert.strictEqual(cleared.removed, 8);
  assert.strictEqual(a.stats().total, 1);
  assert.strictEqual(store.notes[0].id, mine.id);
});

ok("soft delete, restore, purge only from trash", () => {
  const n = a.addnote({ title: "临时", body: "x" });
  assert.throws(() => a.purgenote({ id: n.id }));
  a.deletenote({ id: n.id });
  assert.strictEqual(a.stats().trash, 1);
  a.restorenote({ id: n.id });
  assert.strictEqual(a.stats().trash, 0);
  a.deletenote({ id: n.id });
  a.purgenote({ id: n.id });
  assert.ok(!store.notes.find((x) => x.id === n.id));
});

ok("review grading records attempts and reschedules", () => {
  const n = a.addnote({ title: "复习卡", body: "答案", question: "问题？" });
  const graded = a.gradereview({ id: n.id, grade: "again" });
  assert.strictEqual(graded.lapses, 1);
  assert.strictEqual(store.reviewAttempts.length, 1);
  assert.strictEqual(a.reviewqueue().mistakes.length, 1);
});

ok("markreused feeds reuse stats", () => {
  const n = store.notes.find((x) => x.status === "active");
  a.markreused({ id: n.id, context: "test" });
  assert.strictEqual(a.stats().reuse7d, 1);
});

ok("markdown export/import through actions", () => {
  const { markdown } = a.exportmarkdown();
  const store2 = { notes: [], reviewAttempts: [], useEvents: [] };
  const b = createActions(store2);
  const res = b.importmarkdown({ markdown });
  assert.ok(res.added > 0);
  assert.strictEqual(b.stats().total, res.added);
  const again = b.importmarkdown({ markdown });
  assert.strictEqual(again.added, 0);
});

ok("askquestion refuses without evidence", () => {
  const res = a.askquestion({ question: "火星殖民计划细节" });
  assert.strictEqual(res.answered, false);
});


ok("importmarkdown dedupes within batch; rename/link actions", () => {
  const store3 = { notes: [], reviewAttempts: [], useEvents: [] };
  const c = createActions(store3);
  const md = "---\ntitle: \"同名\"\n---\n甲\n\n<!-- note -->\n\n---\ntitle: \"同名\"\n---\n乙";
  const res = c.importmarkdown({ markdown: md });
  assert.strictEqual(res.added, 1);
  assert.strictEqual(res.skipped, 1);
  const n = c.addnote({ title: "源", body: "见[[同名]]" });
  c.addlink({ id: n.id, target: "同名", type: "反驳" });
  assert.strictEqual(n.links[0].type, "反驳");
  c.renamenote({ id: store3.notes[0].id, title: "改名后" });
  assert.ok(n.body.includes("[[改名后]]"));
  assert.strictEqual(n.links[0].target, "改名后");
  assert.ok(Array.isArray(c.suggestlinks({ id: n.id })));
});


ok("removelink and reviewedToday match the live Space", () => {
  const store4 = { notes: [], reviewAttempts: [], useEvents: [] };
  const d = createActions(store4);
  const n = d.addnote({ title: "源", body: "x", question: "q" });
  d.addlink({ id: n.id, target: "目标", type: "支持" });
  d.removelink({ id: n.id, target: "目标" });
  assert.strictEqual(n.links.length, 0);
  assert.strictEqual(d.stats().reviewedToday, 0);
  d.gradereview({ id: n.id, grade: "easy" });
  assert.strictEqual(d.stats().reviewedToday, 1);
});

console.log("\n" + passed + " tests passed");
