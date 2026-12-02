CREATE TABLE IF NOT EXISTS tcadmin_permission_restrictions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capability TEXT NOT NULL,
  changed_by INTEGER NOT NULL,
  changed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, capability)
);

CREATE TABLE IF NOT EXISTS tcadmin_incidents (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('minor', 'major', 'critical')),
  status TEXT NOT NULL CHECK (status IN ('investigating', 'identified', 'monitoring', 'resolved')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS tcadmin_incident_updates (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES tcadmin_incidents(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  actor_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (incident_id, version)
);

CREATE INDEX IF NOT EXISTS tcadmin_incidents_updated ON tcadmin_incidents (updated_at DESC);
