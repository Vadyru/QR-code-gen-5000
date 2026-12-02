CREATE TABLE projects (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    target TEXT NOT NULL,
    owner_hash TEXT NOT NULL,
    share_hash TEXT NOT NULL,
    creation_hash TEXT NOT NULL,
    CHECK (owner_hash <> share_hash)
);

CREATE TABLE batches (
    project_id TEXT NOT NULL REFERENCES projects(id),
    id TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    PRIMARY KEY (project_id, id)
);

CREATE TABLE codes (
    code TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id),
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    creative TEXT NOT NULL,
    placement TEXT NOT NULL,
    campaign TEXT NOT NULL,
    target_override TEXT
);
CREATE INDEX codes_by_project ON codes(project_id);

CREATE TRIGGER project_code_limit BEFORE INSERT ON codes
WHEN (SELECT count(*) FROM codes WHERE project_id = NEW.project_id) >= 100
BEGIN
    SELECT RAISE(ABORT, 'project_code_limit');
END;

CREATE TABLE daily_counts (
    code TEXT NOT NULL REFERENCES codes(code),
    day TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (code, day)
);
