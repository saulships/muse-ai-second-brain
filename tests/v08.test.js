"use strict";
/* v0.8 acceptance tests: Obsidian-grade graph semantics on top of the
   lightweight Canvas2D + Web Worker renderer.
   Covers unresolved virtual nodes, local-graph switches, jump weights,
   showOrphans, actions pass-through, the worker force simulation and the
   rendering stack guard (no PIXI / WebGL2 / WASM). */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const core = require("../space/js/core.js");
const { createActions } = require("../space/server/actions.js");

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log("ok - " + name); }
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

function mk(notes) {
  return {
    nodes: notes,
    byId: notes.reduce((m, n) => { m[n.id] = n; return m; }, {})
  };
}
const edgeKeys = (g) => g.edges.map((e) => e.source + "→" + e.target).sort();

ok("unresolved links become virtual nodes and hideUnresolved removes them", () => {
  const a = core.createNote({ id: "a", title: "A", body: "见 [[B]] 与 [[缺失]]，另见 [[缺失#小节]]" });
  const b = core.createNote({ id: "b", title: "B", body: "回到 [[A]]" });
  const g = core.graphData([a, b], {});
  assert.strictEqual(g.nodes.length, 3);
  const u = g.nodes.find((n) => n.type === "unresolved");
  assert.ok(u, "unresolved virtual node exists");
  assert.strictEqual(u.id, "unresolved:缺失");
  assert.strictEqual(u.title, "缺失");
  assert.strictEqual(u.deg, 1, "two mentions of the same target collapse to one edge");
  assert.ok(g.edges.some((e) => e.source === "a" && e.target === u.id));
  const byId = mk(g.nodes).byId;
  assert.strictEqual(byId.a.deg, 3, "two outgoing + one backlink");
  assert.strictEqual(byId.a.orphan, false);
  assert.strictEqual(byId.b.deg, 2);

  const hidden = core.graphData([a, b], { hideUnresolved: true });
  assert.strictEqual(hidden.nodes.length, 2);
  assert.deepStrictEqual(edgeKeys(hidden), ["a→b", "b→a"]);
});

ok("topic/tag filtering never leaks unresolved nodes and an existing note never becomes virtual", () => {
  const t = core.createNote({ id: "t", title: "T", body: "[[无此笔记]] 和 [[T2]]", topic: "Linux" });
  const t2 = core.createNote({ id: "t2", title: "T2", body: "", topic: "其他" });
  // global: T2 exists, so only 无此笔记 is virtual
  const g = core.graphData([t, t2], {});
  assert.strictEqual(g.nodes.filter((n) => n.type === "unresolved").map((n) => n.title).join(","), "无此笔记");
  // filtered by topic: no virtual nodes at all
  const filtered = core.graphData([t, t2], { topic: "Linux" });
  assert.strictEqual(filtered.nodes.length, 1);
  assert.strictEqual(filtered.nodes[0].id, "t");
  assert.strictEqual(filtered.edges.length, 0);
});

ok("showOrphans:false hides zero-degree notes (and their unresolved-only degree counts)", () => {
  const a = core.createNote({ id: "a", title: "A", body: "[[B]]" });
  const b = core.createNote({ id: "b", title: "B", body: "" });
  const c = core.createNote({ id: "c", title: "C", body: "[[缺失]]" });
  const d = core.createNote({ id: "d", title: "D", body: "独处" });
  const g = core.graphData([a, b, c, d], {});
  assert.strictEqual(g.nodes.length, 5);
  const trimmed = core.graphData([a, b, c, d], { showOrphans: false });
  assert.deepStrictEqual(trimmed.nodes.map((n) => n.id).sort(), ["a", "b", "c", "unresolved:缺失"]);
  assert.deepStrictEqual(edgeKeys(trimmed), ["a→b", "c→unresolved:缺失"]);
});

ok("local graph: default 1-jump follows forward + backward, tree edges only", () => {
  const A = core.createNote({ id: "A", title: "A", body: "[[B]] [[C]]" });
  const B = core.createNote({ id: "B", title: "B", body: "[[D]] [[C]]" });
  const C = core.createNote({ id: "C", title: "C", body: "[[D]]" });
  const D = core.createNote({ id: "D", title: "D", body: "" });
  const E = core.createNote({ id: "E", title: "E", body: "[[A]]" });
  const all = [A, B, C, D, E];

  const g1 = core.graphData(all, { center: "A", depth: 1 });
  assert.deepStrictEqual(g1.nodes.map((n) => n.id).sort(), ["A", "B", "C", "E"]);
  assert.deepStrictEqual(edgeKeys(g1), ["A→B", "A→C", "E→A"]);
  const w1 = mk(g1.nodes).byId;
  assert.strictEqual(w1.A.weight, 30);
  assert.strictEqual(w1.B.weight, 0);
  assert.strictEqual(w1.C.weight, 0);
  assert.strictEqual(w1.E.weight, 0);
  assert.ok(!g1.edges.some((e) => e.source === "B" && e.target === "C"), "neighbor interlinks stay off");

  const g2 = core.graphData(all, { center: "A", depth: 2 });
  assert.deepStrictEqual(g2.nodes.map((n) => n.id).sort(), ["A", "B", "C", "D", "E"]);
  assert.deepStrictEqual(edgeKeys(g2), ["A→B", "A→C", "B→D", "C→D", "E→A"]);
  const w2 = mk(g2.nodes).byId;
  assert.strictEqual(w2.A.weight, 30);
  assert.strictEqual(w2.B.weight, 15);
  assert.strictEqual(w2.E.weight, 15);
  assert.strictEqual(w2.D.weight, 0);
});

