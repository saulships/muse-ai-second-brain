/*
 * muse-ai-second-brain — core logic (reference implementation)
 * Pure functions, no network, no dependencies. Runs in browser and Node.
 * The Space server actions (space/server/actions.js) wrap these functions;
 * the single-file reference UI uses them through a local adapter.
 */
(function (global) {
  "use strict";

  var DAY = 24 * 60 * 60 * 1000;

  // Symptom -> canonical term aliases for search expansion.
  // Extend per user during seeding; keep entries generic.
  var ALIASES = {
    "睡不着": ["失眠", "睡眠"],
    "记不住": ["记忆", "复习", "遗忘"],
    "拖延": ["专注", "习惯", "行动"],
    "焦虑": ["压力", "情绪"],
    "没钱": ["预算", "储蓄", "理财"],
    "腰疼": ["腰痛", "姿势", "久坐"],
    "头疼": ["头痛", "偏头痛"],
    "insomnia": ["sleep"],
    "forget": ["memory", "review"],
    "procrastinate": ["focus", "habit"]
  };

  function nowIso(now) { return new Date(now || Date.now()).toISOString(); }

  function uid(prefix) {
    return (prefix || "n") + "_" + Date.now().toString(36) +
      Math.random().toString(36).slice(2, 8);
  }

  function createNote(input, now) {
    input = input || {};
    var ts = nowIso(now);
    return {
      id: input.id || uid("note"),
      title: String(input.title || "Untitled").trim() || "Untitled",
      body: String(input.body || ""),
      topic: String(input.topic || "Inbox"),
      tags: Array.isArray(input.tags) ? input.tags.map(String) : [],
      source: String(input.source || ""),
      sourceType: String(input.sourceType || "manual"),
      question: String(input.question || ""),
      answer: String(input.answer || ""),
      favorite: !!input.favorite,
      isDemo: !!input.isDemo,
      status: input.status || "active", // inbox | active | trash
      createdAt: input.createdAt || ts,
      updatedAt: ts,
      lastCheckedAt: input.lastCheckedAt || null,
      nextReviewAt: input.nextReviewAt ||
        new Date((now || Date.now()) + DAY).toISOString(),
      reviewCount: input.reviewCount || 0,
      lapses: input.lapses || 0
    };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;",
               '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function extractLinks(body) {
    var out = [], re = /\[\[([^\]]+)\]\]/g, m;
    while ((m = re.exec(String(body || ""))) !== null) {
      var t = m[1].trim();
      if (t && out.indexOf(t) < 0) out.push(t);
    }
    return out;
  }

  function backlinks(notes, title) {
    return notes.filter(function (n) {
      return n.status !== "trash" && n.title !== title &&
        extractLinks(n.body).indexOf(title) >= 0;
    });
  }

  function expandQuery(query) {
    var terms = [String(query || "").trim()].filter(Boolean);
    terms.slice().forEach(function (t) {
      Object.keys(ALIASES).forEach(function (k) {
        if (t.indexOf(k) >= 0) {
          if (terms.indexOf(k) < 0) terms.push(k);
          ALIASES[k].forEach(function (a) {
            if (terms.indexOf(a) < 0) terms.push(a);
          });
        }
        ALIASES[k].forEach(function (a) {
          if (t.indexOf(a) >= 0 && terms.indexOf(a) < 0) terms.push(a);
        });
      });
    });
    return terms;
  }

  // Symptom search: matches title/body/tags/topic, explains why it hit.
  function searchNotes(notes, query, filters) {
    filters = filters || {};
    var terms = expandQuery(query);
    return notes
      .filter(function (n) { return n.status === (filters.status || "active"); })
      .filter(function (n) { return !filters.topic || n.topic === filters.topic; })
      .filter(function (n) { return !filters.tag || n.tags.indexOf(filters.tag) >= 0; })
      .filter(function (n) { return !filters.favorite || n.favorite; })
      .map(function (n) {
        if (!terms.length) return { note: n, score: 0, reasons: [] };
        var score = 0, reasons = [];
        terms.forEach(function (t) {
          var lt = t.toLowerCase();
          if (n.title.toLowerCase().indexOf(lt) >= 0) { score += 5; reasons.push("标题命中「" + t + "」"); }
          if (n.tags.some(function (x) { return x.toLowerCase().indexOf(lt) >= 0; })) { score += 3; reasons.push("标签命中「" + t + "」"); }
          if (n.topic.toLowerCase().indexOf(lt) >= 0) { score += 2; reasons.push("领域命中「" + t + "」"); }
          if (n.body.toLowerCase().indexOf(lt) >= 0) { score += 1; reasons.push("正文命中「" + t + "」"); }
        });
        return { note: n, score: score, reasons: reasons };
      })
      .filter(function (r) { return !terms.length || r.score > 0; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  function highlight(text, query) {
    var safe = escapeHtml(text);
    expandQuery(query).forEach(function (t) {
      if (!t) return;
      var re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
      safe = safe.replace(re, "<mark>$1</mark>");
    });
    return safe;
  }

  // Rule-based capture suggestion. Suggestions only; user confirms.
  function suggestCapture(text, notes) {
    var body = String(text || "").trim();
    var firstLine = body.split(/\n/)[0].replace(/^#+\s*/, "").trim();
    var title = firstLine.length > 40 ? firstLine.slice(0, 40) : firstLine;
    var tags = [];
    var tagRe = /#([\p{L}\p{N}_-]+)/gu, m;
    while ((m = tagRe.exec(body)) !== null) {
      if (tags.indexOf(m[1]) < 0) tags.push(m[1]);
    }
    var topics = {};
    (notes || []).forEach(function (n) { topics[n.topic] = true; });
    var topic = "Inbox";
    Object.keys(topics).forEach(function (t) {
      if (t !== "Inbox" && body.indexOf(t) >= 0) topic = t;
    });
    var links = (notes || [])
      .filter(function (n) { return n.status === "active" && n.title.length >= 2 && body.indexOf(n.title) >= 0; })
      .map(function (n) { return n.title; });
    return { title: title || "Untitled", topic: topic, tags: tags, links: links, body: body };
  }

  // Three-grade review scheduling: again=1d, hard=3d, easy=7d (grows).
  function gradeReview(note, grade, now) {
    var base = now || Date.now();
    var days = grade === "again" ? 1 : grade === "hard" ? 3 : 7;
    if (grade === "easy" && note.reviewCount >= 3) days = 14;
    return Object.assign({}, note, {
      reviewCount: (note.reviewCount || 0) + 1,
      lapses: (note.lapses || 0) + (grade === "again" ? 1 : 0),
      nextReviewAt: new Date(base + days * DAY).toISOString(),
      updatedAt: nowIso(base)
    });
  }

  function reviewQueue(notes, now) {
    var t = now || Date.now();
    var due = notes.filter(function (n) {
      return n.status === "active" && n.question &&
        new Date(n.nextReviewAt).getTime() <= t;
    }).sort(function (a, b) {
      return new Date(a.nextReviewAt) - new Date(b.nextReviewAt);
    });
    var mistakes = notes.filter(function (n) {
      return n.status === "active" && (n.lapses || 0) > 0;
    });
    return { due: due, dueCount: due.length, mistakes: mistakes };
  }

  // Grounded QA: numbered excerpts with sources; refuses without evidence.
  function askQuestion(notes, question) {
    var hits = searchNotes(notes, question).slice(0, 5);
    if (!hits.length) {
      return { answered: false, answer: "知识库里没有找到依据，无法回答。先把相关材料存进来再问。",
               citations: [] };
    }
    var citations = hits.map(function (h, i) {
      var body = h.note.body.replace(/\s+/g, " ").trim();
      return { index: i + 1, noteId: h.note.id, title: h.note.title,
               source: h.note.source || h.note.title,
               excerpt: body.length > 220 ? body.slice(0, 220) + "…" : body };
    });
    var answer = citations.map(function (c) {
      return "[" + c.index + "] " + c.excerpt;
    }).join("\n");
    return { answered: true, answer: answer, citations: citations };
  }

  function stats(notes, useEvents, now) {
    var t = now || Date.now();
    var active = notes.filter(function (n) { return n.status === "active"; });
    return {
      total: active.length,
      demo: active.filter(function (n) { return n.isDemo; }).length,
      inbox: notes.filter(function (n) { return n.status === "inbox"; }).length,
      trash: notes.filter(function (n) { return n.status === "trash"; }).length,
      due: reviewQueue(notes, t).dueCount,
      stale: active.filter(function (n) {
        var ref = n.lastCheckedAt || n.createdAt;
        return t - new Date(ref).getTime() > 30 * DAY;
      }).length,
      reuse7d: (useEvents || []).filter(function (e) {
        return t - new Date(e.usedAt).getTime() <= 7 * DAY;
      }).length,
      reuseTotal: (useEvents || []).length
    };
  }

  // Markdown round-trip: frontmatter + body, wikilinks preserved.
  function exportMarkdown(notes) {
    return notes.filter(function (n) { return n.status !== "trash"; })
      .map(function (n) {
        var fm = ["---",
          "title: " + JSON.stringify(n.title),
          "topic: " + JSON.stringify(n.topic),
          "tags: " + JSON.stringify(n.tags),
          "source: " + JSON.stringify(n.source),
          "sourceType: " + JSON.stringify(n.sourceType),
          "question: " + JSON.stringify(n.question),
          "favorite: " + !!n.favorite,
          "isDemo: " + !!n.isDemo,
          "---", ""].join("\n");
        return fm + n.body;
      }).join("\n\n<!-- note -->\n\n");
  }

  function importMarkdown(text, now) {
    return String(text || "").split(/\n<!-- note -->\n/)
      .map(function (chunk) { return chunk.trim(); })
      .filter(Boolean)
      .map(function (chunk) {
        var meta = {}, body = chunk;
        var m = chunk.match(/^---\n([\s\S]*?)\n---\n?/);
        if (m) {
          body = chunk.slice(m[0].length);
          m[1].split("\n").forEach(function (line) {
            var i = line.indexOf(":");
            if (i < 0) return;
            var key = line.slice(0, i).trim();
            var raw = line.slice(i + 1).trim();
            try { meta[key] = JSON.parse(raw); } catch (e) { meta[key] = raw; }
          });
        }
        if (!meta.title) {
          var first = body.split(/\n/)[0].replace(/^#+\s*/, "").trim();
          meta.title = first || "Untitled";
        }
        meta.body = body.trim();
        return createNote(meta, now);
      });
  }

  function exportJSON(notes) {
    return JSON.stringify({ version: 1, notes: notes }, null, 2);
  }

  function importJSON(text, existing, now) {
    var data = JSON.parse(text);
    var incoming = Array.isArray(data) ? data : data.notes || [];
    var seen = {};
    (existing || []).forEach(function (n) { seen[n.title] = true; });
    var added = [], skipped = 0;
    incoming.forEach(function (raw) {
      if (seen[raw.title]) { skipped++; return; }
      seen[raw.title] = true;
      added.push(createNote(raw, now));
    });
    return { added: added, skipped: skipped };
  }

  var api = {
    DAY: DAY, ALIASES: ALIASES, createNote: createNote, escapeHtml: escapeHtml,
    extractLinks: extractLinks, backlinks: backlinks, expandQuery: expandQuery,
    searchNotes: searchNotes, highlight: highlight, suggestCapture: suggestCapture,
    gradeReview: gradeReview, reviewQueue: reviewQueue, askQuestion: askQuestion,
    stats: stats, exportMarkdown: exportMarkdown, importMarkdown: importMarkdown,
    exportJSON: exportJSON, importJSON: importJSON
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SecondBrainCore = api;
})(typeof window !== "undefined" ? window : globalThis);
