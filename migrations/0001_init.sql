-- jobs: single source of truth for every splat training job.
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  source_type TEXT NOT NULL,
  video_mode TEXT,
  frame_stride INTEGER,
  preset TEXT NOT NULL,
  advanced_json TEXT,
  outputs_json TEXT NOT NULL,
  input_prefix TEXT NOT NULL,
  output_prefix TEXT,
  modal_call_id TEXT,
  progress_pct INTEGER,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at DESC);
