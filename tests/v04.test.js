"use strict";
/* v0.4 acceptance tests: Obsidian-grade wikilinks — alias / heading / block /
   embed parsing, grouped backlinks with context, per-occurrence unlinked
   mentions, potential links, rename refactor with counts, fuzzy [[ picker
   and the matching server actions. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const core = require("../space/js/core.js");
const { createActions } = require("../space/server/actions.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");

ok("parseWikilink reads alias, heading, block and embed", () => {
  assert.deepStrictEqual(core.parseWikilink("A"), {
    target: "A", alias: "", heading: "", block: ""
  });
  assert.deepStrictEqual(core.parseWikilink("A|别名"), {
    target: "A", alias: "别名", heading: "", block: ""
  });
  assert.deepStrictEqual(core.parseWikilink("A#小节"), {
    target: "A", alias: "", heading: "小节", block: ""
  });
  assert.deepStrictEqual(core.parseWikilink("A#^0f681f|显示文本"), {
    target: "A", alias: "显示文本", heading: "", block: "0f681f"
  });
});

ok("link details keep heading, block, embed, line and paragraph", () => {
  const d = core.extractLinkDetails("见 [[A|别名]] 和 [[B#小节]]\n\n- ![[C]] `反驳`");
  assert.strictEqual(d.length, 3);
  assert.strictEqual(d[0].target, "A");
  assert.strictEqual(d[0].alias, "别名");
  assert.strictEqual(d[1].heading, "小节");
  assert.strictEqual(d[2].embed, true);
  assert.strictEqual(d[2].type, "反驳");
  assert.strictEqual(d[2].raw, "![[C]]");
  assert.strictEqual(d[0].line, 0);
  assert.ok(d[2].para.includes("![[C]]"));
  // unique targets collapse alias / heading variants
  assert.deepStrictEqual(core.extractLinks("[[A]] [[A|别名]] [[A#小节]] [[B]]"),
    ["A", "B"]);
});

ok("backlinks group by source note and keep every mention", () => {
  const target = core.createNote({ title: "目标", body: "" });
  const one = core.createNote({ title: "来源一", body: "前文 [[目标]]\n后文 [[目标#小节]]" });
  const two = core.createNote({ title: "来源二", body: "只有一次 [[目标]]" });
  const plain = core.createNote({ title: "无关", body: "提到目标但没链接" });
  const groups = core.backlinkDetails([target, one, two, plain], target);
  assert.strictEqual(groups.length, 2);
  const g1 = groups.find((g) => g.note.title === "来源一");
  assert.strictEqual(g1.count, 2);
  assert.strictEqual(g1.mentions.length, 2);
  assert.strictEqual(g1.mentions[1].heading, "小节");
  assert.ok(g1.mentions[0].para.includes("前文"));
  const g2 = groups.find((g) => g.note.title === "来源二");
  assert.strictEqual(g2.count, 1);
});

ok("unlinked mentions are per occurrence and can be linked one by one", () => {
  const target = core.createNote({ title: "目标笔记", body: "" });
  const src = core.createNote({ title: "来源", body: "先说目标笔记，再说目标笔记。" });
  const un = core.unlinkedMentions([target, src], target);
  assert.strictEqual(un.length, 2);
  assert.ok(un[0].index < un[1].index);

  const one = core.linkMention(src.body, "目标笔记", un[1].index);
  assert.strictEqual(one.changed, 1);
  assert.strictEqual(core.unlinkedMentions([target, { ...src, body: one.body }], target).length, 1);

  const all = core.linkMention(src.body, "目标笔记");
  assert.strictEqual(all.changed, 2);
  assert.strictEqual(core.unlinkedMentions([target, { ...src, body: all.body }], target).length, 0);
});

ok("potential links find titles mentioned without a link", () => {
  const a = core.createNote({ title: "栈和队列", body: "这里讲到了红黑树，但没链接。" });
  const red = core.createNote({ title: "红黑树", body: "" });
  const linked = core.createNote({ title: "已链", body: "[[红黑树]]" });
  const pot = core.potentialLinks(a, [a, red, linked]);
  assert.strictEqual(pot.length, 1);
  assert.strictEqual(pot[0].title, "红黑树");
  assert.strictEqual(pot[0].count, 1);
  // 已经在正文里链过的目标不再算潜在链接
  const b = core.createNote({ title: "已链过", body: "[[红黑树]] 和 红黑树" });
  assert.strictEqual(core.potentialLinks(b, [b, red]).length, 0);
});

ok("linkRefs counts files and links for the rename dialog", () => {
  const a = core.createNote({ id: "a", title: "旧名", body: "正文" });
  const b = core.createNote({ id: "b", title: "引用一", body: "见[[旧名]]和[[旧名|别名]]" });
  const c = core.createNote({ id: "c", title: "引用二", body: "![[旧名]]" });
  const refs = core.linkRefs([a, b, c], "旧名");
  assert.strictEqual(refs.files, 2);
  assert.strictEqual(refs.links, 3);
  assert.deepStrictEqual(refs.byNote.map((x) => x.id).sort(), ["b", "c"]);
});

ok("rename rewrites alias, heading, block and embed — and only exact titles", () => {
  const a = core.createNote({ id: "a", title: "旧名", body: "正文" });
  const b = core.createNote({
    id: "b", title: "引用",
    body: "[[旧名]] [[旧名|别名]] [[旧名#小节]] [[旧名#^abc|块]] ![[旧名]] [[旧名字]]"
  });
  core.addTypedLink(b, "旧名", "支持");
  b.dismissedLinks = ["旧名"];
  const r = core.renameNote([a, b], "a", "新名");
  assert.strictEqual(r.files, 1);
  assert.strictEqual(r.links, 6); // 5 wikilinks + 1 typed link
  assert.ok(b.body.includes("[[新名]]"));
  assert.ok(b.body.includes("[[新名|别名]]"));
  assert.ok(b.body.includes("[[新名#小节]]"));
  assert.ok(b.body.includes("[[新名#^abc|块]]"));
  assert.ok(b.body.includes("![[新名]]"));
  assert.ok(b.body.includes("[[旧名字]]"), "更长的标题不能被误改");
  assert.strictEqual(b.links[0].target, "新名");
  assert.deepStrictEqual(b.dismissedLinks, ["新名"]);
});

ok("rename can leave links untouched (不做更新)", () => {
  const a = core.createNote({ id: "a", title: "旧名", body: "" });
  const b = core.createNote({ id: "b", title: "引用", body: "[[旧名]]" });
  const r = core.renameNote([a, b], "a", "新名", { updateLinks: false });
  assert.strictEqual(a.title, "新名");
  assert.strictEqual(r.links, 0);
  assert.ok(b.body.includes("[[旧名]]"));
});

ok("fuzzy match ranks substring first and returns highlight ranges", () => {
  const hit = core.fuzzyMatch("no", "No prior experience");
  assert.ok(hit && hit.ranges.length === 1);
  assert.strictEqual(hit.ranges[0][0], 0);
  assert.strictEqual(core.fuzzyMatch("xyz", "abc"), null);

  const notes = [
    core.createNote({ id: "1", title: "Linux · 示例枢纽", topic: "Linux" }),
    core.createNote({ id: "2", title: "数据结构第04章_栈和stack", topic: "数据结构" }),
    core.createNote({ id: "3", title: "栈和队列", topic: "数据结构" })
  ];
  const picks = core.suggestLinkTargets("栈", notes, { limit: 5 });
  assert.ok(picks.length >= 2);
  assert.strictEqual(picks[0].title, "栈和队列", "最短的完整命中排最前");
  assert.ok(picks.every((p) => p.ranges.length > 0));

  const heads = core.suggestHeadings(
    core.createNote({ title: "T", body: "# 一级\n## 二级小节\n### 三级" }), "小节");
  assert.strictEqual(heads.length, 1);
  assert.strictEqual(heads[0].level, 2);
  assert.strictEqual(heads[0].text, "二级小节");
});

ok("rendering shows alias, heading fragment, embeds and missing targets", () => {
  const html = core.renderMarkdown(
    "[[A|别名]] [[B#小节]] ![[C]] ![[缺失]]",
    { exists: (t) => t !== "缺失", embed: (t) => (t === "C" ? "<p>被嵌入的正文</p>" : null) }
  );
  assert.ok(html.includes(">别名</button>"));
  assert.ok(html.includes('data-link-heading="小节"'));
  assert.ok(html.includes("sb-wl-frag"));
  assert.ok(html.includes("sb-embed"));
  assert.ok(html.includes("被嵌入的正文"));
  assert.ok(html.includes("sb-embed-missing"));
});

ok("server actions expose the v0.4 link surface", () => {
  const store = { notes: [], reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const target = a.addnote({ title: "目标", body: "" });
  const src = a.addnote({ title: "来源", body: "见[[目标]]，另一次[[目标]]。" });
  a.addnote({ title: "别的", body: "这里提到目标但没链接" });

  const d = a.notedetail({ id: target.id });
  assert.strictEqual(d.backlinks.length, 1);
  assert.strictEqual(d.backlinks[0].count, 2);
  assert.strictEqual(d.backlinks[0].mentions.length, 2);
  assert.ok(Array.isArray(d.potential));
  assert.strictEqual(d.refs.links, 2);

  const preview = a.linkpreview({ title: "来源" });
  assert.strictEqual(preview.title, "来源");
  assert.strictEqual(a.linkpreview({ title: "不存在" }), null);

  const refs = a.linkrefs({ id: target.id });
  assert.strictEqual(refs.files, 1);
  assert.strictEqual(refs.links, 2);

  const pot = a.potentiallinks({ id: store.notes[2].id });
  assert.ok(pot.some((p) => p.title === "目标"));

  // 只链其中一次
  const un = a.unlinkedmentions({ id: target.id });
  assert.strictEqual(un.length, 1);
  a.linkmention({ id: un[0].noteId, target: "目标", index: un[0].index });
  assert.ok(src.body.includes("[[目标]]"));

  // 重命名时选择不做更新：链接保持旧标题
  const before = src.body;
  const r = a.renamenote({ id: target.id, title: "新目标", updateLinks: false });
  assert.strictEqual(r.links, 0);
  assert.strictEqual(src.body, before);
  assert.ok(src.body.includes("[[目标]]"));

  // 改回原名：没有链接指向「新目标」，所以一条都不动
  const r2 = a.renamenote({ id: target.id, title: "目标", updateLinks: true });
  assert.strictEqual(r2.links, 0);
  assert.strictEqual(r2.files, 0);

  // 这次真的改名并更新链接：两个文件里的 3 条链接一起改写
  const r3 = a.renamenote({ id: target.id, title: "目标二", updateLinks: true });
  assert.strictEqual(r3.files, 2);
  assert.strictEqual(r3.links, 3);
  assert.ok(src.body.includes("[[目标二]]"));
});

ok("the synthetic 58-card fixture still parses and every link resolves", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "library.json"), "utf8"));
  const notes = (raw.notes || raw).map((n) => core.normalizeIncoming(n));
  assert.strictEqual(notes.length, 58);
  const titles = new Set(notes.map((n) => n.title));
  let links = 0;
  notes.forEach((n) => {
    core.extractLinkDetails(n.body).forEach((l) => {
      links++;
      assert.ok(titles.has(l.target), "断链：" + n.title + " -> " + l.target);
    });
  });
  assert.strictEqual(links, 74);
  // 每张卡的反链分组都能算出来
  notes.forEach((n) => {
    const groups = core.backlinkDetails(notes, n);
    groups.forEach((g) => assert.ok(g.count > 0));
  });
});

console.log("\n" + passed + " tests passed");
