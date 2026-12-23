"use strict";
/* v0.9 acceptance tests: Obsidian graph parity.
   Graph edges come only from wiki links/embeds (not typed card relations),
   link targets resolve by vault path, showOrphans removes an isolated focus,
   local rendering uses hop weights for node size, bidirectional pairs draw
   once, and graph updates are incremental instead of rebuilding the view. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const core = require("../space/js/core.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const app = read("space/js/app.js");
const graphSrc = read("space/js/graph.js");
const workerSrc = read("space/js/graph-worker.js");

function edgeKeys(g) { return g.edges.map((e) => e.source + "→" + e.target).sort(); }

ok("graph edges ignore typed card relations and keep wiki links and embeds", () => {
  const a = core.createNote({
    id: "a", title: "A", body: "见[[B]]\n---\nrelated: \"[[C]]\"\n---\n![[D]]",
    links: [{ target: "B", type: "支持" }, { target: "E", type: "反驳" }]
  });
  const b = core.createNote({ id: "b", title: "B", body: "" });
  const c = core.createNote({ id: "c", title: "C", body: "" });
  const d = core.createNote({ id: "d", title: "D", body: "" });
  const e = core.createNote({ id: "e", title: "E", body: "" });
  const g = core.graphData([a, b, c, d, e], {});
  assert.deepStrictEqual(edgeKeys(g), ["a→b", "a→c", "a→d"]);
  assert.ok(g.edges.every((x) => x.type === "wiki"));
  const bdeg = g.nodes.find((n) => n.id === "b").deg;
  assert.strictEqual(bdeg, 1);
  const edeg = g.nodes.find((n) => n.id === "e").deg;
  assert.strictEqual(edeg, 0, "typed-only target has no graph edge");
});

ok("links resolve by vault path: case, .md, relative paths, suffix and folder tie-break", () => {
  const src = core.createNote({
    id: "src", title: "Source", path: "A/Source.md",
    body: "[[sib]] [[./Sib.MD]] [[../Root]] [[Note]] [[B/Note]] [[deep]] [[ghost.md]]"
  });
  const sib = core.createNote({ id: "sib", title: "Sib", path: "A/Sib.md" });
  const rootNote = core.createNote({ id: "root", title: "Root", path: "Root.md" });
  const aNote = core.createNote({ id: "an", title: "Note", path: "A/Note.md" });
  const bNote = core.createNote({ id: "bn", title: "Note", path: "B/Note.md" });
  const deep = core.createNote({ id: "deep", title: "Deep", path: "X/Y/Deep.md" });
  const g = core.graphData([src, sib, rootNote, aNote, bNote, deep], {});
  const targets = g.edges.filter((e) => e.source === "src").map((e) => e.target).sort();
  assert.deepStrictEqual(targets, ["an", "bn", "deep", "root", "sib", "unresolved:ghost"]);
  const ghost = g.nodes.find((n) => n.id === "unresolved:ghost");
  assert.ok(ghost && ghost.title === "ghost", ".md is stripped from unresolved targets");
  // Relative path from a nested source also prefers the same folder.
  const rel = core.createNote({ id: "rel", title: "Rel", path: "A/Sub/Rel.md", body: "[[Sib]]" });
  const g2 = core.graphData([rel, sib, core.createNote({ id: "sib2", title: "Sib", path: "Deep/Sib.md" })], {});
  assert.deepStrictEqual(edgeKeys(g2), ["rel→sib"]);
});

ok("self links count on the node but never keep an orphan alive", () => {
  const a = core.createNote({ id: "a", title: "A", body: "[[A]]" });
  const g = core.graphData([a], {});
  assert.deepStrictEqual(edgeKeys(g), ["a→a"]);
  assert.strictEqual(g.nodes[0].deg, 2);
  assert.strictEqual(g.nodes[0].orphan, true);
  assert.deepStrictEqual(core.graphData([a], { showOrphans: false }).nodes, []);

  const b = core.createNote({ id: "b", title: "B", body: "[[A]]" });
  const g2 = core.graphData([a, b], {});
  assert.strictEqual(g2.nodes.find((n) => n.id === "a").deg, 3);
  assert.strictEqual(g2.nodes.find((n) => n.id === "a").orphan, false);
});

ok("showOrphans:false removes an isolated local focus and missing-focus stub", () => {
  const a = core.createNote({ id: "a", title: "A", body: "[[B]]" });
  const b = core.createNote({ id: "b", title: "B", body: "" });
  const off = { center: "a", depth: 1, localForelinks: false, localBacklinks: false, showOrphans: false };
  assert.deepStrictEqual(core.graphData([a, b], off).nodes, []);
  const stub = core.graphData([a, b], { center: "ghost", depth: 1, showOrphans: false });
  assert.deepStrictEqual(stub.nodes, []);
  // Default showOrphans keeps both the focus and a missing-focus stub.
  assert.strictEqual(core.graphData([a, b], { center: "a", localForelinks: false, localBacklinks: false }).nodes.length, 1);
  const keepStub = core.graphData([a, b], { center: "ghost", depth: 1 });
  assert.strictEqual(keepStub.nodes[0].id, "ghost");
  assert.strictEqual(keepStub.nodes[0].weight, 30);
});

ok("synthetic 58-card fixture: 74 directed links collapse to 71 drawn node pairs", () => {
  const raw = JSON.parse(read("tests/fixtures/library.json"));
  const notes = (raw.notes || raw).map((n) => core.normalizeIncoming(n));
  const g = core.graphData(notes, {});
  assert.strictEqual(g.nodes.length, 58);
  assert.strictEqual(g.edges.length, 74);
  const pairs = {};
  g.edges.forEach((e) => {
    const a = String(e.source), b = String(e.target);
    pairs[a < b ? a + "↔" + b : b + "↔" + a] = true;
  });
  assert.strictEqual(Object.keys(pairs).length, 71);
  const local = core.graphData(notes, { center: "9", depth: 1 });
  assert.strictEqual(local.edges.length, 4);
  const lp = {};
  local.edges.forEach((e) => { lp[[e.source, e.target].sort().join("↔")] = true; });
  assert.strictEqual(Object.keys(lp).length, 3);
});

ok("graph renderer: Obsidian weight sizing, one line per pair, incremental setData", () => {
  assert.ok(graphSrc.includes("Math.max(8, Math.min(3 * Math.sqrt(w + 1), 30))"),
    "uses Obsidian node size function");
  assert.ok(graphSrc.includes("localMode ? (n.weight || 0) : (n.deg || 0)"),
    "local uses hop weight, global uses degree");
  assert.ok(!graphSrc.includes("5 + Math.min(9"), "old degree-only radius is gone");
  assert.ok(graphSrc.includes("localeCompare(newNodes[e.b].id) > 0"),
    "bidirectional pair is drawn once");
  assert.ok(graphSrc.includes("var drawEdges = this.drawEdges || edges;"),
    "draw loop uses the deduped edge list");
  assert.ok(!graphSrc.includes("TYPE_COLORS"), "typed edge colors are gone");
  assert.ok(/Graph\.prototype\.setData\s*=\s*function/.test(graphSrc), "has setData");
  assert.ok(graphSrc.includes('type: "data"'), "setData posts incremental data to worker");
  assert.ok(graphSrc.includes("this.hover = newNodes[hi]") && graphSrc.includes("this.drag = di === undefined"),
    "existing node objects and interaction state survive updates");
  assert.ok(graphSrc.includes("if (initial || oldCount === 0)"),
    "empty-to-populated update reseeds new nodes");
});

ok("graph worker applies incremental data without resetting surviving nodes", () => {
  const posted = [];
  const timers = [];
  const sandbox = {
    self: { postMessage: (msg) => posted.push(msg) },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    console, Float32Array, Math, isFinite
  };
  vm.createContext(sandbox);
  vm.runInContext(workerSrc, sandbox);
  sandbox.self.onmessage({
    data: {
      type: "init",
      nodes: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 120, y: 0 }, { id: "c", x: 0, y: 120 }],
      links: [["a", "b"], ["b", "c"]],
      forces: { centerStrength: 0.1, repelStrength: 10, linkStrength: 1, linkDistance: 250 },
      warm: 5
    }
  });
  const first = posted[0];
  const b0 = [first.pos[2], first.pos[3]]; // order a,b,c
  timers.length = 0;

  // Replace [a,b,c] with [b,d,c]: remove a, keep b/c positions, add d at (300, 40).
  sandbox.self.onmessage({
    data: {
      type: "data",
      nodes: [{ id: "b", x: 0, y: 0 }, { id: "d", x: 300, y: 40 }, { id: "c", x: 0, y: 0 }],
      links: [["b", "d"], ["d", "c"]],
      alpha: 0
    }
  });
  assert.strictEqual(timers.length, 1, "data update schedules a tick");
  timers.shift()();
  const after = posted[posted.length - 1];
  assert.strictEqual(after.pos.length, 6, "a removed, d added");
  assert.ok(Math.abs(after.pos[0] - b0[0]) < 1e-3 && Math.abs(after.pos[1] - b0[1]) < 1e-3,
    "surviving node b keeps its coordinates");
  assert.strictEqual(after.pos[2], 300);
  assert.strictEqual(after.pos[3], 40);
});

ok("app wiring: isolated local/global switches, incremental refresh and link-count wording", () => {
  assert.ok(app.includes("graphLocalHideUnresolved: false"));
  assert.ok(app.includes("graphLocalShowOrphans: true"));
  assert.ok(app.includes('{ id: "g-orphans", label: "孤立笔记", key: "graphLocalShowOrphans" }'));
  assert.ok(app.includes('{ id: "g-unresolved", label: "未解析链接", key: "graphLocalHideUnresolved", invert: true }'));
  assert.ok(app.includes("function refreshGraphView()"));
  assert.ok(app.includes("graph.setData(data)"));
  assert.strictEqual((app.match(/new window\.SpaceGraph\(/g) || []).length, 1, "only one graph construction site");
  assert.ok(app.includes("条链接") && app.includes("对节点）"));
  assert.ok(!app.includes("条双链</p>") && !app.includes('n.deg + " 条双链"'));
  assert.ok(app.includes("hideUnresolved: local ? state.graphLocalHideUnresolved : state.graphHideUnresolved"));
  assert.ok(app.includes("showOrphans: local ? state.graphLocalShowOrphans : state.graphShowOrphans"));
  assert.ok(app.includes("local: isLocal"));
});

console.log("\n" + passed + " tests passed");