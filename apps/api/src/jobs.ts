import type {
  AdvancedOverrides,
  CreateJobRequest,
  JobRecord,
  JobStatus,
  OutputOptions,
  QualityPreset,
  SourceType,
  VideoMode,
} from "@blendersplat/shared";
import { QUALITY_PRESETS, SOURCE_TYPES } from "@blendersplat/shared";
import type { Env } from "./env";

interface JobRow {
  id: string;
  name: string | null;
  created_at: number;
  updated_at: number;
  status: JobStatus;
  source_type: SourceType;
  video_mode: VideoMode | null;
  frame_stride: number | null;
  preset: QualityPreset;
  advanced_json: string | null;
  outputs_json: string;
  input_prefix: string;
  output_prefix: string | null;
  modal_call_id: string | null;
  progress_pct: number | null;
  error: string | null;
}

function rowToJob(row: JobRow): JobRecord {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    sourceType: row.source_type,
    videoMode: row.video_mode,
    frameStride: row.frame_stride,
    preset: row.preset,
    advanced: row.advanced_json ? (JSON.parse(row.advanced_json) as AdvancedOverrides) : null,
    outputs: JSON.parse(row.outputs_json) as OutputOptions,
    inputPrefix: row.input_prefix,
    outputPrefix: row.output_prefix,
    modalCallId: row.modal_call_id,
    progressPct: row.progress_pct,
    error: row.error,
  };
}

export async function getJob(env: Env, id: string): Promise<JobRecord | null> {
  const row = await env.DB.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
  return row ? rowToJob(row) : null;
}

export async function listJobs(env: Env, limit = 50): Promise<JobRecord[]> {
  const { results } = await env.DB.prepare(
    "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?",
  )
    .bind(limit)
    .all<JobRow>();
  return (results ?? []).map(rowToJob);
}

export interface InsertJobInput {
  id: string;
  name: string | null;
  status: JobStatus;
  sourceType: SourceType;
  videoMode: VideoMode | null;
  frameStride: number | null;
  preset: QualityPreset;
  advanced: AdvancedOverrides | null;
  outputs: OutputOptions;
  inputPrefix: string;
}

export async function insertJob(env: Env, input: InsertJobInput): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO jobs (
      id, name, created_at, updated_at, status, source_type, video_mode, frame_stride,
      preset, advanced_json, outputs_json, input_prefix
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
    .bind(
      input.id,
      input.name,
      now,
      now,
      input.status,
      input.sourceType,
      input.videoMode,
      input.frameStride,
      input.preset,
      input.advanced ? JSON.stringify(input.advanced) : null,
      JSON.stringify(input.outputs),
      input.inputPrefix,
    )
    .run();
}

export interface UpdateJobInput {
  status?: JobStatus;
  modalCallId?: string | null;
  progressPct?: number | null;
  outputPrefix?: string | null;
  error?: string | null;
}

export async function updateJob(env: Env, id: string, patch: UpdateJobInput): Promise<void> {
  const sets: string[] = ["updated_at = ?"];
  const values: unknown[] = [Date.now()];
  if (patch.status !== undefined) {
    sets.push("status = ?");
    values.push(patch.status);
  }
  if (patch.modalCallId !== undefined) {
    sets.push("modal_call_id = ?");
    values.push(patch.modalCallId);
  }
  if (patch.progressPct !== undefined) {
    sets.push("progress_pct = ?");
    values.push(patch.progressPct);
  }
  if (patch.outputPrefix !== undefined) {
    sets.push("output_prefix = ?");
    values.push(patch.outputPrefix);
  }
  if (patch.error !== undefined) {
    sets.push("error = ?");
    values.push(patch.error);
  }
  values.push(id);
  await env.DB.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values)
    .run();
}

export async function listActiveJobs(env: Env): Promise<JobRecord[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM jobs WHERE status IN ('queued','preprocessing','training','packaging')`,
  ).all<JobRow>();
  return (results ?? []).map(rowToJob);
}

// Parse + validate a CreateJobRequest from untrusted JSON.
export function parseCreateJobRequest(input: unknown): CreateJobRequest {
  if (!input || typeof input !== "object") throw new Error("invalid body");
  const o = input as Record<string, unknown>;

  const sourceType = o.sourceType;
  if (typeof sourceType !== "string" || !(SOURCE_TYPES as readonly string[]).includes(sourceType)) {
    throw new Error("invalid sourceType");
  }

  const preset = o.preset;
  if (typeof preset !== "string" || !(QUALITY_PRESETS as readonly string[]).includes(preset)) {
    throw new Error("invalid preset");
  }

  const outputs = o.outputs;
  if (!outputs || typeof outputs !== "object") throw new Error("invalid outputs");
  const out = outputs as Record<string, unknown>;
  const outputOpts: OutputOptions = {
    ply: out.ply !== false,
    splat: Boolean(out.splat),
    mesh: Boolean(out.mesh),
    preview: Boolean(out.preview),
  };

  const files = o.files;
  if (!Array.isArray(files) || files.length === 0) throw new Error("invalid files");
  const parsedFiles = files.map((f) => {
    if (!f || typeof f !== "object") throw new Error("invalid file entry");
    const fo = f as Record<string, unknown>;
    if (typeof fo.name !== "string" || typeof fo.size !== "number") {
      throw new Error("invalid file entry");
    }
    return { name: fo.name, size: fo.size };
  });

  let videoMode: VideoMode | undefined;
  let frameStride: number | undefined;
  if (sourceType === "video") {
    const vm = o.videoMode;
    if (vm !== "normal" && vm !== "timelapse") throw new Error("invalid videoMode");
    videoMode = vm;
    if (vm === "normal") {
      const stride = Number(o.frameStride);
      if (!Number.isInteger(stride) || stride < 1 || stride > 120) {
        throw new Error("invalid frameStride");
      }
      frameStride = stride;
    } else {
      frameStride = 1;
    }
  }

  const advanced = o.advanced && typeof o.advanced === "object"
    ? (o.advanced as AdvancedOverrides)
    : undefined;

  const name = typeof o.name === "string" && o.name.trim().length > 0
    ? o.name.trim().slice(0, 120)
    : undefined;

  return {
    name,
    sourceType: sourceType as SourceType,
    videoMode,
    frameStride,
    preset: preset as QualityPreset,
    advanced,
    outputs: outputOpts,
    files: parsedFiles,
  };
}