ok("local graph switches: forelinks, backlinks, interlinks", () => {
  const A = core.createNote({ id: "A", title: "A", body: "[[B]] [[C]]" });
  const B = core.createNote({ id: "B", title: "B", body: "[[D]] [[C]]" });
  const C = core.createNote({ id: "C", title: "C", body: "[[D]]" });
  const D = core.createNote({ id: "D", title: "D", body: "" });
  const E = core.createNote({ id: "E", title: "E", body: "[[A]]" });
  const all = [A, B, C, D, E];

  const foreOnly = core.graphData(all, { center: "A", depth: 1, localBacklinks: false });
  assert.deepStrictEqual(foreOnly.nodes.map((n) => n.id).sort(), ["A", "B", "C"]);
  assert.deepStrictEqual(edgeKeys(foreOnly), ["A→B", "A→C"]);

  const backOnly = core.graphData(all, { center: "A", depth: 1, localForelinks: false });
  assert.deepStrictEqual(backOnly.nodes.map((n) => n.id).sort(), ["A", "E"]);
  assert.deepStrictEqual(edgeKeys(backOnly), ["E→A"]);

  const none = core.graphData(all, { center: "A", depth: 1, localForelinks: false, localBacklinks: false });
  assert.deepStrictEqual(none.nodes.map((n) => n.id), ["A"]);
  assert.strictEqual(none.nodes[0].weight, 30);
  assert.strictEqual(none.edges.length, 0);
  // Obsidian parity: showOrphans:false removes the local focus too when it
  // has no edge to another kept node.
  const isolated = core.graphData(all, {
    center: "A", depth: 1, localForelinks: false, localBacklinks: false, showOrphans: false
  });
  assert.deepStrictEqual(isolated.nodes, []);
  assert.deepStrictEqual(isolated.edges, []);

  const inter = core.graphData(all, { center: "A", depth: 1, localInterlinks: true });
  assert.deepStrictEqual(inter.nodes.map((n) => n.id).sort(), ["A", "B", "C", "E"]);
  assert.deepStrictEqual(edgeKeys(inter), ["A→B", "A→C", "B→C", "E→A"]);

  // jumps are clamped to 1..5 and weights follow 30 - (30/jumps) * hop
  const deep = core.graphData(all, { center: "A", depth: 99 });
  assert.strictEqual(mk(deep.nodes).byId.B.weight, 24);
  assert.strictEqual(mk(deep.nodes).byId.D.weight, 18);
});

ok("local graph resolves unresolved neighbors and shows a stub for a missing focus", () => {
  const A = core.createNote({ id: "A", title: "A", body: "[[B]] [[未写]]" });
  const B = core.createNote({ id: "B", title: "B", body: "" });
  const g = core.graphData([A, B], { center: "A", depth: 1 });
  const u = g.nodes.find((n) => n.type === "unresolved");
  assert.ok(u);
  assert.strictEqual(u.title, "未写");
  assert.ok(g.edges.some((e) => e.source === "A" && e.target === u.id));
  assert.strictEqual(mk(g.nodes).byId.A.weight, 30);

  const stub = core.graphData([A, B], { center: "ghost", depth: 1 });
  assert.strictEqual(stub.nodes.length, 1);
  assert.strictEqual(stub.nodes[0].id, "ghost");
  assert.strictEqual(stub.nodes[0].weight, 30);
  assert.strictEqual(stub.edges.length, 0);
});

ok("actions.graph forwards the local-graph and filter switches", () => {
  const notes = [
    core.createNote({ id: "A", title: "A", body: "[[B]] [[C]]" }),
    core.createNote({ id: "B", title: "B", body: "[[C]]" }),
    core.createNote({ id: "C", title: "C", body: "" }),
    core.createNote({ id: "D", title: "D", body: "" })
  ];
  const a = createActions({ notes: notes });
  const base = a.graph({ center: "A", depth: 1 });
  assert.deepStrictEqual(base.nodes.map((n) => n.id).sort(), ["A", "B", "C"]);
  assert.ok(!base.edges.some((e) => e.source === "B" && e.target === "C"));
  const inter = a.graph({ center: "A", depth: 1, localInterlinks: true });
  assert.ok(inter.edges.some((e) => e.source === "B" && e.target === "C"));
  const fore = a.graph({ center: "A", depth: 1, localBacklinks: false });
  assert.deepStrictEqual(fore.nodes.map((n) => n.id).sort(), ["A", "B", "C"]);
  assert.strictEqual(a.graph({}).nodes.length, 4);
  assert.strictEqual(a.graph({ showOrphans: false }).nodes.length, 3);
  assert.strictEqual(a.graph({ hideUnresolved: false }).nodes.filter((n) => n.type === "unresolved").length, 0);
});

