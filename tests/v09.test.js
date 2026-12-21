"use strict";
/* v0.8.1 acceptance tests: navigation restructure.
   v0.8.3 起：一级页签 = 笔记 / 知识图谱 / 待整理 / 知识体检；问答仍是笔记页的
   查证子页；工具组 = 数据与备份 / 回收站。 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "space", "js", "app.js"), "utf8");

function between(src, start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, "missing start marker: " + start);
  const b = src.indexOf(end, a);
  assert.ok(b > a, "missing end marker: " + end);
  return src.slice(a, b);
}

ok("primary tabs are 笔记 / 知识图谱 / 待整理 / 知识体检 and graph is no longer a tool", () => {
  const tabs = between(app, "var TABS = [", "];");
  const ids = [...tabs.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(ids, ["notes", "graph", "inbox", "health"]);
  assert.ok(tabs.includes('label: "知识图谱"'));
  assert.ok(tabs.includes('label: "待整理"'));
  assert.ok(tabs.includes('label: "知识体检"'));
  assert.ok(!tabs.includes('"ask"'), "问答 is not a top-level tab anymore");
  assert.ok(!tabs.includes('"links"'), "双链 page folded into 知识图谱 and 知识体检");

  const tools = between(app, "var tools = [", "];");
  assert.ok(tools.includes('["data", "数据与备份"'));
  assert.ok(tools.includes('["trash", "回收站"'));
  assert.ok(!tools.includes('"inbox"') && !tools.includes('"health"'));
  assert.ok(!tools.includes('"graph"'), "知识图谱 removed from 工具 group");
});

ok("问答 is a notes sub-page with back bar, notes button and palette entry", () => {
  assert.ok(app.includes('id="btn-qa"'), "notes action row exposes 问答");
  assert.ok(app.includes('getElementById("btn-qa").addEventListener("click", function () { goSub("ask"); })'));
  assert.ok(app.includes('if (state.sub === "ask") return renderAsk();'), "render() routes the ask sub-page");
  assert.ok(!app.includes('state.tab = "ask"'));
  assert.ok(!app.includes('state.tab === "ask"'));
  assert.ok(!app.includes('data-tab="ask"'));

  const ask = between(app, "function renderAsk()", "Data & backup");
  assert.ok(ask.includes("view.innerHTML = backBar() +"), "ask view has a back-to-notes bar");
  assert.ok(ask.includes("bindBack();"));
  assert.ok(ask.includes('id="btn-ask"'), "查证 button id stays unique inside ask view");

  const palette = between(app, "var commands = [", "];");
  assert.ok(/查证问答[^\n]*goSub\("ask"\)/.test(palette));
  assert.ok(/知识图谱[^\n]*goTab\("graph"\)/.test(palette));

  // 笔记 active state also covers the ask sub-page; page title resolves 问答
  assert.ok(app.includes('id === "notes") return state.tab === "notes" && (!state.sub || state.sub === "ask")'));
  assert.ok(app.includes('state.sub === "ask" ? "问答"'));
});

ok("知识图谱 owns a top-level page; local graph entry switches to the graph tab", () => {
  assert.ok(app.includes('if (state.tab === "graph") return renderGraph();'));
  assert.ok(!app.includes('state.sub = "graph"'));
  assert.ok(!app.includes('state.sub === "graph"'));
  assert.ok(!app.includes("goSub(\"graph\")"));
  assert.ok(app.includes('if (state.tab !== "graph" && graph) { graph.stop(); graph = null; }'));

  const graphFn = between(app, "function renderGraph()", "Trash");
  assert.ok(!graphFn.includes("backBar()"), "top-level graph page has no 返回笔记 bar");
  assert.ok(!graphFn.includes("bindBack()"));
  assert.ok(graphFn.includes('class="sb-graph-tools"'));

  const sheet = between(app, "var graphBtn = document.getElementById(\"sh-graph\")", "function finishSave");
  assert.ok(sheet.includes('state.tab = "graph";') && sheet.includes('state.sub = "";'));
  assert.ok(!sheet.includes('state.sub = "graph"'));

  assert.ok(app.includes("if (tab === \"graph\") state.graphCenter = null;"), "nav click lands on global graph");
  assert.ok(app.includes('id="g-all"'));
});

console.log("\n" + passed + " tests passed");