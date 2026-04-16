import type { JobStatus, QualityPreset, AdvancedOverrides } from "@blendersplat/shared";
import { resolvePreset } from "@blendersplat/shared";
import type { Env, QueueJobMessage } from "./env";
import { spawnModalJob } from "./modal";

type JobRow = {
  id: string;
  status: JobStatus;
  source_type: string;
  video_mode: string | null;
  frame_stride: number | null;
  preset: QualityPreset;
  advanced_json: string | null;
  outputs_json: string;
  input_prefix: string;
  output_prefix: string | null;
  modal_call_id: string | null;
  progress_pct: number | null;
  error: string | null;
};

async function getJob(env: Env, id: string): Promise<JobRow | null> {
  return env.DB.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
}

async function setStatus(
  env: Env,
  id: string,
  patch: {
    status?: JobStatus;
    modalCallId?: string | null;
    progressPct?: number | null;
    outputPrefix?: string | null;
    error?: string | null;
  },
): Promise<void> {
  const sets: string[] = ["updated_at = ?"];
  const values: unknown[] = [Date.now()];
  if (patch.status !== undefined) { sets.push("status = ?"); values.push(patch.status); }
  if (patch.modalCallId !== undefined) { sets.push("modal_call_id = ?"); values.push(patch.modalCallId); }
  if (patch.progressPct !== undefined) { sets.push("progress_pct = ?"); values.push(patch.progressPct); }
  if (patch.outputPrefix !== undefined) { sets.push("output_prefix = ?"); values.push(patch.outputPrefix); }
  if (patch.error !== undefined) { sets.push("error = ?"); values.push(patch.error); }
  values.push(id);
  await env.DB.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
}

async function readR2Json<T>(env: Env, key: string): Promise<T | null> {
  const obj = await env.BUCKET.get(key);
  if (!obj) return null;
  try {
    return (await obj.json()) as T;
  } catch {
    return null;
  }
}

async function readR2Text(env: Env, key: string): Promise<string | null> {
  const obj = await env.BUCKET.get(key);
  if (!obj) return null;
  return obj.text();
}

async function handleQueueMessage(env: Env, msg: QueueJobMessage): Promise<void> {
  const job = await getJob(env, msg.jobId);
  if (!job) throw new Error(`job ${msg.jobId} not found`);
  if (job.status !== "queued") {
    // Idempotent: if already past queued, ignore.
    return;
  }

  const advanced = job.advanced_json
    ? (JSON.parse(job.advanced_json) as AdvancedOverrides)
    : null;
  const preset = resolvePreset(job.preset, advanced);
  const outputs = JSON.parse(job.outputs_json) as Record<string, boolean>;

  const config = {
    preset: job.preset,
    resolved: preset,
    sourceType: job.source_type,
    videoMode: job.video_mode,
    frameStride: job.frame_stride,
    outputs,
    inputPrefix: job.input_prefix,
    outputPrefix: `jobs/${job.id}/output`,
    progressKey: `jobs/${job.id}/progress.json`,
    errorKey: `jobs/${job.id}/error.txt`,
    bucket: env.R2_BUCKET_NAME,
  };

  try {
    const callId = await spawnModalJob(env, job.id, config);
    await setStatus(env, job.id, {
      status: "preprocessing",
      modalCallId: callId,
      outputPrefix: config.outputPrefix,
    });
  } catch (err) {
    await setStatus(env, job.id, {
      status: "failed",
      error: (err as Error).message.slice(0, 500),
    });
    throw err;
  }
}

interface ProgressFile {
  status: JobStatus;
  pct?: number;
}

async function pollActiveJobs(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM jobs WHERE status IN ('preprocessing','training','packaging')`,
  ).all<JobRow>();
  if (!results) return;

  for (const job of results) {
    // Error wins over everything else.
    const errorText = await readR2Text(env, `jobs/${job.id}/error.txt`);
    if (errorText) {
      await setStatus(env, job.id, {
        status: "failed",
        error: errorText.slice(0, 500),
      });
      continue;
    }

    const progress = await readR2Json<ProgressFile>(env, `jobs/${job.id}/progress.json`);
    if (!progress) continue;

    const update: Parameters<typeof setStatus>[2] = {};
    if (progress.status && progress.status !== job.status) update.status = progress.status;
    if (typeof progress.pct === "number") {
      const pct = Math.max(0, Math.min(100, Math.round(progress.pct)));
      if (pct !== job.progress_pct) update.progressPct = pct;
    }
    if (Object.keys(update).length > 0) {
      await setStatus(env, job.id, update);
    }
  }
}

export default {
  async queue(batch: MessageBatch<QueueJobMessage>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        await handleQueueMessage(env, message.body);
        message.ack();
      } catch (err) {
        console.error("dispatcher queue error", err);
        message.retry();
      }
    }
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(pollActiveJobs(env));
  },
};
