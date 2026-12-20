/*
 * Reference server actions for the Muse Space.
 *
 * In a real Space these run server-side against the Space database
 * (see schema.sql). Here they are written against a tiny store
 * interface so the logic is testable anywhere:
 *
 *   store = { notes: [], reviewAttempts: [], useEvents: [] }
 *
 * A receiving Muse should publish exactly these action names so the
 * client and chat-side seeding flows keep working unchanged.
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

  return {
    addnote(args = {}) {
      const note = core.createNote(args);
      store.notes.push(note);
      return note;
    },
    updatenote(args = {}) {
      const n = mustFind(args.id);
      Object.assign(n, args.patch || {}, { updatedAt: new Date().toISOString() });
      return n;
    },
    deletenote(args = {}) { // soft delete -> trash
      const n = mustFind(args.id);
      n.status = "trash";
      return n;
    },
    restorenote(args = {}) {
      const n = mustFind(args.id);
      n.status = "active";
      return n;
    },
    purgenote(args = {}) { // permanent delete, trash only
      const n = mustFind(args.id);
      if (n.status !== "trash") throw new Error("only trashed notes can be purged");
      store.notes = store.notes.filter((x) => x.id !== n.id);
      return { purged: n.id };
    },
    listnotes(args = {}) {
      return core.searchNotes(store.notes, args.query || "", args)
        .map((r) => Object.assign({}, r.note, { _reasons: r.reasons }));
    },
    searchnotes(args = {}) {
      return core.searchNotes(store.notes, args.query || "", args)
        .map((r) => ({ note: r.note, score: r.score, reasons: r.reasons }));
    },
    suggestcapture(args = {}) {
      return core.suggestCapture(args.text || "", store.notes);
    },
    askquestion(args = {}) {
      return core.askQuestion(store.notes, args.question || "");
    },
    reviewqueue() {
      const q = core.reviewQueue(store.notes);
      return { due: q.due, dueCount: q.dueCount, mistakes: q.mistakes };
    },
    gradereview(args = {}) {
      const n = mustFind(args.id);
      const graded = core.gradeReview(n, args.grade || "hard");
      Object.assign(n, graded);
      store.reviewAttempts.push({
        id: "rev_" + Date.now().toString(36), noteId: n.id,
        grade: args.grade || "hard", reviewedAt: new Date().toISOString()
      });
      return n;
    },
    markchecked(args = {}) {
      const n = mustFind(args.id);
      n.lastCheckedAt = new Date().toISOString();
      return n;
    },
    markreused(args = {}) {
      const n = mustFind(args.id);
      const ev = { id: "use_" + Date.now().toString(36), noteId: n.id,
                   context: args.context || "", usedAt: new Date().toISOString() };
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
      return core.renameNote(store.notes, args.id, args.title);
    },
    addlink(args = {}) {
      const n = mustFind(args.id);
      core.addTypedLink(n, args.target, args.type);
      return n;
    },
    removelink(args = {}) {
      const n = mustFind(args.id);
      core.removeTypedLink(n, args.target);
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
    stats() {
      return core.stats(store.notes, store.useEvents, undefined, store.reviewAttempts);
    }
  };
}

module.exports = { createActions };
