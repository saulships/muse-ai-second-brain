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
      path: input.path ? String(input.path) : "",
      body: String(input.body || ""),
      topic: String(input.topic || "未分类"),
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
      lapses: input.lapses || 0,
      reuseCount: Number(input.reuseCount || 0) || 0,
      // Fields this model does not know about (e.g. an older export's
      // level / reuseCount / lastGrade) are kept verbatim and round-trip
      // through Markdown and JSON export instead of being dropped.
      extra: input.extra && typeof input.extra === "object" ? input.extra : {}
    };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;",
               '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // [[Target]] / [[Target|别名]] / [[Target#标题]] / [[Target#^块ID|别名]] / ![[嵌入]]
  function parseWikilink(inner) {
    var s = String(inner || ""), alias = "", heading = "", block = "";
    var pi = s.indexOf("|");
    if (pi >= 0) { alias = s.slice(pi + 1).trim(); s = s.slice(0, pi); }
    var hi = s.indexOf("#");
    if (hi >= 0) {
      var frag = s.slice(hi + 1).trim();
      s = s.slice(0, hi);
      if (frag.charAt(0) === "^") block = frag.slice(1).trim();
      else heading = frag;
    }
    return { target: s.trim(), alias: alias, heading: heading, block: block };
  }

  // Unique link targets in reading order. Aliases, headings and block ids
  // resolve to the note they point at, exactly like Obsidian.
  function extractLinks(body) {
    var out = [], seen = {};
    extractLinkDetails(body).forEach(function (l) {
      if (!seen[l.target]) { seen[l.target] = true; out.push(l.target); }
    });
    return out;
  }

  function backlinks(notes, title) {
    return notes.filter(function (n) {
      return n.status === "active" && n.title !== title &&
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
          "reuseCount: " + (n.reuseCount || 0),
          "extra: " + JSON.stringify(n.extra || {}),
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
    var seen = {}, usedIds = {};
    (existing || []).forEach(function (n) { seen[n.title] = true; usedIds[n.id] = true; });
    var added = [], skipped = 0;
    incoming.forEach(function (raw) {
      if (seen[raw.title]) { skipped++; return; }
      seen[raw.title] = true;
      var note = normalizeIncoming(raw, now);
      // Keep the original id when it is free so an import stays traceable;
      // never collide with a note already in the library.
      if (!note.id || usedIds[note.id]) note.id = uid("note");
      usedIds[note.id] = true;
      added.push(note);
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

  // Rename propagates: [[old]] / [[old|alias]] / [[old#heading]] / ![[old]] in
  // every body, typed link targets and dismissed suggestions are rewritten,
  // so no link silently breaks. Pass { updateLinks: false } to rename only
  // the note and leave the old links pointing at a title that no longer
  // exists (Obsidian's "不做更新").
  function renameNote(notes, id, newTitle, opts) {
    opts = opts || {};
    var note = notes.find(function (n) { return n.id === id; });
    if (!note) throw new Error("note not found: " + id);
    newTitle = String(newTitle || "").trim();
    if (!newTitle) throw new Error("title must not be empty");
    var old = note.title, updatedIds = [], links = 0;
    if (old === newTitle) {
      return { note: note, updated: 0, links: 0, files: 0, updatedIds: [] };
    }
    if (opts.updateLinks !== false) {
      var esc = old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Only an exact title match: renaming "A" must never touch "AB".
      var re = new RegExp("(!?)\\[\\[" + esc +
        "((?:#[^\\]|\\n]*)?(?:\\|[^\\]\\n]*)?)\\]\\]", "g");
      notes.forEach(function (n) {
        var count = 0;
        n.body = String(n.body || "").replace(re, function (m, bang, tail) {
          count++;
          return bang + "[[" + newTitle + tail + "]]";
        });
        typedLinks(n).forEach(function (l) {
          if (l.target === old) { l.target = newTitle; count++; }
        });
        if (Array.isArray(n.dismissedLinks)) {
          n.dismissedLinks = n.dismissedLinks.map(function (t) {
            return t === old ? newTitle : t;
          });
        }
        if (count) { updatedIds.push(n.id); links += count; }
      });
    }
    note.title = newTitle;
    note.updatedAt = nowIso();
    return {
      note: note, updated: updatedIds.length, files: updatedIds.length,
      links: links, updatedIds: updatedIds
    };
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
      if (note.topic && note.topic === n.topic && note.topic !== "未分类" && note.topic !== "Inbox") {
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

  /* ==================================================================
   * v0.3 — editing, real search, graph, health, rendering.
   * Everything above stays untouched so v0.2 behaviour and its tests
   * keep passing; the client and the published actions use these.
   * ================================================================== */

  function toIso(value, fallback) {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "number") return new Date(value).toISOString();
    var d = new Date(value);
    return isNaN(d.getTime()) ? fallback : d.toISOString();
  }

  // Older exports keep relations under `links`, newer ones under
  // `typedLinks`. Merge both so neither source is silently dropped.
  function mergeLinks(a, b) {
    var out = [], seen = {};
    [a, b].forEach(function (list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (l) {
        if (!l || !l.target) return;
        var key = String(l.target) + "\u0000" + String(l.type || "相关");
        if (seen[key]) return;
        seen[key] = true;
        out.push({ target: String(l.target), type: l.type || "相关" });
      });
    });
    return out;
  }

  // Map foreign / legacy records (older exports use star, dueAt, checkedAt,
  // typedLinks) onto the Space model. Unknown fields are never dropped:
  // they are kept under `extra` and round-trip through export/import.
  function normalizeIncoming(raw, now) {
    raw = raw || {};
    var base = createNote({}, now);
    var n = createNote({
      id: raw.id,
      title: raw.title,
      body: raw.body,
      topic: raw.topic,
      tags: raw.tags,
      source: raw.source,
      sourceType: raw.sourceType || raw.source_type,
      question: raw.question,
      answer: raw.answer,
      favorite: raw.favorite !== undefined ? raw.favorite : raw.star,
      isDemo: raw.isDemo || raw.is_demo,
      status: ["inbox", "active", "trash"].indexOf(raw.status) >= 0 ? raw.status : "active",
      createdAt: toIso(raw.createdAt, base.createdAt),
      updatedAt: toIso(raw.updatedAt, base.updatedAt),
      lastCheckedAt: toIso(raw.lastCheckedAt || raw.checkedAt, null),
      nextReviewAt: toIso(raw.nextReviewAt || raw.dueAt, base.nextReviewAt),
      reviewCount: raw.reviewCount,
      lapses: raw.lapses,
      reuseCount: raw.reuseCount,
      links: mergeLinks(raw.links, raw.typedLinks),
      dismissedLinks: raw.dismissedLinks,
      extra: raw.extra
    }, now);
    var known = {
      id: 1, title: 1, body: 1, topic: 1, tags: 1, source: 1, sourceType: 1,
      source_type: 1, question: 1, answer: 1, favorite: 1, star: 1, isDemo: 1,
      is_demo: 1, status: 1, createdAt: 1, updatedAt: 1, lastCheckedAt: 1,
      checkedAt: 1, nextReviewAt: 1, dueAt: 1, reviewCount: 1, lapses: 1,
      reuseCount: 1, links: 1, typedLinks: 1, dismissedLinks: 1, extra: 1
    };
    Object.keys(raw).forEach(function (k) {
      if (known[k]) return;
      if (raw[k] === undefined || raw[k] === null || raw[k] === "") return;
      n.extra[k] = raw[k];
    });
    return n;
  }

  // Wikilinks with alias / heading / block / embed / inline type, plus the
  // source line and the paragraph around it, so the UI can show context
  // (Obsidian style: snippet first, "show more context" on demand).
  function extractLinkDetails(body) {
    var out = [];
    var lines = String(body || "").split(/\r?\n/);
    var paraOf = [], cur = [], curStart = 0;
    function flush() {
      if (!cur.length) return;
      var text = cur.join("\n");
      for (var k = 0; k < cur.length; k++) paraOf[curStart + k] = text;
      cur = [];
    }
    lines.forEach(function (l, i) {
      if (!l.trim()) { flush(); return; }
      if (!cur.length) curStart = i;
      cur.push(l);
    });
    flush();

    lines.forEach(function (line, li) {
      var typed = line.match(/^\s*(?:[-*+]\s*)?!?\[\[[^\[\]\n]+\]\]\s*`([^`]+)`\s*$/);
      var type = typed ? typed[1].trim() : null;
      var re = /(!?)\[\[([^\[\]\n]+)\]\]/g, m;
      while ((m = re.exec(line)) !== null) {
        var p = parseWikilink(m[2]);
        if (!p.target) continue;
        out.push({
          target: p.target, alias: p.alias, heading: p.heading, block: p.block,
          embed: m[1] === "!", type: type, raw: m[0], line: li, col: m.index,
          context: line.trim().slice(0, 200),
          para: String(paraOf[li] || line).slice(0, 1200)
        });
      }
    });
    return out;
  }

  function degreeMap(notes) {
    var active = notes.filter(function (n) { return n.status === "active"; });
    var byTitle = {}, ambiguous = {};
    active.forEach(function (n) {
      if (byTitle[n.title]) ambiguous[n.title] = true;
      byTitle[n.title] = n;
    });
    var out = {}, inn = {}, broken = {};
    active.forEach(function (n) {
      var links = extractLinkDetails(n.body)
        .map(function (l) { return { target: l.target, type: l.type || "wiki" }; })
        .concat(typedLinks(n).map(function (l) { return { target: l.target, type: l.type }; }));
      links.forEach(function (l) {
        var to = byTitle[l.target];
        if (!to || to === n || ambiguous[l.target]) {
          (broken[n.id] = broken[n.id] || []).push(l.target);
          return;
        }
        (out[n.id] = out[n.id] || {})[to.id] = true;
        (inn[to.id] = inn[to.id] || {})[n.id] = true;
      });
    });
    return { out: out, inn: inn, broken: broken, byTitle: byTitle, ambiguous: ambiguous };
  }

  // Backlinks grouped by source note (Obsidian's "链接当前文件" pane): every
  // mention is kept, not just the first one, so the UI can show a card per
  // mention with its own context.
  function backlinkDetails(notes, note) {
    var out = [];
    notes.forEach(function (n) {
      if (n === note || n.status !== "active") return;
      var details = extractLinkDetails(n.body).filter(function (l) { return l.target === note.title; });
      var typed = typedLinks(n).filter(function (l) { return l.target === note.title; });
      if (!details.length && !typed.length) return;
      out.push({
        note: n,
        type: (typed[0] && typed[0].type) || (details[0] && details[0].type) || "wiki",
        context: (details[0] && details[0].context) || "",
        count: details.length + typed.length,
        mentions: details.map(function (l) {
          return {
            context: l.context, para: l.para, line: l.line, raw: l.raw,
            alias: l.alias, heading: l.heading, block: l.block, embed: l.embed,
            type: l.type
          };
        }),
        typed: typed.map(function (l) { return { type: l.type }; })
      });
    });
    return out;
  }

  // Titles mentioned in plain text but never linked — one tap turns them
  // into real wikilinks (Obsidian calls these unlinked mentions). One entry
  // per occurrence, and an occurrence that already sits inside a wikilink
  // is not counted, so a note can be linked one mention at a time.
  function unlinkedMentions(notes, note, limit) {
    var out = [], t = String(note.title || "").trim();
    if (t.length < 2) return out;
    notes.forEach(function (n) {
      if (n === note || n.status !== "active" || !n.body) return;
      var body = String(n.body);
      if (body.indexOf(t) < 0) return;
      if (typedLinks(n).some(function (l) { return l.target === t; })) return;
      var spans = [], re = /!?\[\[[^\[\]\n]+\]\]/g, m;
      while ((m = re.exec(body)) !== null) spans.push([m.index, m.index + m[0].length]);
      var from = 0, idx;
      while ((idx = body.indexOf(t, from)) >= 0) {
        var end = idx + t.length;
        var inLink = spans.some(function (s) { return idx >= s[0] && end <= s[1]; });
        if (!inLink) {
          out.push({
            note: n,
            index: idx,
            line: body.slice(0, idx).split(/\r?\n/).length - 1,
            context: body.slice(Math.max(0, idx - 60), end + 80)
              .replace(/\s+/g, " ").trim()
          });
        }
        from = end;
      }
    });
    return limit ? out.slice(0, limit) : out;
  }

  // Wrap one plain-text occurrence (or every occurrence) into a wikilink.
  function linkMention(body, target, index) {
    var s = String(body || ""), t = String(target || "");
    if (!t || s.indexOf(t) < 0) return { body: s, changed: 0 };
    if (index === undefined || index === null) {
      var parts = s.split(t);
      return { body: parts.join("[[" + t + "]]"), changed: parts.length - 1 };
    }
    var i = s.indexOf(t, Number(index) || 0);
    if (i < 0) return { body: s, changed: 0 };
    return {
      body: s.slice(0, i) + "[[" + t + "]]" + s.slice(i + t.length),
      changed: 1
    };
  }

  // Other notes whose title appears in this note as plain text — Obsidian's
  // "当前笔记中潜在的链接".
  function potentialLinks(note, notes, limit) {
    var body = String(note.body || ""), out = [];
    if (!body) return out;
    var linked = {};
    extractLinkDetails(body).forEach(function (l) { linked[l.target] = true; });
    typedLinks(note).forEach(function (l) { linked[l.target] = true; });
    notes.forEach(function (n) {
      if (n === note || n.status !== "active") return;
      var t = String(n.title || "").trim();
      if (t.length < 2 || linked[t]) return;
      var idx = body.indexOf(t);
      if (idx < 0) return;
      out.push({
        note: n, title: t, index: idx, count: body.split(t).length - 1,
        context: body.slice(Math.max(0, idx - 40), idx + t.length + 60)
          .replace(/\s+/g, " ").trim()
      });
    });
    out.sort(function (a, b) {
      return b.count - a.count || String(a.title).localeCompare(String(b.title));
    });
    return limit ? out.slice(0, limit) : out;
  }

  // How many files / links a rename would touch (Obsidian's "更新链接" dialog).
  function linkRefs(notes, title) {
    var files = 0, links = 0, byNote = [], t = String(title || "");
    notes.forEach(function (n) {
      if (n.status !== "active") return;
      var hits = extractLinkDetails(n.body).filter(function (l) { return l.target === t; }).length;
      var typed = typedLinks(n).filter(function (l) { return l.target === t; }).length;
      if (!hits && !typed) return;
      files++; links += hits + typed;
      byNote.push({ id: n.id, title: n.title, count: hits + typed });
    });
    return { files: files, links: links, byNote: byNote };
  }

  function tokenize(text) {
    var s = String(text || "").toLowerCase(), out = [];
    var words = s.match(/[a-z0-9_]+/g);
    if (words) out = out.concat(words);
    var cjk = s.match(/[\u4e00-\u9fff]+/g);
    if (cjk) {
      cjk.forEach(function (run) {
        if (run.length === 1) { out.push(run); return; }
        for (var i = 0; i + 2 <= run.length; i++) out.push(run.slice(i, i + 2));
      });
    }
    return out;
  }

  // Search syntax: free text plus tag:x topic:y is:star|orphan|stale|
  // empty and -tag:x to exclude.
  function parseQuery(query) {
    var f = { text: "", tags: [], topics: [], is: [], notTags: [] };
    var rest = [];
    String(query || "").split(/\s+/).forEach(function (p) {
      var m;
      if ((m = p.match(/^tag:(.+)$/i))) f.tags.push(m[1].replace(/^#/, ""));
      else if ((m = p.match(/^topic:(.+)$/i))) f.topics.push(m[1]);
      else if ((m = p.match(/^is:(.+)$/i))) f.is.push(m[1].toLowerCase());
      else if ((m = p.match(/^-tag:(.+)$/i))) f.notTags.push(m[1].replace(/^#/, ""));
      else if (p) rest.push(p);
    });
    f.text = rest.join(" ").trim();
    return f;
  }

  function expandTerms(text) {
    var out = [], seen = {};
    function add(term, weight, label) {
      var t = String(term || "").toLowerCase().trim();
      if (!t || seen[t]) return;
      seen[t] = 1;
      out.push({ term: t, weight: weight, label: label || "" });
    }
    tokenize(text).forEach(function (t) { add(t, 1, ""); });
    var low = String(text || "").toLowerCase();
    Object.keys(ALIASES).forEach(function (k) {
      if (low.indexOf(k.toLowerCase()) < 0) return;
      ALIASES[k].forEach(function (a) {
        tokenize(a).forEach(function (t) { add(t, 0.7, k); });
      });
    });
    return out;
  }

  function buildDoc(n) {
    var fields = [
      [n.title, 3], [(n.tags || []).join(" "), 2], [n.topic, 2],
      [n.question || "", 2], [n.answer || "", 1], [n.source || "", 1], [n.body || "", 1]
    ];
    var tf = {}, len = 0;
    fields.forEach(function (f) {
      tokenize(f[0]).forEach(function (t) { tf[t] = (tf[t] || 0) + f[1]; len += f[1]; });
    });
    return { note: n, tf: tf, len: len };
  }

  function snippetOf(note, hit) {
    var body = String(note.body || ""), low = body.toLowerCase(), idx = -1;
    hit.forEach(function (t) {
      var i = low.indexOf(t.term);
      if (i >= 0 && (idx < 0 || i < idx)) idx = i;
    });
    if (idx < 0) idx = 0;
    var start = Math.max(0, idx - 50);
    return (start > 0 ? "…" : "") +
      body.slice(start, start + 160).replace(/\s+/g, " ").trim() +
      (start + 160 < body.length ? "…" : "");
  }

  // BM25 over weighted fields with filter syntax, hit reasons and snippets.
  function searchAdvanced(notes, query, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var f = parseQuery(query);
    var deg = degreeMap(notes);
    var want = opts.status || "active";
    var pool = notes.filter(function (n) {
      if (want === "all") {
        if (n.status === "trash" && !opts.includeTrash) return false;
      } else if (n.status !== want) return false;
      if (opts.topic && n.topic !== opts.topic) return false;
      if (opts.tag && (n.tags || []).indexOf(opts.tag) < 0) return false;
      if (opts.scope === "personal" && n.isDemo) return false;
      if (opts.scope === "demo" && !n.isDemo) return false;
      if (f.tags.length && !f.tags.every(function (t) {
        return (n.tags || []).some(function (x) { return x.toLowerCase() === t.toLowerCase(); });
      })) return false;
      if (f.notTags.length && f.notTags.some(function (t) {
        return (n.tags || []).some(function (x) { return x.toLowerCase() === t.toLowerCase(); });
      })) return false;
      if (f.topics.length && !f.topics.some(function (t) {
        return (n.topic || "").toLowerCase() === t.toLowerCase();
      })) return false;
      for (var i = 0; i < f.is.length; i++) {
        var flag = f.is[i];
        if (flag === "star" && !n.favorite) return false;
        if (flag === "orphan" && ((deg.out[n.id] ? Object.keys(deg.out[n.id]).length : 0) +
            (deg.inn[n.id] ? Object.keys(deg.inn[n.id]).length : 0)) > 0) return false;
        if (flag === "stale" &&
            (now - new Date(n.lastCheckedAt || n.createdAt).getTime()) <= 30 * DAY) return false;
        if (flag === "empty" && String(n.body || "").trim()) return false;
      }
      return true;
    });

    if (!f.text) {
      var recent = pool.slice().sort(function (a, b) {
        return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt);
      }).map(function (n) {
        return {
          note: n, score: 0, reasons: [], terms: [],
          snippet: String(n.body || "").replace(/[#*`>\-\[\]]/g, "")
            .replace(/\s+/g, " ").trim().slice(0, 140)
        };
      });
      return opts.limit ? recent.slice(0, opts.limit) : recent;
    }

    var terms = expandTerms(f.text);
    var docs = pool.map(buildDoc);
    var N = docs.length || 1, df = {}, totalLen = 0;
    docs.forEach(function (d) {
      totalLen += d.len;
      Object.keys(d.tf).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
    });
    var avgdl = totalLen / N || 1, k1 = 1.2, b = 0.75;
    var phrase = f.text.toLowerCase();
    var results = [];
    docs.forEach(function (d) {
      var score = 0, hit = [];
      terms.forEach(function (t) {
        var freq = d.tf[t.term];
        if (!freq) return;
        var n = df[t.term] || 0;
        var idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += t.weight * idf * (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * d.len / avgdl));
        hit.push(t);
      });
      if (!hit.length) return;
      var n = d.note, reasons = [];
      var hay = (n.title + "\n" + (n.tags || []).join(" ") + "\n" + n.topic + "\n" + n.body).toLowerCase();
      if (phrase.length >= 2 && hay.indexOf(phrase) >= 0) {
        score += 8; reasons.push("包含完整短语「" + f.text + "」");
      }
      if (n.title.toLowerCase().indexOf(phrase) >= 0) { score += 6; reasons.push("标题命中"); }
      var best = hit.slice().sort(function (x, y) { return y.weight - x.weight; })[0];
      if ((n.tags || []).some(function (x) { return x.toLowerCase().indexOf(best.term) >= 0; })) {
        reasons.push("标签命中「" + best.term + "」");
      } else if (String(n.question || "").toLowerCase().indexOf(best.term) >= 0) {
        reasons.push("回忆题命中「" + best.term + "」");
      } else if (String(n.body || "").toLowerCase().indexOf(best.term) >= 0) {
        reasons.push("正文命中「" + best.term + "」");
      }
      if (best.label) reasons.push("症状扩展：" + best.label);
      results.push({
        note: n, score: Math.round(score * 100) / 100,
        reasons: reasons.slice(0, 3),
        terms: hit.slice(0, 8).map(function (t) { return t.term; }),
        snippet: snippetOf(n, hit)
      });
    });
    results.sort(function (a, b2) { return b2.score - a.score; });
    return opts.limit ? results.slice(0, opts.limit) : results;
  }

  function listTopics(notes) {
    var m = {};
    notes.forEach(function (n) {
      if (n.status !== "active") return;
      m[n.topic] = (m[n.topic] || 0) + 1;
    });
    return Object.keys(m).sort().map(function (t) { return { name: t, count: m[t] }; });
  }

  function listTags(notes) {
    var m = {};
    notes.forEach(function (n) {
      if (n.status !== "active") return;
      (n.tags || []).forEach(function (t) { m[t] = (m[t] || 0) + 1; });
    });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || a.localeCompare(b); })
      .map(function (t) { return { name: t, count: m[t] }; });
  }

  // Graph payload for the client: nodes carry degree / orphan flags,
  // edges carry the relation type. Modelled on Obsidian's graph data:
  //  - unresolved wiki links become virtual nodes (type "unresolved") that
  //    are hollow in the renderer; hideUnresolved drops them, showOrphans=false
  //    drops degree-0 notes.
  //  - a local graph around one note follows Obsidian's m$(): forward links,
  //    backward links and neighbour interlinks are three separate switches,
  //    jumps 1..5, the focus note weighs 30 and the weight falls linearly to 0
  //    by the last hop. Without localInterlinks only the BFS tree edges remain.
  function graphData(notes, opts) {
    opts = opts || {};
    var allPool = notes.filter(function (n) {
      if (n.status !== "active") return false;
      if (!opts.includeDemo && n.isDemo) return false;
      return true;
    });
    var pool = allPool;
    if (!opts.center) {
      if (opts.topic) pool = pool.filter(function (n) { return n.topic === opts.topic; });
      if (opts.tag) pool = pool.filter(function (n) { return (n.tags || []).indexOf(opts.tag) >= 0; });
    }
    var filtered = !opts.center && !!(opts.topic || opts.tag);
    var showUnresolved = !opts.hideUnresolved && !filtered;

    // Obsidian resolves links by vault path, not display title:
    // case-insensitive, optional .md, relative links against the source folder,
    // and ambiguous names prefer the same folder then the shortest path.
    function vaultPath(p) {
      var s = String(p || "").trim().replace(/\\/g, "/");
      s = s.replace(/^\/+/, "").replace(/\/+/g, "/");
      return /\.md$/i.test(s) ? s.slice(0, -3) : s;
    }
    var pathByNote = {}, pathIndex = {}, baseIndex = {};
    allPool.forEach(function (n) {
      var np = vaultPath(n.path || n.filePath || n.title || "");
      var key = np.toLowerCase();
      pathByNote[String(n.id)] = np;
      if (!pathIndex[key]) pathIndex[key] = [];
      pathIndex[key].push(n);
      var base = key.slice(key.lastIndexOf("/") + 1);
      if (!baseIndex[base]) baseIndex[base] = [];
      baseIndex[base].push(n);
    });
    function dirOf(key) { var i = key.lastIndexOf("/"); return i < 0 ? "" : key.slice(0, i); }
    function pickPath(list, sourceKey) {
      if (!list || !list.length) return null;
      var sdir = dirOf(sourceKey);
      var best = null, bestSame = 1, bestLen = 0, bestKey = "";
      list.forEach(function (n) {
        var k = (pathByNote[String(n.id)] || "").toLowerCase();
        var same = sdir && dirOf(k) === sdir ? 0 : 1;
        if (!best || same < bestSame || (same === bestSame &&
            (k.length < bestLen || (k.length === bestLen && k < bestKey)))) {
          best = n; bestSame = same; bestLen = k.length; bestKey = k;
        }
      });
      return best;
    }
    function resolveBySuffix(tkey, sourceKey) {
      if (tkey.indexOf("/") < 0) return pickPath(baseIndex[tkey], sourceKey);
      var list = [];
      Object.keys(pathIndex).forEach(function (k) {
        if (k === tkey || k.slice(-(tkey.length + 1)) === "/" + tkey) {
          list = list.concat(pathIndex[k]);
        }
      });
      return pickPath(list, sourceKey);
    }
    function resolveLink(rawTarget, sourceNote) {
      var s = String(rawTarget || "").trim().replace(/\\/g, "/");
      if (!s) return null;
      var sourceKey = (pathByNote[String(sourceNote.id)] || String(sourceNote.title || "")).toLowerCase();
      if (s.indexOf("./") === 0 || s.indexOf("../") === 0) {
        var parts = dirOf(sourceKey) ? dirOf(sourceKey).split("/") : [];
        s.split("/").forEach(function (seg) {
          if (!seg || seg === ".") return;
          if (seg === "..") parts.pop(); else parts.push(seg);
        });
        s = parts.join("/");
      } else {
        s = s.replace(/^\/+/, "");
      }
      var tkey = vaultPath(s).toLowerCase();
      if (!tkey) return null;
      return resolveBySuffix(tkey, sourceKey);
    }

    // Virtual nodes: a link target with no active note at that path.
    var unresolved = {};
    function unresolvedId(title) { return "unresolved:" + title; }
    function touchUnresolved(title) {
      if (!unresolved[title]) {
        unresolved[title] = {
          id: unresolvedId(title), title: title, type: "unresolved",
          topic: "", tags: [], favorite: false, orphan: false, deg: 0, weight: 0
        };
      }
      return unresolved[title];
    }

    var visible = {};
    pool.forEach(function (n) { visible[String(n.id)] = true; });
    var edges = [], seen = {};
    pool.forEach(function (n) {
      // Obsidian's graph reads resolvedLinks/unresolvedLinks: wiki links and
      // embeds only. Typed card relations never become graph edges.
      extractLinkDetails(n.body).forEach(function (l) {
        var to = resolveLink(l.target, n);
        var targetId = null;
        if (to) {
          targetId = String(to.id);
          if (!visible[targetId]) return;
        } else {
          if (!showUnresolved) return;
          var ut = vaultPath(String(l.target || "").trim().replace(/\\/g, "/").replace(/^\/+/, ""));
          if (!ut) return;
          targetId = touchUnresolved(ut).id;
        }
        var key = String(n.id) + "→" + targetId;
        if (seen[key]) return;
        seen[key] = true;
        edges.push({ source: String(n.id), target: targetId, type: "wiki" });
      });
    });

    var notesById = {};
    pool.forEach(function (n) { notesById[String(n.id)] = n; });
    var kept = null, weights = null, outEdges = edges;

    if (opts.center) {
      var centerId = String(opts.center);
      var jumps = Math.max(1, Math.min(5, opts.depth || 1));
      var fore = opts.localForelinks !== false;
      var back = opts.localBacklinks !== false;
      var inter = !!opts.localInterlinks;
      kept = {};
      weights = {};
      var hopOf = {};
      var traversed = {};
      kept[centerId] = true;
      hopOf[centerId] = 0;
      weights[centerId] = 30;
      for (var hop = 1; hop <= jumps; hop++) {
        var added = [], temp = {};
        edges.forEach(function (e) {
          var key = e.source + "→" + e.target;
          if (fore && kept[e.source] && !kept[e.target]) {
            traversed[key] = true;
            if (!temp[e.target]) { temp[e.target] = true; added.push(e.target); }
          } else if (back && kept[e.target] && !kept[e.source]) {
            traversed[key] = true;
            if (!temp[e.source]) { temp[e.source] = true; added.push(e.source); }
          }
        });
        added.forEach(function (id) {
          kept[id] = true;
          hopOf[id] = hop;
          weights[id] = 30 - (30 / jumps) * hop;
        });
      }
      if (inter) {
        outEdges = edges.filter(function (e) { return kept[e.source] && kept[e.target]; });
      } else {
        outEdges = edges.filter(function (e) { return traversed[e.source + "→" + e.target]; });
      }
      pool = pool.filter(function (n) { return kept[String(n.id)]; });
    }

    var deg = {}, linked = {};
    outEdges.forEach(function (e) {
      // Obsidian's weight counts forward + reverse keys, so a self link adds 2;
      // orphan connectivity ignores self links and still requires another node.
      deg[e.source] = (deg[e.source] || 0) + 1;
      deg[e.target] = (deg[e.target] || 0) + 1;
      if (e.source !== e.target) {
        linked[e.source] = true;
        linked[e.target] = true;
      }
    });

    var nodes = [];
    pool.forEach(function (n) {
      var id = String(n.id);
      nodes.push({
        id: id, title: n.title, topic: n.topic, tags: n.tags || [],
        deg: deg[id] || 0, favorite: !!n.favorite, orphan: !linked[id],
        type: "note", weight: weights ? (weights[id] || 0) : 0
      });
    });
    Object.keys(unresolved).forEach(function (title) {
      var u = unresolved[title];
      if (!kept || kept[u.id]) nodes.push(u);
    });
    // Attach degrees + weights of unresolved nodes only after they exist in the list.
    nodes.forEach(function (n) {
      if (n.type === "unresolved") {
        n.deg = deg[n.id] || 0;
        n.orphan = !linked[n.id];
        if (weights) n.weight = weights[n.id] || 0;
      }
    });
    if (opts.center && !nodes.some(function (n) { return n.id === String(opts.center); })) {
      // Focus note is outside the pool (trashed / missing): Obsidian still
      // builds a stub focus node with weight 30 before filtering orphans.
      nodes.unshift({
        id: String(opts.center), title: "", topic: "", tags: [], deg: 0,
        favorite: false, orphan: true, type: "note", weight: 30
      });
    }
    if (opts.showOrphans === false) {
      // Obsidian's showOrphans filter applies uniformly, including the local
      // focus node: a node survives only with an edge to another kept node.
      var present = {};
      nodes.forEach(function (n) { present[n.id] = true; });
      var connected = {};
      outEdges.forEach(function (e) {
        if (e.source !== e.target && present[e.source] && present[e.target]) {
          connected[e.source] = true;
          connected[e.target] = true;
        }
      });
      nodes = nodes.filter(function (n) { return !!connected[n.id]; });
    }
    var keptIds = {};
    nodes.forEach(function (n) { keptIds[n.id] = true; });
    return {
      nodes: nodes,
      edges: outEdges.filter(function (e) {
        return keptIds[e.source] && keptIds[e.target];
      }).map(function (e) {
        return { source: e.source, target: e.target, type: e.type };
      })
    };
  }

  // v0.6 — whole-library link index behind the 双链 page. One pass over every
  // active note: unique outgoing targets, incoming sources, mention counts,
  // unresolved targets and orphans. Pure data, safe to publish as an action.
  function linkReport(notes) {
    var pool = notes.filter(function (n) { return n.status === "active"; });
    var byTitle = {};
    pool.forEach(function (n) { byTitle[n.title] = n; });
    var info = {}, details = {};
    pool.forEach(function (n) {
      var ds = extractLinkDetails(n.body);
      details[n.id] = ds;
      var seen = {}, out = [];
      ds.forEach(function (l) {
        if (!seen[l.target]) {
          seen[l.target] = {
            target: l.target, count: 0, exists: !!byTitle[l.target],
            topic: byTitle[l.target] ? (byTitle[l.target].topic || "") : ""
          };
          out.push(seen[l.target]);
        }
        seen[l.target].count++;
      });
      info[n.id] = {
        out: out, typed: typedLinks(n).length, mentions: ds.length,
        inSources: [], inMentions: 0
      };
    });
    pool.forEach(function (n) {
      var seen = {};
      function come(t) {
        var to = byTitle[t];
        if (!to) return;
        if (!seen[t]) { seen[t] = true; info[to.id].inSources.push(n.title); }
        info[to.id].inMentions++;
      }
      details[n.id].forEach(function (l) { come(l.target); });
      typedLinks(n).forEach(function (l) { come(l.target); });
    });
    var broken = {}, orphans = [], covered = 0, links = 0, typed = 0;
    pool.forEach(function (n) {
      var it = info[n.id];
      it.outN = it.out.length + it.typed;
      it.inN = it.inSources.length;
      links += it.mentions;
      typed += it.typed;
      if (it.outN || it.inN) covered++;
      else if (pool.length > 1) orphans.push({ id: n.id, title: n.title });
      it.out.forEach(function (o) {
        if (o.exists) return;
        if (!broken[o.target]) broken[o.target] = { target: o.target, count: 0 };
        broken[o.target].count += o.count;
      });
    });
    return {
      notes: pool.length, links: links, typed: typed, covered: covered,
      orphans: orphans, broken: Object.keys(broken).map(function (k) { return broken[k]; }),
      per: info
    };
  }

  // Library health: the things that silently rot a second brain.
  function healthCheck(notes, now) {
    var t = now || Date.now();
    var active = notes.filter(function (n) { return n.status === "active"; });
    var deg = degreeMap(notes);
    var issues = [];
    function add(kind, n, detail, fix) {
      issues.push({ kind: kind, noteId: String(n.id), title: n.title, detail: detail, fix: fix });
    }
    active.forEach(function (n) {
      var outs = deg.out[n.id] ? Object.keys(deg.out[n.id]).length : 0;
      var ins = deg.inn[n.id] ? Object.keys(deg.inn[n.id]).length : 0;
      if (!outs && !ins && active.length > 1) add("orphan", n, "没有任何双链，很难被其他笔记找到", "link");
      (deg.broken[n.id] || []).forEach(function (target) {
        add("broken", n, "断链：[[" + target + "]] 指向不存在的笔记", "create");
      });
      if (!(n.tags || []).length) add("untagged", n, "没有标签，搜索时少一条线索", "tag");
      if (!String(n.body || "").trim()) add("empty", n, "正文是空的", "edit");
      if (t - new Date(n.lastCheckedAt || n.createdAt).getTime() > 30 * DAY) {
        add("stale", n, "超过30天没有核对过原文", "check");
      }
    });
    var seen = {};
    active.forEach(function (n) {
      var key = String(n.title).replace(/[^\u4e00-\u9fffa-z0-9]/gi, "").toLowerCase();
      if (seen[key]) add("dup", n, "与「" + seen[key] + "」标题几乎相同", "merge");
      else seen[key] = n.title;
    });
    var counts = {};
    issues.forEach(function (i) { counts[i.kind] = (counts[i.kind] || 0) + 1; });
    return { issues: issues, counts: counts, total: issues.length, checkedAt: nowIso(t) };
  }

  function outline(body) {
    return String(body || "").split(/\r?\n/).map(function (l, i) {
      var m = l.match(/^(#{1,6})\s+(.*)$/);
      return m ? { level: m[1].length, text: m[2].trim(), line: i } : null;
    }).filter(Boolean);
  }

  // Substring first, then subsequence — the same feel as Obsidian's [[
  // picker: the best match floats to the top and the hit characters are
  // returned as ranges so the UI can bold them.
  function fuzzyMatch(query, text) {
    var q = String(query || "").toLowerCase(), t = String(text || "");
    if (!q) return { score: 1, ranges: [] };
    var lt = t.toLowerCase(), idx = lt.indexOf(q);
    if (idx >= 0) {
      return {
        score: 1000 - idx * 2 - (t.length - q.length) * 0.5,
        ranges: [[idx, idx + q.length]]
      };
    }
    var qi = 0, ranges = [], runStart = -1, last = -2, gaps = 0;
    for (var i = 0; i < lt.length && qi < q.length; i++) {
      if (lt[i] !== q[qi]) continue;
      if (last >= 0 && i !== last + 1) { ranges.push([runStart, last + 1]); gaps++; }
      if (runStart < 0 || i !== last + 1) runStart = i;
      last = i; qi++;
    }
    if (qi < q.length) return null;
    ranges.push([runStart, last + 1]);
    return { score: 600 - gaps * 30 - (last - runStart) * 2, ranges: ranges };
  }

  // Candidates for the [[ picker, best match first.
  function suggestLinkTargets(query, notes, opts) {
    opts = opts || {};
    var out = [];
    notes.forEach(function (n) {
      if (n.status !== "active") return;
      if (opts.excludeId && n.id === opts.excludeId) return;
      var m = fuzzyMatch(query, n.title);
      if (!m) return;
      out.push({
        note: n, id: n.id, title: n.title, topic: n.topic || "",
        score: m.score, ranges: m.ranges
      });
    });
    out.sort(function (a, b) {
      return b.score - a.score || String(a.title).localeCompare(String(b.title));
    });
    return opts.limit ? out.slice(0, opts.limit) : out;
  }

  // Headings of one note, for [[Note# picker.
  function suggestHeadings(note, query) {
    var out = [];
    outline(note && note.body).forEach(function (h) {
      var m = fuzzyMatch(query, h.text);
      if (!m) return;
      out.push({
        text: h.text, level: h.level, line: h.line,
        score: m.score, ranges: m.ranges
      });
    });
    out.sort(function (a, b) { return b.score - a.score || a.line - b.line; });
    return out;
  }

  function wordCount(body) {
    var s = String(body || "");
    var cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    var words = (s.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
    return { cjk: cjk, words: words, total: cjk + words, chars: s.replace(/\s/g, "").length };
  }

  // Markdown -> escaped HTML. Wikilinks become buttons the client wires up
  // (data-link-title), tags become filter chips, missing targets get a class.
  function renderMarkdown(body, opts) {
    opts = opts || {};
    var lines = String(body || "").replace(/\r\n/g, "\n").split("\n");
    var out = [], i = 0;

    function inline(s) {
      var t = escapeHtml(s), codes = [];
      t = t.replace(/`([^`]+)`/g, function (m, c) {
        codes.push(c);
        return "\u0000" + (codes.length - 1) + "\u0000";
      });
      t = t.replace(/(!?)\[\[([^\[\]]+)\]\]/g, function (m, bang, inner) {
        var p = parseWikilink(inner);
        if (!p.target) return m;
        var missing = opts.exists ? !opts.exists(p.target) : false;
        var frag = (p.heading ? '<span class="sb-wl-frag">#' + p.heading + "</span>" : "") +
          (p.block ? '<span class="sb-wl-frag">#^' + p.block + "</span>" : "");
        var label = p.alias || (p.target + frag);
        var attrs = ' data-link-title="' + p.target + '"' +
          (p.heading ? ' data-link-heading="' + p.heading + '"' : "") +
          (p.block ? ' data-link-block="' + p.block + '"' : "");
        if (bang === "!") {
          var inner2 = opts.embed ? opts.embed(p.target, p.heading, p.block) : null;
          if (inner2 === null || inner2 === undefined) {
            return '<span class="sb-embed sb-embed-missing"' + attrs + ">" + label + "</span>";
          }
          return '<div class="sb-embed"' + attrs + '><div class="sb-embed-head">' + label +
            "</div>" + inner2 + "</div>";
        }
        return '<button class="sb-wikilink' + (missing ? " sb-wikilink-missing" : "") +
          '"' + attrs + ">" + label + "</button>";
      });
      t = t.replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
      t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
      t = t.replace(/~~([^~]+)~~/g, "<del>$1</del>");
      t = t.replace(/==([^=]+)==/g, "<mark>$1</mark>");
      t = t.replace(/(^|[\s(])#([\u4e00-\u9fffa-zA-Z0-9_\/-]{1,30})/g, function (m, pre, tag) {
        return pre + '<button class="sb-tagchip" data-tag="' + tag + '">#' + tag + "</button>";
      });
      t = t.replace(/\u0000(\d+)\u0000/g, function (m, idx) {
        return "<code>" + codes[Number(idx)] + "</code>";
      });
      return t;
    }

    function splitRow(line) {
      return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|")
        .map(function (s) { return s.trim(); });
    }

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (/^```/.test(line)) {
        var buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push("<pre><code>" + escapeHtml(buf.join("\n")) + "</code></pre>");
        continue;
      }

      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        out.push("<h" + h[1].length + ">" + inline(h[2]) + "</h" + h[1].length + ">");
        i++;
        continue;
      }

      if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) { out.push("<hr>"); i++; continue; }

      if (line.indexOf("|") >= 0 && i + 1 < lines.length &&
          /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        var head = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") >= 0) { rows.push(splitRow(lines[i])); i++; }
        out.push("<table><thead><tr>" +
          head.map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("") +
          "</tr></thead><tbody>" +
          rows.map(function (r) {
            return "<tr>" + r.map(function (c) { return "<td>" + inline(c) + "</td>"; }).join("") + "</tr>";
          }).join("") + "</tbody></table>");
        continue;
      }

      if (/^>\s?/.test(line)) {
        var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          q.push(lines[i].replace(/^>\s?/, ""));
          i++;
        }
        out.push("<blockquote>" + renderMarkdown(q.join("\n"), opts) + "</blockquote>");
        continue;
      }

      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        var ordered = /^\s*\d+[.)]\s+/.test(line), items = [];
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
          var text = lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, "");
          var task = null;
          var tm = text.match(/^\[([ xX])\]\s+(.*)$/);
          if (tm) { task = tm[1].toLowerCase() === "x"; text = tm[2]; }
          items.push("<li>" +
            (task !== null ? '<input type="checkbox" disabled' + (task ? " checked" : "") + "> " : "") +
            inline(text) + "</li>");
          i++;
        }
        out.push((ordered ? "<ol>" : "<ul>") + items.join("") + (ordered ? "</ol>" : "</ul>"));
        continue;
      }

      var para = [];
      while (i < lines.length && lines[i].trim() &&
             !/^(#{1,6}\s|```|>\s?|\s*([-*+]|\d+[.)])\s+)/.test(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      out.push("<p>" + inline(para.join("\n")).replace(/\n/g, "<br>") + "</p>");
    }
    return out.join("\n");
  }

  var api = {
    DAY: DAY, ALIASES: ALIASES, createNote: createNote, escapeHtml: escapeHtml,
    extractLinks: extractLinks, backlinks: backlinks, expandQuery: expandQuery,
    searchNotes: searchNotes, highlight: highlight, askQuestion: askQuestion,
    exportMarkdown: exportMarkdown, importMarkdown: importMarkdown,
    exportJSON: exportJSON, importJSON: importJSON,
    LINK_TYPES: LINK_TYPES, typedLinks: typedLinks,
    addTypedLink: addTypedLink, removeTypedLink: removeTypedLink,
    dismissSuggestion: dismissSuggestion,
    renameNote: renameNote, suggestLinks: suggestLinks,
    personalLinks: personalLinks, neighbours: neighbours,
    // v0.4 — Obsidian-grade wikilinks
    parseWikilink: parseWikilink, linkMention: linkMention,
    potentialLinks: potentialLinks, linkRefs: linkRefs,
    fuzzyMatch: fuzzyMatch, suggestLinkTargets: suggestLinkTargets,
    suggestHeadings: suggestHeadings,
    // v0.3
    toIso: toIso, normalizeIncoming: normalizeIncoming,
    extractLinkDetails: extractLinkDetails, degreeMap: degreeMap,
    backlinkDetails: backlinkDetails, unlinkedMentions: unlinkedMentions,
    tokenize: tokenize, parseQuery: parseQuery, expandTerms: expandTerms,
    searchAdvanced: searchAdvanced, listTopics: listTopics, listTags: listTags,
    graphData: graphData, healthCheck: healthCheck, outline: outline, wordCount: wordCount,
    // v0.6 — 双链 page index
    linkReport: linkReport,
    renderMarkdown: renderMarkdown
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SecondBrainCore = api;
})(typeof window !== "undefined" ? window : globalThis);