ok("graph worker: warm start separates nodes, decays alpha, then runs live ticks", () => {
  const src = read("space/js/graph-worker.js");
  const posted = [];
  const timers = [];
  const sandbox = {
    self: { postMessage: (msg) => posted.push(msg) },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    console, Float32Array, Math, isFinite
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  sandbox.self.onmessage({
    data: {
      type: "init",
      nodes: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 0, y: 0 }, { id: "c", x: 0, y: 0 }],
      links: [["a", "b"], ["b", "c"]],
      forces: { centerStrength: 0.1, repelStrength: 10, linkStrength: 1, linkDistance: 250 },
      warm: 90
    }
  });
  assert.strictEqual(posted.length, 1);
  const t = posted[0];
  assert.strictEqual(t.type, "tick");
  assert.strictEqual(t.pos.length, 6);
  for (let i = 0; i < t.pos.length; i++) assert.ok(isFinite(t.pos[i]), "finite coordinate");
  const dist = (i, j) => Math.hypot(t.pos[i * 2] - t.pos[j * 2], t.pos[i * 2 + 1] - t.pos[j * 2 + 1]);
  assert.ok(dist(0, 1) > 120, "link keeps a-b near linkDistance, got " + dist(0, 1));
  assert.ok(dist(1, 2) > 120, "link keeps b-c near linkDistance, got " + dist(1, 2));
  assert.ok(dist(0, 2) > 100, "collision keeps non-neighbors apart, got " + dist(0, 2));
  assert.ok(t.alpha > 0.001 && t.alpha < 0.3, "90 warm ticks decay alpha, got " + t.alpha);
  assert.strictEqual(timers.length, 1, "live loop schedules the next frame");

  // one live tick: alpha keeps decaying and positions keep moving
  timers.shift()();
  assert.strictEqual(posted.length, 2);
  assert.ok(posted[1].alpha < t.alpha);
  assert.ok(timers.length === 1);

  // reheat wakes the simulation up again
  const before = posted[1].alpha;
  const count = posted.length;
  sandbox.self.onmessage({ data: { type: "reheat", alpha: 0.8 } });
  assert.strictEqual(timers.length, 1, "reheat keeps a live tick scheduled");
  timers.shift()();
  assert.strictEqual(posted.length, count + 1);
  assert.ok(posted[count].alpha > before * 3, "reheat lifts alpha back up, got " + posted[count].alpha);
});

ok("rendering stack stays lightweight: Canvas2D + Worker, no PIXI/WebGL/WASM", () => {
  const g = read("space/js/graph.js");
  const app = read("space/js/app.js");
  assert.ok(/CanvasRenderingContext2D|getContext\(["']2d["']\)/.test(g), "graph.js uses Canvas2D");
  assert.ok(/new Worker\(/.test(g), "graph.js offloads physics to a Worker");
  assert.ok(!/pixi/i.test(g), "no PIXI");
  assert.ok(!/webgl/i.test(g), "no WebGL2");
  assert.ok(!/WebAssembly|wasm/i.test(read("space/js/graph-worker.js")), "no WASM in worker");
  assert.ok(g.includes("MIN_K = 1 / 128") && g.includes("MAX_K = 8"), "Obsidian zoom range");
  assert.ok(g.includes("graph-worker.js"), "worker path wired");
  assert.ok(app.includes('id="sh-graph"'), "note sheet exposes 局部图谱");
  assert.ok(app.includes("graph.setForces"), "force panel drives live forces");
  assert.ok(app.includes("localForelinks") && app.includes("localBacklinks") && app.includes("localInterlinks"),
    "three local switches forwarded");
  assert.ok(app.includes("localForelinks: a.localForelinks") &&
    app.includes("hideUnresolved: !!a.hideUnresolved") &&
    app.includes("showOrphans: a.showOrphans"), "local adapter forwards every graph option");
});

ok("synthetic 58-card fixture: global graph has unresolved-aware defaults and local hub is intact", () => {
  const raw = JSON.parse(read("tests/fixtures/library.json"));
  const notes = (raw.notes || raw).map((n) => core.normalizeIncoming(n));
  const g = core.graphData(notes, {});
  assert.strictEqual(g.nodes.length, 58);
  assert.strictEqual(g.edges.length, 74);
  assert.strictEqual(g.nodes.filter((n) => n.type === "unresolved").length, 0);
  const hub = g.nodes.find((n) => /Linux/.test(n.title) && n.deg >= 3);
  assert.ok(hub, "hub note found");
  const local = core.graphData(notes, { center: hub.id, depth: 1 });
  assert.strictEqual(local.nodes.find((n) => n.id === hub.id).weight, 30);
  assert.ok(local.nodes.length >= 2 && local.nodes.length <= 8);
});

console.log("\n" + passed + " tests passed");