import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type {
  CreateJobRequest,
  CreateJobResponse,
  OutputOptions,
  QualityPreset,
  SourceType,
  VideoMode,
} from "@blendersplat/shared";
import { PRESETS } from "@blendersplat/shared";
import { api } from "../api";
import { PresetCard } from "../components/PresetCard";
import { Dropzone } from "../components/Dropzone";

const DEFAULT_OUTPUTS: OutputOptions = { ply: true, splat: false, mesh: false, preview: false };

export function NewJobPage() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("photos");
  const [videoMode, setVideoMode] = useState<VideoMode>("normal");
  const [frameStride, setFrameStride] = useState(10);
  const [preset, setPreset] = useState<QualityPreset>("standard");
  const [outputs, setOutputs] = useState<OutputOptions>(DEFAULT_OUTPUTS);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalBytes = useMemo(() => files.reduce((s, f) => s + f.size, 0), [files]);

  const canSubmit =
    !submitting &&
    files.length > 0 &&
    (sourceType !== "video" || files.length === 1) &&
    (sourceType !== "zip" || files.length === 1);

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    setUploadPct(0);
    try {
      const req: CreateJobRequest = {
        name: name.trim() || undefined,
        sourceType,
        videoMode: sourceType === "video" ? videoMode : undefined,
        frameStride: sourceType === "video" && videoMode === "normal" ? frameStride : undefined,
        preset,
        outputs,
        files: files.map((f) => ({ name: f.name, size: f.size })),
      };
      const created = await api.post<CreateJobResponse>("/api/jobs", req);

      let uploaded = 0;
      for (let i = 0; i < files.length; i++) {
        const target = created.uploads[i];
        const file = files[i];
        if (!target || !file) continue;
        await uploadFile(target.url, file, (delta) => {
          uploaded += delta;
          setUploadPct(Math.round((uploaded / Math.max(totalBytes, 1)) * 100));
        });
      }

      await api.post(`/api/jobs/${created.jobId}/commit`);
      nav(`/jobs/${created.jobId}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
      setUploadPct(null);
    }
  }

  function setSource(t: SourceType) {
    setSourceType(t);
    setFiles([]);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">New splat</h1>
        <p className="text-zinc-500 mt-1">Upload, pick a quality, walk away.</p>
      </div>

      <section className="card p-6 space-y-4">
        <label className="block text-sm font-medium">Name <span className="text-zinc-500">(optional)</span></label>
        <input
          className="input"
          placeholder="My living room"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </section>

      <section className="card p-6 space-y-4">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">Source</h2>
        <div className="grid grid-cols-3 gap-2">
          {([
            ["photos", "Photos", "many .jpg/.png"],
            ["zip", "Photos (.zip)", "single archive"],
            ["video", "Video", "mp4 / mov"],
          ] as const).map(([value, label, sub]) => (
            <button
              key={value}
              onClick={() => setSource(value)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                sourceType === value
                  ? "border-accent-500 bg-accent-500/5"
                  : "border-zinc-800 hover:border-zinc-700"
              }`}
            >
              <div className="font-medium">{label}</div>
              <div className="text-xs text-zinc-500 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>

        {sourceType === "video" && (
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-2 gap-2">
              {(["normal", "timelapse"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setVideoMode(m)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    videoMode === m
                      ? "border-accent-500 bg-accent-500/5"
                      : "border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  <div className="font-medium capitalize">{m === "normal" ? "Normal video" : "Timelapse"}</div>
                  <div className="text-xs text-zinc-500 mt-0.5">
                    {m === "normal" ? "Pick every Nth frame" : "Use every frame"}
                  </div>
                </button>
              ))}
            </div>
            {videoMode === "normal" && (
              <div className="flex items-center gap-3">
                <label className="text-sm text-zinc-400 w-40">Every Nth frame</label>
                <input
                  type="range"
                  min={1}
                  max={60}
                  value={frameStride}
                  onChange={(e) => setFrameStride(Number(e.target.value))}
                  className="flex-1 accent-accent-500"
                />
                <span className="font-mono text-sm w-12 text-right">{frameStride}</span>
              </div>
            )}
          </div>
        )}

        <Dropzone
          sourceType={sourceType}
          files={files}
          onChange={setFiles}
        />
      </section>

      <section className="card p-6 space-y-4">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">Quality preset</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {(Object.keys(PRESETS) as QualityPreset[]).map((key) => (
            <PresetCard key={key} value={key} selected={preset === key} onSelect={setPreset} />
          ))}
        </div>
      </section>

      <section className="card p-6 space-y-4">
        <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">Outputs</h2>
        <div className="space-y-2">
          {([
            ["ply", "Raw .ply splat", "Default. Works in Blender (KIRI addon) and Nuke 17."],
            ["splat", "Compressed .splat", "Smaller file for web viewers. Lossy."],
            ["mesh", "Extracted mesh (.glb)", "SuGaR meshing — adds 10–20 min GPU time."],
            ["preview", "Turntable preview (.mp4)", "8 novel views so you can judge quality quickly."],
          ] as const).map(([key, title, sub]) => (
            <label key={key} className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={outputs[key]}
                disabled={key === "ply"}
                onChange={(e) => setOutputs({ ...outputs, [key]: e.target.checked })}
                className="mt-1 accent-accent-500"
              />
              <div>
                <div className="text-sm font-medium">{title}{key === "ply" && <span className="text-zinc-500"> · always on</span>}</div>
                <div className="text-xs text-zinc-500">{sub}</div>
              </div>
            </label>
          ))}
        </div>
      </section>

      {error && <div className="text-sm text-red-400">{error}</div>}

      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-500 font-mono">
          {files.length > 0 && `${files.length} file${files.length > 1 ? "s" : ""} · ${formatBytes(totalBytes)}`}
        </div>
        <button className="btn-primary" onClick={submit} disabled={!canSubmit}>
          {submitting
            ? uploadPct !== null
              ? `uploading ${uploadPct}%…`
              : "starting…"
            : "Start training"}
        </button>
      </div>
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function uploadFile(
  url: string,
  file: File,
  onProgress: (delta: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    let lastLoaded = 0;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(e.loaded - lastLoaded);
        lastLoaded = e.loaded;
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`upload failed: ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("upload network error"));
    xhr.send(file);
  });
}
