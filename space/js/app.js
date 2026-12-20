/*
 * Reference client for muse-ai-second-brain.
 * In a real Muse Space, replace the local adapter below with calls to
 * the published server actions (same names, same shapes — see SPEC.md).
 * This reference build stores data in localStorage so it runs anywhere
 * for preview and acceptance testing. No network requests.
 */
(function () {
  "use strict";
  var core = window.SecondBrainCore;
  var KEY = "muse-ai-second-brain:v1";

  var store = load();
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* fresh start */ }
    return { notes: [], reviewAttempts: [], useEvents: [] };
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(store)); }

  // --- local adapter mirroring server action names ---
  var actions = {
    stats: function () { return core.stats(store.notes, store.useEvents); },
    listnotes: function (a) { return core.searchNotes(store.notes, a.query || "", a); },
    addnote: function (a) { var n = core.createNote(a); store.notes.push(n); save(); return n; },
    updatenote: function (a) {
      var n = store.notes.find(function (x) { return x.id === a.id; });
      Object.assign(n, a.patch); save(); return n;
    },
    deletenote: function (a) { return actions.updatenote({ id: a.id, patch: { status: "trash" } }); },
    restorenote: function (a) { return actions.updatenote({ id: a.id, patch: { status: "active" } }); },
    purgenote: function (a) {
      store.notes = store.notes.filter(function (x) { return x.id !== a.id; }); save();
    },
    suggestcapture: function (a) { return core.suggestCapture(a.text, store.notes); },
    askquestion: function (a) { return core.askQuestion(store.notes, a.question); },
    reviewqueue: function () { return core.reviewQueue(store.notes); },
    gradereview: function (a) {
      var n = store.notes.find(function (x) { return x.id === a.id; });
      Object.assign(n, core.gradeReview(n, a.grade));
      store.reviewAttempts.push({ noteId: n.id, grade: a.grade, reviewedAt: new Date().toISOString() });
      save(); return n;
    },
    markreused: function (a) {
      store.useEvents.push({ noteId: a.id, context: a.context || "", usedAt: new Date().toISOString() });
      save();
    },
    importdemo: function () {
      return fetch("../demo/demo-notes.json").then(function (r) { return r.json(); })
        .then(function (data) {
          var res = core.importJSON(JSON.stringify(data), store.notes);
          res.added.forEach(function (n) { n.isDemo = true; store.notes.push(n); });
          save(); return res;
        });
    },
    cleardemo: function () {
      store.notes = store.notes.filter(function (n) { return !n.isDemo; }); save();
    },
    exportmarkdown: function () { return core.exportMarkdown(store.notes); },
    importmarkdown: function (a) {
      var notes = core.importMarkdown(a.markdown);
      var seen = {}; store.notes.forEach(function (n) { seen[n.title] = true; });
      notes.filter(function (n) { return !seen[n.title]; })
        .forEach(function (n) { store.notes.push(n); });
      save();
    }
  };

  // --- icons (linear, stroke) ---
  function icon(path) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>";
  }
  var ICONS = {
    today: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>'),
    inbox: icon('<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/>'),
    notes: icon('<path d="M6 3h9l4 4v14H6z"/><path d="M9 9h6M9 13h6"/>'),
    review: icon('<path d="M4 12a8 8 0 1 1 2 5"/><path d="M4 20v-5h5"/>'),
    ask: icon('<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.2"/><circle cx="12" cy="17" r=".5" fill="currentColor"/>'),
    plus: icon('<path d="M12 5v14M5 12h14"/>'),
    moon: icon('<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>'),
    search: icon('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
    note: icon('<path d="M6 3h9l4 4v14H6z"/>'),
    star: icon('<path d="M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.8z"/>')
  };

  var TABS = [
    { id: "today", label: "今日", icon: ICONS.today },
    { id: "inbox", label: "收件箱", icon: ICONS.inbox },
    { id: "notes", label: "笔记", icon: ICONS.notes },
    { id: "review", label: "复习", icon: ICONS.review },
    { id: "ask", label: "问答", icon: ICONS.ask }
  ];
  var state = { tab: "today", query: "", topic: "", revealed: {} };
  var view = document.getElementById("view");
  var esc = core.escapeHtml;

  function renderNav() {
    document.getElementById("tabbar").innerHTML = TABS.map(function (t) {
      return '<button class="sb-tab" data-tab="' + t.id + '" aria-selected="' +
        (state.tab === t.id) + '"><span class="sb-tab-icon">' + t.icon +
        "</span>" + t.label + "</button>";
    }).join("");
    document.getElementById("sidebar").innerHTML =
      '<div class="sb-group">Second Brain</div>' + TABS.map(function (t) {
        return '<button class="sb-side-item" data-tab="' + t.id + '" aria-selected="' +
          (state.tab === t.id) + '">' + t.icon + t.label + "</button>";
      }).join("");
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.tab = b.getAttribute("data-tab"); render();
      });
    });
    document.getElementById("page-title").textContent =
      TABS.find(function (t) { return t.id === state.tab; }).label;
  }

  function noteRow(n, reasons) {
    var sub = [n.topic, (n.tags || []).map(function (t) { return "#" + t; }).join(" "),
      (n.createdAt || "").slice(0, 10)].filter(Boolean).join(" · ");
    return '<button class="sb-row" data-open="' + n.id + '">' +
      '<span class="sb-row-icon">' + ICONS.note + "</span><span>" +
      '<span class="sb-row-title">' + core.highlight(n.title, state.query) + "</span>" +
      '<span class="sb-row-sub">' + esc(sub) + "</span>" +
      (reasons && reasons.length
        ? '<span class="sb-row-sub">' + esc(reasons[0]) + "</span>" : "") +
      "</span></button>";
  }

  function bindRows() {
    view.querySelectorAll("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () { openNote(b.getAttribute("data-open")); });
    });
  }

  function renderToday() {
    var s = actions.stats();
    var recent = actions.listnotes({}).slice(0, 8);
    view.innerHTML =
      '<label class="sb-search">' + ICONS.search +
      '<input id="q" type="search" placeholder="按症状搜：睡不着、记不住…" value="' + esc(state.query) + '"></label>' +
      '<p class="sb-summary">待复习 ' + s.due + " · 收件箱 " + s.inbox +
      " · 待核对 " + s.stale + " · 近7天复用 " + s.reuse7d + " · 共 " + s.total + " 张</p>" +
      '<div class="sb-row-actions">' +
      '<button class="sb-btn sb-btn-primary" id="btn-capture">快速捕获</button>' +
      (s.total === 0 ? '<button class="sb-btn" id="btn-demo">导入示例</button>' : "") +
      (s.demo > 0 ? '<button class="sb-btn" id="btn-clear-demo">清空示例</button>' : "") +
      "</div>" +
      (recent.length
        ? '<div class="sb-group">最近笔记</div>' + recent.map(function (r) { return noteRow(r.note, r.reasons); }).join("")
        : '<div class="sb-empty">还是空的。捕获第一条，或导入示例看看效果。</div>');
    var q = document.getElementById("q");
    q.addEventListener("input", function () {
      state.query = q.value;
      var hits = actions.listnotes({ query: state.query });
      var list = view.querySelector(".sb-group");
      if (list) list.textContent = state.query ? "搜索结果" : "最近笔记";
      view.querySelectorAll(".sb-row").forEach(function (el) { el.remove(); });
      var empty = view.querySelector(".sb-empty"); if (empty) empty.remove();
      view.insertAdjacentHTML("beforeend", hits.length
        ? hits.map(function (r) { return noteRow(r.note, r.reasons); }).join("")
        : '<div class="sb-empty">没有命中。换个说法，或先把材料存进来。</div>');
      bindRows();
    });
    document.getElementById("btn-capture").addEventListener("click", function () {
      state.tab = "inbox"; render();
    });
    var demoBtn = document.getElementById("btn-demo");
    if (demoBtn) demoBtn.addEventListener("click", function () {
      actions.importdemo().then(render);
    });
    var clearBtn = document.getElementById("btn-clear-demo");
    if (clearBtn) clearBtn.addEventListener("click", function () {
      actions.cleardemo(); render();
    });
    bindRows();
  }

  function renderInbox() {
    var inbox = store.notes.filter(function (n) { return n.status === "inbox"; });
    view.innerHTML =
      '<p class="sb-summary">粘贴任何材料，先看规则建议，确认后才入库。</p>' +
      '<textarea class="sb-textarea" id="capture" placeholder="粘贴一段文字…"></textarea>' +
      '<div class="sb-row-actions"><button class="sb-btn" id="btn-suggest">生成建议</button></div>' +
      '<div id="suggest"></div>' +
      (inbox.length ? '<div class="sb-group">待处理</div>' +
        inbox.map(function (n) { return noteRow(n); }).join("") : "");
    document.getElementById("btn-suggest").addEventListener("click", function () {
      var text = document.getElementById("capture").value;
      var s = actions.suggestcapture({ text: text });
      document.getElementById("suggest").innerHTML =
        '<div class="sb-card"><input class="sb-input" id="f-title" value="' + esc(s.title) + '">' +
        '<input class="sb-input" id="f-topic" value="' + esc(s.topic) + '" placeholder="领域">' +
        '<input class="sb-input" id="f-tags" value="' + esc(s.tags.join(",")) + '" placeholder="标签，逗号分隔">' +
        '<input class="sb-input" id="f-question" placeholder="回忆题（可选）">' +
        (s.links.length ? '<p class="sb-meta">建议关联：' + esc(s.links.join("、")) + "</p>" : "") +
        '<div class="sb-row-actions"><button class="sb-btn sb-btn-primary" id="btn-save">确认入库</button></div></div>';
      document.getElementById("btn-save").addEventListener("click", function () {
        actions.addnote({
          title: document.getElementById("f-title").value,
          topic: document.getElementById("f-topic").value || "Inbox",
          tags: document.getElementById("f-tags").value.split(",").map(function (x) { return x.trim(); }).filter(Boolean),
          question: document.getElementById("f-question").value,
          body: text, sourceType: "capture"
        });
        state.tab = "notes"; render();
      });
    });
    bindRows();
  }

  function renderNotes() {
    var topics = {};
    store.notes.filter(function (n) { return n.status === "active"; })
      .forEach(function (n) { topics[n.topic] = true; });
    var hits = actions.listnotes({ query: state.query, topic: state.topic || undefined });
    var groups = {};
    hits.forEach(function (r) {
      (groups[r.note.topic] = groups[r.note.topic] || []).push(r);
    });
    view.innerHTML =
      '<label class="sb-search">' + ICONS.search +
      '<input id="q" type="search" placeholder="搜索标题、正文、标签…" value="' + esc(state.query) + '"></label>' +
      '<div class="sb-row-actions">' +
      '<button class="sb-btn" data-topic="">全部</button>' +
      Object.keys(topics).map(function (t) {
        return '<button class="sb-btn" data-topic="' + esc(t) + '">' + esc(t) + "</button>";
      }).join("") +
      '<button class="sb-btn" id="btn-graph">图谱</button>' +
      '<button class="sb-btn" id="btn-export">导出</button>' +
      '<button class="sb-btn" id="btn-trash">回收站</button></div>' +
      (hits.length ? Object.keys(groups).map(function (t) {
        return '<div class="sb-group">' + esc(t) + "</div>" +
          groups[t].map(function (r) { return noteRow(r.note, r.reasons); }).join("");
      }).join("") : '<div class="sb-empty">没有笔记。</div>');
    document.getElementById("q").addEventListener("input", function (e) {
      state.query = e.target.value; renderNotesKeepFocus();
    });
    view.querySelectorAll("[data-topic]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.topic = b.getAttribute("data-topic"); render();
      });
    });
    document.getElementById("btn-export").addEventListener("click", function () {
      var blob = new Blob([actions.exportmarkdown()], { type: "text/markdown" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "second-brain.md"; a.click();
      URL.revokeObjectURL(a.href);
    });
    document.getElementById("btn-trash").addEventListener("click", renderTrash);
    document.getElementById("btn-graph").addEventListener("click", renderGraph);
    bindRows();
  }

  function renderGraph() {
    var notes = store.notes.filter(function (n) { return n.status === "active"; });
    var cx = 180, cy = 180, r = 130;
    var pos = {};
    notes.forEach(function (n, i) {
      var a = (i / Math.max(notes.length, 1)) * Math.PI * 2;
      pos[n.title] = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), id: n.id };
    });
    var edges = "", nodes = "";
    notes.forEach(function (n) {
      core.extractLinks(n.body).forEach(function (t) {
        if (pos[t]) edges += '<line x1="' + pos[n.title].x + '" y1="' + pos[n.title].y +
          '" x2="' + pos[t].x + '" y2="' + pos[t].y + '" stroke="currentColor" opacity=".3"/>';
      });
    });
    notes.forEach(function (n) {
      var p = pos[n.title];
      nodes += '<g data-open="' + n.id + '" style="cursor:pointer">' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="7" fill="#0064d4"/>' +
        '<text x="' + p.x + '" y="' + (p.y - 12) + '" text-anchor="middle" font-size="11" fill="currentColor">' +
        esc(n.title.length > 10 ? n.title.slice(0, 10) + "…" : n.title) + "</text></g>";
    });
    view.innerHTML = '<div class="sb-group">知识图谱</div>' +
      (notes.length
        ? '<svg viewBox="0 0 360 360" width="100%" role="img" aria-label="知识图谱">' + edges + nodes + "</svg>"
        : '<div class="sb-empty">还没有笔记。</div>') +
      '<div class="sb-row-actions"><button class="sb-btn" id="btn-back">返回</button></div>';
    document.getElementById("btn-back").addEventListener("click", render);
    bindRows();
  }
  function renderNotesKeepFocus() {
    var v = state.query; renderNotes();
    var q = document.getElementById("q");
    q.focus(); q.setSelectionRange(v.length, v.length);
  }

  function renderTrash() {
    var trash = store.notes.filter(function (n) { return n.status === "trash"; });
    view.innerHTML = '<div class="sb-group">回收站</div>' +
      (trash.length ? trash.map(function (n) {
        return '<div class="sb-card"><div class="sb-row-title">' + esc(n.title) + "</div>" +
          '<div class="sb-row-actions">' +
          '<button class="sb-btn" data-restore="' + n.id + '">恢复</button>' +
          '<button class="sb-btn sb-btn-danger" data-purge="' + n.id + '">彻底删除</button>' +
          "</div></div>";
      }).join("") : '<div class="sb-empty">回收站是空的。</div>') +
      '<div class="sb-row-actions"><button class="sb-btn" id="btn-back">返回</button></div>';
    view.querySelectorAll("[data-restore]").forEach(function (b) {
      b.addEventListener("click", function () {
        actions.restorenote({ id: b.getAttribute("data-restore") }); renderTrash();
      });
    });
    view.querySelectorAll("[data-purge]").forEach(function (b) {
      b.addEventListener("click", function () {
        actions.purgenote({ id: b.getAttribute("data-purge") }); renderTrash();
      });
    });
    document.getElementById("btn-back").addEventListener("click", render);
  }

  function renderReview() {
    var q = actions.reviewqueue();
    view.innerHTML =
      '<p class="sb-summary">今日待复习 ' + q.dueCount + " · 错题 " + q.mistakes.length + "</p>" +
      (q.due.length ? q.due.map(function (n) {
        var revealed = state.revealed[n.id];
        return '<div class="sb-card"><div class="sb-row-title">' + esc(n.question || n.title) + "</div>" +
          (revealed
            ? '<div class="sb-body">' + esc(n.answer || n.body) + "</div>" +
              '<div class="sb-row-actions">' +
              '<button class="sb-btn" data-grade="again" data-id="' + n.id + '">忘了</button>' +
              '<button class="sb-btn" data-grade="hard" data-id="' + n.id + '">模糊</button>' +
              '<button class="sb-btn sb-btn-primary" data-grade="easy" data-id="' + n.id + '">记住了</button></div>'
            : '<div class="sb-row-actions"><button class="sb-btn" data-reveal="' + n.id + '">揭晓</button></div>') +
          "</div>";
      }).join("") : '<div class="sb-empty">今天没有到期的复习。明天再来。</div>');
    view.querySelectorAll("[data-reveal]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.revealed[b.getAttribute("data-reveal")] = true; renderReview();
      });
    });
    view.querySelectorAll("[data-grade]").forEach(function (b) {
      b.addEventListener("click", function () {
        actions.gradereview({ id: b.getAttribute("data-id"), grade: b.getAttribute("data-grade") });
        delete state.revealed[b.getAttribute("data-id")];
        renderReview();
      });
    });
  }

  function renderAsk() {
    view.innerHTML =
      '<p class="sb-summary">只根据知识库里的原文回答，并标注出处；没有依据就明说。</p>' +
      '<label class="sb-search">' + ICONS.search +
      '<input id="ask-q" type="search" placeholder="问一个问题…"></label>' +
      '<div class="sb-row-actions"><button class="sb-btn sb-btn-primary" id="btn-ask">提问</button></div>' +
      '<div id="ask-result"></div>';
    document.getElementById("btn-ask").addEventListener("click", function () {
      var res = actions.askquestion({ question: document.getElementById("ask-q").value });
      document.getElementById("ask-result").innerHTML =
        '<div class="sb-card"><div class="sb-body">' + esc(res.answer) + "</div>" +
        (res.citations.length
          ? '<p class="sb-meta">出处：' + res.citations.map(function (c) {
              return "[" + c.index + "] " + esc(c.title) + "（" + esc(c.source) + "）";
            }).join("；") + "</p>" : "") + "</div>";
    });
  }

  function openNote(id) {
    var n = store.notes.find(function (x) { return x.id === id; });
    if (!n) return;
    var links = core.extractLinks(n.body);
    var backs = core.backlinks(store.notes, n.title);
    var root = document.getElementById("sheet-root");
    root.innerHTML =
      '<div class="sb-sheet-backdrop" id="backdrop"><div class="sb-sheet" role="dialog" aria-modal="true" aria-label="笔记详情">' +
      '<div class="sb-handle"></div>' +
      '<h2 class="sb-row-title" style="font-size:20px;line-height:26px">' + esc(n.title) + "</h2>" +
      '<p class="sb-meta">' + esc(n.topic) + " · " + esc((n.tags || []).join(" ")) +
      (n.source ? " · 来源：" + esc(n.source) : "") + "</p>" +
      '<div class="sb-body">' + esc(n.body) + "</div>" +
      (links.length ? '<p class="sb-meta">双链：' + esc(links.join("、")) + "</p>" : "") +
      (backs.length ? '<p class="sb-meta">反链：' + esc(backs.map(function (b) { return b.title; }).join("、")) + "</p>" : "") +
      '<div class="sb-row-actions">' +
      '<button class="sb-btn" id="sh-fav">' + (n.favorite ? "取消收藏" : "收藏") + "</button>" +
      '<button class="sb-btn" id="sh-reused">标记复用</button>' +
      '<button class="sb-btn sb-btn-danger" id="sh-del">删除</button>' +
      '<button class="sb-btn" id="sh-close">关闭</button></div>' +
      "</div></div>";
    function close() { root.innerHTML = ""; document.removeEventListener("keydown", onKey); }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    document.getElementById("backdrop").addEventListener("click", function (e) {
      if (e.target.id === "backdrop") close();
    });
    document.getElementById("sh-close").addEventListener("click", close);
    document.getElementById("sh-fav").addEventListener("click", function () {
      actions.updatenote({ id: n.id, patch: { favorite: !n.favorite } }); close(); render();
    });
    document.getElementById("sh-reused").addEventListener("click", function () {
      actions.markreused({ id: n.id, context: "manual" }); close(); render();
    });
    document.getElementById("sh-del").addEventListener("click", function () {
      actions.deletenote({ id: n.id }); close(); render();
    });
  }

  function render() {
    renderNav();
    ({ today: renderToday, inbox: renderInbox, notes: renderNotes,
       review: renderReview, ask: renderAsk })[state.tab]();
  }

  document.getElementById("btn-new").innerHTML = ICONS.plus;
  document.getElementById("btn-theme").innerHTML = ICONS.moon;
  document.getElementById("btn-new").addEventListener("click", function () {
    state.tab = "inbox"; render();
  });
  document.getElementById("btn-theme").addEventListener("click", function () {
    document.documentElement.classList.toggle("dark");
  });
  render();
})();
