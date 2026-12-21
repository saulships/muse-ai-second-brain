/*
 * Reference server actions for the Muse Space (v0.3).
 *
 * In a real Space these run server-side against the Space database
 * (see schema.sql). Here they are written against a tiny store
 * interface so the logic is testable anywhere:
 *
 *   store = { notes: [], reviewAttempts: [], useEvents: [] }
 *
 * A receiving Muse should publish exactly these action names so the
 * client and chat-side seeding flows keep working unchanged. Every v0.2
 * action keeps its name, input and output; v0.3 only adds actions.
 */
"use strict";
const core = require("../js/core.js");
const demo = require("../demo/demo-notes.json");

function createActions(store) {
  store.notes = store.notes || [];
  store.reviewAttempts = store.reviewAttempts || [];
  store.useEvents = store.useEvents || [];

  const find = (id) => store.notes.find((n) => n.id === id);
  const mustFind = (id) => {
    const n = find(id);
    if (!n) throw new Error("note not found: " + id);
    return n;
  };
  const nowIso = () => new Date().toISOString();

  return {
    /* ---------- v0.2 actions (unchanged shapes) ---------- */

    addnote(args = {}) {
      const note = core.createNote(args);
      store.notes.push(note);
      return note;
    },
    updatenote(args = {}) {
      const n = mustFind(args.id);
      const patch = Object.assign({}, args.patch || {});
      // Identity and creation time are not patchable; a bad patch must
      // never corrupt the library.
      delete patch.id;
      delete patch.createdAt;
      // v0.7: status is a closed set; a pending card that is confirmed or
      // edited leaves the inbox, so its restore target is forgotten.
      if (patch.status !== undefined &&
          ["inbox", "active", "trash"].indexOf(patch.status) < 0) delete patch.status;
      if (patch.status === "inbox" || patch.status === "active") delete n.prevStatus;
      Object.assign(n, patch, { updatedAt: nowIso() });
      // v0.7: a confirmed card always has a domain; never leave it blank.
      if (n.status === "active" && !String(n.topic || "").trim()) n.topic = "未分类";
      if (typeof n.body !== "string") n.body = String(n.body || "");
      if (!Array.isArray(n.tags)) n.tags = core.createNote({ tags: n.tags }).tags;
      return n;
    },
    deletenote(args = {}) { // soft delete -> trash
      const n = mustFind(args.id);
      // v0.7: remember where it came from so 恢复 puts a pending card back
      // into the inbox instead of the library.
      if (n.status !== "trash") n.prevStatus = n.status === "inbox" ? "inbox" : "active";
      n.status = "trash";
      n.updatedAt = nowIso();
      return n;
    },
    restorenote(args = {}) {
      const n = mustFind(args.id);
      n.status = n.prevStatus === "inbox" ? "inbox" : "active";
      delete n.prevStatus;
      n.updatedAt = nowIso();
      return n;
    },
    purgenote(args = {}) { // permanent delete, trash only
      const n = mustFind(args.id);
      if (n.status !== "trash") throw new Error("only trashed notes can be purged");
      store.notes = store.notes.filter((x) => x.id !== n.id);
      store.reviewAttempts = store.reviewAttempts.filter((a) => a.noteId !== n.id);
      store.useEvents = store.useEvents.filter((e) => e.noteId !== n.id);
      return { purged: n.id };
    },
    listnotes(args = {}) {
      return core.searchNotes(store.notes, args.query || "", args)
        .map((r) => Object.assign({}, r.note, { _reasons: r.reasons }));
    },
    searchnotes(args = {}) { // v0.3: BM25 + filter syntax + snippets
      const hits = core.searchAdvanced(store.notes, args.query || "", args)
        .map((r) => ({
          note: r.note, score: r.score, reasons: r.reasons,
          snippet: r.snippet, terms: r.terms
        }));
      return args.limit ? hits.slice(0, args.limit) : hits;
    },
    askquestion(args = {}) {
      return core.askQuestion(store.notes, args.question || "");
    },
    markchecked(args = {}) {
      const n = mustFind(args.id);
      n.lastCheckedAt = nowIso();
      return n;
    },
    markreused(args = {}) {
      const n = mustFind(args.id);
      const ev = { id: "use_" + Date.now().toString(36), noteId: n.id,
                   context: args.context || "", usedAt: nowIso() };
      store.useEvents.push(ev);
      return ev;
    },
    importdemo() {
      const { added, skipped } = core.importJSON(JSON.stringify(demo), store.notes);
      added.forEach((n) => { n.isDemo = true; store.notes.push(n); });
      return { added: added.length, skipped };
    },
    cleardemo() {
      const before = store.notes.length;
      store.notes = store.notes.filter((n) => !n.isDemo);
      return { removed: before - store.notes.length };
    },
    importmarkdown(args = {}) {
      const notes = core.importMarkdown(args.markdown || "");
      const seen = new Set(store.notes.map((n) => n.title));
      const added = [];
      notes.forEach((n) => {
        if (seen.has(n.title)) return; // incl. duplicates within batch
        seen.add(n.title); added.push(n);
      });
      added.forEach((n) => store.notes.push(n));
      return { added: added.length, skipped: notes.length - added.length };
    },
    renamenote(args = {}) {
      return core.renameNote(store.notes, args.id, args.title, {
        updateLinks: args.updateLinks !== false
      });
    },
    // How many files / links a rename would touch (the "更新链接" dialog).
    linkrefs(args = {}) {
      const n = mustFind(args.id);
      return core.linkRefs(store.notes, n.title);
    },
    addlink(args = {}) {
      const n = mustFind(args.id);
      core.addTypedLink(n, args.target, args.type);
      n.updatedAt = nowIso();
      return n;
    },
    removelink(args = {}) {
      const n = mustFind(args.id);
      core.removeTypedLink(n, args.target);
      n.updatedAt = nowIso();
      return n;
    },
    dismisslink(args = {}) {
      const n = mustFind(args.id);
      core.dismissSuggestion(n, args.target);
      return n;
    },
    suggestlinks(args = {}) {
      const n = mustFind(args.id);
      return core.personalLinks(n, store.notes, args.limit);
    },
    exportmarkdown() {
      return { markdown: core.exportMarkdown(store.notes) };
    },
    exportjson() {
      return { json: core.exportJSON(store.notes) };
    },
    /* ---------- v0.3 additions ---------- */

    // Import an exported library (or any notes array). Legacy field names
    // are mapped, unknown fields are preserved, titles dedupe, ids never
    // collide with notes already in the library.
    importjson(args = {}) {
      const res = core.importJSON(args.json || "[]", store.notes);
      res.added.forEach((n) => store.notes.push(n));
      return { added: res.added.length, skipped: res.skipped,
               total: store.notes.length };
    },

    // Everything the detail view needs in one round trip.
    notedetail(args = {}) {
      const n = mustFind(args.id);
      const byTitle = {};
      store.notes.forEach((x) => { if (x.status === "active") byTitle[x.title] = x; });
      // Outgoing links: one row per target (+heading/block), with context.
      const links = [], seen = {};
      core.extractLinkDetails(n.body).forEach((l) => {
        const key = l.target + "\u0000" + (l.heading || "") + "\u0000" + (l.block || "");
        if (seen[key]) { seen[key].count++; return; }
        const t = byTitle[l.target];
        const row = {
          target: l.target, alias: l.alias, type: l.type || "wiki",
          heading: l.heading, block: l.block, embed: l.embed,
          context: l.context, para: l.para, line: l.line, raw: l.raw,
          count: 1, exists: !!t, noteId: t ? t.id : null,
          topic: t ? (t.topic || "") : ""
        };
        seen[key] = row; links.push(row);
      });
      return {
        note: n,
        links,
        typedLinks: core.typedLinks(n),
        backlinks: core.backlinkDetails(store.notes, n).map((b) => ({
          noteId: b.note.id, title: b.note.title, topic: b.note.topic || "",
          type: b.type, context: b.context, count: b.count,
          mentions: b.mentions, typed: b.typed
        })),
        unlinked: core.unlinkedMentions(store.notes, n, args.limit || 20).map((u) => ({
          noteId: u.note.id, title: u.note.title, context: u.context,
          index: u.index, line: u.line
        })),
        potential: core.potentialLinks(n, store.notes, args.potentialLimit || 12).map((p) => ({
          noteId: p.note.id, title: p.title, count: p.count,
          context: p.context, index: p.index
        })),
        refs: core.linkRefs(store.notes, n.title),
        suggestions: core.personalLinks(n, store.notes, args.suggestLimit),
        outline: core.outline(n.body),
        words: core.wordCount(n.body),
        rendered: core.renderMarkdown(n.body, {
          exists: (title) => !!byTitle[title],
          embed: (title) => {
            const target = byTitle[title];
            if (!target) return null;
            return core.renderMarkdown(String(target.body || "").slice(0, 800), {
              exists: (x) => !!byTitle[x]
            });
          }
        })
      };
    },

    // Hover preview: rendered head of the target note.
    linkpreview(args = {}) {
      const t = store.notes.find((x) => x.title === args.title && x.status === "active");
      if (!t) return null;
      const byTitle = {};
      store.notes.forEach((x) => { if (x.status === "active") byTitle[x.title] = x; });
      return {
        id: t.id, title: t.title, topic: t.topic || "",
        words: core.wordCount(t.body).total,
        rendered: core.renderMarkdown(String(t.body || "").slice(0, 900), {
          exists: (x) => !!byTitle[x]
        })
      };
    },

    potentiallinks(args = {}) {
      const n = mustFind(args.id);
      return core.potentialLinks(n, store.notes, args.limit || 12).map((p) => ({
        noteId: p.note.id, title: p.title, count: p.count,
        context: p.context, index: p.index
      }));
    },

    backlinks(args = {}) {
      const n = mustFind(args.id);
      return core.backlinkDetails(store.notes, n).map((b) => ({
        noteId: b.note.id, title: b.note.title, topic: b.note.topic || "",
        type: b.type, context: b.context, count: b.count,
        mentions: b.mentions, typed: b.typed
      }));
    },

    unlinkedmentions(args = {}) {
      const n = mustFind(args.id);
      return core.unlinkedMentions(store.notes, n, args.limit || 20).map((u) => ({
        noteId: u.note.id, title: u.note.title, context: u.context,
        index: u.index, line: u.line
      }));
    },

    // Turn a plain-text mention into a real wikilink in the source note.
    // Without `index` every occurrence is linked; with `index` only that one.
    linkmention(args = {}) {
      const src = mustFind(args.id);
      const target = String(args.target || "").trim();
      if (!target) throw new Error("target is required");
      const res = core.linkMention(src.body, target, args.index);
      if (!res.changed) throw new Error("mention not found in body");
      src.body = res.body;
      src.updatedAt = nowIso();
      return src;
    },

    graph(args = {}) {
      return core.graphData(store.notes, {
        center: args.center, depth: args.depth,
        topic: args.topic, tag: args.tag, includeDemo: !!args.includeDemo,
        localForelinks: args.localForelinks, localBacklinks: args.localBacklinks,
        localInterlinks: args.localInterlinks,
        hideUnresolved: !!args.hideUnresolved, showOrphans: args.showOrphans
      });
    },

    // v0.6: whole-library link index for the 双链 page.
    linkreport() {
      return core.linkReport(store.notes);
    },

    healthcheck() {
      return core.healthCheck(store.notes);
    },

    listtopics() {
      return core.listTopics(store.notes);
    },

    listtags() {
      return core.listTags(store.notes);
    },

    exportnote(args = {}) {
      const n = mustFind(args.id);
      return { markdown: core.exportMarkdown([n]) };
    },

    // Sanity report used by the acceptance pass and scripts/verify-data.js
    libraryreport() {
      const personal = store.notes.filter((n) => !n.isDemo);
      return {
        notes: store.notes.length,
        personal: personal.length,
        demo: store.notes.length - personal.length,
        inbox: store.notes.filter((n) => n.status === "inbox").length,
        trash: store.notes.filter((n) => n.status === "trash").length,
        typedLinks: personal.reduce((s, n) => s + core.typedLinks(n).length, 0),
        wikilinks: personal.reduce((s, n) => s + core.extractLinks(n.body).length, 0),
        useEvents: store.useEvents.length
      };
    }
  };
}

module.exports = { createActions };
