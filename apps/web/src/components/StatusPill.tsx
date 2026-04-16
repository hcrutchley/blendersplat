import type { JobStatus } from "@blendersplat/shared";
import clsx from "clsx";

const LABEL: Record<JobStatus, string> = {
  uploading: "uploading",
  queued: "queued",
  preprocessing: "preprocessing",
  training: "training",
  packaging: "packaging",
  ready: "ready",
  failed: "failed",
};

const STYLE: Record<JobStatus, string> = {
  uploading: "bg-zinc-800 text-zinc-300",
  queued: "bg-zinc-800 text-zinc-300",
  preprocessing: "bg-amber-500/10 text-amber-300 border border-amber-500/30",
  training: "bg-accent-500/10 text-accent-300 border border-accent-500/30",
  packaging: "bg-accent-500/10 text-accent-300 border border-accent-500/30",
  ready: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/30",
  failed: "bg-red-500/10 text-red-300 border border-red-500/30",
};

export function StatusPill({ status, pct }: { status: JobStatus; pct: number | null }) {
  const label = LABEL[status];
  const showPct =
    (status === "training" || status === "preprocessing") && typeof pct === "number";
  return (
    <span className={clsx("chip", STYLE[status])}>
      {label}
      {showPct ? ` · ${pct}%` : ""}
    </span>
  );
}
