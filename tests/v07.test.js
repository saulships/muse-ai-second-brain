"use strict";
/* v0.7 acceptance tests: the 待整理 (inbox) flow.
   Muse writes new cards with addnote({..., status: "inbox"}). Pending cards
   must stay out of every active-only surface (search, 双链, graph, health,
   topics/tags, previews) until the user confirms them with updatenote
   status:"active"; deleting sends them to trash and 恢复 puts them back. */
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

ok("default topic is 未分类 and createNote keeps an explicit inbox status", () => {
  const plain = core.createNote({ title: "没有领域" });
  assert.strictEqual(plain.topic, "未分类");
  assert.strictEqual(plain.status, "active");
  const pending = core.createNote({ title: "待确认", status: "inbox" });
  assert.strictEqual(pending.status, "inbox");
  assert.strictEqual(core.normalizeIncoming({ title: "坏状态", status: "weird" }).status, "active");
  assert.strictEqual(core.normalizeIncoming({ title: "待整理", status: "inbox" }).status, "inbox");
});

ok("inbox cards stay out of active-only core surfaces", () => {
  const a = core.createNote({ id: "a", title: "A", body: "见[[B]] 里的 [[待整理卡]]" });
  const b = core.createNote({ id: "b", title: "B", body: "回到 [[A]]" });
  const p = core.createNote({
    id: "p", title: "待整理卡", body: "独有词条只在待整理里 [[A]]", topic: "Linux", tags: ["Linux"], status: "inbox"
  });
  const all = [a, b, p];

  assert.strictEqual(core.searchAdvanced(all, "").length, 2);
  assert.strictEqual(core.searchAdvanced(all, "", { status: "inbox" }).length, 1);
  assert.strictEqual(core.searchAdvanced(all, "", { status: "all" }).length, 3);
  assert.strictEqual(core.backlinks(all, "A").length, 1);
  assert.deepStrictEqual(core.listTopics(all).map((t) => t.name), ["未分类"]);
  assert.deepStrictEqual(core.listTags(all), []);
  // v0.8: the link to the pending card shows as an unresolved virtual node
  assert.strictEqual(core.graphData(all, {}).nodes.length, 3);
  assert.strictEqual(core.graphData(all, { hideUnresolved: true }).nodes.length, 2);
  const rep = core.linkReport(all);
  assert.strictEqual(rep.notes, 2);
  assert.strictEqual(rep.per.p, undefined);
  // A links to 待整理卡, which is not an active target → broken from the active view
  assert.deepStrictEqual(rep.broken.map((x) => x.target), ["待整理卡"]);
  // pending sources never show up as backlinks of an active note
  assert.strictEqual(core.backlinkDetails(all, a).length, 1);
  assert.strictEqual(core.backlinkDetails(all, b).every((x) => x.note.id !== "p"), true);
  // an active note already links to the pending title: a rename while 整理
// must still offer to update that link (linkRefs counts active sources only)
  assert.strictEqual(core.linkRefs(all, "待整理卡").links, 1);
  assert.ok(core.suggestLinkTargets("待", all).every((c) => c.title !== "待整理卡"));
  const h = core.healthCheck(all);
  assert.ok(h.issues.every((i) => i.noteId !== "p"));
  assert.strictEqual(core.askQuestion(all, "独有词条").status, "none");
  assert.strictEqual(core.askQuestion(all, "独有词条").citations.length, 0);
  // JSON export keeps everything; pending is never silently dropped
  const json = core.exportJSON(all);
  const back = core.importJSON(json, []).added;
  assert.strictEqual(back.length, 3);
  assert.strictEqual(back.find((n) => n.id === "p").status, "inbox");
});

