/*
 * Reference client for muse-ai-second-brain (v0.5).
 *
 * In a real Muse Space, replace the local adapter below with calls to the
 * published server actions (same names, same shapes — see SPEC.md and
 * space/server/actions.js). This reference build stores data in
 * localStorage so it runs anywhere for preview and acceptance testing.
 * No network requests except the bundled demo / data JSON by relative path.
 */
(function () {
  "use strict";
  var core = window.SecondBrainCore;
  var esc = core.escapeHtml;
  var KEY = "muse-ai-second-brain:v1";
  var REV_KEY = "muse-ai-second-brain:rev";
  var PREF_KEY = "muse-ai-second-brain:prefs";
  var BACKUP_KEY = "muse-ai-second-brain:backups";

  /* ------------------------------------------------------------------
   * storage: never lose data. Unreadable data is set aside, not
   * overwritten; destructive operations take a rolling snapshot first.
   * ---------------------------------------------------------------- */
  var loadError = "";
  var store = load();
  store.rev = readRev();

  function blank() { return { notes: [], reviewAttempts: [], useEvents: [] }; }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); }
    catch (e) { loadError = "本地存储不可用，数据可能无法保存。"; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        parsed.notes = parsed.notes || [];
        parsed.reviewAttempts = parsed.reviewAttempts || [];
        parsed.useEvents = parsed.useEvents || [];
        return parsed;
      } catch (e) {
        try { localStorage.setItem(KEY + ":corrupt-backup", raw); } catch (e2) {}
        loadError = "本地数据读取失败，原始数据已备份，未被覆盖。请到「数据与备份」导出恢复或清空后重试。";
      }
    }
    return blank();
  }

  function readRev() {
    try {
      var v = Number(localStorage.getItem(REV_KEY));
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) { return 0; }
  }

  /* A second tab can still hold an older copy of the library. Writing it back
   * would silently drop whatever that tab saved, so refuse: keep our own copy
   * as a snapshot and adopt the newer library instead. Intentional overwrites
   * (restoring a snapshot) pass force = true. */
  function save(force) {
    var diskRev = readRev();
    if (!force && diskRev > (store.rev || 0)) {
      snapshot("其他标签页更新前的本地改动");
      var fresh = load();
      fresh.rev = diskRev;
      store = fresh;
      toast("其他标签页有更新的数据，已同步；这次改动没有写入，已另存快照。");
      render();
      return false;
    }
    store.rev = Math.max(diskRev, store.rev || 0) + 1;
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
      try { localStorage.setItem(REV_KEY, String(store.rev)); } catch (e2) {}
      return true;
    } catch (e) {
      loadError = "保存失败（存储空间不足？），当前内容尚未写入。先导出备份再继续。";
      render();
      return false;
    }
  }

  window.addEventListener("storage", function (e) {
    if (e.key !== KEY || !e.newValue) return;
    var parsed;
    try { parsed = JSON.parse(e.newValue); } catch (err) { return; }
    if (!parsed || !Array.isArray(parsed.notes)) return;
    parsed.reviewAttempts = parsed.reviewAttempts || [];
    parsed.useEvents = parsed.useEvents || [];
    parsed.rev = readRev();
    store = parsed;
    toast("库已在其他标签页更新，已同步。");
    render();
  });

  function readBackups() {
    try { return JSON.parse(localStorage.getItem(BACKUP_KEY) || "[]"); } catch (e) { return []; }
  }

  function snapshot(reason) {
    var list = readBackups();
    list.unshift({
      at: new Date().toISOString(),
      reason: reason,
      notes: store.notes.length,
      json: JSON.stringify(store)
    });
    list = list.slice(0, 3);
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(list)); }
    catch (e) { /* a full quota must not block the operation itself */ }
  }

  var prefs = (function () {
    var d = { theme: "light", goal: 20, autoUpdateLinks: false };
    try { Object.assign(d, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); } catch (e) {}
    return d;
  })();
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  /* ------------------------------------------------------------------
   * local adapter mirroring the published server action names
   * ---------------------------------------------------------------- */
  function find(id) {
    return store.notes.find(function (n) { return String(n.id) === String(id); });
  }
  function mustFind(id) {
    var n = find(id);
    if (!n) throw new Error("笔记不存在");
    return n;
  }
  function nowIso() { return new Date().toISOString(); }

  var actions = {
    listnotes: function (a) { return core.searchNotes(store.notes, a.query || "", a); },
    searchnotes: function (a) {
      var res = core.searchAdvanced(store.notes, a.query || "", a);
      return a && a.limit ? res.slice(0, a.limit) : res;
    },
    addnote: function (a) {
      var n = core.createNote(a);
      store.notes.push(n); save(); return n;
    },
    updatenote: function (a) {
      var n = mustFind(a.id), patch = Object.assign({}, a.patch || {});
      delete patch.id; delete patch.createdAt;
      if (patch.status !== undefined &&
          ["inbox", "active", "trash"].indexOf(patch.status) < 0) delete patch.status;
      if (patch.status === "inbox" || patch.status === "active") delete n.prevStatus;
      Object.assign(n, patch, { updatedAt: nowIso() });
      if (n.status === "active" && !String(n.topic || "").trim()) n.topic = "未分类";
      if (typeof n.body !== "string") n.body = String(n.body || "");
      if (!Array.isArray(n.tags)) n.tags = core.createNote({ tags: n.tags }).tags;
      save(); return n;
    },
    deletenote: function (a) {
      var n = mustFind(a.id);
      if (n.status !== "trash") n.prevStatus = n.status === "inbox" ? "inbox" : "active";
      n.status = "trash"; n.updatedAt = nowIso(); save(); return n;
    },
    restorenote: function (a) {
      var n = mustFind(a.id);
      n.status = n.prevStatus === "inbox" ? "inbox" : "active";
      delete n.prevStatus;
      n.updatedAt = nowIso(); save(); return n;
    },
    purgenote: function (a) {
      var n = mustFind(a.id);
      if (n.status !== "trash") throw new Error("只有回收站里的笔记才能彻底删除");
      snapshot("彻底删除「" + n.title + "」");
      store.notes = store.notes.filter(function (x) { return x.id !== n.id; });
      store.reviewAttempts = store.reviewAttempts.filter(function (x) { return x.noteId !== n.id; });
      store.useEvents = store.useEvents.filter(function (x) { return x.noteId !== n.id; });
      save();
      return { purged: n.id };
    },
    renamenote: function (a) {
      var r = core.renameNote(store.notes, a.id, a.title, {
        updateLinks: a.updateLinks !== false
      });
      save(); return r;
    },
    linkrefs: function (a) {
      var n = mustFind(a.id);
      return core.linkRefs(store.notes, n.title);
    },
    addlink: function (a) {
      var n = mustFind(a.id);
      core.addTypedLink(n, a.target, a.type);
      n.updatedAt = nowIso(); save(); return n;
    },
    removelink: function (a) {
      var n = mustFind(a.id);
      core.removeTypedLink(n, a.target);
      n.updatedAt = nowIso(); save(); return n;
    },
    dismisslink: function (a) {
      var n = mustFind(a.id);
      core.dismissSuggestion(n, a.target); save(); return n;
    },
    suggestlinks: function (a) {
      var n = mustFind(a.id);
      return core.personalLinks(n, store.notes, a.limit);
    },
    askquestion: function (a) { return core.askQuestion(store.notes, a.question); },
    markchecked: function (a) {
      var n = mustFind(a.id);
      n.lastCheckedAt = nowIso(); save(); return n;
    },
    markreused: function (a) {
      var n = mustFind(a.id);
      store.useEvents.push({
        id: "use_" + Date.now().toString(36), noteId: n.id,
        context: a.context || "", usedAt: nowIso()
      });
      save();
      return n;
    },
    importdemo: function () {
      return fetch("demo/demo-notes.json").then(function (r) { return r.json(); })
        .then(function (data) {
          var res = core.importJSON(JSON.stringify(data), store.notes);
          res.added.forEach(function (n) { n.isDemo = true; store.notes.push(n); });
          save(); return { added: res.added.length, skipped: res.skipped };
        });
    },
    cleardemo: function () {
      snapshot("清空示例");
      var before = store.notes.length;
      store.notes = store.notes.filter(function (n) { return !n.isDemo; });
      save();
      return { removed: before - store.notes.length };
    },
    importjson: function (a) {
      snapshot("导入 JSON");
      var res = core.importJSON(a.json, store.notes);
      res.added.forEach(function (n) { store.notes.push(n); });
      save();
      return { added: res.added.length, skipped: res.skipped, total: store.notes.length };
    },
    importmarkdown: function (a) {
      var notes = core.importMarkdown(a.markdown);
      var seen = {};
      store.notes.forEach(function (n) { seen[n.title] = true; });
      var added = 0;
      notes.forEach(function (n) {
        if (seen[n.title]) return;
        seen[n.title] = true; store.notes.push(n); added++;
      });
      save();
      return { added: added, skipped: notes.length - added };
    },
    exportmarkdown: function () { return core.exportMarkdown(store.notes); },
    exportjson: function () { return core.exportJSON(store.notes); },
    exportnote: function (a) { return core.exportMarkdown([mustFind(a.id)]); },
    notedetail: function (a) {
      var n = mustFind(a.id);
      var byTitle = {};
      store.notes.forEach(function (x) {
        if (x.status === "active") byTitle[x.title] = x;
      });
      // Outgoing links: one row per target (+heading/block), with the
      // source line as context — Obsidian's "当前笔记中的链接".
      var out = [], seen = {};
      core.extractLinkDetails(n.body).forEach(function (l) {
        var key = l.target + "\u0000" + (l.heading || "") + "\u0000" + (l.block || "");
        if (seen[key]) { seen[key].count++; return; }
        var t = byTitle[l.target];
        var row = {
          target: l.target, alias: l.alias, type: l.type || "wiki",
          heading: l.heading, block: l.block, embed: l.embed,
          context: l.context, para: l.para, line: l.line, raw: l.raw,
          count: 1, exists: !!t, noteId: t ? t.id : null,
          topic: t ? (t.topic || "") : ""
        };
        seen[key] = row; out.push(row);
      });
      return {
        note: n,
        links: out,
        typedLinks: core.typedLinks(n),
        backlinks: core.backlinkDetails(store.notes, n).map(function (b) {
          return {
            noteId: b.note.id, title: b.note.title, topic: b.note.topic || "",
            type: b.type, context: b.context, count: b.count,
            mentions: b.mentions, typed: b.typed
          };
        }),
        unlinked: core.unlinkedMentions(store.notes, n, a.limit || 20).map(function (u) {
          return {
            noteId: u.note.id, title: u.note.title, context: u.context,
            index: u.index, line: u.line
          };
        }),
        potential: core.potentialLinks(n, store.notes, a.potentialLimit || 12).map(function (p) {
          return {
            noteId: p.note.id, title: p.title, count: p.count,
            context: p.context, index: p.index
          };
        }),
        refs: core.linkRefs(store.notes, n.title),
        suggestions: n.isDemo ? [] : core.personalLinks(n, store.notes, 5),
        outline: core.outline(n.body),
        words: core.wordCount(n.body),
        rendered: core.renderMarkdown(n.body, {
          exists: function (t) { return !!byTitle[t]; },
          embed: function (t) {
            var target = byTitle[t];
            if (!target) return null;
            return core.renderMarkdown(String(target.body || "").slice(0, 800), {
              exists: function (x) { return !!byTitle[x]; }
            });
          }
        })
      };
    },
    linkpreview: function (a) {
      var t = store.notes.find(function (x) {
        return x.title === a.title && x.status === "active";
      });
      if (!t) return null;
      var byTitle = {};
      store.notes.forEach(function (x) {
        if (x.status === "active") byTitle[x.title] = x;
      });
      return {
        id: t.id, title: t.title, topic: t.topic || "",
        words: core.wordCount(t.body).total,
        rendered: core.renderMarkdown(String(t.body || "").slice(0, 900), {
          exists: function (x) { return !!byTitle[x]; }
        })
      };
    },
    linkmention: function (a) {
      var src = mustFind(a.id), target = String(a.target || "").trim();
      var r = core.linkMention(src.body, target, a.index);
      if (!r.changed) throw new Error("正文里没找到这个提及");
      src.body = r.body;
      src.updatedAt = nowIso(); save(); return src;
    },
    graph: function (a) {
      a = a || {};
      return core.graphData(store.notes, {
        center: a.center, depth: a.depth, topic: a.topic, tag: a.tag,
        includeDemo: a.includeDemo,
        localForelinks: a.localForelinks, localBacklinks: a.localBacklinks,
        localInterlinks: a.localInterlinks,
        hideUnresolved: !!a.hideUnresolved, showOrphans: a.showOrphans
      });
    },
    healthcheck: function () { return core.healthCheck(store.notes); },
    listtopics: function () { return core.listTopics(store.notes); },
    listtags: function () { return core.listTags(store.notes); },
    libraryreport: function () {
      var personal = store.notes.filter(function (n) { return !n.isDemo; });
      return {
        notes: store.notes.length,
        personal: personal.length,
        demo: store.notes.length - personal.length,
        inbox: store.notes.filter(function (n) { return n.status === "inbox"; }).length,
        trash: store.notes.filter(function (n) { return n.status === "trash"; }).length,
        typedLinks: personal.reduce(function (s, n) { return s + core.typedLinks(n).length; }, 0),
        wikilinks: personal.reduce(function (s, n) { return s + core.extractLinks(n.body).length; }, 0),
        useEvents: store.useEvents.length
      };
    }
  };

  /* ------------------------------------------------------------------
   * icons
   * ---------------------------------------------------------------- */
  function icon(path) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      path + "</svg>";
  }
  var ICONS = {
    notes: icon('<path d="M6 3h9l4 4v14H6z"/><path d="M9 9h6M9 13h6"/>'),
    ask: icon('<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.2"/><circle cx="12" cy="17" r=".5" fill="currentColor"/>'),
    link: icon('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
    plus: icon('<path d="M12 5v14M5 12h14"/>'),
    moon: icon('<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>'),
    search: icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
    note: icon('<path d="M6 3h9l4 4v14H6z"/>'),
    star: icon('<path d="M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.8z"/>'),
    cmd: icon('<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>'),
    data: icon('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
    graph: icon('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="11" cy="18" r="2.5"/><path d="M8 7l8 1M7.5 8l2.5 8M16.5 10l-4 6.5"/>'),
    inbox: icon('<path d="M4 5h16v14H4z"/><path d="M4 13h5l1.5 2.5h3L15 13h5"/>'),
    edit: icon('<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="M14 6l4 4"/>'),
    close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
    check: icon('<path d="M5 13l4 4L19 7"/>'),
    back: icon('<path d="M15 5l-7 7 7 7"/>'),
    trash: icon('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>'),
    download: icon('<path d="M12 4v11"/><path d="M8 11l4 4 4-4"/><path d="M5 20h14"/>'),
    upload: icon('<path d="M12 16V5"/><path d="M8 9l4-4 4 4"/><path d="M5 20h14"/>'),
    starFill: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.8z"/></svg>'
  };

  var TABS = [
    { id: "notes", label: "笔记", icon: ICONS.notes },
    { id: "graph", label: "知识图谱", icon: ICONS.graph },
    { id: "inbox", label: "待整理", icon: ICONS.inbox },
    { id: "health", label: "知识体检", icon: ICONS.check }
  ];

  /* ------------------------------------------------------------------
   * state
   * ---------------------------------------------------------------- */
  var state = {
    tab: "notes",
    sub: "",            // "", "ask", "trash", "data"
    inboxSel: [],       // 待整理 page: checked note ids (batch actions)
    query: "",
    topic: "",
    tag: "",
    onlyStar: false,
    askHistory: [],
    askLast: "",
    graphCenter: null,
    graphDepth: 1,
    graphTopic: "",
    graphFore: true,
    graphBack: true,
    graphInter: false,
    graphHideUnresolved: false,
    graphShowOrphans: true,
    graphLocalHideUnresolved: false,
    graphLocalShowOrphans: true,
    graphForces: (function () {
      var d = { centerStrength: 0.1, repelStrength: 10, linkStrength: 1, linkDistance: 250 };
      if (prefs.graphForces) {
        Object.keys(d).forEach(function (k) {
          var v = Number(prefs.graphForces[k]);
          if (isFinite(v)) d[k] = v;
        });
      }
      return d;
    })()
  };
  var view = document.getElementById("view");
  var sheetRoot = document.getElementById("sheet-root");
  var graph = null;

  function on(root, sel, ev, fn) {
    (root || document).querySelectorAll(sel).forEach(function (el) {
      el.addEventListener(ev, function (e) { fn(el, e); });
    });
  }

  function toast(msg) {
    var host = document.getElementById("toast-root");
    if (!host) {
      host = document.createElement("div");
      host.id = "toast-root";
      document.body.appendChild(host);
    }
    var el = document.createElement("div");
    el.className = "sb-toast";
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(function () { el.remove(); }, 2400);
  }

  function shortDate(iso) { return (iso || "").slice(0, 10); }

  function highlightTerms(text, terms) {
    var safe = esc(text);
    (terms || []).forEach(function (t) {
      if (!t) return;
      var re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
      safe = safe.replace(re, "<mark>$1</mark>");
    });
    return safe;
  }

  /* ------------------------------------------------------------------
   * navigation
   * ---------------------------------------------------------------- */
  function navActive(id) {
    if (id === "notes") return state.tab === "notes" && (!state.sub || state.sub === "ask");
    return state.tab === id && !state.sub;
  }
  function renderNav() {
    var inboxN = actions.searchnotes({ query: "", status: "inbox" }).length;
    var trashN = store.notes.filter(function (n) { return n.status === "trash"; }).length;
    document.getElementById("tabbar").innerHTML = TABS.map(function (t) {
      var badge = t.id === "inbox" && inboxN
        ? '<span class="sb-tab-badge">' + inboxN + "</span>" : "";
      return '<button class="sb-tab" data-tab="' + t.id + '" aria-selected="' +
        (state.tab === t.id) + '"><span class="sb-tab-icon">' + t.icon + badge +
        "</span>" + t.label + "</button>";
    }).join("");
    var tools = [["data", "数据与备份", ICONS.data], ["trash", "回收站", ICONS.trash]];
    document.getElementById("sidebar").innerHTML =
      '<div class="sb-group">第二大脑</div>' + TABS.map(function (t) {
        var badge = t.id === "inbox" && inboxN
          ? '<span class="sb-badge">' + inboxN + "</span>" : "";
        return '<button class="sb-side-item" data-tab="' + t.id + '" aria-selected="' +
          navActive(t.id) + '">' + t.icon + '<span class="sb-side-label">' + t.label +
          "</span>" + badge + "</button>";
      }).join("") +
      '<div class="sb-group">工具</div>' + tools.map(function (it) {
        var badge = it[0] === "trash" && trashN
          ? '<span class="sb-badge">' + trashN + "</span>" : "";
        return '<button class="sb-side-item" data-sub="' + it[0] + '" aria-selected="' +
          (state.sub === it[0]) + '">' + it[2] + '<span class="sb-side-label">' + it[1] +
          "</span>" + badge + "</button>";
      }).join("");

    var dataBtn = document.getElementById("btn-data");
    if (dataBtn) dataBtn.classList.toggle("sb-on", state.sub === "data");

    var title = state.sub === "ask" ? "问答"
      : state.sub === "trash" ? "回收站"
      : state.sub === "data" ? "数据与备份"
      : (TABS.find(function (t) { return t.id === state.tab; }) || TABS[0]).label;
    document.getElementById("page-title").textContent = title;
  }

  // Nav clicks are delegated once from init(); re-binding on every render
  // used to stack duplicate document listeners.
  function bindNav() {
    document.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-tab]") : null;
      if (t) {
        goTab(t.getAttribute("data-tab"));
        return;
      }
      var s = e.target.closest ? e.target.closest("[data-sub]") : null;
      if (s) {
        goSub(s.getAttribute("data-sub"));
      }
    });
  }

  function goTab(tab) {
    // Clicking 知识图谱 in the nav always lands on the global graph.
    if (tab === "graph") state.graphCenter = null;
    state.tab = tab;
    state.sub = "";
    render();
  }

  function goSub(sub) { state.sub = sub; state.tab = "notes"; render(); }

  // Sub-pages (ask / trash / data) share one back bar on top.
  function backBar() {
    return '<div class="sb-subhead"><button class="sb-btn sb-btn-ghost sb-backbtn" id="btn-back" type="button">' +
      ICONS.back + "返回笔记</button></div>";
  }
  function bindBack() {
    var b = document.getElementById("btn-back");
    if (b) b.addEventListener("click", function () { state.sub = ""; render(); });
  }

  /* ------------------------------------------------------------------
   * rows
   * ---------------------------------------------------------------- */
  function noteRow(r) {
    var n = r.note || r;
    var reasons = r.reasons || n._reasons || [];
    var terms = r.terms || [];
    var chips = [];
    if (n.isDemo) chips.push('<span class="sb-chip">示例</span>');
    if (n.favorite) chips.push('<span class="sb-chip sb-chip-star">收藏</span>');
    var meta = [n.topic, (n.tags || []).map(function (t) { return "#" + t; }).join(" "),
      shortDate(n.updatedAt || n.createdAt)].filter(Boolean).join(" · ");
    var snippet = r.snippet || String(n.body || "").replace(/\s+/g, " ").slice(0, 110);
    return '<button class="sb-row" data-open="' + esc(n.id) + '">' +
      '<span class="sb-row-icon">' + ICONS.note + "</span><span>" +
      '<span class="sb-row-title">' + highlightTerms(n.title, terms) + "</span>" +
      '<span class="sb-row-sub">' + esc(meta) + "</span>" +
      (snippet ? '<span class="sb-row-snippet">' + highlightTerms(snippet, terms) + "</span>" : "") +
      (reasons.length ? '<span class="sb-row-why">' + esc(reasons[0]) + "</span>" : "") +
      (chips.length ? '<span class="sb-chiprow">' + chips.join("") + "</span>" : "") +
      "</span></button>";
  }

  function bindRows(root) {
    on(root || view, "[data-open]", "click", function (b) {
      openNote(b.getAttribute("data-open"));
    });
  }

  function emptyState(text, extra) {
    return '<div class="sb-empty">' + esc(text) + (extra || "") + "</div>";
  }

  function issueLabel(kind) {
    return ({
      orphan: "孤立", broken: "断链", untagged: "无标签",
      empty: "空正文", stale: "未核对", dup: "疑似重复"
    })[kind] || kind;
  }

  function newNote() {
    // v0.7: open a blank draft sheet; nothing is written until 保存.
    state.tab = "notes"; state.sub = "";
    render();
    openNote(null, true);
  }

  /* ------------------------------------------------------------------
   * Notes list
   * ---------------------------------------------------------------- */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || "text/plain" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function notesHits() {
    var hits = actions.searchnotes({
      query: state.query, topic: state.topic || undefined, tag: state.tag || undefined,
      status: "active"
    });
    if (state.onlyStar) hits = hits.filter(function (r) { return r.note.favorite; });
    return hits;
  }

  function notesResultsHtml(hits) {
    var groups = {};
    hits.forEach(function (r) {
      (groups[r.note.topic] = groups[r.note.topic] || []).push(r);
    });
    return '<p class="sb-meta">' + hits.length + " 条" +
      (state.query ? " · 关键词：" + esc(state.query) : "") + "</p>" +
      (hits.length
        ? Object.keys(groups).map(function (t) {
            return '<div class="sb-group">' + esc(t) + "（" + groups[t].length + "）</div>" +
              groups[t].map(noteRow).join("");
          }).join("")
        : emptyState("没有匹配的笔记。",
            '<div class="sb-row-actions"><button class="sb-btn" id="btn-clear">清空筛选</button></div>'));
  }

  // Only the results are re-rendered while typing. Replacing the search
  // box on every keystroke would break IME composition (Chinese input).
  function bindNotesResults(root) {
    bindRows(root);
    var clr = root.querySelector("#btn-clear");
    if (clr) clr.addEventListener("click", function () {
      state.query = ""; state.topic = ""; state.tag = ""; state.onlyStar = false;
      render();
    });
  }

  function renderNotes() {
    var topics = actions.listtopics();
    // v0.7: a second row of tags that only repeats the topic filter is noise
    // (57/58 cards carry their own topic as a tag, and #期末 sits on all of
    // them) — keep only tags that tell you something the topics do not.
    var topicNames = {}, total = 0;
    topics.forEach(function (t) { topicNames[t.name] = true; total += t.count; });
    var tags = actions.listtags().filter(function (t) {
      return !topicNames[t.name] && t.count < total;
    }).slice(0, 12);

    view.innerHTML =
      '<label class="sb-search">' + ICONS.search +
      '<input id="q" type="search" placeholder="搜索笔记" value="' +
      esc(state.query) + '"></label>' +
      '<div class="sb-chiprow sb-filterrow sb-scrollrow">' +
      '<button class="sb-chip' + (!state.topic && !state.tag && !state.onlyStar ? " sb-chip-on" : "") +
      '" data-topic="">全部</button>' +
      topics.map(function (t) {
        return '<button class="sb-chip' + (state.topic === t.name ? " sb-chip-on" : "") +
          '" data-topic="' + esc(t.name) + '">' + esc(t.name) + " " + t.count + "</button>";
      }).join("") +
      '<button class="sb-chip' + (state.onlyStar ? " sb-chip-on" : "") + '" id="btn-star">收藏</button>' +
      "</div>" +
      (tags.length ? '<div class="sb-chiprow sb-scrollrow">' + tags.map(function (t) {
        return '<button class="sb-chip' + (state.tag === t.name ? " sb-chip-on" : "") +
          '" data-tag="' + esc(t.name) + '">#' + esc(t.name) + " " + t.count + "</button>";
      }).join("") + "</div>" : "") +
      '<div class="sb-row-actions sb-notes-actions">' +
      '<button class="sb-btn" id="btn-new-inline">' + ICONS.plus + "新建</button>" +
      '<button class="sb-btn" id="btn-qa">' + ICONS.ask + "问答</button>" +
      '<button class="sb-btn" id="btn-export">' + ICONS.download + "导出</button>" +
      '<button class="sb-btn" id="btn-trash">' + ICONS.trash + "回收站</button></div>" +
      '<div id="notes-results">' + notesResultsHtml(notesHits()) + "</div>";

    var q = document.getElementById("q");
    q.addEventListener("input", function () {
      state.query = q.value;
      var box = document.getElementById("notes-results");
      box.innerHTML = notesResultsHtml(notesHits());
      bindNotesResults(box);
    });
    on(view, "[data-topic]", "click", function (b) {
      state.topic = b.getAttribute("data-topic"); render();
    });
    on(view, "[data-tag]", "click", function (b) {
      var t = b.getAttribute("data-tag");
      state.tag = state.tag === t ? "" : t;
      render();
    });
    document.getElementById("btn-star").addEventListener("click", function () {
      state.onlyStar = !state.onlyStar; render();
    });
    document.getElementById("btn-new-inline").addEventListener("click", newNote);
    document.getElementById("btn-qa").addEventListener("click", function () { goSub("ask"); });
    document.getElementById("btn-trash").addEventListener("click", function () { goSub("trash"); });
    document.getElementById("btn-export").addEventListener("click", function () {
      download("second-brain.md", actions.exportmarkdown(), "text/markdown");
    });
    bindNotesResults(document.getElementById("notes-results"));
  }

  /* ------------------------------------------------------------------
   * 待整理（v0.7）：Muse 通过 addnote({status:"inbox"}) 写进来的卡片。
   * 页面只读 status:"inbox"；整理 = updatenote 改 active；删除 = 进回收站。
   * ---------------------------------------------------------------- */
  function inboxHits() {
    return actions.searchnotes({ query: "", status: "inbox" }).slice()
      .sort(function (a, b) {
        return new Date(b.note.createdAt || 0) - new Date(a.note.createdAt || 0);
      });
  }

  function inboxSnippet(body) {
    return String(body || "")
      .replace(/!\[\[[^\]]*\]\]/g, " ")
      .replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1")
      .replace(/[*_`>#]+/g, "")
      .replace(/\s+/g, " ")
      .trim().slice(0, 140);
  }

  function renderInbox() {
    var hits = inboxHits();
    var activeTitles = {};
    store.notes.forEach(function (n) { if (n.status === "active") activeTitles[n.title] = true; });
    var live = {};
    hits.forEach(function (h) { live[String(h.note.id)] = true; });
    state.inboxSel = state.inboxSel.filter(function (id) { return live[String(id)]; });
    var sel = {};
    state.inboxSel.forEach(function (id) { sel[String(id)] = true; });
    var allSel = hits.length > 0 && state.inboxSel.length === hits.length;

    function refCount(body) {
      var seen = {}, count = 0;
      core.extractLinks(body).forEach(function (t) {
        if (activeTitles[t] && !seen[t]) { seen[t] = true; count++; }
      });
      return count;
    }

    var cards = hits.map(function (h) {
      var n = h.note, id = String(n.id);
      var chips = [];
      if (n.topic && n.topic !== "未分类" && n.topic !== "Inbox") {
        chips.push('<span class="sb-chip">' + esc(n.topic) + "</span>");
      }
      (n.tags || []).forEach(function (t) {
        if (t === n.topic) return; // the topic chip right next to it already says this
        chips.push('<span class="sb-chip">#' + esc(t) + "</span>");
      });
      var rc = refCount(n.body);
      if (rc) chips.push('<span class="sb-chip sb-chip-ok">引用 ' + rc + " 篇已有笔记</span>");
      var snip = inboxSnippet(n.body);
      return '<div class="sb-card sb-inbox-card' + (sel[id] ? " sb-on" : "") +
        '" data-inbox-card="' + esc(id) + '">' +
        '<div class="sb-inbox-head">' +
        '<label class="sb-check"><input type="checkbox" data-inbox-check="' + esc(id) + '"' +
        (sel[id] ? " checked" : "") + ' aria-label="选择 ' + esc(n.title) + '"><span></span></label>' +
        '<button class="sb-inbox-title" type="button" data-inbox-open="' + esc(id) + '">' +
        esc(n.title) + "</button></div>" +
        (snip ? '<p class="sb-inbox-snippet">' + esc(snip) + "</p>" : "") +
        (chips.length ? '<div class="sb-chiprow">' + chips.join("") + "</div>" : "") +
        '<p class="sb-meta sb-inbox-meta">' + esc(n.source || "Muse 生成") + " · " +
        esc(shortDate(n.createdAt || n.updatedAt)) + "</p>" +
        '<div class="sb-row-actions">' +
        '<button class="sb-btn sb-btn-sm sb-btn-primary" type="button" data-inbox-open="' + esc(id) +
        '">' + ICONS.check + "整理</button>" +
        '<button class="sb-btn sb-btn-sm sb-btn-danger" type="button" data-inbox-del="' + esc(id) +
        '">' + ICONS.trash + "删除</button>" +
        "</div></div>";
    }).join("");

    view.innerHTML =
      (hits.length
        ? '<div class="sb-inbox-bar"><span class="sb-meta">共 ' + hits.length + " 条</span>" +
          '<button class="sb-btn sb-btn-sm" type="button" id="inbox-all">' +
          (allSel ? "取消全选" : "全选") + "</button></div>" +
          '<div class="sb-inbox-list">' + cards + "</div>"
        : emptyState("没有待整理的内容。")) +
      '<div class="sb-batchbar" id="inbox-batch"' + (state.inboxSel.length ? "" : " hidden") + ">" +
      '<span class="sb-batch-count">已选 <b id="inbox-sel-n">' + state.inboxSel.length + "</b> 条</span>" +
      '<button class="sb-btn sb-btn-sm sb-btn-ghost" type="button" id="inbox-batch-in">' +
      ICONS.check + "入库</button>" +
      '<button class="sb-btn sb-btn-sm sb-btn-danger" type="button" id="inbox-batch-del">' +
      ICONS.trash + "删除</button></div>";

    function syncBar() {
      var m = {};
      state.inboxSel.forEach(function (id) { m[String(id)] = true; });
      var bar = document.getElementById("inbox-batch");
      var cnt = document.getElementById("inbox-sel-n");
      if (cnt) cnt.textContent = String(state.inboxSel.length);
      if (bar) bar.hidden = state.inboxSel.length === 0;
      var allBtn = document.getElementById("inbox-all");
      if (allBtn) {
        allBtn.textContent = (hits.length > 0 && state.inboxSel.length === hits.length) ? "取消全选" : "全选";
      }
      view.querySelectorAll("[data-inbox-card]").forEach(function (card) {
        card.classList.toggle("sb-on", !!m[String(card.getAttribute("data-inbox-card"))]);
      });
    }

    on(view, "[data-inbox-check]", "change", function (el) {
      var id = String(el.getAttribute("data-inbox-check"));
      var i = state.inboxSel.indexOf(id);
      if (el.checked && i < 0) state.inboxSel.push(id);
      if (!el.checked && i >= 0) state.inboxSel.splice(i, 1);
      syncBar();
    });

    var allBtn = document.getElementById("inbox-all");
    if (allBtn) allBtn.addEventListener("click", function () {
      if (hits.length && state.inboxSel.length === hits.length) state.inboxSel = [];
      else state.inboxSel = hits.map(function (h) { return String(h.note.id); });
      renderInbox();
    });

    on(view, "[data-inbox-open]", "click", function (b) {
      openNote(b.getAttribute("data-inbox-open"), true, null, { organize: true });
    });

    on(view, "[data-inbox-del]", "click", function (b) {
      var id = b.getAttribute("data-inbox-del");
      var n = find(id);
      actions.deletenote({ id: id });
      state.inboxSel = state.inboxSel.filter(function (x) { return String(x) !== String(id); });
      toast("已移到回收站" + (n ? "：" + n.title : ""));
      render();
    });

    var bIn = document.getElementById("inbox-batch-in");
    if (bIn) bIn.addEventListener("click", function () {
      var ids = state.inboxSel.slice();
      if (!ids.length) return;
      ids.forEach(function (id) { actions.updatenote({ id: id, patch: { status: "active" } }); });
      state.inboxSel = [];
      toast("已入库 " + ids.length + " 条");
      render();
    });

    var bDel = document.getElementById("inbox-batch-del");
    if (bDel) bDel.addEventListener("click", function () {
      var ids = state.inboxSel.slice();
      if (!ids.length) return;
      ids.forEach(function (id) { actions.deletenote({ id: id }); });
      state.inboxSel = [];
      toast("已移到回收站 " + ids.length + " 条");
      render();
    });
  }

  /* ------------------------------------------------------------------
   * Graph
   * ---------------------------------------------------------------- */
  var GRAPH_FORCE_DEFAULT = { centerStrength: 0.1, repelStrength: 10, linkStrength: 1, linkDistance: 250 };
  function saveGraphPrefs() {
    prefs.graphForces = state.graphForces;
    savePrefs();
  }
  function graphChip(id, label, on) {
    return '<button type="button" class="sb-chip' + (on ? " sb-chip-on" : "") + '" id="' + id +
      '" aria-pressed="' + (on ? "true" : "false") + '">' + label + "</button>";
  }
  function graphSlider(id, key, label, min, max, step) {
    var val = state.graphForces[key];
    return '<label class="sb-force-row" for="' + id + '"><span class="sb-force-name">' + label + "</span>" +
      '<input class="sb-range" type="range" id="' + id + '" min="' + min + '" max="' + max +
      '" step="' + step + '" value="' + val + '">' +
      '<output class="sb-force-val" id="' + id + '-v" for="' + id + '">' + val + "</output></label>";
  }

  function graphChipDefs(local) {
    if (local) {
      return [
        { id: "g-fore", label: "前向链接", key: "graphFore" },
        { id: "g-back", label: "后向链接", key: "graphBack" },
        { id: "g-inter", label: "邻居互链", key: "graphInter" },
        { id: "g-orphans", label: "孤立笔记", key: "graphLocalShowOrphans" },
        { id: "g-unresolved", label: "未解析链接", key: "graphLocalHideUnresolved", invert: true }
      ];
    }
    return [
      { id: "g-orphans", label: "孤立笔记", key: "graphShowOrphans" },
      { id: "g-unresolved", label: "未解析链接", key: "graphHideUnresolved", invert: true }
    ];
  }
  function graphChipOn(def) {
    return def.invert ? !state[def.key] : !!state[def.key];
  }
  function graphDataNow(local) {
    return actions.graph({
      center: local ? state.graphCenter : undefined,
      depth: state.graphDepth,
      topic: local ? undefined : (state.graphTopic || undefined),
      localForelinks: state.graphFore,
      localBacklinks: state.graphBack,
      localInterlinks: state.graphInter,
      hideUnresolved: local ? state.graphLocalHideUnresolved : state.graphHideUnresolved,
      showOrphans: local ? state.graphLocalShowOrphans : state.graphShowOrphans
    });
  }
  function graphMetaText(data) {
    var unresolvedN = data.nodes.filter(function (n) { return n.type === "unresolved"; }).length;
    var pairs = {};
    data.edges.forEach(function (e) {
      var a = String(e.source), b = String(e.target);
      pairs[a < b ? a + "→" + b : b + "→" + a] = true;
    });
    var pairN = Object.keys(pairs).length;
    return data.nodes.length + "个节点" +
      (unresolvedN ? "（" + unresolvedN + "个未解析）" : "") +
      " · " + data.edges.length + "条链接" +
      (pairN !== data.edges.length ? "（" + pairN + "对节点）" : "");
  }

  function renderGraph() {
    var isLocal = !!state.graphCenter;
    // Same scope: update data in place so nodes keep positions and viewport.
    if (graph && document.getElementById("graph-canvas") && graph._pageLocal === isLocal) {
      refreshGraphView();
      return;
    }
    if (graph) { graph.stop(); graph = null; }

    var chipDefs = graphChipDefs(isLocal);
    var centerTitle = "当前笔记";
    if (isLocal) {
      var centerNote = store.notes.filter(function (n) { return String(n.id) === String(state.graphCenter); })[0];
      if (centerNote) centerTitle = centerNote.title;
    }
    var topics = actions.listtopics();

    view.innerHTML =
      '<div class="sb-graph-tools">' +
      (isLocal
        ? '<button class="sb-btn sb-btn-sm" id="g-all" type="button">全局</button>' +
          '<span class="sb-graph-focus" title="局部图谱中心">' + esc(centerTitle) + "</span>" +
          '<select class="sb-select sb-select-sm" id="g-depth" aria-label="跳数">' +
          [1, 2, 3, 4, 5].map(function (d) {
            return '<option value="' + d + '"' + (state.graphDepth === d ? " selected" : "") + ">" + d + "跳</option>";
          }).join("") + "</select>"
        : '<span class="sb-graph-focus sb-graph-focus-all">全局图谱</span>' +
          '<select class="sb-select sb-select-sm" id="g-topic" aria-label="领域"><option value="">全部领域</option>' +
          topics.map(function (t) {
            return '<option value="' + esc(t.name) + '"' + (state.graphTopic === t.name ? " selected" : "") + ">" +
              esc(t.name) + "</option>";
          }).join("") + "</select>") +
      '<span class="sb-graph-spacer"></span>' +
      '<button class="sb-btn sb-btn-sm" id="g-fit" type="button" title="适应窗口">适应</button>' +
      '<button class="sb-btn sb-btn-sm" id="g-forces-btn" type="button" aria-expanded="false" aria-controls="g-forces">力学</button>' +
      "</div>" +
      '<div class="sb-chiprow sb-graph-chips" role="group" aria-label="' + (isLocal ? "局部图谱链接" : "显示选项") + '">' +
      chipDefs.map(function (d) { return graphChip(d.id, d.label, graphChipOn(d)); }).join("") +
      "</div>" +
      '<div class="sb-graph-forces" id="g-forces" hidden>' +
      graphSlider("g-f-center", "centerStrength", "中心力", 0, 1, 0.01) +
      graphSlider("g-f-repel", "repelStrength", "斥力", 0, 20, 0.5) +
      graphSlider("g-f-link", "linkStrength", "连线强度", 0, 1, 0.05) +
      graphSlider("g-f-dist", "linkDistance", "连线距离", 30, 500, 10) +
      '<div class="sb-graph-forces-foot"><button class="sb-btn sb-btn-sm sb-btn-ghost" id="g-forces-reset" type="button">恢复默认</button></div>' +
      "</div>" +
      '<div class="sb-graph"><canvas id="graph-canvas" aria-label="知识图谱"></canvas></div>' +
      '<div class="sb-graph-tip" id="graph-tip"></div>' +
      '<div class="sb-legend" id="graph-legend"></div>' +
      '<p class="sb-meta" id="graph-meta"></p>';

    function hoverText(n) {
      if (!n) return "";
      if (n.type === "unresolved") return n.title + " · 未解析链接";
      return n.title + " · " + (n.topic || "未分类") + " · " + n.deg + "条链接" +
        (n.weight === 30 ? " · 局部中心" : "");
    }
    function legendHtml(data) {
      var unresolvedN = data.nodes.filter(function (n) { return n.type === "unresolved"; }).length;
      var hasOrphan = data.nodes.some(function (n) { return n.type !== "unresolved" && n.orphan; });
      return graph.legend().map(function (l) {
        return '<span class="sb-legend-item"><i style="background:' + l.color + '"></i>' +
          esc(l.topic) + "</span>";
      }).join("") +
        (hasOrphan ? '<span class="sb-legend-item"><i class="sb-legend-hollow"></i>孤立</span>' : "") +
        (unresolvedN ? '<span class="sb-legend-item"><i class="sb-legend-unresolved"></i>未解析</span>' : "");
    }
    function refreshGraphView() {
      if (!graph) return;
      var data = graphDataNow(isLocal);
      graph.setData(data);
      chipDefs.forEach(function (d) {
        var el = document.getElementById(d.id);
        if (!el) return;
        var on = graphChipOn(d);
        el.classList.toggle("sb-chip-on", on);
        el.setAttribute("aria-pressed", on ? "true" : "false");
      });
      var legend = document.getElementById("graph-legend");
      if (legend) legend.innerHTML = legendHtml(data);
      var meta = document.getElementById("graph-meta");
      if (meta) meta.textContent = graphMetaText(data);
      var tip = document.getElementById("graph-tip");
      if (tip) tip.textContent = hoverText(graph.hover);
    }

    var canvas = document.getElementById("graph-canvas");
    var initial = graphDataNow(isLocal);
    graph = new window.SpaceGraph(canvas, initial, {
      local: isLocal,
      forces: state.graphForces,
      onOpen: function (id, node) {
        if (node && node.type === "unresolved") {
          toast("「" + node.title + "」还没有对应笔记，可在知识体检的断链里创建");
          return;
        }
        openNote(id);
      },
      onHover: function (n) {
        var tip = document.getElementById("graph-tip");
        if (tip) tip.textContent = hoverText(n);
      }
    });
    graph._pageLocal = isLocal;
    document.getElementById("graph-meta").textContent = graphMetaText(initial);
    document.getElementById("graph-legend").innerHTML = legendHtml(initial);

    var allBtn = document.getElementById("g-all");
    if (allBtn) allBtn.addEventListener("click", function () {
      state.graphCenter = null; renderGraph();
    });
    var depthSel = document.getElementById("g-depth");
    if (depthSel) depthSel.addEventListener("change", function (e) {
      state.graphDepth = Number(e.target.value); refreshGraphView();
    });
    var topicSel = document.getElementById("g-topic");
    if (topicSel) topicSel.addEventListener("change", function (e) {
      state.graphTopic = e.target.value; refreshGraphView();
    });
    chipDefs.forEach(function (d) {
      var el = document.getElementById(d.id);
      if (el) el.addEventListener("click", function () {
        state[d.key] = !state[d.key];
        refreshGraphView();
      });
    });

    document.getElementById("g-fit").addEventListener("click", function () {
      if (graph) graph.fit(true);
    });
    var forcesPanel = document.getElementById("g-forces");
    var forcesBtn = document.getElementById("g-forces-btn");
    forcesBtn.addEventListener("click", function () {
      var open = forcesPanel.hasAttribute("hidden");
      if (open) forcesPanel.removeAttribute("hidden"); else forcesPanel.setAttribute("hidden", "");
      forcesBtn.setAttribute("aria-expanded", open ? "true" : "false");
      forcesBtn.classList.toggle("sb-btn-primary", open);
    });
    var sliderKeys = { "g-f-center": "centerStrength", "g-f-repel": "repelStrength", "g-f-link": "linkStrength", "g-f-dist": "linkDistance" };
    Object.keys(sliderKeys).forEach(function (id) {
      var input = document.getElementById(id);
      if (!input) return;
      input.addEventListener("input", function () {
        var key = sliderKeys[id];
        var val = Number(input.value);
        state.graphForces[key] = val;
        var out = document.getElementById(id + "-v");
        if (out) out.textContent = String(val);
        if (graph) graph.setForces(state.graphForces);
        saveGraphPrefs();
      });
    });
    document.getElementById("g-forces-reset").addEventListener("click", function () {
      state.graphForces = Object.assign({}, GRAPH_FORCE_DEFAULT);
      Object.keys(sliderKeys).forEach(function (id) {
        var key = sliderKeys[id], input = document.getElementById(id), out = document.getElementById(id + "-v");
        if (input) input.value = state.graphForces[key];
        if (out) out.textContent = String(state.graphForces[key]);
      });
      if (graph) graph.setForces(state.graphForces);
      saveGraphPrefs();
      toast("已恢复默认力学参数");
    });
  }

  /* ------------------------------------------------------------------
   * Trash
   * ---------------------------------------------------------------- */
  function renderTrash() {
    var trash = store.notes.filter(function (n) { return n.status === "trash"; });
    view.innerHTML = backBar() +
      (trash.length ? trash.map(function (n) {
        return '<div class="sb-card"><div class="sb-row-title">' + esc(n.title) + "</div>" +
          '<p class="sb-meta">' + esc(String(n.body || "").slice(0, 100)) + "</p>" +
          '<div class="sb-row-actions">' +
          '<button class="sb-btn" data-restore="' + esc(n.id) + '">恢复</button>' +
          '<button class="sb-btn sb-btn-danger" data-purge="' + esc(n.id) + '">彻底删除</button>' +
          "</div></div>";
      }).join("") : emptyState("回收站是空的。"));

    on(view, "[data-restore]", "click", function (b) {
      actions.restorenote({ id: b.getAttribute("data-restore") });
      toast("已恢复"); renderTrash();
    });
    on(view, "[data-purge]", "click", function (b) {
      var id = b.getAttribute("data-purge");
      var n = find(id);
      if (!n) return;
      if (!window.confirm("彻底删除「" + n.title + "」？已自动留快照，可在「数据与备份」恢复。")) return;
      actions.purgenote({ id: id });
      toast("已删除"); renderTrash();
    });
    bindBack();
  }

  /* ------------------------------------------------------------------
   * Health
   * ---------------------------------------------------------------- */
  function fixButton(i) {
    if (i.fix === "check") {
      return '<button class="sb-btn sb-btn-sm" data-fix="check" data-id="' + esc(i.noteId) + '">标记已核对</button>';
    }
    if (i.fix === "create") {
      var target = i.detail.replace(/^断链：\[\[/, "").replace(/\]\] 指向不存在的笔记$/, "");
      return '<button class="sb-btn sb-btn-sm" data-fix="create" data-id="' + esc(i.noteId) +
        '" data-target="' + esc(target) + '">创建这篇</button>';
    }
    return '<button class="sb-btn sb-btn-sm" data-fix="open" data-id="' + esc(i.noteId) + '">打开处理</button>';
  }

  function renderHealth() {
    var h = actions.healthcheck();
    var kinds = Object.keys(h.counts);
    var order = ["broken", "orphan", "stale", "untagged", "dup", "empty"];
    kinds.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });

    view.innerHTML =
      '<div class="sb-chiprow">' + kinds.map(function (k) {
        return '<span class="sb-chip">' + esc(issueLabel(k)) + " " + h.counts[k] + "</span>";
      }).join("") + "</div>" +
      (h.total
        ? kinds.map(function (k) {
            return '<div class="sb-group">' + esc(issueLabel(k)) + "（" + h.counts[k] + "）</div>" +
              h.issues.filter(function (i) { return i.kind === k; }).map(function (i) {
                return '<div class="sb-issue"><span class="sb-issue-text"><b data-open="' +
                  esc(i.noteId) + '">' + esc(i.title) + "</b><span>" + esc(i.detail) +
                  '</span></span><span class="sb-issue-actions">' + fixButton(i) + "</span></div>";
              }).join("");
          }).join("")
        : emptyState("没有发现问题。"));

    on(view, "[data-fix]", "click", function (b) {
      var kind = b.getAttribute("data-fix");
      var id = b.getAttribute("data-id");
      if (kind === "check") {
        actions.markchecked({ id: id }); toast("已标记核对"); renderHealth();
      } else if (kind === "create") {
        var n = actions.addnote({
          title: b.getAttribute("data-target"), body: "", topic: "未分类", sourceType: "manual"
        });
        toast("已创建"); renderHealth(); openNote(n.id, true);
      } else {
        openNote(id, true);
      }
    });
    bindRows();
  }

  /* ------------------------------------------------------------------
   * Ask
   * ---------------------------------------------------------------- */
  function renderAsk() {
    var topics = actions.listtopics();
    view.innerHTML = backBar() +
      '<label class="sb-search">' + ICONS.search +
      '<input id="ask-q" type="search" placeholder="输入问题" value="' +
      esc(state.askLast || "") + '"></label>' +
      '<div class="sb-row-actions">' +
      '<select class="sb-select" id="ask-scope"><option value="">全部领域</option>' +
      topics.map(function (t) {
        return '<option value="' + esc(t.name) + '">' + esc(t.name) + "</option>";
      }).join("") + "</select>" +
      '<button class="sb-btn sb-btn-primary" id="btn-ask">查证</button></div>' +
      '<div id="ask-result"></div>' +
      '<div id="ask-history"></div>';

    function drawHistory() {
      var host = document.getElementById("ask-history");
      if (!host) return;
      host.innerHTML = state.askHistory.length
        ? '<div class="sb-group">最近问过</div>' + state.askHistory.slice(0, 8).map(function (h) {
            return '<button class="sb-row sb-row-compact" data-again="' + esc(h.q) + '">' +
              '<span class="sb-row-title">' + esc(h.q) + "</span>" +
              '<span class="sb-row-sub">' + esc(h.status) + " · " + esc(h.at) + "</span></button>";
          }).join("")
        : "";
      on(host, "[data-again]", "click", function (b) {
        document.getElementById("ask-q").value = b.getAttribute("data-again");
        run();
      });
    }

    function run() {
      var question = document.getElementById("ask-q").value.trim();
      if (!question) { toast("先写下问题"); return; }
      var scope = document.getElementById("ask-scope").value;
      var pool = scope
        ? store.notes.filter(function (n) { return n.topic === scope; })
        : store.notes;
      var res = core.askQuestion(pool, question);
      state.askLast = question;
      state.askHistory.unshift({
        q: question,
        status: res.status === "evidence" ? "有原文依据"
          : res.status === "related" ? "只有相关资料" : "没有依据",
        at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
      });
      state.askHistory = state.askHistory.slice(0, 20);

      var badge = res.status === "evidence" ? "有原文依据"
        : res.status === "related" ? "只有相关资料" : "没有依据";
      var badgeCls = res.status === "evidence" ? " sb-chip-ok"
        : res.status === "related" ? " sb-chip-warn" : "";
      var html = '<div class="sb-card"><div class="sb-row-actions">' +
        '<span class="sb-chip' + badgeCls + '">' +
        badge + "</span></div>" +
        '<div class="sb-body">' + esc(res.answer) + "</div>";

      if (res.citations.length) {
        html += '<div class="sb-group">出处</div>' + res.citations.map(function (c) {
          return '<div class="sb-cite"><div class="sb-cite-head">[' + c.index + "] " +
            '<b data-open="' + esc(c.noteId) + '">' + esc(c.title) + "</b>" +
            '<span>' + esc(c.source) + "</span></div>" +
            '<div class="sb-cite-body">' + esc(c.excerpt) + "</div></div>";
        }).join("") +
          '<div class="sb-row-actions"><button class="sb-btn" id="btn-copy">复制并带出处</button></div>';
      }
      if (res.connections && res.connections.length) {
        html += '<div class="sb-group">沿双链继续看（不作为依据）</div><div class="sb-chiprow">' +
          res.connections.map(function (c) {
            return '<button class="sb-chip" data-open="' + esc(c.noteId) + '">' +
              esc(c.title) + "</button>";
          }).join("") + "</div>";
      }
      if (res.related && res.related.length) {
        html += '<div class="sb-group">相关但没有可引用的原文</div>' +
          res.related.map(function (r) {
            return '<div class="sb-related-item">' + esc(r.title) + "（" + esc(r.source) + "）</div>";
          }).join("");
      }
      document.getElementById("ask-result").innerHTML = html + "</div>";

      var copyBtn = document.getElementById("btn-copy");
      if (copyBtn) {
        copyBtn.addEventListener("click", function () {
          var text = res.citations.map(function (c) {
            return c.excerpt + "\n——《" + c.title + "》（" + c.source + "）";
          }).join("\n\n");
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast("已复制"); });
        });
      }
      bindRows(document.getElementById("ask-result"));
      drawHistory();
    }

    document.getElementById("btn-ask").addEventListener("click", run);
    document.getElementById("ask-q").addEventListener("keydown", function (e) {
      if (e.key === "Enter") run();
    });
    drawHistory();
    bindRows();
    bindBack();
  }

  /* ------------------------------------------------------------------
   * Data & backup
   * ---------------------------------------------------------------- */
  function syncThemeBtn() {
    var b = document.getElementById("btn-theme");
    if (!b) return;
    var label = document.documentElement.classList.contains("dark") ? "切换到浅色" : "切换到深色";
    b.setAttribute("aria-label", label);
    b.title = label;
  }
  function toggleTheme() {
    var dark = document.documentElement.classList.toggle("dark");
    prefs.theme = dark ? "dark" : "light";
    savePrefs();
    syncThemeBtn();
    if (graph) graph.refreshPalette();
  }

  function renderData() {
    var rep = actions.libraryreport();
    var backups = readBackups();
    var bytes = 0;
    try { bytes = (localStorage.getItem(KEY) || "").length; } catch (e) {}

    view.innerHTML = backBar() +
      '<div class="sb-card"><div class="sb-group">库报告</div>' +
      '<p class="sb-meta">笔记 ' + rep.notes + "（个人 " + rep.personal + " / 示例 " + rep.demo +
      " / 待整理 " + (rep.inbox || 0) + " / 回收站 " + rep.trash + "）· 双链 " + rep.wikilinks +
      " · 类型关联 " + rep.typedLinks +
      " · 复用记录 " + rep.useEvents + "</p>" +
      '<p class="sb-meta">本地占用约 ' + Math.round(bytes / 1024) + " KB</p></div>" +

      '<div class="sb-card"><div class="sb-group">导入</div>' +
      '<div class="sb-row-actions">' +
      '<label class="sb-btn sb-filebtn">' + ICONS.upload + '选择本地文件' +
      '<input type="file" id="file-import" accept=".json,.md,.markdown" hidden></label>' +
      '<button class="sb-btn sb-btn-primary" id="btn-import-data">导入 data/notes.json</button>' +
      '<button class="sb-btn" id="btn-demo">导入示例</button>' +
      (rep.demo ? '<button class="sb-btn" id="btn-clear-demo">清空示例</button>' : "") +
      "</div></div>" +

      '<div class="sb-card"><div class="sb-group">导出与备份</div>' +
      '<div class="sb-row-actions">' +
      '<button class="sb-btn sb-btn-primary" id="btn-export-json">' + ICONS.download + "导出 JSON 备份</button>" +
      '<button class="sb-btn" id="btn-export-md">导出 Markdown</button>' +
      '<button class="sb-btn" id="btn-snapshot">立即快照</button></div>' +
      (backups.length ? '<div class="sb-bklist">' + backups.map(function (b, i) {
        return '<div class="sb-bkrow"><div class="sb-bk-meta"><b>' +
          esc(b.at.slice(0, 19).replace("T", " ")) + "</b><span>" + esc(b.reason) + " · " +
          b.notes + ' 条</span></div><button class="sb-btn sb-btn-sm" data-restore-backup="' +
          i + '">恢复</button></div>';
      }).join("") + "</div>" : '<p class="sb-meta">还没有快照。</p>') +
      "</div>" +

      '<div class="sb-card"><div class="sb-group">偏好</div>' +
      '<div class="sb-row-actions">' +
      '<button class="sb-btn" id="btn-theme2">切换深浅色</button></div></div>';

    bindBack();
    document.getElementById("btn-import-data").addEventListener("click", function () {
      fetch("../data/notes.json").then(function (r) {
        if (!r.ok) throw new Error("找不到 data/notes.json");
        return r.text();
      }).then(function (text) {
        var res = actions.importjson({ json: text });
        toast("已导入 " + res.added + " 条，跳过 " + res.skipped + " 条");
        render();
      }).catch(function (e) { toast("导入失败：" + e.message); });
    });
    document.getElementById("file-import").addEventListener("change", function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || "");
        var res = /\.md|markdown$/i.test(f.name)
          ? actions.importmarkdown({ markdown: text })
          : actions.importjson({ json: text });
        toast("已导入 " + res.added + " 条，跳过 " + res.skipped + " 条");
        render();
      };
      reader.readAsText(f);
    });
    document.getElementById("btn-demo").addEventListener("click", function () {
      actions.importdemo().then(function (r) { toast("已导入示例 " + r.added + " 条"); render(); });
    });
    var cd = document.getElementById("btn-clear-demo");
    if (cd) cd.addEventListener("click", function () {
      var r = actions.cleardemo();
      toast("已清空示例 " + r.removed + " 条"); render();
    });
    document.getElementById("btn-export-json").addEventListener("click", function () {
      download("second-brain-backup.json", actions.exportjson(), "application/json");
    });
    document.getElementById("btn-export-md").addEventListener("click", function () {
      download("second-brain.md", actions.exportmarkdown(), "text/markdown");
    });
    document.getElementById("btn-snapshot").addEventListener("click", function () {
      snapshot("手动快照"); toast("已快照"); render();
    });
    on(view, "[data-restore-backup]", "click", function (b) {
      var i = Number(b.getAttribute("data-restore-backup"));
      var bk = readBackups()[i];
      if (!bk) return;
      if (!window.confirm("用这份快照覆盖当前库？当前内容会先另存一份快照。")) return;
      snapshot("恢复前自动保存");
      try {
        var parsed = JSON.parse(bk.json);
        store.notes = parsed.notes || [];
        store.reviewAttempts = parsed.reviewAttempts || [];
        store.useEvents = parsed.useEvents || [];
        save(true);
        toast("已恢复");
        render();
      } catch (e) { toast("快照损坏，恢复失败"); }
    });
    document.getElementById("btn-theme2").addEventListener("click", toggleTheme);
  }

  /* ------------------------------------------------------------------
   * 双链（Obsidian 式）：面板、悬停预览、[[ 补全、重命名重构
   * ---------------------------------------------------------------- */
  var sheetCleanup = null;
  function clearSheet() {
    if (!sheetCleanup) return;
    try { sheetCleanup(); } catch (e) { /* 清理失败不影响下一次打开 */ }
    sheetCleanup = null;
  }

  function titleHtml(title, ranges) {
    var out = "", last = 0;
    (ranges || []).forEach(function (r) {
      out += esc(title.slice(last, r[0])) + "<b>" + esc(title.slice(r[0], r[1])) + "</b>";
      last = r[1];
    });
    return out + esc(title.slice(last));
  }

  // Context with the mention highlighted, like Obsidian's backlink cards.
  // With before/after the context is cut around the mention and gets an
  // ellipsis, so a long paragraph still reads as one line.
  function ctxHtml(ctx, needle, before, after) {
    var s = String(ctx || ""), nd = String(needle || "");
    if (!s) return "";
    var i = nd ? s.indexOf(nd) : -1, head = "", tail = "";
    if (i >= 0 && (before !== undefined || after !== undefined)) {
      var from = Math.max(0, i - (before === undefined ? 60 : before));
      var to = Math.min(s.length, i + nd.length + (after === undefined ? 120 : after));
      if (from > 0) head = "…";
      if (to < s.length) tail = "…";
      s = s.slice(from, to);
      i -= from;
    }
    var html = i >= 0
      ? esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + nd.length)) + "</mark>" +
        esc(s.slice(i + nd.length))
      : esc(s);
    return head + html + tail;
  }

  function secHtml(key, title, count, open, body) {
    return '<section class="sb-sec" data-sec="' + key + '">' +
      '<button class="sb-sec-head" type="button" data-sec-toggle="' + key + '" aria-expanded="' +
      (open ? "true" : "false") + '">' +
      '<span class="sb-sec-arrow">' + (open ? "▾" : "▸") + "</span>" +
      '<span class="sb-sec-title">' + esc(title) + "</span>" +
      (count === null || count === undefined ? "" :
        '<span class="sb-sec-count">' + count + "</span>") +
      "</button>" +
      '<div class="sb-sec-body"' + (open ? "" : " hidden") + ">" + body + "</div></section>";
  }

  // Backlink groups: one card per mention, sorted and filtered by state.
  function blHtml(d, st) {
    var groups = d.backlinks.slice();
    if (st.filter) {
      var f = st.filter.toLowerCase();
      groups = groups.filter(function (b) {
        return b.title.toLowerCase().indexOf(f) >= 0 ||
          b.mentions.some(function (m) {
            return String(m.para || m.context).toLowerCase().indexOf(f) >= 0;
          });
      });
    }
    groups.sort(function (a, b) {
      if (st.sort === "count") return b.count - a.count || a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title);
    });
    if (!groups.length) {
      return '<p class="sb-meta">' +
        (st.filter ? "没有匹配的反向链接。" : "还没有别的笔记链接到这里。") + "</p>";
    }
    return groups.map(function (b) {
      var collapsed = !!st.collapsed[b.noteId];
      var cards = b.mentions.map(function (m) {
        return '<div class="sb-bl-card' + (st.long ? " sb-bl-long" : "") + '">' +
          '<div class="sb-bl-ctx sb-bl-short">' + ctxHtml(m.context, m.raw, 50, 110) + "</div>" +
          '<div class="sb-bl-ctx sb-bl-full">' + ctxHtml(m.para || m.context, m.raw) + "</div>" +
          '<button class="sb-bl-more" type="button" data-bl-expand>' +
          (st.long ? "收起上下文" : "显示更多上下文") + "</button></div>";
      }).join("");
      b.typed.forEach(function (t) {
        cards += '<div class="sb-bl-card sb-bl-typed"><span class="sb-chip">' + esc(t.type) +
          '</span><span class="sb-bl-ctx">类型关联</span></div>';
      });
      return '<div class="sb-bl-group" data-bl-group="' + esc(b.noteId) + '">' +
        '<button class="sb-bl-head" type="button" data-bl-toggle="' + esc(b.noteId) +
        '" aria-expanded="' + (collapsed ? "false" : "true") + '">' +
        '<span class="sb-sec-arrow">' + (collapsed ? "▸" : "▾") + "</span>" +
        '<span class="sb-bl-name">' + esc(b.title) + "</span>" +
        '<span class="sb-bl-n">' + b.count + "</span></button>" +
        '<div class="sb-bl-body"' + (collapsed ? " hidden" : "") + ">" + cards + "</div></div>";
    }).join("");
  }

  function linkPanelHtml(d, n, opts) {
    opts = opts || {};
    var html = "";

    // ---- 出链：当前笔记中的链接
    var outRows = "";
    d.links.forEach(function (l) {
      outRows += '<div class="sb-ol-row"><div class="sb-ol-main">' +
        '<button class="sb-wikilink sb-ol-title" type="button" data-link-title="' + esc(l.target) + '"' +
        (l.heading ? ' data-link-heading="' + esc(l.heading) + '"' : "") +
        (l.block ? ' data-link-block="' + esc(l.block) + '"' : "") + ">" +
        esc(l.alias || l.target) +
        (l.heading ? '<span class="sb-wl-frag">#' + esc(l.heading) + "</span>" : "") +
        (l.block ? '<span class="sb-wl-frag">#^' + esc(l.block) + "</span>" : "") +
        "</button>" +
        (l.count > 1 ? '<span class="sb-chip">×' + l.count + "</span>" : "") +
        (l.type && l.type !== "wiki" ? '<span class="sb-chip">' + esc(l.type) + "</span>" : "") +
        (l.embed ? '<span class="sb-chip">嵌入</span>' : "") +
        (l.exists ? "" : '<span class="sb-chip sb-chip-broken">断链</span>' +
          '<button class="sb-btn sb-btn-sm" type="button" data-create-link="' +
          esc(l.target) + '">创建</button>') +
        "</div>" +
        '<div class="sb-ol-path">' + esc(l.exists ? (l.topic || "未分类") : "目标不存在") + "</div>" +
        (l.context ? '<div class="sb-ol-ctx">' + ctxHtml(l.context, l.raw, 40, 90) + "</div>" : "") +
        "</div>";
    });
    d.typedLinks.forEach(function (l) {
      outRows += '<div class="sb-ol-row"><div class="sb-ol-main">' +
        '<button class="sb-wikilink sb-ol-title" type="button" data-link-title="' + esc(l.target) + '">' +
        esc(l.target) + "</button>" +
        '<span class="sb-chip">' + esc(l.type) + "</span>" +
        '<button class="sb-wikilink sb-link-x" type="button" data-remove-link="' + esc(l.target) +
        '" aria-label="移除关联">×</button></div></div>';
    });
    html += secHtml("out", "当前笔记中的链接", d.links.length + d.typedLinks.length, true,
      outRows || '<p class="sb-meta">这篇笔记还没有出链。</p>');

    // ---- 反链：链接当前文件
    var total = 0;
    d.backlinks.forEach(function (b) { total += b.count; });
    var toolbar = '<div class="sb-bl-toolbar">' +
      '<input class="sb-input sb-bl-filter" data-bl-filter placeholder="筛选反向链接" ' +
      'aria-label="筛选反向链接">' +
      '<div class="sb-seg" role="group" aria-label="反链排序">' +
      '<button class="sb-seg-btn sb-seg-on" type="button" data-bl-sort="title" aria-pressed="true">按笔记名</button>' +
      '<button class="sb-seg-btn" type="button" data-bl-sort="count" aria-pressed="false">按提及数</button>' +
      "</div>" +
      '<div class="sb-bl-actions">' +
      '<button class="sb-btn sb-btn-sm sb-btn-ghost" type="button" data-bl-long>显示更多上下文</button>' +
      '<button class="sb-btn sb-btn-sm sb-btn-ghost" type="button" data-bl-collapse>全部折叠</button>' +
      "</div></div><div data-bl-host></div>";
    html += secHtml("back", "链接当前文件", total, true, toolbar);

    // ---- 未链接提及
    var unRows = d.unlinked.map(function (u) {
      return '<div class="sb-bl-card">' +
        '<button class="sb-wikilink" type="button" data-open-id="' + esc(u.noteId) + '">' +
        esc(u.title) + "</button>" +
        '<div class="sb-bl-ctx">' + ctxHtml(u.context, n.title) + "</div>" +
        '<button class="sb-btn sb-btn-sm" type="button" data-link-mention="' + esc(u.noteId) +
        '" data-mention-index="' + u.index + '">链接</button></div>';
    }).join("");
    html += secHtml("unlinked", "提到当前文件名", d.unlinked.length, false,
      unRows || '<p class="sb-meta">没有未链接的提及。</p>');

    // ---- 潜在链接
    var potRows = d.potential.map(function (p) {
      return '<div class="sb-bl-card">' +
        '<button class="sb-wikilink" type="button" data-link-title="' + esc(p.title) + '">' +
        esc(p.title) + "</button>" +
        (p.count > 1 ? '<span class="sb-chip">×' + p.count + "</span>" : "") +
        '<div class="sb-bl-ctx">' + ctxHtml(p.context, p.title) + "</div>" +
        '<button class="sb-btn sb-btn-sm" type="button" data-link-potential="' +
        esc(p.title) + '">链接</button></div>';
    }).join("");
    html += secHtml("potential", "当前笔记中潜在的链接", d.potential.length, false,
      potRows || '<p class="sb-meta">没有潜在链接。</p>');

    // ---- 关联建议（确认后才写入）
    if (d.suggestions.length) {
      var sg = d.suggestions.map(function (s) {
        return '<div class="sb-card sb-sg"><div class="sb-sg-title">' + esc(s.title) + "</div>" +
          '<p class="sb-sg-why">' + esc(s.reasons.join("；")) + "</p>" +
          '<div class="sb-sg-actions">' +
          '<select class="sb-select sb-select-sm" data-sg-type="' + esc(s.title) + '" aria-label="关联类型">' +
          core.LINK_TYPES.map(function (t) {
            return '<option value="' + t + '">' + t + "</option>";
          }).join("") + "</select>" +
          '<button class="sb-btn sb-btn-sm sb-btn-primary" type="button" data-sg-confirm="' +
          esc(s.title) + '">确认关联</button>' +
          '<button class="sb-btn sb-btn-sm" type="button" data-sg-dismiss="' + esc(s.title) + '">忽略</button>' +
          '<button class="sb-btn sb-btn-sm sb-btn-ghost" type="button" data-sg-later="' + esc(s.title) + '">稍后</button>' +
          "</div></div>";
      }).join("");
      html += secHtml("suggest", "关联建议（确认后才写入）", d.suggestions.length, true, sg);
    }

    if (opts.outline !== false && d.outline.length > 1) {
      html += secHtml("outline", "大纲", d.outline.length, true,
        '<div class="sb-outline">' + d.outline.map(function (o) {
          return '<div class="sb-outline-l' + o.level + '">' + esc(o.text) + "</div>";
        }).join("") + "</div>");
    }
    return html;
  }

  /* ------------------------------------------------------------------
   * Link panel wiring — shared by the note sheet and the 双链 page.
   * ctx = { d, n, refresh, visit(note, created, heading), visitById(id), tag(tag) }
   * Returns a cleanup that removes every listener it added.
   * ---------------------------------------------------------------- */
  function resolveLinkTarget(title, topic) {
    var t = store.notes.find(function (x) { return x.title === title && x.status === "active"; });
    if (t) return { note: t, created: false };
    var created = actions.addnote({ title: title, body: "", topic: topic || "未分类", sourceType: "manual" });
    return { note: created, created: true };
  }

  function bindLinkPanel(root, ctx) {
    var d = ctx.d, n = ctx.n;
    var offs = [];
    function h(sel, fn) {
      function handler(e) {
        var t = e.target.closest ? e.target.closest(sel) : null;
        if (t && root.contains(t)) fn(t, e);
      }
      root.addEventListener("click", handler);
      offs.push(function () { root.removeEventListener("click", handler); });
    }

    // ---- 分区折叠
    h("[data-sec-toggle]", function (b) {
      var sec = b.closest(".sb-sec");
      var bodyEl = sec ? sec.querySelector(".sb-sec-body") : null;
      if (!bodyEl) return;
      var willOpen = bodyEl.hasAttribute("hidden");
      if (willOpen) bodyEl.removeAttribute("hidden");
      else bodyEl.setAttribute("hidden", "");
      b.setAttribute("aria-expanded", willOpen ? "true" : "false");
      var arrow = b.querySelector(".sb-sec-arrow");
      if (arrow) arrow.textContent = willOpen ? "▾" : "▸";
    });

    // ---- 反链：分组、排序、筛选、展开上下文
    var blState = { sort: "title", filter: "", long: false, collapsed: {} };
    var blHost = root.querySelector("[data-bl-host]");
    function drawBl() { if (blHost) blHost.innerHTML = blHtml(d, blState); }
    drawBl();
    var filterEl = root.querySelector("[data-bl-filter]");
    if (filterEl) {
      var onFilter = function () { blState.filter = filterEl.value.trim(); drawBl(); };
      filterEl.addEventListener("input", onFilter);
      offs.push(function () { filterEl.removeEventListener("input", onFilter); });
    }
    h("[data-bl-toggle]", function (b) {
      var id = b.getAttribute("data-bl-toggle");
      blState.collapsed[id] = !blState.collapsed[id];
      drawBl();
    });
    h("[data-bl-expand]", function (b) {
      var card = b.closest(".sb-bl-card");
      if (!card) return;
      var long = card.classList.toggle("sb-bl-long");
      b.textContent = long ? "收起上下文" : "显示更多上下文";
    });
    h("[data-bl-sort]", function (b) {
      blState.sort = b.getAttribute("data-bl-sort");
      root.querySelectorAll("[data-bl-sort]").forEach(function (x) {
        var on = x === b;
        x.classList.toggle("sb-seg-on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      drawBl();
    });
    h("[data-bl-long]", function (b) {
      blState.long = !blState.long;
      b.textContent = blState.long ? "收起上下文" : "显示更多上下文";
      drawBl();
    });
    h("[data-bl-collapse]", function (b) {
      var allCollapsed = d.backlinks.every(function (g) { return blState.collapsed[g.noteId]; });
      d.backlinks.forEach(function (g) { blState.collapsed[g.noteId] = !allCollapsed; });
      b.textContent = allCollapsed ? "全部折叠" : "全部展开";
      drawBl();
    });

    // ---- 打开链接目标；断链直接建笔记（Obsidian 的做法）
    h("[data-link-title]", function (b) {
      var r = resolveLinkTarget(b.getAttribute("data-link-title"), n.topic);
      ctx.visit(r.note, r.created, b.getAttribute("data-link-heading"));
    });
    h("[data-create-link]", function (b) {
      var r = resolveLinkTarget(b.getAttribute("data-create-link"), n.topic);
      ctx.visit(r.note, r.created, "");
    });
    h("[data-open-id]", function (b) { ctx.visitById(b.getAttribute("data-open-id")); });
    h("[data-remove-link]", function (b) {
      actions.removelink({ id: n.id, target: b.getAttribute("data-remove-link") });
      ctx.refresh();
    });
    h("[data-link-mention]", function (b) {
      var idx = b.getAttribute("data-mention-index");
      try {
        actions.linkmention({
          id: b.getAttribute("data-link-mention"), target: n.title,
          index: idx === null || idx === "" ? undefined : Number(idx)
        });
        toast("已转成双链");
      } catch (e) { toast(e.message); }
      ctx.refresh();
    });
    h("[data-link-potential]", function (b) {
      try {
        actions.linkmention({ id: n.id, target: b.getAttribute("data-link-potential") });
        toast("已把提及转成双链");
      } catch (e) { toast(e.message); }
      ctx.refresh();
    });
    h("[data-sg-confirm]", function (b) {
      var title = b.getAttribute("data-sg-confirm");
      var sel = Array.prototype.find.call(root.querySelectorAll("[data-sg-type]"), function (x) {
        return x.getAttribute("data-sg-type") === title;
      });
      actions.addlink({ id: n.id, target: title, type: sel ? sel.value : "相关" });
      ctx.refresh();
    });
    h("[data-sg-dismiss]", function (b) {
      actions.dismisslink({ id: n.id, target: b.getAttribute("data-sg-dismiss") });
      ctx.refresh();
    });
    h("[data-sg-later]", function (b) {
      var card = b.closest(".sb-card");
      if (card) card.remove();
    });

    // ---- 悬停预览：在链接上停一下就弹出目标笔记的渲染预览
    function onOver(e) {
      var b = e.target.closest ? e.target.closest("[data-link-title]") : null;
      if (!b) return;
      clearTimeout(hoverTimer);
      var title = b.getAttribute("data-link-title");
      hoverTimer = setTimeout(function () { showHover(title, b); }, 320);
    }
    function onOut(e) {
      if (!e.target.closest || !e.target.closest("[data-link-title]")) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(hideHover, 220);
    }
    root.addEventListener("mouseover", onOver);
    root.addEventListener("mouseout", onOut);
    offs.push(function () {
      root.removeEventListener("mouseover", onOver);
      root.removeEventListener("mouseout", onOut);
    });

    return function () {
      offs.forEach(function (off) { off(); });
      offs = [];
    };
  }

  /* ---------- 悬停预览 ---------- */
  var hoverEl = null, hoverTimer = null;
  function hideHover() {
    clearTimeout(hoverTimer);
    if (hoverEl) { hoverEl.remove(); hoverEl = null; }
  }
  function showHover(title, anchor) {
    var p = actions.linkpreview({ title: title });
    if (!p) return;
    hideHover();
    hoverEl = document.createElement("div");
    hoverEl.className = "sb-hover";
    hoverEl.setAttribute("role", "tooltip");
    hoverEl.innerHTML = '<div class="sb-hover-head"><span class="sb-hover-title">' + esc(p.title) +
      '</span><span class="sb-hover-meta">' + esc(p.topic || "未分类") + " · " + p.words + " 字</span></div>" +
      '<div class="sb-md sb-hover-body">' + p.rendered + "</div>" +
      '<div class="sb-hover-foot"><button class="sb-btn sb-btn-sm" type="button" data-hover-open="' +
      esc(p.id) + '">打开</button></div>';
    document.body.appendChild(hoverEl);
    var r = anchor.getBoundingClientRect();
    var w = Math.min(380, window.innerWidth - 24);
    hoverEl.style.width = w + "px";
    var left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    var top = r.bottom + 8;
    if (top + hoverEl.offsetHeight > window.innerHeight - 12) {
      top = Math.max(12, r.top - hoverEl.offsetHeight - 8);
    }
    hoverEl.style.left = left + "px";
    hoverEl.style.top = top + "px";
    hoverEl.addEventListener("mouseenter", function () { clearTimeout(hoverTimer); });
    hoverEl.addEventListener("mouseleave", function () {
      hoverTimer = setTimeout(hideHover, 200);
    });
    var openBtn = hoverEl.querySelector("[data-hover-open]");
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        var id = openBtn.getAttribute("data-hover-open");
        hideHover();
        openNote(id);
      });
    }
  }

  /* ---------- [[ 补全下拉 ---------- */
  function setupAutocomplete(textarea, noteId, onChange) {
    var wrap = textarea.parentNode;
    var box = document.createElement("div");
    box.className = "sb-ac";
    box.hidden = true;
    wrap.appendChild(box);
    var st = { items: [], index: 0, start: -1, query: "" };

    function caretXY() {
      var cs = window.getComputedStyle(textarea);
      var mirror = document.createElement("div");
      ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing",
       "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
       "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
       "boxSizing", "tabSize", "wordBreak"].forEach(function (k) { mirror.style[k] = cs[k]; });
      mirror.style.position = "absolute";
      mirror.style.visibility = "hidden";
      mirror.style.whiteSpace = "pre-wrap";
      mirror.style.overflowWrap = "break-word";
      mirror.style.width = textarea.clientWidth + "px";
      mirror.style.top = "0";
      mirror.style.left = "0";
      mirror.textContent = textarea.value.slice(0, textarea.selectionStart);
      var marker = document.createElement("span");
      marker.textContent = "\u200b";
      mirror.appendChild(marker);
      wrap.appendChild(mirror);
      var top = marker.offsetTop + textarea.offsetTop - textarea.scrollTop +
        (parseFloat(cs.lineHeight) || 20);
      var left = marker.offsetLeft + textarea.offsetLeft;
      mirror.remove();
      return { top: top, left: left };
    }

    function close() { box.hidden = true; st.items = []; }

    function draw() {
      box.innerHTML = st.items.map(function (it, i) {
        return '<button class="sb-ac-item' + (i === st.index ? " sb-ac-on" : "") +
          '" type="button" data-ac-i="' + i + '">' +
          '<span class="sb-ac-title">' + it.html + "</span>" +
          '<span class="sb-ac-path">' + esc(it.path || "") + "</span></button>";
      }).join("");
      var pos = caretXY();
      box.hidden = false;
      // The list lives inside the editor wrap: keep it inside the visible
      // textarea box even when the caret sits on a long, scrolled document.
      var bh = box.offsetHeight, bw = box.offsetWidth;
      var minTop = textarea.offsetTop + 4;
      var maxTop = textarea.offsetTop + textarea.clientHeight - bh - 4;
      var top = pos.top;
      if (top > maxTop) top = Math.max(minTop, maxTop);
      var maxLeft = Math.max(0, wrap.clientWidth - bw - 4);
      var left = Math.max(0, Math.min(pos.left, maxLeft));
      box.style.top = Math.round(top) + "px";
      box.style.left = Math.round(left) + "px";
    }

    function accept(i) {
      var it = st.items[i];
      if (!it) return;
      var v = textarea.value, caret = textarea.selectionStart;
      var from = Math.max(0, st.start - 2);   // 去掉已经输入的 [[
      var insert = "[[" + it.insert + "]]";
      var after = v.slice(caret);
      if (after.slice(0, 2) === "]]") after = after.slice(2);   // 不重复补右括号
      textarea.value = v.slice(0, from) + insert + after;
      var pos = from + insert.length;
      textarea.setSelectionRange(pos, pos);
      close();
      textarea.focus();
      if (onChange) onChange();
    }

    function onInput() {
      var caret = textarea.selectionStart;
      var upto = textarea.value.slice(0, caret);
      var m = upto.match(/\[\[([^\[\]\n]*)$/);
      if (!m) { close(); return; }
      var inner = m[1];
      if (inner.indexOf("|") >= 0) { close(); return; }   // 正在写显示文本
      if (!inner && upto.slice(-2) === "[[") {            // 自动补上 ]]
        if (textarea.value.slice(caret, caret + 2) !== "]]") {
          textarea.value = textarea.value.slice(0, caret) + "]]" + textarea.value.slice(caret);
          textarea.setSelectionRange(caret, caret);
        }
      }
      var hash = inner.indexOf("#");
      if (hash >= 0) {
        var head = inner.slice(0, hash), frag = inner.slice(hash + 1);
        if (frag.charAt(0) === "^") { close(); return; }   // 块 ID 手写，不猜
        var target = store.notes.find(function (x) {
          return x.title === head && x.status === "active";
        });
        st.items = target ? core.suggestHeadings(target, frag).slice(0, 8).map(function (h) {
          return {
            html: titleHtml(h.text, h.ranges),
            path: "H" + h.level,
            insert: target.title + "#" + h.text
          };
        }) : [];
      } else {
        st.items = core.suggestLinkTargets(inner, store.notes, {
          excludeId: noteId, limit: 8
        }).map(function (c) {
          return { html: titleHtml(c.title, c.ranges), path: c.topic, insert: c.title };
        });
      }
      st.query = inner;
      st.start = caret - inner.length;
      st.index = 0;
      if (!st.items.length) { close(); return; }
      draw();
    }

    function onKey(e) {
      if (box.hidden || !st.items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        st.index = (st.index + 1) % st.items.length; draw();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        st.index = (st.index - 1 + st.items.length) % st.items.length; draw();
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault(); accept(st.index);
      } else if (e.key === "Escape") {
        e.preventDefault(); close();
      }
    }

    function onMouseDown(e) {
      var b = e.target.closest ? e.target.closest("[data-ac-i]") : null;
      if (!b) return;
      e.preventDefault();
      accept(Number(b.getAttribute("data-ac-i")));
    }

    textarea.addEventListener("input", onInput);
    textarea.addEventListener("keydown", onKey);
    textarea.addEventListener("blur", function () { setTimeout(close, 120); });
    box.addEventListener("mousedown", onMouseDown);
    return function () {
      textarea.removeEventListener("input", onInput);
      textarea.removeEventListener("keydown", onKey);
      box.remove();
    };
  }

  /* ---------- 重命名 → 更新链接 ---------- */
  function askUpdateLinks(refs, onChoice) {
    var host = document.createElement("div");
    host.className = "sb-modal-backdrop";
    host.innerHTML = '<div class="sb-modal" role="dialog" aria-modal="true" aria-label="更新链接">' +
      '<h3 class="sb-modal-title">更新链接</h3>' +
      '<p>你是否需要更新与此文件相关联的内部链接？</p>' +
      '<p class="sb-modal-note">这将影响 <b>' + refs.files + "</b> 个文件中的 <b>" + refs.links + "</b> 条链接。</p>" +
      '<div class="sb-modal-actions">' +
      '<button class="sb-btn" type="button" data-choice="always">总是更新</button>' +
      '<button class="sb-btn sb-btn-primary" type="button" data-choice="once">仅此一次</button>' +
      '<button class="sb-btn" type="button" data-choice="never">不做更新</button>' +
      "</div></div>";
    sheetRoot.appendChild(host);
    host.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-choice]") : null;
      if (!b) return;
      host.remove();
      onChoice(b.getAttribute("data-choice"));
    });
  }

  /* ------------------------------------------------------------------
   * Note sheet: read + edit, links, mentions, suggestions
   * ---------------------------------------------------------------- */
  function openNote(id, edit, anchor, opts) {
    clearSheet();
    hideHover();
    opts = opts || {};
    var isNew = !id;
    var organizing = !isNew && !!opts.organize && !!edit;
    var d;
    if (isNew) {
      // v0.7: a draft that lives only in this sheet until 保存 is pressed.
      d = {
        note: {
          id: "", title: "", body: "", topic: state.topic || "", tags: [],
          source: "", sourceType: "manual", favorite: false, status: "active",
          reuseCount: 0, createdAt: nowIso(), updatedAt: nowIso()
        },
        links: [], backlinks: []
      };
    } else {
      try { d = actions.notedetail({ id: id }); }
      catch (e) { toast(e.message); return; }
    }
    var n = d.note;
    var editing = !!edit;

    var meta = [];
    meta.push('<span class="sb-chip">' + esc(n.topic || "未分类") + "</span>");
    (n.tags || []).forEach(function (t) {
      if (t === n.topic) return; // the topic chip right next to it already says this
      meta.push('<button class="sb-chip" data-tag-chip="' + esc(t) + '">#' + esc(t) + "</button>");
    });
    meta.push('<span class="sb-chip">' + esc(n.source || "未记录来源") + "</span>");
    if (n.reuseCount) meta.push('<span class="sb-chip">复用 ' + n.reuseCount + " 次</span>");
    var backTotal = 0;
    (d.backlinks || []).forEach(function (b) { backTotal += b.count; });
    if (!isNew) meta.push('<span class="sb-chip">' + backTotal + " 条反向链接</span>");

    var topicList = actions.listtopics().map(function (t) {
      return '<option value="' + esc(t.name) + '"></option>';
    }).join("");
    var body = editing
      ? '<label class="sb-label">标题</label>' +
        '<input class="sb-input" id="e-title" placeholder="笔记标题" value="' + esc(n.title) + '">' +
        '<div class="sb-two">' +
        '<div><label class="sb-label">领域</label><input class="sb-input" id="e-topic" list="topic-suggest" placeholder="未分类" value="' +
        esc(n.topic) + '"><datalist id="topic-suggest">' + topicList + "</datalist></div>" +
        '<div><label class="sb-label">标签（逗号分隔）</label><input class="sb-input" id="e-tags" value="' +
        esc((n.tags || []).join(",")) + '"></div></div>' +
        '<label class="sb-label">来源</label><input class="sb-input" id="e-source" value="' +
        esc(n.source || "") + '">' +
        '<label class="sb-label">正文（支持 Markdown 与 [[双链]]）</label>' +
        '<div class="sb-editor-wrap"><textarea class="sb-textarea sb-editor" id="e-body">' +
        esc(n.body) + "</textarea></div>" +
        '<p class="sb-meta" id="e-count"></p>'
      : '<div class="sb-md">' + d.rendered + "</div>";

    var sections = "";
    if (!editing) {
      sections = linkPanelHtml(d, n) +
        '<p class="sb-meta">字数 ' + d.words.total + " · 更新于 " +
        shortDate(n.updatedAt) + " · 创建于 " + shortDate(n.createdAt) + "</p>";
    }

    sheetRoot.innerHTML =
      '<div class="sb-sheet-backdrop" id="backdrop"><div class="sb-sheet" role="dialog" aria-modal="true" aria-label="' +
      (isNew ? "新建笔记" : organizing ? "整理笔记" : "笔记详情") + '">' +
      '<div class="sb-handle"></div>' +
      '<div class="sb-sheet-head">' +
      '<h2 class="sb-sheet-title">' + esc(isNew ? "新建笔记" : n.title) + "</h2>" +
      (isNew || organizing ? "" :
        '<button class="' + (editing ? "sb-btn sb-btn-sm" : "sb-iconbtn") + '" id="sh-edit" aria-label="' +
        (editing ? "返回查看" : "编辑") + '">' + (editing ? "返回查看" : ICONS.edit) + "</button>" +
        '<button class="sb-iconbtn sb-favbtn' + (n.favorite ? " sb-on" : "") + '" id="sh-fav" aria-label="' +
        (n.favorite ? "取消收藏" : "收藏") + '" aria-pressed="' + (!!n.favorite) + '">' +
        (n.favorite ? ICONS.starFill : ICONS.star) + "</button>") +
      '<button class="sb-iconbtn" id="sh-close" aria-label="关闭">' + ICONS.close + "</button></div>" +
      (isNew ? "" : '<div class="sb-chiprow">' + meta.join("") + "</div>") +
      body + sections +
      '<div class="sb-row-actions sb-sheet-foot">' +
      (editing
        ? '<button class="sb-btn sb-btn-primary" id="sh-save">' + (organizing ? "确认入库" : "保存") + "</button>" +
          '<button class="sb-btn" id="sh-cancel">取消</button>'
        : '<button class="sb-btn" id="sh-reused">标记复用</button>' +
          '<button class="sb-btn" id="sh-checked">已核对原文</button>' +
          '<button class="sb-btn" id="sh-copy">复制全文</button>' +
          '<button class="sb-btn" id="sh-export">导出这篇</button>' +
          '<button class="sb-btn" id="sh-graph">局部图谱</button>' +
          '<button class="sb-btn sb-btn-danger" id="sh-del">删除</button>') +
      "</div></div></div>";

    var listeners = [];
    function listen(target, type, fn) {
      target.addEventListener(type, fn);
      listeners.push(function () { target.removeEventListener(type, fn); });
    }
    function onSel(sel, fn) {
      listen(sheetRoot, "click", function (e) {
        var t = e.target.closest ? e.target.closest(sel) : null;
        if (t && sheetRoot.contains(t)) fn(t, e);
      });
    }
    sheetCleanup = function () {
      listeners.forEach(function (off) { off(); });
      listeners = [];
    };

    function close() {
      clearSheet();
      hideHover();
      sheetRoot.innerHTML = "";
    }
    function onKey(e) {
      if (e.key === "Escape") { close(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && editing) {
        e.preventDefault();
        saveEdits();
      }
    }
    listen(document, "keydown", onKey);
    listen(document.getElementById("backdrop"), "click", function (e) {
      if (e.target.id === "backdrop") close();
    });
    listen(document.getElementById("sh-close"), "click", close);
    var editBtn = document.getElementById("sh-edit");
    if (editBtn) listen(editBtn, "click", function () {
      openNote(n.id, !editing);
    });
    var favBtn = document.getElementById("sh-fav");
    if (favBtn) listen(favBtn, "click", function () {
      actions.updatenote({ id: n.id, patch: { favorite: !n.favorite } });
      openNote(n.id, editing);
      render();
    });
    var graphBtn = document.getElementById("sh-graph");
    if (graphBtn) listen(graphBtn, "click", function () {
      var targetId = n.id;
      close();
      state.graphCenter = targetId;
      if (state.graphDepth < 1 || state.graphDepth > 5) state.graphDepth = 1;
      state.tab = "graph";
      state.sub = "";
      render();
    });

    function finishSave(msg) {
      toast(msg);
      if (organizing) { close(); render(); return; }
      openNote(n.id, false);
      render();
    }
    function doRename(title, updateLinks) {
      var r = actions.renamenote({ id: n.id, title: title, updateLinks: updateLinks });
      if (organizing) { finishSave("已入库：" + title); return; }
      if (!updateLinks) { finishSave("已重命名，链接未更新"); return; }
      finishSave(r.links
        ? "已重命名，并更新了 " + r.files + " 个文件里的 " + r.links + " 条链接"
        : "已重命名");
    }
    function saveEdits() {
      var titleEl = document.getElementById("e-title");
      var rawTitle = titleEl.value.trim();
      var newTitle = rawTitle || (isNew ? "未命名笔记" : n.title);
      var patch = {
        topic: document.getElementById("e-topic").value.trim() || "未分类",
        tags: document.getElementById("e-tags").value.split(/[,，]/)
          .map(function (x) { return x.trim(); }).filter(Boolean),
        source: document.getElementById("e-source").value,
        body: document.getElementById("e-body").value
      };
      if (isNew) {
        if (!rawTitle && !patch.body.trim()) {
          toast("写点标题或正文再保存");
          titleEl.focus();
          return;
        }
        var created = actions.addnote({
          title: newTitle, body: patch.body, topic: patch.topic, tags: patch.tags,
          source: patch.source, sourceType: "manual", status: "active"
        });
        toast("已新建笔记");
        openNote(created.id, false);
        render();
        return;
      }
      if (organizing) patch.status = "active";
      actions.updatenote({ id: n.id, patch: patch });
      if (newTitle === n.title) {
        finishSave(organizing ? "已入库：" + n.title : "已保存");
        return;
      }
      // 改名会牵动别处的链接：先问一句，和 Obsidian 的「更新链接」一样
      var refs = actions.linkrefs({ id: n.id });
      if (!refs.links || prefs.autoUpdateLinks) { doRename(newTitle, true); return; }
      askUpdateLinks(refs, function (choice) {
        if (choice === "always") { prefs.autoUpdateLinks = true; savePrefs(); }
        doRename(newTitle, choice !== "never");
      });
    }

    if (editing) {
      listen(document.getElementById("sh-save"), "click", saveEdits);
      listen(document.getElementById("sh-cancel"), "click", function () {
        if (isNew) close();
        else openNote(n.id, false);
      });
      var bodyEl = document.getElementById("e-body");
      var count = document.getElementById("e-count");
      var upd = function () {
        var w = core.wordCount(bodyEl.value);
        count.textContent = "字数 " + w.total;
      };
      listen(bodyEl, "input", upd);
      upd();
      listeners.push(setupAutocomplete(bodyEl, n.id, upd));
      if (isNew) { try { document.getElementById("e-title").focus(); } catch (e) {} }
      return;
    }

    onSel("[data-tag-chip]", function (b) {
      state.tag = b.getAttribute("data-tag-chip");
      state.tab = "notes"; state.sub = "";
      close();
      render();
    });

    // 分区折叠、反链工具条、出链/未链接/潜在链接与关联建议
    var offLinks = bindLinkPanel(sheetRoot, {
      d: d, n: n,
      refresh: function () { openNote(n.id, false); },
      visit: function (note, created, heading) {
        if (created) { toast("已创建「" + note.title + "」"); openNote(note.id, true); render(); return; }
        openNote(note.id, false, heading || "");
      },
      visitById: function (id) { openNote(id); },
      tag: function (tag) {
        state.tag = tag;
        state.tab = "notes"; state.sub = "";
        close();
        render();
      }
    });
    listeners.push(offLinks);

    listen(document.getElementById("sh-reused"), "click", function () {
      actions.markreused({ id: n.id, context: "manual" });
      actions.updatenote({ id: n.id, patch: { reuseCount: (n.reuseCount || 0) + 1 } });
      toast("已记一次复用");
      openNote(n.id);
    });
    listen(document.getElementById("sh-checked"), "click", function () {
      actions.markchecked({ id: n.id });
      toast("已标记核对");
      openNote(n.id);
    });
    listen(document.getElementById("sh-copy"), "click", function () {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(n.title + "\n\n" + n.body).then(function () { toast("已复制"); });
      }
    });
    listen(document.getElementById("sh-export"), "click", function () {
      download(n.title.replace(/[\\/:*?"<>|]/g, " ") + ".md",
        actions.exportnote({ id: n.id }), "text/markdown");
    });
    listen(document.getElementById("sh-del"), "click", function () {
      actions.deletenote({ id: n.id });
      close();
      toast("已移到回收站");
      render();
    });

    // ---- 标题链接：打开后滚到那个标题
    if (anchor) {
      var heads = sheetRoot.querySelectorAll(".sb-md h1, .sb-md h2, .sb-md h3, .sb-md h4, .sb-md h5, .sb-md h6");
      for (var hi = 0; hi < heads.length; hi++) {
        if (heads[hi].textContent.trim() !== anchor) continue;
        (function (el) {
          el.scrollIntoView({ block: "center" });
          el.classList.add("sb-flash");
          setTimeout(function () { el.classList.remove("sb-flash"); }, 1400);
        })(heads[hi]);
        break;
      }
    }
  }

  /* ------------------------------------------------------------------
   * command palette / quick switcher
   * ---------------------------------------------------------------- */
  function palette(mode) {
    var commands = [
      { label: "新建笔记", hint: "Ctrl+N", run: newNote },
      { label: "搜索笔记", hint: "笔记", run: function () { goTab("notes"); } },
      { label: "查证问答", hint: "引用原文", run: function () { goSub("ask"); } },
      { label: "待整理", hint: "Muse 新卡片", run: function () { goTab("inbox"); } },
      { label: "知识图谱", hint: "可视化", run: function () { goTab("graph"); } },
      { label: "知识体检", hint: "孤立与断链", run: function () { goTab("health"); } },
      { label: "回收站", hint: "已删除", run: function () { goSub("trash"); } },
      { label: "数据与备份", hint: "导入导出", run: function () { goSub("data"); } },
      { label: "切换深浅色", hint: "外观", run: toggleTheme }
    ];
    var host = document.getElementById("modal-root");
    if (!host) {
      host = document.createElement("div");
      host.id = "modal-root";
      document.body.appendChild(host);
    }
    host.innerHTML = '<div class="sb-modal-mask" id="p-mask"><div class="sb-palette">' +
      '<input id="p-input" placeholder="' +
      (mode === "open" ? "跳到某篇笔记…" : "输入命令或笔记标题…") + '">' +
      '<div class="sb-palette-opts" id="p-opts"></div></div></div>';

    var input = document.getElementById("p-input");
    var opts = document.getElementById("p-opts");
    var items = [];
    var active = 0;

    function build() {
      var q = input.value.trim().toLowerCase();
      items = [];
      var cmds = commands.filter(function (c) {
        return !q || c.label.toLowerCase().indexOf(q) >= 0;
      });
      if (cmds.length) {
        items.push({ type: "head", label: "命令" });
        cmds.forEach(function (c) {
          items.push({ type: "cmd", label: c.label, hint: c.hint, run: c.run });
        });
      }
      if (mode === "open" || q) {
        var hits = actions.searchnotes({ query: input.value, limit: 12 });
        if (hits.length) items.push({ type: "head", label: "笔记" });
        hits.forEach(function (r) {
          items.push({
            type: "note", label: r.note.title, hint: r.note.topic,
            run: function () { openNote(r.note.id); }
          });
        });
      }
      items = items.slice(0, 24);
      active = -1;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type !== "head") { active = i; break; }
      }
      draw();
    }
    function step(dir) {
      if (!items.length) return;
      var i = active;
      for (var k = 0; k < items.length; k++) {
        i = (i + dir + items.length) % items.length;
        if (items[i].type !== "head") { active = i; return; }
      }
    }
    function draw() {
      opts.innerHTML = items.length ? items.map(function (it, i) {
        if (it.type === "head") return '<div class="sb-palette-head">' + esc(it.label) + "</div>";
        return '<div class="sb-palette-opt' + (i === active ? " sb-on" : "") + '" data-i="' + i + '">' +
          (it.type === "cmd" ? ICONS.cmd : ICONS.note) + "<span>" + esc(it.label) + "</span>" +
          "<small>" + esc(it.hint || "") + "</small></div>";
      }).join("") : '<div class="sb-palette-empty">没有匹配项</div>';
      var cur = opts.querySelector(".sb-palette-opt.sb-on");
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
      on(opts, "[data-i]", "click", function (el) {
        var it = items[Number(el.getAttribute("data-i"))];
        close();
        if (it) it.run();
      });
    }
    function close() {
      host.innerHTML = "";
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) {
      if (e.key === "Escape") { close(); return; }
      if (e.key === "ArrowDown") { step(1); draw(); e.preventDefault(); }
      if (e.key === "ArrowUp") { step(-1); draw(); e.preventDefault(); }
      if (e.key === "Enter") {
        var it = active >= 0 ? items[active] : null;
        close();
        if (it && it.run) it.run();
        e.preventDefault();
      }
    }
    document.addEventListener("keydown", onKey);
    input.addEventListener("input", build);
    document.getElementById("p-mask").addEventListener("click", function (e) {
      if (e.target.id === "p-mask") close();
    });
    input.focus();
    build();
  }

  /* ------------------------------------------------------------------
   * render + init
   * ---------------------------------------------------------------- */
  function render() {
    renderNav();
    if (state.tab !== "graph" && graph) { graph.stop(); graph = null; }
    if (state.sub === "ask") return renderAsk();
    if (state.sub === "trash") return renderTrash();
    if (state.sub === "data") return renderData();
    if (state.tab === "graph") return renderGraph();
    if (state.tab === "inbox") return renderInbox();
    if (state.tab === "health") return renderHealth();
    return renderNotes();
  }

  function init() {
    if (prefs.theme === "dark") document.documentElement.classList.add("dark");
    document.getElementById("btn-theme").innerHTML = ICONS.moon;
    // v0.7: the header keeps only 命令面板 / 数据与备份 / 主题; 新建 lives in
    // the notes action row as the single entry point.
    var themeBtn = document.getElementById("btn-theme");
    var head = themeBtn.parentNode;
    var cmdBtn = document.createElement("button");
    cmdBtn.className = "sb-iconbtn";
    cmdBtn.id = "btn-cmd";
    cmdBtn.setAttribute("aria-label", "命令面板");
    cmdBtn.innerHTML = ICONS.cmd;
    head.insertBefore(cmdBtn, themeBtn);
    var dataBtn = document.createElement("button");
    dataBtn.className = "sb-iconbtn";
    dataBtn.id = "btn-data";
    dataBtn.setAttribute("aria-label", "数据与备份");
    dataBtn.innerHTML = ICONS.data;
    head.insertBefore(dataBtn, themeBtn);
    syncThemeBtn();

    document.getElementById("btn-theme").addEventListener("click", toggleTheme);
    cmdBtn.addEventListener("click", function () { palette("cmd"); });
    dataBtn.addEventListener("click", function () { goSub("data"); });

    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) || "";
      var typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palette("cmd"); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); palette("open"); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n" && !typing) { e.preventDefault(); newNote(); }
      else if (e.key === "/" && !typing) {
        e.preventDefault();
        var q = document.getElementById("q");
        if (q) q.focus();
      }
    });
    bindNav();
    render();
    firstRun();
  }

  /* First run in a browser: nothing has ever been stored here, so pull the
   * bundled library in instead of opening an empty space. Once anything is
   * stored the library is the user's own and this never runs again. */
  function firstRun() {
    var fresh = false;
    try { fresh = !localStorage.getItem(KEY) && !store.notes.length; }
    catch (e) { return; }
    if (!fresh) return;
    fetch("../data/notes.json").then(function (r) {
      if (!r.ok) throw new Error("no bundled data");
      return r.text();
    }).then(function (text) {
      var res = actions.importjson({ json: text });
      toast("已自动导入 " + res.added + " 张卡（data/notes.json）");
      render();
    }).catch(function () {
      toast("没有读到随包数据。直接双击打开时浏览器不允许读本地文件，请用「数据与备份」里的文件导入，或运行 npm run serve。");
    });
  }

  init();
})();
