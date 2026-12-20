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
      links: Array.isArray(input.links) ? input.links : [],
      dismissedLinks: Array.isArray(input.dismissedLinks)
        ? input.dismissedLinks : [],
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
        (extractLinks(n.body).indexOf(title) >= 0 ||
         typedLinks(n).some(function (l) { return l.target === title; }));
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
      .filter(function (n) {
        if (filters.scope === "personal") return !n.isDemo;
        if (filters.scope === "demo") return !!n.isDemo;
        return true;
      })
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
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        // Ties (incl. empty query = "recent"): newest first, stable by id.
        var dt = new Date(b.note.createdAt) - new Date(a.note.createdAt);
        if (dt) return dt;
        return String(a.note.id) < String(b.note.id) ? -1 : 1;
      });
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

  function reviewQueue(notes, now, opts) {
    var t = now || Date.now();
    var pool = (opts && opts.includeDemo) ? notes
      : notes.filter(function (n) { return !n.isDemo; });
    var due = pool.filter(function (n) {
      return n.status === "active" && n.question &&
        new Date(n.nextReviewAt).getTime() <= t;
    }).sort(function (a, b) {
      return new Date(a.nextReviewAt) - new Date(b.nextReviewAt);
    });
    var mistakes = pool.filter(function (n) {
      return n.status === "active" && (n.lapses || 0) > 0;
    });
    return { due: due, dueCount: due.length, mistakes: mistakes };
  }

  // --- grounded QA ("查证"): paragraph-level evidence, three states ---
  // status: "evidence" (verbatim paragraph answers) | "related"
  // (same topic, no answering passage) | "none". answered is true only
  // for evidence. Demo notes never count as personal evidence.
  var QUESTION_STOP = ["我们", "你们", "上次", "这次", "为什么", "怎么", "什么",
    "怎么办", "如何", "请问", "是不是", "有没有", "能不能", "的", "了", "吗",
    "呢", "啊", "是", "在", "和", "与", "或", "没", "不", "做", "有"];

  function questionSegments(question) {
    var q = String(question || "").replace(/[？?。！!，,、；;：:\s]/g, " ");
    QUESTION_STOP.forEach(function (w) { q = q.split(w).join(" "); });
    var segs = q.split(/\s+/).filter(function (s) { return s.length >= 2; });
    expandQuery(question).forEach(function (t) {
      // alias expansions are useful recall terms, whole question is not
      if (t !== String(question || "").trim() && t.length >= 2 &&
          segs.indexOf(t) < 0) segs.push(t);
    });
    return segs;
  }

  // Longest substring of seg (len>=2) present in text; "" if none.
  function longestMatch(seg, text) {
    var lower = text.toLowerCase(), s = seg.toLowerCase();
    for (var len = Math.min(s.length, 24); len >= 2; len--) {
      for (var i = 0; i + len <= s.length; i++) {
        var sub = s.slice(i, i + len);
        if (lower.indexOf(sub) >= 0) return sub;
      }
    }
    return "";
  }

  function askQuestion(notes, question, opts) {
    opts = opts || {};
    var pool = notes.filter(function (n) {
      return n.status === "active" && (opts.includeDemo || !n.isDemo);
    });
    var segs = questionSegments(question);
    var evidence = [];
    pool.forEach(function (n) {
      var body = String(n.body || "");
      if (!body.trim() || !segs.length) return;
      var best = null;
      segs.forEach(function (seg) {
        var m = longestMatch(seg, body);
        if (m.length < 2) return;
        // A 2-char match only counts if it is a whole segment/alias,
        // not a fragment of a longer unmatched phrase.
        if (m.length === 2 && seg.length > 3) return;
        var idx = body.toLowerCase().indexOf(m);
        var score = m.length * 10 +
          (n.title.toLowerCase().indexOf(m) >= 0 ? 5 : 0);
        if (!best || score > best.score) best = { match: m, idx: idx, score: score };
      });
      if (!best) return;
      // Expand to the containing sentence plus the next one (the reason
      // usually follows the decision). Excerpt is a verbatim body slice.
      var start = best.idx;
      while (start > 0 && "。！？；\n".indexOf(body[start - 1]) < 0) start--;
      var end = best.idx + best.match.length, sentences = 0;
      while (end < body.length && sentences < 2) {
        if ("。！？；".indexOf(body[end]) >= 0) sentences++;
        else if (body[end] === "\n" && sentences >= 1) break;
        end++;
      }
      var excerpt = body.slice(start, end).trim();
      var lead = body.slice(start, end).indexOf(excerpt);
      evidence.push({
        note: n, score: best.score, excerpt: excerpt,
        start: start + lead, end: start + lead + excerpt.length
      });
    });
    if (WHY_RE.test(String(question || ""))) {
      var terms = subjectTerms(String(question || ""));
      var candidates = pool.filter(function (n) {
        return terms.length && terms.every(function (t) {
          return (n.title + " " + n.body).toLowerCase().indexOf(t) >= 0;
        });
      });
      var reasonCites = candidates.map(function (n) {
        return findReason(n, terms);
      }).filter(Boolean).slice(0, 5).map(function (c, i) {
        c.index = i + 1; return c;
      });
      var relMap = {};
      candidates.forEach(function (n) {
        if (!reasonCites.some(function (c) { return c.noteId === n.id; })) {
          relMap[n.id] = { noteId: n.id, title: n.title,
            source: n.source || "未记录来源",
            reasons: ["主题相关，未确认原因"] };
        }
      });
      var relList = Object.keys(relMap).map(function (k) { return relMap[k]; })
        .slice(0, 5);
      var seedIds = {};
      (reasonCites.length ? reasonCites : relList).forEach(function (x) {
        seedIds[x.noteId] = 1;
      });
      return {
        answered: reasonCites.length > 0,
        status: reasonCites.length ? "evidence"
          : relList.length ? "related" : "none",
        answer: reasonCites.length
          ? reasonCites.map(function (c) {
              return "[" + c.index + "] " + c.excerpt;
            }).join("\n")
          : relList.length ? "找到相关记录，但未找到明确说明原因的原文。"
          : "没有找到相关记录。",
        citations: reasonCites, related: relList,
        connections: neighbours(pool, seedIds).filter(function (x) {
          return !relList.some(function (r) { return r.noteId === x.noteId; });
        })
      };
    }
    evidence.sort(function (a, b) { return b.score - a.score; });
    evidence = evidence.slice(0, 5);
    if (evidence.length) {
      var citations = evidence.map(function (e, i) {
        return { index: i + 1, noteId: e.note.id, title: e.note.title,
                 source: e.note.source || "未记录来源",
                 excerpt: e.excerpt, start: e.start, end: e.end };
      });
      return { answered: true, status: "evidence",
               answer: citations.map(function (c) {
                 return "[" + c.index + "] " + c.excerpt;
               }).join("\n"),
               citations: citations, related: [],
               connections: neighbours(pool, citations.reduce(
                 function (m, c) { m[c.noteId] = 1; return m; }, {})) };
    }
    var seenRel = {}, relHits = searchNotes(pool, question);
    segs.forEach(function (seg) {
      searchNotes(pool, seg).forEach(function (h) {
        if (!seenRel[h.note.id]) { seenRel[h.note.id] = 1; relHits.push(h); }
      });
    });
    var related = relHits.slice(0, 5).map(function (h) {
      return { noteId: h.note.id, title: h.note.title,
               source: h.note.source || "未记录来源", reasons: h.reasons };
    });
    if (related.length) {
      return { answered: false, status: "related",
               answer: "找到相关资料，但没有找到能直接回答的原文依据。",
               citations: [], related: related,
               connections: neighbours(pool, related.reduce(
                 function (m, r) { m[r.noteId] = 1; return m; }, {}))
                 .filter(function (x) {
                   return !related.some(function (r) {
                     return r.noteId === x.noteId;
                   });
                 }) };
    }
    return { answered: false, status: "none",
             answer: "知识库里没有找到依据，无法回答。先把相关材料存进来再问。",
             citations: [], related: [], connections: [] };
  }

  function stats(notes, useEvents, now, reviewAttempts) {
    var t = now || Date.now();
    var personal = notes.filter(function (n) { return !n.isDemo; });
    var active = personal.filter(function (n) { return n.status === "active"; });
    var personalIds = {};
    personal.forEach(function (n) { personalIds[n.id] = 1; });
    var events = (useEvents || []).filter(function (e) {
      return !e.noteId || personalIds[e.noteId];
    });
    var reuseSeen = {}, reuse7d = 0;
    events.forEach(function (e, i) {
      if (t - new Date(e.usedAt).getTime() > 7 * DAY) return;
      var key = e.noteId || ("ev" + i);
      if (!reuseSeen[key]) { reuseSeen[key] = 1; reuse7d++; }
    });
    return {
      total: active.length,
      demo: notes.filter(function (n) { return n.isDemo && n.status === "active"; }).length,
      inbox: personal.filter(function (n) { return n.status === "inbox"; }).length,
      trash: personal.filter(function (n) { return n.status === "trash"; }).length,
      due: reviewQueue(notes, t).dueCount,
      stale: active.filter(function (n) {
        var ref = n.lastCheckedAt || n.createdAt;
        return t - new Date(ref).getTime() > 30 * DAY;
      }).length,
      reuse7d: reuse7d,
      reuseTotal: events.length,
      reviewedToday: (reviewAttempts || []).filter(function (a) {
        return new Date(a.reviewedAt).toDateString() ===
          new Date(t).toDateString();
      }).length
    };
  }

  // Markdown round-trip: frontmatter + body, wikilinks preserved.
  function exportMarkdown(notes, opts) {
    return notes.filter(function (n) {
        return n.status !== "trash" && (opts && opts.includeDemo || !n.isDemo);
      })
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
          "links: " + JSON.stringify(n.links || []),
          "dismissedLinks: " + JSON.stringify(n.dismissedLinks || []),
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

  // --- typed links + AI-suggested associations (local, no external API) ---
  // A suggestion is never a confirmed link: it only becomes one when the
  // user confirms, and confirming never edits the original body text.
  var LINK_TYPES = ["相关", "支持", "反驳", "替代"];

  function typedLinks(note) {
    return Array.isArray(note.links) ? note.links : [];
  }

  function addTypedLink(note, targetTitle, type) {
    if (LINK_TYPES.indexOf(type) < 0) type = "相关";
    note.links = typedLinks(note).filter(function (l) {
      return l.target !== targetTitle;
    });
    note.links.push({ target: targetTitle, type: type });
    return note;
  }

  function removeTypedLink(note, targetTitle) {
    note.links = typedLinks(note).filter(function (l) {
      return l.target !== targetTitle;
    });
    return note;
  }

  function dismissSuggestion(note, targetTitle) {
    note.dismissedLinks = note.dismissedLinks || [];
    if (note.dismissedLinks.indexOf(targetTitle) < 0) {
      note.dismissedLinks.push(targetTitle);
    }
    return note;
  }

  // Rename propagates: [[old]] / [[old|alias]] in every body and typed
  // link targets are rewritten, so no link silently breaks.
  function renameNote(notes, id, newTitle) {
    var note = notes.find(function (n) { return n.id === id; });
    if (!note) throw new Error("note not found: " + id);
    newTitle = String(newTitle || "").trim();
    if (!newTitle) throw new Error("title must not be empty");
    var old = note.title, updated = 0;
    if (old === newTitle) return { note: note, updated: 0 };
    var re = new RegExp("\\[\\[" +
      old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\|[^\\]]*)?\\]\\]", "g");
    notes.forEach(function (n) {
      var before = n.body;
      n.body = String(n.body || "").replace(re, function (m, alias) {
        return "[[" + newTitle + (alias || "") + "]]";
      });
      typedLinks(n).forEach(function (l) {
        if (l.target === old) l.target = newTitle;
      });
      if (n.body !== before) updated++;
    });
    note.title = newTitle;
    note.updatedAt = nowIso();
    return { note: note, updated: updated };
  }

  function bigrams(text) {
    var clean = String(text || "").toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]/g, "");
    var map = {}, total = 0;
    for (var i = 0; i + 2 <= clean.length; i++) {
      var g = clean.slice(i, i + 2);
      map[g] = (map[g] || 0) + 1; total++;
    }
    return { map: map, total: total };
  }

  // Local similarity suggestions with explicit reasons. Max 5, high
  // threshold: when unsure, suggest nothing. Dismissed pairs and
  // already-linked notes never reappear.
  function suggestLinks(note, notes, limit) {
    limit = Math.min(limit || 5, 5);
    var linked = {};
    extractLinks(note.body).forEach(function (t) { linked[t] = 1; });
    typedLinks(note).forEach(function (l) { linked[l.target] = 1; });
    (note.dismissedLinks || []).forEach(function (t) { linked[t] = 1; });
    var mine = bigrams(note.title + " " + note.body);
    var out = [];
    notes.forEach(function (n) {
      if (n.id === note.id || n.status !== "active" || n.isDemo ||
          linked[n.title]) return;
      var theirs = bigrams(n.title + " " + n.body);
      var dot = 0, shared = [];
      Object.keys(mine.map).forEach(function (g) {
        if (theirs.map[g]) {
          dot += mine.map[g] * theirs.map[g];
          shared.push({ g: g, w: mine.map[g] * theirs.map[g] });
        }
      });
      var denom = Math.sqrt(mine.total * theirs.total) || 1;
      var score = dot / denom;
      var reasons = [];
      var sharedTags = (note.tags || []).filter(function (t) {
        return (n.tags || []).indexOf(t) >= 0;
      });
      if (sharedTags.length) {
        score += 0.08 * sharedTags.length;
        reasons.push("共同标签：" + sharedTags.join("、"));
      }
      if (note.topic && note.topic === n.topic && note.topic !== "Inbox") {
        score += 0.05;
        reasons.push("同一领域：" + note.topic);
      }
      shared.sort(function (a, b) { return b.w - a.w; });
      var keywords = [];
      shared.forEach(function (s) {
        if (keywords.length < 3 &&
            !keywords.some(function (k) { return k.indexOf(s.g) >= 0; })) {
          keywords.push(s.g);
        }
      });
      if (keywords.length) reasons.push("共同关键词：" + keywords.join("、"));
      if (score >= 0.12 && reasons.length) {
        out.push({ noteId: n.id, title: n.title,
                   score: Math.round(score * 1000) / 1000, reasons: reasons });
      }
    });
    return out.sort(function (a, b) { return b.score - a.score; })
      .slice(0, limit);
  }

  // "Why" questions need a causal passage, not just a topic match;
  // connections are one-hop wikilink/typed-link neighbours of the
  // cited/related notes — exploration hints, never evidence.
  var WHY_RE = /为什么|为何|原因|理由|怎么会|\bwhy\b/i;
  var CAUSAL_RE = /因为|由于|原因(?:是|在于|为|[:：])|理由(?:是|为|[:：])|导致|所以|考虑到|受限于|为了|\bbecause\b|\bdue to\b/i;
  var UNKNOWN_RE = /原因不明|原因未知|尚不清楚|待确认|未记录原因|没有记录原因|原因是[？?]|原因是什么|原因是未知|原因是待定/;

  function subjectTerms(q) {
    return q.toLowerCase().replace(/[？?！!，,。:：]/g, " ")
      .replace(/我们|你们|上次|这次|为什么|为何|请问|是什么|原因|理由|怎么会|决定|暂缓|取消|推迟|延期|没做|不做|没有做|\b(?:why|was|is|did|the|we|a|an)\b/gi, " ")
      .split(/\s+|的/).filter(function (t) { return t.length >= 2; });
  }

  function findReason(note, terms) {
    var body = String(note.body || "");
    var parts = Array.from(body.matchAll(/[^。！？!?；;\n]+[。！？!?；;]?/gu));
    for (var i = 0; i < parts.length; i++) {
      var hit = parts[i], s = hit[0];
      if (!terms.length || !terms.every(function (t) {
        return s.toLowerCase().indexOf(t) >= 0;
      })) continue;
      var end = hit.index + s.length;
      if (!CAUSAL_RE.test(s)) {
        var next = parts[i + 1];
        if (!next || next.index !== end ||
            !/^\s*(原因|理由|因为|由于|考虑到|受限于|为了|because\b|due to\b)/i.test(next[0])) continue;
        end += next[0].length;
      }
      var excerpt = body.slice(hit.index, end);
      var cue = excerpt.match(CAUSAL_RE);
      if (!cue || UNKNOWN_RE.test(excerpt) || /[？?]/.test(excerpt) ||
          excerpt.length > 700 ||
          excerpt.slice(cue.index + cue[0].length)
            .replace(/[\s。！；:：.]/g, "").length < 2) continue;
      return { noteId: note.id, title: note.title,
               source: note.source || "未记录来源", excerpt: excerpt,
               start: hit.index, end: end };
    }
    return null;
  }

  function neighbours(pool, seedIds) {
    var byTitle = {}, ambiguous = {}, edges = {};
    pool.forEach(function (n) {
      if (byTitle[n.title]) ambiguous[n.title] = 1;
      byTitle[n.title] = n;
    });
    function emit(from, to, type) {
      if (from.id === to.id ||
          !!seedIds[from.id] === !!seedIds[to.id]) return;
      var out = !!seedIds[from.id];
      var other = out ? to : from, via = out ? from : to;
      if (!edges[other.id]) {
        edges[other.id] = {
          noteId: other.id, title: other.title,
          source: other.source || "未记录来源",
          viaId: via.id, viaTitle: via.title,
          direction: out ? "out" : "in", type: type,
          reasons: [(out ? "引用自：" : "反向引用：") + via.title + " · " + type]
        };
      }
    }
    pool.forEach(function (n) {
      var links = typedLinks(n).concat(
        extractLinks(n.body).map(function (t) {
          return { target: t, type: "wiki" };
        }));
      links.forEach(function (link) {
        var title = String(link.target || "").split(/[|#]/)[0].trim();
        if (!title || ambiguous[title]) return;
        var to = byTitle[title];
        if (to) emit(n, to, link.type || "相关");
      });
    });
    return Object.keys(edges).map(function (k) { return edges[k]; })
      .slice(0, 5);
  }

  function personalLinks(note, notes, limit) {
    if (note.status !== "active") return [];
    return suggestLinks(note, notes.filter(function (x) {
      return x.status === "active" && !!x.isDemo === !!note.isDemo;
    }), limit);
  }

  var api = {
    DAY: DAY, ALIASES: ALIASES, createNote: createNote, escapeHtml: escapeHtml,
    extractLinks: extractLinks, backlinks: backlinks, expandQuery: expandQuery,
    searchNotes: searchNotes, highlight: highlight, suggestCapture: suggestCapture,
    gradeReview: gradeReview, reviewQueue: reviewQueue, askQuestion: askQuestion,
    stats: stats, exportMarkdown: exportMarkdown, importMarkdown: importMarkdown,
    exportJSON: exportJSON, importJSON: importJSON,
    LINK_TYPES: LINK_TYPES, typedLinks: typedLinks,
    addTypedLink: addTypedLink, removeTypedLink: removeTypedLink,
    dismissSuggestion: dismissSuggestion,
    renameNote: renameNote, suggestLinks: suggestLinks,
    personalLinks: personalLinks, neighbours: neighbours
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SecondBrainCore = api;
})(typeof window !== "undefined" ? window : globalThis);
