import type { JobProgress, JobRecord } from "@blendersplat/shared";
import type { Env } from "./env";
import { presignGet } from "./r2";

export async function jobProgress(env: Env, job: JobRecord): Promise<JobProgress> {
  const downloads: JobProgress["downloads"] = {};
  if (job.status === "ready" && job.outputPrefix) {
    const base = job.outputPrefix.replace(/\/+$/, "");
    if (job.outputs.ply) {
      downloads.ply = await presignGet(env, `${base}/splat.ply`, 3600);
    }
    if (job.outputs.splat) {
      downloads.splat = await presignGet(env, `${base}/splat.splat`, 3600);
    }
    if (job.outputs.mesh) {
      downloads.mesh = await presignGet(env, `${base}/mesh.glb`, 3600);
    }
    if (job.outputs.preview) {
      downloads.preview = await presignGet(env, `${base}/preview.mp4`, 3600);
    }
  }
  return {
    status: job.status,
    progressPct: job.progressPct,
    error: job.error,
    updatedAt: job.updatedAt,
    downloads: Object.keys(downloads).length ? downloads : undefined,
  };
}
