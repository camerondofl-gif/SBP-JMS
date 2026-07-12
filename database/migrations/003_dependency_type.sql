ALTER TABLE task_dependencies ADD COLUMN dependency_type TEXT NOT NULL DEFAULT 'FS'
  CHECK(dependency_type IN ('FS','SS','FF'));
