/*
 * graph-worker.js — force simulation for the knowledge graph.
 *
 * Runs off the main thread. The force model mirrors Obsidian's d3-force
 * fallback (sim.js): charge -repel³ (slider 10 → -1000), link distance 250,
 * link strength 1 scaled by degree, centre force 0.1 toward the origin,
 * collide radius 60 per node at strength 0.5, velocity decay 0.6 and
 * alpha cooled by 1 - 0.001^(1/300) until 0.001. Positions are posted back
 * as a Float32Array in the same order as the nodes handed to init.
 *
 * Protocol (main → worker):
 *   { type: "init", nodes: [{id,x,y}], links: [[sourceId,targetId]],
 *     forces: {centerStrength, repelStrength, linkStrength, linkDistance}, warm }
 *   { type: "forces", forces: {...} }     (keeps alpha, reheats a little)
 *   { type: "pin", id, x, y } / { type: "unpin", id } / { type: "reheat", alpha }
 * worker → main:
 *   { type: "tick", pos: Float32Array, alpha }
 */
(function () {
  "use strict";

  var ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300);
  var ALPHA_MIN = 0.001;
  var VELOCITY_DECAY = 0.6;
  var COLLIDE_RADIUS = 60;
  var COLLIDE_STRENGTH = 0.5;
  var TICK_MS = 1000 / 60;

  var nodes = [], links = [], byId = {};
  var alpha = 0, alphaTarget = 0;
  var forces = { center: 0.1, charge: -1000, linkStrength: 1, linkDistance: 250 };
  var timer = null;

  // Deterministic jitter so two coincident nodes always separate the same way.
  var seed = 1;
  function rand() {
    seed = (1664525 * seed + 1013904223) % 4294967296;
    return seed / 4294967296;
  }
  function jiggle() { return (rand() - 0.5) * 0.5; }

  function applyForces(f) {
    if (!f) return;
    if (f.centerStrength != null) forces.center = Math.max(0, Math.min(1, +f.centerStrength));
    if (f.repelStrength != null) {
      var r = Math.max(0, Math.min(40, +f.repelStrength || 0));
      forces.charge = -Math.max(1, r * r * r);
    }
    if (f.linkStrength != null) forces.linkStrength = Math.max(0, Math.min(2, +f.linkStrength));
    if (f.linkDistance != null) forces.linkDistance = Math.max(10, Math.min(1000, +f.linkDistance));
  }

  function setNodes(raw, initPos) {
    byId = {};
    nodes = (raw || []).map(function (n, i) {
      var p = {
        id: n.id, index: i, x: n.x || 0, y: n.y || 0, vx: 0, vy: 0, fx: null, fy: null
      };
      if (initPos && initPos[i]) { p.x = initPos[i][0]; p.y = initPos[i][1]; }
      byId[p.id] = p;
      return p;
    });
  }

  function setLinks(raw) {
    links = [];
    var deg = {};
    (raw || []).forEach(function (l) {
      var s = byId[l[0]], t = byId[l[1]];
      if (!s || !t || s === t) return;
      links.push({ s: s, t: t });
      deg[s.id] = (deg[s.id] || 0) + 1;
      deg[t.id] = (deg[t.id] || 0) + 1;
    });
    links.forEach(function (l) {
      var ds = deg[l.s.id] || 1, dt = deg[l.t.id] || 1;
      l.strength = 1 / Math.min(ds, dt);
      l.bias = ds / (ds + dt);
    });
  }

  function step() {
    var n = nodes.length, i, j, p, q, dx, dy, d, d2, f, k, l, a = alpha;
    if (!n) return;
    var center = forces.center * a;
    if (center) {
      for (i = 0; i < n; i++) {
        p = nodes[i];
        if (p.fx != null || p.fy != null) continue;
        p.vx += (0 - p.x) * center;
        p.vy += (0 - p.y) * center;
      }
    }
    // Links: d3-force link (strength split by degree, bias by endpoint degree).
    for (i = 0; i < links.length; i++) {
      l = links[i];
      p = l.s; q = l.t;
      dx = q.x + q.vx - p.x - p.vx;
      dy = q.y + q.vy - p.y - p.vy;
      if (dx === 0 && dy === 0) { dx = jiggle(); dy = jiggle(); }
      d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      k = ((d - forces.linkDistance) / d) * a * forces.linkStrength * l.strength;
      dx *= k; dy *= k;
      q.vx -= dx * l.bias;
      q.vy -= dy * l.bias;
      p.vx += dx * (1 - l.bias);
      p.vy += dy * (1 - l.bias);
    }
    // Many-body repulsion (exact all-pairs; the worker keeps it off the UI thread).
    var charge = forces.charge * a;
    if (charge) {
      for (i = 0; i < n; i++) {
        p = nodes[i];
        for (j = i + 1; j < n; j++) {
          q = nodes[j];
          dx = q.x - p.x;
          dy = q.y - p.y;
          d2 = dx * dx + dy * dy;
          if (d2 === 0) { dx = jiggle(); dy = jiggle(); d2 = dx * dx + dy * dy || 1; }
          if (d2 < 1) d2 = 1;
          f = charge / d2;
          dx *= f; dy *= f;
          p.vx += dx; p.vy += dy;
          q.vx -= dx; q.vy -= dy;
        }
      }
    }
    // Collide: circle packing with radius 60 per node, strength 0.5 (not alpha-scaled,
    // same as d3-force collide which acts on every tick).
    var minDist = COLLIDE_RADIUS * 2;
    for (i = 0; i < n; i++) {
      p = nodes[i];
      for (j = i + 1; j < n; j++) {
        q = nodes[j];
        dx = q.x + q.vx - p.x - p.vx;
        dy = q.y + q.vy - p.y - p.vy;
        d2 = dx * dx + dy * dy;
        if (d2 >= minDist * minDist) continue;
        if (d2 === 0) { dx = jiggle(); dy = jiggle(); d2 = dx * dx + dy * dy || 1; }
        d = Math.sqrt(d2) || 1e-6;
        k = ((minDist - d) / d) * COLLIDE_STRENGTH * 0.5;
        dx *= k; dy *= k;
        p.vx -= dx; p.vy -= dy;
        q.vx += dx; q.vy += dy;
      }
    }
    // Integrate: velocity decays first, then position moves (d3-force default).
    for (i = 0; i < n; i++) {
      p = nodes[i];
      if (p.fx != null) { p.x = p.fx; p.vx = 0; }
      if (p.fy != null) { p.y = p.fy; p.vy = 0; }
      if (p.fx == null && p.fy == null) {
        p.vx *= VELOCITY_DECAY;
        p.vy *= VELOCITY_DECAY;
        p.x += p.vx;
        p.y += p.vy;
      } else if (p.fx == null) {
        p.vx *= VELOCITY_DECAY; p.x += p.vx;
      } else if (p.fy == null) {
        p.vy *= VELOCITY_DECAY; p.y += p.vy;
      }
    }
  }

  function post() {
    var pos = new Float32Array(nodes.length * 2);
    for (var i = 0; i < nodes.length; i++) {
      pos[2 * i] = nodes[i].x;
      pos[2 * i + 1] = nodes[i].y;
    }
    self.postMessage({ type: "tick", pos: pos, alpha: alpha }, [pos.buffer]);
  }

  function schedule() {
    if (timer == null) timer = setTimeout(loop, TICK_MS);
  }
  function loop() {
    timer = null;
    if (alpha <= ALPHA_MIN) { post(); return; }
    step();
    alpha += (alphaTarget - alpha) * ALPHA_DECAY;
    post();
    if (alpha > ALPHA_MIN) schedule();
  }

  self.onmessage = function (ev) {
    var m = ev.data || {};
    if (m.type === "init") {
      if (timer != null) { clearTimeout(timer); timer = null; }
      applyForces(m.forces);
      setNodes(m.nodes, m.initPos);
      setLinks(m.links);
      alpha = m.alpha != null ? +m.alpha : 1;
      alphaTarget = 0;
      var warm = m.warm != null ? m.warm : 80;
      for (var i = 0; i < warm && alpha > ALPHA_MIN; i++) {
        step();
        alpha += (alphaTarget - alpha) * ALPHA_DECAY;
      }
      post();
      if (alpha > ALPHA_MIN && nodes.length) schedule();
    } else if (m.type === "data") {
      // Incremental setData: keep surviving node objects (position, velocity,
      // pinned state), add/remove nodes, rebuild links and reheat gently.
      var oldById = {}, nextNodes = [], nextById = {};
      for (var i = 0; i < nodes.length; i++) oldById[nodes[i].id] = nodes[i];
      (m.nodes || []).forEach(function (raw, idx) {
        var p = oldById[raw.id];
        if (!p) {
          p = {
            id: raw.id, index: idx, x: +raw.x || 0, y: +raw.y || 0,
            vx: 0, vy: 0, fx: null, fy: null
          };
        }
        p.index = idx;
        nextNodes.push(p);
        nextById[p.id] = p;
      });
      nodes = nextNodes;
      byId = nextById;
      setLinks(m.links);
      alpha = m.alpha != null ? +m.alpha : 0.3;
      alphaTarget = 0;
      if (timer != null) { clearTimeout(timer); timer = null; }
      if (nodes.length) schedule();
      else { alpha = ALPHA_MIN; post(); }
    } else if (m.type === "forces") {
      applyForces(m.forces);
      if (alpha < 0.3) alpha = 0.3;
      schedule();
    } else if (m.type === "pin") {
      var p = byId[m.id];
      if (p) {
        p.fx = +m.x; p.fy = +m.y;
        if (alpha < 0.3) alpha = 0.3;
        schedule();
      }
    } else if (m.type === "unpin") {
      var q = byId[m.id];
      if (q) {
        q.fx = null; q.fy = null;
        if (alpha < 0.08) alpha = 0.08;
        schedule();
      }
    } else if (m.type === "reheat") {
      alpha = Math.max(alpha, m.alpha != null ? +m.alpha : 0.3);
      schedule();
    }
  };
})();