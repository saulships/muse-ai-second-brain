"use strict";
/* v0.8.3 acceptance tests: fold 双链 into 知识图谱 and promote 待整理 / 知识体检.
   主导航四项 = 笔记 / 知识图谱 / 待整理 / 知识体检；双链页与旧路由清理干净；
   工具组 = 数据与备份 / 回收站；问答仍是笔记子页。 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "space", "js", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "space", "css", "app.css"), "utf8");

function between(src, start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, "missing start marker: " + start);
  const b = src.indexOf(end, a);
  assert.ok(b > a, "missing end marker: " + end);
  return src.slice(a, b);
}

ok("primary nav has four tabs and no standalone 双链 page", () => {
  const tabs = between(app, "var TABS = [", "];");
  const ids = [...tabs.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(ids, ["notes", "graph", "inbox", "health"]);
  assert.strictEqual(ids.length, 4);
  assert.ok(!app.includes('id: "links"'));
  assert.ok(!app.includes('label: "双链"'));
  assert.ok(!/function renderLinks\b/.test(app));
  assert.ok(!app.includes("renderLinks("));
  assert.ok(!app.includes("linksPick") && !app.includes("linksQ") && !app.includes("linksSort"));
  assert.ok(!app.includes("data-links-pick") && !app.includes("data-links-back"));
  assert.ok(!app.includes('placeholder="筛选双链"'));
  assert.ok(!app.includes("可在双链页的断链里创建"));
});

ok("待整理 and 知识体检 are top-level tabs without back bars", () => {
  assert.ok(app.includes('if (state.tab === "inbox") return renderInbox();'));
  assert.ok(app.includes('if (state.tab === "health") return renderHealth();'));
  assert.ok(!app.includes('state.sub === "inbox"') && !app.includes('state.sub === "health"'));
  assert.ok(!app.includes('goSub("inbox")') && !app.includes('goSub("health")'));

  const inbox = between(app, "function renderInbox()", "Graph");
  assert.ok(!inbox.includes("backBar()"));
  assert.ok(!inbox.includes("bindBack()"));
  const health = between(app, "function renderHealth()", "Ask");
  assert.ok(!health.includes("backBar()"));
  assert.ok(!health.includes("bindBack()"));
});

ok("nav helper, tools group, notes action row and palette match the new layout", () => {
  const nav = between(app, "function bindNav()", "function backBar()");
  assert.ok(nav.includes('goTab(t.getAttribute("data-tab"))'));
  assert.ok(nav.includes('goSub(s.getAttribute("data-sub"))'));
  assert.ok(nav.includes('function goTab(tab)'));
  assert.ok(nav.includes('if (tab === "graph") state.graphCenter = null;'));
  assert.ok(nav.includes('state.tab = tab;'));
  assert.ok(nav.includes('function goSub(sub) { state.sub = sub; state.tab = "notes"; render(); }'));

  const sidebar = between(app, "function renderNav()", "function bindNav()");
  assert.ok(sidebar.includes('var tools = [["data", "数据与备份", ICONS.data], ["trash", "回收站", ICONS.trash]];'));
  assert.ok(sidebar.includes("sb-tab-badge"));

  const notes = between(app, "function renderNotes()", "function inboxHits()");
  assert.ok(notes.includes('id="btn-new-inline"'));
  assert.ok(notes.includes('id="btn-qa"'));
  assert.ok(!notes.includes('id="btn-health"'));
  assert.ok(!notes.includes('id="btn-inbox"'));

  const palette = between(app, "var commands = [", "];");
  assert.ok(!palette.includes('label: "双链"'));
  assert.ok(/待整理[^\n]*goTab\("inbox"\)/.test(palette));
  assert.ok(/知识体检[^\n]*goTab\("health"\)/.test(palette));
  assert.ok(/知识图谱[^\n]*goTab\("graph"\)/.test(palette));
  assert.ok(/回收站[^\n]*goSub\("trash"\)/.test(palette));
  assert.ok(/数据与备份[^\n]*goSub\("data"\)/.test(palette));
});

ok("graph points unresolved nodes to 知识体检 and dead links-page CSS is removed", () => {
  assert.ok(app.includes('可在知识体检的断链里创建'));
  assert.ok(!app.includes('placeholder="筛选双链"'));
  [".sb-lk-", ".sb-summary", ".sb-stat", ".sb-links-panel"].forEach((k) => {
    assert.ok(!css.includes(k), "dead CSS remains: " + k);
  });
  assert.ok(css.includes(".sb-tab-badge"));
  assert.ok(css.includes(".sb-tab-icon {") && css.includes("position: relative"));
  // Reused note sheet link panel stays intact.
  assert.ok(app.includes("function linkPanelHtml(") && app.includes("function bindLinkPanel("));
  assert.ok(css.includes(".sb-bl-"));
});

console.log("\n" + passed + " tests passed");