ok("actions: inbox → active, delete → trash → restore back to inbox", () => {
  const store = { notes: loadReal(), reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const before = a.libraryreport();
  assert.strictEqual(before.notes, 58);
  assert.strictEqual(before.inbox, 0);

  const card = a.addnote({
    title: "Muse · 待确认卡", body: "关联 [[Linux · 示例枢纽]]", status: "inbox"
  });
  assert.strictEqual(card.status, "inbox");
  assert.strictEqual(card.topic, "未分类");

  // nothing in the active surfaces moves
  assert.strictEqual(a.libraryreport().inbox, 1);
  assert.strictEqual(a.searchnotes({ query: "", status: "active" }).length, 58);
  assert.strictEqual(a.searchnotes({ query: "" }).length, 58);
  const inboxHits = a.searchnotes({ query: "", status: "inbox" });
  assert.strictEqual(inboxHits.length, 1);
  assert.strictEqual(inboxHits[0].note.id, card.id);
  assert.strictEqual(a.linkreport().notes, 58);
  assert.strictEqual(a.graph({}).nodes.length, 58);
  assert.strictEqual(a.listtopics().every((t) => t.name !== "未分类"), true);
  assert.strictEqual(a.notedetail({ id: card.id }).links[0].exists, true); // detail of the draft still resolves active titles
  assert.strictEqual(a.linkpreview({ title: "Muse · 待确认卡" }), null);
  const hub = store.notes.find((n) => n.title === "Linux · 示例枢纽");
  assert.strictEqual(a.backlinks({ id: hub.id }).some((b) => b.noteId === card.id), false);

  // arbitrary status values are refused
  a.updatenote({ id: card.id, patch: { status: "published" } });
  assert.strictEqual(card.status, "inbox");

  // a pending card deleted goes to trash and 恢复 puts it back in the inbox
  a.deletenote({ id: card.id });
  assert.strictEqual(card.status, "trash");
  assert.strictEqual(card.prevStatus, "inbox");
  assert.strictEqual(a.libraryreport().trash, 1);
  assert.strictEqual(a.libraryreport().inbox, 0);
  a.restorenote({ id: card.id });
  assert.strictEqual(card.status, "inbox");
  assert.strictEqual(card.prevStatus, undefined);
  assert.strictEqual(a.libraryreport().inbox, 1);

  // 整理 = updatenote status active; now it is a normal note
  const blank = a.addnote({ title: "空领域草稿", status: "inbox", topic: "占位" });
  blank.topic = "";
  a.updatenote({ id: blank.id, patch: { status: "active" } });
  assert.strictEqual(blank.topic, "未分类");
  a.deletenote({ id: blank.id });
  a.purgenote({ id: blank.id });
  a.updatenote({ id: card.id, patch: { topic: "Linux", status: "active" } });
  assert.strictEqual(card.status, "active");
  assert.strictEqual(card.prevStatus, undefined);
  assert.strictEqual(a.libraryreport().inbox, 0);
  assert.strictEqual(a.linkreport().notes, 59);
  assert.strictEqual(a.searchnotes({ query: "", status: "inbox" }).length, 0);
  assert.ok(a.listtopics().some((t) => t.name === "Linux"));
  assert.strictEqual(a.backlinks({ id: hub.id }).some((b) => b.noteId === card.id), true);
  const rep = a.linkreport();
  assert.strictEqual(rep.links, 74 + 1);

  // deleting an active note still restores to active
  a.deletenote({ id: card.id });
  assert.strictEqual(card.prevStatus, "active");
  a.restorenote({ id: card.id });
  assert.strictEqual(card.status, "active");
});

ok("synthetic 58-card fixture is untouched by the inbox rules", () => {
  const notes = loadReal();
  assert.strictEqual(notes.filter((n) => n.status === "active").length, 58);
  assert.strictEqual(notes.filter((n) => n.status === "inbox").length, 0);
  const store = { notes: notes.slice(), reviewAttempts: [], useEvents: [] };
  const a = createActions(store);
  const rep = a.linkreport();
  assert.strictEqual(rep.notes, 58);
  assert.strictEqual(rep.links, 74);
  assert.strictEqual(rep.broken.length, 0);
  assert.strictEqual(rep.orphans.length, 1);
  assert.strictEqual(a.searchnotes({ query: "", status: "active" }).length, 58);
  assert.strictEqual(a.searchnotes({ query: "", status: "inbox" }).length, 0);
});

ok("UI wiring: 待整理 page, single 新建 entry, draft save, tag row dedupe", () => {
  const app = fs.readFileSync(path.join(root, "space", "js", "app.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "space", "index.html"), "utf8");
  const css = fs.readFileSync(path.join(root, "space", "css", "app.css"), "utf8");
  assert.ok(app.includes("function renderInbox"));
  assert.ok(app.includes('if (state.tab === "inbox") return renderInbox();'));
  assert.ok(app.includes('data-inbox-open'));
  assert.ok(app.includes('data-inbox-del'));
  assert.ok(app.includes("确认入库"));
  assert.ok(app.includes('status: "active"') && app.includes("patch: { status: \"active\" }"));
  // 新建 opens a draft sheet; the row is only inserted on 保存
  assert.ok(app.includes("openNote(null, true)"));
  assert.ok(app.includes('toast("写点标题或正文再保存")'));
  // only one 新建 button
  assert.ok(!html.includes('id="btn-new"'));
  assert.ok(app.includes('id="btn-new-inline"'));
  assert.ok(!app.includes('getElementById("btn-new")'));
  // no "Inbox" default left in the client (legacy values are still tolerated)
  assert.ok(!app.includes('|| "Inbox"'));
  assert.ok(!app.includes('topic: "Inbox"'));
  // tag row drops topic duplicates / all-covering tags
  assert.ok(app.includes("!topicNames[t.name] && t.count < total"));
  // styles for the inbox page
  [".sb-inbox-card", ".sb-inbox-title", ".sb-batchbar", ".sb-check", ".sb-badge"].forEach((k) => {
    assert.ok(css.includes(k), "app.css missing " + k);
  });
});

console.log("\n" + passed + " tests passed");