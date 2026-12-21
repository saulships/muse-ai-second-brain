/*
 * graph.js — interactive knowledge graph for the Space client (v0.8).
 *
 * Physics runs off the main thread in graph-worker.js and mirrors Obsidian's
 * d3-force fallback: repel³ charge, link distance 250, collide radius 60,
 * centre force 0.1, alpha cooling 1 - 0.001^(1/300), velocity decay 0.6.
 * This file only draws (Canvas2D, no dependencies) and handles input:
 * drag nodes, drag background to pan, smooth wheel zoom 1/128–8, click to open,
 * hover to highlight neighbours, "fit" to frame everything. Unresolved wiki
 * links arrive as type "unresolved" nodes and render as dashed rings; the
 * local-graph focus node (weight 30) gets an accent ring. When Workers are not
 * available (e.g. file:// preview) an inline copy of the same simulation runs
 * on the main thread so the page still works offline.
 */
(function (global) {
  "use strict";

  var TOPIC_COLORS = ["#0064d4", "#0a7d4f", "#b25e09", "#7c3aed", "#c2185b",
                      "#00838f", "#5d6b7a", "#8d6e00"];
  var MIN_K = 1 / 128;
  var MAX_K = 8;
  var ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300);
  var ALPHA_MIN = 0.001;
  var VELOCITY_DECAY = 0.6;
  var COLLIDE_RADIUS = 60;
  var COLLIDE_STRENGTH = 0.5;
  var DEFAULT_FORCES = { centerStrength: 0.1, repelStrength: 10, linkStrength: 1, linkDistance: 250 };
  var WORKER_URL = "js/graph-worker.js";

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function num(v, fallback) {
    v = Number(v);
    return isFinite(v) ? v : fallback;
  }
  function normForces(f) {
    f = f || {};
    return {
      centerStrength: clamp(num(f.centerStrength, DEFAULT_FORCES.centerStrength), 0, 1),
      repelStrength: clamp(num(f.repelStrength, DEFAULT_FORCES.repelStrength), 0, 20),
      linkStrength: clamp(num(f.linkStrength, DEFAULT_FORCES.linkStrength), 0, 1),
      linkDistance: clamp(num(f.linkDistance, DEFAULT_FORCES.linkDistance), 30, 500)
    };
  }

  // Obsidian's node sizing: max(8, min(3 * sqrt(weight + 1), 30)).
  // Global graphs use directed degree as weight; local graphs use hop weights.
  function nodeRadius(n, localMode) {
    var w = localMode ? (n.weight || 0) : (n.deg || 0);
    return Math.max(8, Math.min(3 * Math.sqrt(w + 1), 30));
  }
  function hasFocusNode(data) {
    return ((data && data.nodes) || []).some(function (n) { return n.weight === 30; });
  }

  function Graph(canvas, data, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.opts = opts || {};
    this.forces = normForces(this.opts.forces);
    this.canvas.style.touchAction = "none";
    this.canvas.style.cursor = "grab";

    this._explicitLocal = this.opts.local !== undefined;
    this.localMode = this._explicitLocal ? !!this.opts.local : hasFocusNode(data);
    this.nodes = [];
    this.edges = [];
    this.drawEdges = [];
    this.index = {};
    this.topicColors = {};
    this.colors = this.readPalette();
    this.view = { k: 1, x: 0, y: 0, tk: 1, tx: 0, ty: 0 };
    this.fitPending = true;
    this.simRunning = true;
    this.usingInline = false;
    this.worker = null;
    this.inlineTick = null;
    this.raf = 0;
    this.needsDraw = true;
    this.stopped = false;
    this.hover = null;
    this.drag = null;
    this.pan = null;
    this._moved = 0;
    this._last = null;
    this._applyData(data, true);

    this.bind();
    this.resize();
    // Until the first simulation tick arrives and fit() snaps, keep world origin centred.
    this.view.x = this.view.tx = this.w / 2;
    this.view.y = this.view.ty = this.h / 2;
    this.initSim();
    this.requestDraw();
    if (this.usingInline && this.fitPending) this.fit(false);
  }

  Graph.prototype._applyData = function (data, initial) {
    data = data || {};
    var self = this;
    var oldById = {}, oldCount = 0;
    if (!initial) {
      this.nodes.forEach(function (n) { oldById[n.id] = n; oldCount++; });
    }
    var newNodes = ((data.nodes) || []).map(function (n) {
      var id = String(n.id);
      var old = oldById[id];
      if (old) {
        old.title = n.title || "";
        old.topic = n.topic || "";
        old.tags = n.tags || [];
        old.deg = n.deg || 0;
        old.favorite = !!n.favorite;
        old.orphan = !!n.orphan;
        old.type = n.type === "unresolved" ? "unresolved" : "note";
        old.weight = n.weight || 0;
        old.r = nodeRadius(old, self.localMode);
        return old;
      }
      var node = {
        id: id, title: n.title || "", topic: n.topic || "", tags: n.tags || [],
        deg: n.deg || 0, favorite: !!n.favorite, orphan: !!n.orphan,
        type: n.type === "unresolved" ? "unresolved" : "note",
        weight: n.weight || 0, r: 0,
        x: 0, y: 0, vx: 0, vy: 0, fx: null, fy: null, _new: true
      };
      node.r = nodeRadius(node, self.localMode);
      return node;
    });
    var index = {};
    newNodes.forEach(function (n, i) { index[n.id] = i; });

    var newEdges = [], edgeKey = {};
    ((data.edges) || []).forEach(function (e) {
      var a = index[String(e.source)], b = index[String(e.target)];
      if (a === undefined || b === undefined || a === b) return;
      newEdges.push({ a: a, b: b, type: e.type || "wiki" });
      edgeKey[a + "→" + b] = true;
    });
    // Obsidian's edge renderer hides one direction of an A↔B pair: the edge
    // whose source id sorts before its reverse counterpart is not drawn.
    var newDraw = newEdges.filter(function (e) {
      if (!edgeKey[e.b + "→" + e.a]) return true;
      return newNodes[e.a].id.localeCompare(newNodes[e.b].id) > 0;
    });

    this.nodes = newNodes;
    this.edges = newEdges;
    this.drawEdges = newDraw;
    this.index = index;

    // Keep topic colors stable across data updates, including temporary empty
    // sets (e.g. a local graph with its focus filtered out).
    var nextColors = {}, used = {};
    Object.keys(this.topicColors).forEach(function (topic) {
      nextColors[topic] = self.topicColors[topic];
      used[nextColors[topic]] = true;
    });
    var ci = 0;
    newNodes.forEach(function (n) {
      if (n.type !== "note" || !n.topic || nextColors[n.topic]) return;
      while (used[TOPIC_COLORS[ci % TOPIC_COLORS.length]] && ci < TOPIC_COLORS.length * 4) ci++;
      var col = TOPIC_COLORS[ci % TOPIC_COLORS.length];
      ci++;
      nextColors[n.topic] = col;
      used[col] = true;
    });
    this.topicColors = nextColors;

    if (initial || oldCount === 0) {
      this.seed();
    } else {
      var adj = {};
      newEdges.forEach(function (e) {
        (adj[e.a] = adj[e.a] || []).push(e.b);
        (adj[e.b] = adj[e.b] || []).push(e.a);
      });
      newNodes.forEach(function (n, i) {
        if (!n._new) return;
        var ax = 0, ay = 0, ac = 0;
        (adj[i] || []).forEach(function (j) {
          var nb = newNodes[j];
          if (!nb._new) { ax += nb.x; ay += nb.y; ac++; }
        });
        if (!ac) {
          newNodes.forEach(function (m) {
            if (!m._new) { ax += m.x; ay += m.y; ac++; }
          });
        }
        var anchorX = ac ? ax / ac : 0, anchorY = ac ? ay / ac : 0;
        var h = 0;
        for (var k = 0; k < n.id.length; k++) h = (h * 31 + n.id.charCodeAt(k)) | 0;
        var angle = ((h >>> 0) % 628) / 100;
        var rr = 46 + (i % 3) * 22;
        n.x = anchorX + Math.cos(angle) * rr;
        n.y = anchorY + Math.sin(angle) * rr;
      });
    }
    newNodes.forEach(function (n) { delete n._new; });

    if (this.hover) {
      var hi = index[this.hover.id];
      if (hi === undefined) {
        this.hover = null;
        if (!initial && this.opts.onHover) this.opts.onHover(null);
      } else {
        this.hover = newNodes[hi];
      }
    }
    if (this.drag) {
      var di = index[this.drag.id];
      this.drag = di === undefined ? null : newNodes[di];
    }
  };

  // Incremental update: existing nodes keep position, velocity and pin state.
  Graph.prototype.setData = function (data) {
    if (this.stopped) return;
    if (!this._explicitLocal && hasFocusNode(data)) this.localMode = true;
    this._applyData(data, false);
    var self = this;
    var nodes = this.nodes.map(function (n) { return { id: n.id, x: n.x, y: n.y }; });
    var links = this.edges.map(function (e) { return [self.nodes[e.a].id, self.nodes[e.b].id]; });
    var payload = { nodes: nodes, links: links, alpha: 0.3, warm: 0 };
    if (this.worker) {
      this.worker.postMessage({ type: "data", nodes: nodes, links: links, alpha: payload.alpha });
    } else if (this.usingInline) {
      this.startInline(payload);
    } else {
      this.initSim();
    }
    this.simRunning = true;
    this.requestDraw();
  };

  Graph.prototype.readPalette = function () {
    var css = global.getComputedStyle(document.documentElement);
    var dark = document.documentElement.classList.contains("dark");
    var muted = css.getPropertyValue("--sb-muted").trim() || "#777";
    return {
      line: css.getPropertyValue("--sb-line").trim() || "rgba(0,0,0,.18)",
      text: css.getPropertyValue("--sb-text").trim() || "#111",
      muted: muted,
      // Secondary labels need a bit more lift on the dark canvas than the
      // muted UI gray; hovered / focus labels still use full text white.
      label: dark ? "#c9cacd" : muted,
      accent: css.getPropertyValue("--sb-accent").trim() || "#0064d4",
      // --sb-fill is translucent; canvas needs the solid composite of the
      // graph surface for the label halo (light: black 4% over page, dark: 8%).
      surface: dark ? "#2a2a2b" : "#f2f2f3"
    };
  };

  Graph.prototype.refreshPalette = function () {
    this.colors = this.readPalette();
    this.requestDraw();
  };
  Graph.prototype.seed = function () {
    var n = this.nodes.length;
    for (var i = 0; i < n; i++) {
      // Golden-angle spiral: deterministic, evenly spread, no random clumps.
      var a = i * 2.399963229728653;
      var r = 46 * Math.sqrt(i + 1);
      this.nodes[i].x = Math.cos(a) * r;
      this.nodes[i].y = Math.sin(a) * r;
    }
  };

  /* ------------------------------------------------------------------
   * Simulation: Web Worker, with an inline copy as offline fallback
   * ---------------------------------------------------------------- */
  Graph.prototype.initSim = function () {
    var self = this;
    var payload = {
      type: "init",
      nodes: this.nodes.map(function (n) { return { id: n.id, x: n.x, y: n.y }; }),
      links: this.edges.map(function (e) { return [self.nodes[e.a].id, self.nodes[e.b].id]; }),
      forces: this.forces,
      warm: 90
    };
    if (typeof Worker !== "undefined") {
      try {
        var w = new Worker(WORKER_URL);
        w.onmessage = function (ev) {
          if (self.stopped) return;
          var m = ev.data || {};
          if (m.type !== "tick") return;
          self.applyPositions(m.pos);
          self.simRunning = m.alpha > ALPHA_MIN;
          if (self.fitPending) self.fit(false);
          self.requestDraw();
        };
        w.onerror = function () {
          if (self.stopped || self.usingInline) return;
          try { w.terminate(); } catch (e) {}
          self.worker = null;
          self.startInline(payload);
          self.requestDraw();
        };
        this.worker = w;
        w.postMessage(payload);
        return;
      } catch (e) { /* Worker blocked (file://): fall through to inline */ }
    }
    this.startInline(payload);
  };

  Graph.prototype.applyPositions = function (pos) {
    if (!pos) return;
    for (var i = 0; i < this.nodes.length; i++) {
      var x = pos[2 * i], y = pos[2 * i + 1];
      if (isFinite(x) && isFinite(y)) { this.nodes[i].x = x; this.nodes[i].y = y; }
    }
  };

  // Inline simulator: same force model as graph-worker.js, one tick per frame.
  Graph.prototype.startInline = function (payload) {
    var self = this, nodes = this.nodes, edges = this.edges;
    this.usingInline = true;
    var deg = {};
    edges.forEach(function (e) {
      deg[e.a] = (deg[e.a] || 0) + 1;
      deg[e.b] = (deg[e.b] || 0) + 1;
    });
    var links = edges.map(function (e) {
      var ds = deg[e.a] || 1, dt = deg[e.b] || 1;
      return { a: e.a, b: e.b, strength: 1 / Math.min(ds, dt), bias: ds / (ds + dt) };
    });
    var st = { alpha: payload && payload.alpha != null ? +payload.alpha : 1, seed: 1 };
    function rnd() { st.seed = (1664525 * st.seed + 1013904223) % 4294967296; return st.seed / 4294967296; }
    function jig() { return (rnd() - 0.5) * 0.5; }
    function step() {
      var f = self.forces, a = st.alpha, n = nodes.length, i, j, p, q, dx, dy, d, d2, k, l;
      var center = f.centerStrength * a;
      for (i = 0; i < n; i++) {
        p = nodes[i];
        if (p.fx != null || p.fy != null) continue;
        p.vx += -p.x * center; p.vy += -p.y * center;
      }
      for (i = 0; i < links.length; i++) {
        l = links[i]; p = nodes[l.a]; q = nodes[l.b];
        dx = q.x + q.vx - p.x - p.vx; dy = q.y + q.vy - p.y - p.vy;
        if (dx === 0 && dy === 0) { dx = jig(); dy = jig(); }
        d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        k = ((d - f.linkDistance) / d) * a * f.linkStrength * l.strength;
        dx *= k; dy *= k;
        q.vx -= dx * l.bias; q.vy -= dy * l.bias;
        p.vx += dx * (1 - l.bias); p.vy += dy * (1 - l.bias);
      }
      var charge = -Math.max(1, Math.pow(f.repelStrength, 3)) * a;
      for (i = 0; i < n; i++) {
        p = nodes[i];
        for (j = i + 1; j < n; j++) {
          q = nodes[j];
          dx = q.x - p.x; dy = q.y - p.y;
          d2 = dx * dx + dy * dy;
          if (d2 === 0) { dx = jig(); dy = jig(); d2 = dx * dx + dy * dy || 1; }
          if (d2 < 1) d2 = 1;
          k = charge / d2;
          dx *= k; dy *= k;
          p.vx += dx; p.vy += dy; q.vx -= dx; q.vy -= dy;
        }
      }
      var minDist = COLLIDE_RADIUS * 2;
      for (i = 0; i < n; i++) {
        p = nodes[i];
        for (j = i + 1; j < n; j++) {
          q = nodes[j];
          dx = q.x + q.vx - p.x - p.vx; dy = q.y + q.vy - p.y - p.vy;
          d2 = dx * dx + dy * dy;
          if (d2 >= minDist * minDist) continue;
          if (d2 === 0) { dx = jig(); dy = jig(); d2 = dx * dx + dy * dy || 1; }
          d = Math.sqrt(d2) || 1e-6;
          k = ((minDist - d) / d) * COLLIDE_STRENGTH * 0.5;
          dx *= k; dy *= k;
          p.vx -= dx; p.vy -= dy; q.vx += dx; q.vy += dy;
        }
      }
      for (i = 0; i < n; i++) {
        p = nodes[i];
        if (p.fx != null) { p.x = p.fx; p.vx = 0; }
        if (p.fy != null) { p.y = p.fy; p.vy = 0; }
        if (p.fx == null && p.fy == null) {
          p.vx *= VELOCITY_DECAY; p.vy *= VELOCITY_DECAY; p.x += p.vx; p.y += p.vy;
        }
      }
    }
    function advance() { step(); st.alpha += (0 - st.alpha) * ALPHA_DECAY; }
    var warm = payload && payload.warm != null ? payload.warm : 80;
    for (var w = 0; w < warm && st.alpha > ALPHA_MIN; w++) advance();
    this.inlineTick = function () {
      if (st.alpha <= ALPHA_MIN) return false;
      advance();
      return st.alpha > ALPHA_MIN;
    };
    this.simRunning = st.alpha > ALPHA_MIN;
  };

  Graph.prototype.setForces = function (f) {
    this.forces = normForces(f);
    if (this.worker) this.worker.postMessage({ type: "forces", forces: this.forces });
    this.reheat(0.3);
  };
  Graph.prototype.reheat = function (alpha) {
    if (this.worker) this.worker.postMessage({ type: "reheat", alpha: alpha });
    this.simRunning = true;
    this.requestDraw();
  };
  Graph.prototype.pinNode = function (n, x, y) {
    n.x = x; n.y = y; n.fx = x; n.fy = y;
    if (this.worker) this.worker.postMessage({ type: "pin", id: n.id, x: x, y: y });
    this.simRunning = true;
    this.requestDraw();
  };
  Graph.prototype.unpinNode = function (n) {
    n.fx = null; n.fy = null;
    if (this.worker) this.worker.postMessage({ type: "unpin", id: n.id });
    this.requestDraw();
  };

  /* ------------------------------------------------------------------
   * View: world coordinates, fit, smooth zoom
   * ---------------------------------------------------------------- */
  Graph.prototype.resize = function () {
    var dpr = global.devicePixelRatio || 1;
    var ow = this.w || 0, oh = this.h || 0;
    var w = this.canvas.clientWidth || 720, h = this.canvas.clientHeight || 480;
    this.canvas.width = Math.max(10, Math.round(w * dpr));
    this.canvas.height = Math.max(10, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
    if (ow > 0 && oh > 0) {
      var sx = (w - ow) / 2, sy = (h - oh) / 2;
      this.view.x += sx; this.view.tx += sx;
      this.view.y += sy; this.view.ty += sy;
    }
  };

  Graph.prototype.toScreen = function (n) {
    return { x: n.x * this.view.k + this.view.x, y: n.y * this.view.k + this.view.y };
  };
  Graph.prototype.toWorld = function (sx, sy) {
    return { x: (sx - this.view.x) / this.view.k, y: (sy - this.view.y) / this.view.k };
  };
  Graph.prototype.radius = function (n) {
    return Math.max(2.6, Math.min(26, n.r * this.view.k));
  };

  // Frame all nodes. animate=false snaps (initial layout), true eases into place.
  Graph.prototype.fit = function (animate) {
    var nodes = this.nodes, w = this.w, h = this.h, v = this.view;
    if (!nodes.length) {
      v.tk = 1; v.tx = w / 2; v.ty = h / 2;
      if (animate) this.requestDraw(); else { v.k = 1; v.x = w / 2; v.y = h / 2; }
      return;
    }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    });
    var bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    var k = Math.min((w - 112) / bw, (h - 96) / bh);
    if (!isFinite(k) || k <= 0) k = 1;
    k = clamp(k, MIN_K, MAX_K);
    k = Math.min(k, 1.5);
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    v.tk = k; v.tx = w / 2 - cx * k; v.ty = h / 2 - cy * k;
    if (animate) {
      this.requestDraw();
    } else {
      v.k = v.tk; v.x = v.tx; v.y = v.ty;
    }
  };

  Graph.prototype.stepView = function () {
    var v = this.view, moving = false, ease = 0.28;
    if (Math.abs(v.tk - v.k) > 0.0004) { v.k += (v.tk - v.k) * ease; moving = true; } else v.k = v.tk;
    if (Math.abs(v.tx - v.x) > 0.06) { v.x += (v.tx - v.x) * ease; moving = true; } else v.x = v.tx;
    if (Math.abs(v.ty - v.y) > 0.06) { v.y += (v.ty - v.y) * ease; moving = true; } else v.y = v.ty;
    return moving;
  };

  /* ------------------------------------------------------------------
   * Input
   * ---------------------------------------------------------------- */
  Graph.prototype.pos = function (ev) {
    var r = this.canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  Graph.prototype.hit = function (mx, my) {
    var v = this.view;
    for (var i = this.nodes.length - 1; i >= 0; i--) {
      var n = this.nodes[i];
      var x = n.x * v.k + v.x, y = n.y * v.k + v.y;
      var r = this.radius(n) + 4;
      var dx = x - mx, dy = y - my;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  };

  Graph.prototype.bind = function () {
    var self = this, c = this.canvas;

    c.onpointerdown = function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      var p = self.pos(ev), n = self.hit(p.x, p.y);
      self._moved = 0;
      self._last = p;
      if (n) {
        self.drag = n;
        var w = self.toWorld(p.x, p.y);
        self._dragOff = { x: n.x - w.x, y: n.y - w.y };
        self.pinNode(n, n.x, n.y);
      } else {
        self.pan = { x: p.x, y: p.y, ox: self.view.x, oy: self.view.y };
      }
      c.style.cursor = "grabbing";
      if (c.setPointerCapture) { try { c.setPointerCapture(ev.pointerId); } catch (e) {} }
    };

    c.onpointermove = function (ev) {
      var p = self.pos(ev);
      if (self._last) self._moved += Math.abs(p.x - self._last.x) + Math.abs(p.y - self._last.y);
      self._last = p;
      if (self.drag) {
        var w = self.toWorld(p.x, p.y);
        self.pinNode(self.drag, w.x + self._dragOff.x, w.y + self._dragOff.y);
        return;
      }
      if (self.pan) {
        var v = self.view;
        v.x = v.tx = self.pan.ox + (p.x - self.pan.x);
        v.y = v.ty = self.pan.oy + (p.y - self.pan.y);
        self.requestDraw();
        return;
      }
      var n = self.hit(p.x, p.y);
      if (n !== self.hover) {
        self.hover = n;
        c.style.cursor = n ? "pointer" : "grab";
        if (self.opts.onHover) self.opts.onHover(n);
        self.requestDraw();
      }
    };

    c.onpointerup = function (ev) {
      if (self.drag) { self.unpinNode(self.drag); self.drag = null; }
      self.pan = null;
      self._last = null;
      c.style.cursor = self.hover ? "pointer" : "grab";
      if (c.releasePointerCapture) { try { c.releasePointerCapture(ev.pointerId); } catch (e) {} }
    };
    c.onpointercancel = c.onpointerup;

    c.onpointerleave = function () {
      if (self.drag || self.pan) return;
      if (self.hover) {
        self.hover = null;
        if (self.opts.onHover) self.opts.onHover(null);
        self.requestDraw();
      }
    };

    // A drag must never be mistaken for a click.
    c.onclick = function (ev) {
      if (self._moved > 6) return;
      var p = self.pos(ev), n = self.hit(p.x, p.y);
      if (n && self.opts.onOpen) self.opts.onOpen(n.id, n);
    };

    c.ondblclick = function (ev) {
      var p = self.pos(ev);
      if (!self.hit(p.x, p.y)) self.fit(true);
    };

    c.onwheel = function (ev) {
      ev.preventDefault();
      var p = self.pos(ev), v = self.view;
      var f = ev.deltaMode === 1 ? Math.exp(-ev.deltaY * 0.045) : Math.exp(-ev.deltaY * 0.0012);
      f = clamp(f, 0.5, 2);
      var nk = clamp(v.tk * f, MIN_K, MAX_K);
      // Keep the world point under the cursor fixed while zooming.
      var wx = (p.x - v.tx) / v.tk, wy = (p.y - v.ty) / v.tk;
      v.tk = nk;
      v.tx = p.x - wx * nk;
      v.ty = p.y - wy * nk;
      self.requestDraw();
    };

    this._onResize = function () { self.resize(); self.requestDraw(); };
    global.addEventListener("resize", this._onResize);
  };

  /* ------------------------------------------------------------------
   * Render loop & drawing (Canvas2D, screen space)
   * ---------------------------------------------------------------- */
  Graph.prototype.requestDraw = function () {
    if (this.stopped) return;
    this.needsDraw = true;
    this.kick();
  };
  Graph.prototype.kick = function () {
    if (this.stopped || this.raf) return;
    var self = this;
    this.raf = global.requestAnimationFrame(function () { self.frame(); });
  };
  Graph.prototype.frame = function () {
    this.raf = 0;
    if (this.stopped) return;
    var more = false;
    if (this.usingInline && this.inlineTick) {
      if (this.inlineTick()) {
        if (this.fitPending) this.fit(false);
        this.needsDraw = true;
        more = true;
      } else {
        this.simRunning = false;
      }
    }
    if (this.stepView()) { this.needsDraw = true; more = true; }
    if (this.needsDraw) { this.needsDraw = false; this.draw(); }
    if (more) this.kick();
  };

  Graph.prototype.draw = function () {
    var ctx = this.ctx, nodes = this.nodes, edges = this.edges, hover = this.hover;
    var v = this.view, col = this.colors, w = this.w, h = this.h;
    ctx.clearRect(0, 0, w, h);
    if (!nodes.length) return;
    var i, n, e, k;
    var sx = new Array(nodes.length), sy = new Array(nodes.length), sr = new Array(nodes.length);
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      sx[i] = n.x * v.k + v.x;
      sy[i] = n.y * v.k + v.y;
      sr[i] = this.radius(n);
    }
    var near = null;
    if (hover) {
      near = {};
      near[hover.id] = true;
      for (i = 0; i < edges.length; i++) {
        e = edges[i];
        if (nodes[e.a] === hover) near[nodes[e.b].id] = true;
        if (nodes[e.b] === hover) near[nodes[e.a].id] = true;
      }
    }

    // Edges (cull off-screen lines; bidirectional pairs are drawn once).
    var drawEdges = this.drawEdges || edges;
    for (i = 0; i < drawEdges.length; i++) {
      e = drawEdges[i];
      var ax = sx[e.a], ay = sy[e.a], bx = sx[e.b], by = sy[e.b];
      if ((ax < -20 && bx < -20) || (ax > w + 20 && bx > w + 20) ||
          (ay < -20 && by < -20) || (ay > h + 20 && by > h + 20)) continue;
      var active = !hover || (near[nodes[e.a].id] && near[nodes[e.b].id]);
      ctx.globalAlpha = active ? (hover ? 0.9 : 0.62) : 0.07;
      ctx.strokeStyle = col.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Nodes.
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      var x = sx[i], y = sy[i], r = sr[i];
      if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;
      var alpha = !hover || near[n.id] ? 1 : 0.16;
      var color = n.type === "unresolved" ? col.muted : (this.topicColors[n.topic] || col.muted);
      ctx.globalAlpha = alpha;
      if (n.type === "unresolved") {
        // Dashed hollow ring: a link whose target note does not exist yet.
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha * 0.14;
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.setLineDash([3, 2.5]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (n.orphan) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (n.favorite) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#e3a008";
        ctx.stroke();
      }
      // Local-graph focus node (weight 30) or the hovered node gets an accent ring.
      if (n.weight === 30 && n.type !== "unresolved") {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.lineWidth = 1.7;
        ctx.strokeStyle = col.accent;
        ctx.stroke();
      } else if (hover === n) {
        ctx.beginPath();
        ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = col.accent;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Labels in screen space: crisp at any zoom, never overlapping a node
    // circle or an already placed label. Hovered neighbourhood always wins;
    // otherwise focus first, then by degree.
    ctx.font = '12px ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    var placed = [], order = [];
    for (i = 0; i < nodes.length; i++) {
      placed.push({ x: sx[i] - sr[i] - 2, y: sy[i] - sr[i] - 2, w: sr[i] * 2 + 4, h: sr[i] * 2 + 4 });
      order.push(i);
    }
    order.sort(function (ai, bi) {
      var a = nodes[ai], b = nodes[bi];
      var ah = hover && near[a.id] ? 1 : 0, bh = hover && near[b.id] ? 1 : 0;
      if (ah !== bh) return bh - ah;
      var aw = a.weight === 30 ? 1 : 0, bw = b.weight === 30 ? 1 : 0;
      if (aw !== bw) return bw - aw;
      return (b.deg - a.deg) || (a.title < b.title ? -1 : 1);
    });
    function hits(rect) {
      for (var j = 0; j < placed.length; j++) {
        var o = placed[j];
        if (rect.x < o.x + o.w && rect.x + rect.w > o.x &&
            rect.y < o.y + o.h && rect.y + rect.h > o.y) return true;
      }
      return false;
    }
    for (k = 0; k < order.length; k++) {
      i = order[k];
      n = nodes[i];
      var isNear = !!(hover && near[n.id]);
      if (hover && !isNear) continue;
      if (sx[i] < -160 || sx[i] > w + 160 || sy[i] < -40 || sy[i] > h + 40) continue;
      var label = n.title || "未命名";
      // Local graphs have room for longer labels; keep group suffixes visible
      // instead of collapsing “第1组/第2组…” into the same prefix.
      var maxLabel = this.localMode ? 26 : 15;
      if (label.length > maxLabel + 1) label = label.slice(0, maxLabel) + "…";
      var tw = ctx.measureText(label).width;
      var rr = sr[i];
      var cands = [
        { x: sx[i], y: sy[i] + rr + 4 },
        { x: sx[i], y: sy[i] - rr - 17 },
        { x: sx[i] + rr + 6 + tw / 2, y: sy[i] - 6 },
        { x: sx[i] - rr - 6 - tw / 2, y: sy[i] - 6 }
      ];
      for (var c = 0; c < cands.length; c++) {
        var lx = clamp(cands[c].x, 4 + tw / 2, w - 4 - tw / 2);
        var ly = clamp(cands[c].y, 2, h - 17);
        var rect = { x: lx - tw / 2 - 3, y: ly - 1, w: tw + 6, h: 16 };
        if (!isNear && hits(rect)) continue;
        placed.push(rect);
        ctx.globalAlpha = 1;
        ctx.lineWidth = 3;
        ctx.strokeStyle = col.surface;
        ctx.strokeText(label, lx, ly);
        ctx.fillStyle = (isNear || n.weight === 30) ? col.text : col.label;
        ctx.fillText(label, lx, ly);
        break;
      }
    }
    ctx.globalAlpha = 1;
  };

  Graph.prototype.stop = function () {
    this.stopped = true;
    if (this.raf) { global.cancelAnimationFrame(this.raf); this.raf = 0; }
    global.removeEventListener("resize", this._onResize);
    if (this.worker) {
      try { this.worker.onmessage = null; this.worker.onerror = null; this.worker.terminate(); } catch (e) {}
      this.worker = null;
    }
  };

  Graph.prototype.legend = function () {
    var out = [], seen = {}, self = this;
    this.nodes.forEach(function (n) {
      if (n.type !== "note" || !n.topic || seen[n.topic]) return;
      seen[n.topic] = true;
      out.push({ topic: n.topic, color: self.topicColors[n.topic] || self.colors.muted });
    });
    return out;
  };

  Graph.DEFAULT_FORCES = DEFAULT_FORCES;
  global.SpaceGraph = Graph;
})(typeof window !== "undefined" ? window : globalThis);