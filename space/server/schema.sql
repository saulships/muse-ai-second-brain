-- muse-ai-second-brain — Space data model (reference)
-- Adapt types to the Space runtime's database; keep table/field names.

CREATE TABLE notes (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  topic          TEXT NOT NULL DEFAULT 'Inbox',
  tags           TEXT NOT NULL DEFAULT '[]',   -- JSON array of strings
  source         TEXT NOT NULL DEFAULT '',     -- origin file / URL / chat
  source_type    TEXT NOT NULL DEFAULT 'manual',
  question       TEXT NOT NULL DEFAULT '',     -- recall prompt for review
  answer         TEXT NOT NULL DEFAULT '',     -- empty = reveal body
  favorite       INTEGER NOT NULL DEFAULT 0,
  is_demo        INTEGER NOT NULL DEFAULT 0,   -- demo data, clearable
  status         TEXT NOT NULL DEFAULT 'active', -- inbox | active | trash
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  last_checked_at TEXT,
  next_review_at TEXT NOT NULL,
  review_count   INTEGER NOT NULL DEFAULT 0,
  lapses         INTEGER NOT NULL DEFAULT 0,
  reuse_count    INTEGER NOT NULL DEFAULT 0,
  -- v0.3: typed links and dismissed suggestions were part of the model
  -- but had no column, so a real Space silently lost them.
  links            TEXT NOT NULL DEFAULT '[]',   -- JSON [{target, type}]
  dismissed_links  TEXT NOT NULL DEFAULT '[]',   -- JSON array of titles
  extra            TEXT NOT NULL DEFAULT '{}'    -- fields preserved from imports
);

CREATE TABLE review_attempts (
  id          TEXT PRIMARY KEY,
  note_id     TEXT NOT NULL REFERENCES notes(id),
  grade       TEXT NOT NULL,  -- again | hard | easy
  reviewed_at TEXT NOT NULL
);

CREATE TABLE use_events (
  id      TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id),
  context TEXT NOT NULL DEFAULT '',  -- where the knowledge was reused
  used_at TEXT NOT NULL
);

CREATE INDEX idx_notes_status ON notes(status);
CREATE INDEX idx_notes_topic ON notes(topic);
CREATE INDEX idx_notes_next_review ON notes(next_review_at);
CREATE INDEX idx_use_events_used_at ON use_events(used_at);
CREATE INDEX idx_review_attempts_note ON review_attempts(note_id);
