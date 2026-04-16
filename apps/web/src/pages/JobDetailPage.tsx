import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { JobProgress, JobRecord } from "@blendersplat/shared";
import { PRESETS } from "@blendersplat/shared";
import { api } from "../api";
import { StatusPill } from "../components/StatusPill";

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<JobRecord | null>(null);
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    async function tick() {
      try {
        const [j, p] = await Promise.all([
          api.get<{ job: JobRecord }>(`/api/jobs/${id}`),
          api.get<JobProgress>(`/api/jobs/${id}/progress`),
        ]);
        if (!cancelled) {
          setJob(j.job);
          setProgress(p);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    }
    tick();
    const t = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [id]);

  if (error) return <div className="text-red-400">{error}</div>;
  if (!job || !progress) return <div className="text-zinc-500">Loading…</div>;

  const pct = progress.progressPct ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs text-zinc-500 font-mono">{job.id}</div>
          <h1 className="text-2xl font-semibold tracking-tight">{job.name ?? "Untitled splat"}</h1>
        </div>
        <StatusPill status={progress.status} pct={progress.progressPct} />
      </div>

      <section className="card p-6 space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <Field label="Preset" value={PRESETS[job.preset].label} />
          <Field label="GPU" value={PRESETS[job.preset].gpu.toUpperCase()} />
          <Field label="Source" value={job.sourceType} />
          <Field label="Created" value={new Date(job.createdAt).toLocaleString()} />
          {job.videoMode && <Field label="Video mode" value={job.videoMode} />}
          {job.frameStride && job.videoMode === "normal" && (
            <Field label="Frame stride" value={`every ${job.frameStride}`} />
          )}
        </div>

        {(progress.status === "preprocessing" || progress.status === "training" || progress.status === "packaging") && (
          <div>
            <div className="h-2 w-full overflow-hidden rounded bg-zinc-800">
              <div
                className="h-full bg-accent-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-1 text-xs text-zinc-500 font-mono">
              {progress.status} · {pct}%
            </div>
          </div>
        )}

        {progress.status === "failed" && progress.error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-300">
            {progress.error}
          </div>
        )}
      </section>

      {progress.status === "ready" && progress.downloads && (
        <section className="card p-6 space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">Downloads</h2>
          <div className="space-y-2">
            {progress.downloads.ply && <DownloadRow label=".ply splat" url={progress.downloads.ply} />}
            {progress.downloads.splat && <DownloadRow label="compressed .splat" url={progress.downloads.splat} />}
            {progress.downloads.mesh && <DownloadRow label="mesh .glb" url={progress.downloads.mesh} />}
            {progress.downloads.preview && <DownloadRow label="turntable preview .mp4" url={progress.downloads.preview} />}
          </div>
          <p className="text-xs text-zinc-500">
            Download links expire after 1 hour. Refresh this page to get new ones.
          </p>
        </section>
      )}

      <div>
        <Link to="/" className="btn-ghost">← Back to all splats</Link>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-0.5 font-mono">{value}</div>
    </div>
  );
}

function DownloadRow({ label, url }: { label: string; url: string }) {
  return (
    <a
      href={url}
      className="flex items-center justify-between rounded-xl border border-zinc-800 px-4 py-3 hover:border-accent-500 hover:bg-accent-500/5 transition-colors"
      download
    >
      <span className="font-mono text-sm">{label}</span>
      <span className="text-xs text-accent-400">download ↓</span>
    </a>
  );
}
