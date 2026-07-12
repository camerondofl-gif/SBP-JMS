CREATE TABLE IF NOT EXISTS programme_versions (
  id             INTEGER PRIMARY KEY,
  job_id         INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  description    TEXT,
  display_order  REAL NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS programme_tasks (
  id             INTEGER PRIMARY KEY,
  version_id     INTEGER NOT NULL REFERENCES programme_versions(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  task_type      TEXT NOT NULL DEFAULT 'task'
                   CHECK(task_type IN ('task','heading')),
  start_date     TEXT NOT NULL,
  end_date       TEXT NOT NULL,
  bar_color      TEXT,
  is_bold        INTEGER NOT NULL DEFAULT 0,
  is_italic      INTEGER NOT NULL DEFAULT 0,
  is_underline   INTEGER NOT NULL DEFAULT 0,
  supplier_id    INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
  parent_id      INTEGER REFERENCES programme_tasks(id) ON DELETE SET NULL,
  display_order  REAL NOT NULL DEFAULT 0,
  collapsed      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS task_dependencies (
  id              INTEGER PRIMARY KEY,
  task_id         INTEGER NOT NULL REFERENCES programme_tasks(id) ON DELETE CASCADE,
  depends_on_id   INTEGER NOT NULL REFERENCES programme_tasks(id) ON DELETE CASCADE,
  lag_days        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(task_id, depends_on_id)
);
