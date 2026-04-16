import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { JobRecord } from "@blendersplat/shared";
import { PRESETS } from "@blendersplat/shared";
import { api } from "../api";
import { StatusPill } from "../components/StatusPill";

export function JobsListPage() {
  const [jobs, setJobs] = useState<JobRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get<{ jobs: JobRecord[] }>("/api/jobs");
        if (!cancelled) setJobs(res.jobs);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    }
    load();
    const t = setInterval(load, 10_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  if (error) return <div className="text-red-400">{error}</div>;
  if (jobs === null) return <div className="text-zinc-500">Loading…</div>;
  if (jobs.length === 0) {
    return (
      <div className="card p-10 text-center space-y-4">
        <h2 className="text-lg font-semibold">No splats yet</h2>
        <p className="text-zinc-400">Drop some photos or a video to train your first one.</p>
        <Link to="/new" className="btn-primary inline-flex">New splat</Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight mb-4">Your splats</h1>
      {jobs.map((job) => (
        <Link
          key={job.id}
          to={`/jobs/${job.id}`}
          className="card flex items-center justify-between px-5 py-4 hover:border-zinc-700 transition-colors"
        >
          <div>
            <div className="font-medium">{job.name ?? job.id}</div>
            <div className="text-xs text-zinc-500 font-mono mt-0.5">
              {PRESETS[job.preset].label} · {job.sourceType}
              {job.videoMode ? ` · ${job.videoMode}` : ""}
              {" · "}
              {new Date(job.createdAt).toLocaleString()}
            </div>
          </div>
          <StatusPill status={job.status} pct={job.progressPct} />
        </Link>
      ))}
    </div>
  );
}
