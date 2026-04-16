export const QUALITY_PRESETS = ["draft", "standard", "high", "max"] as const;
export type QualityPreset = (typeof QUALITY_PRESETS)[number];

export const JOB_STATUSES = [
  "uploading",
  "queued",
  "preprocessing",
  "training",
  "packaging",
  "ready",
  "failed",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const SOURCE_TYPES = ["photos", "zip", "video"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export type VideoMode = "normal" | "timelapse";

export interface OutputOptions {
  ply: boolean;
  splat: boolean;
  mesh: boolean;
  preview: boolean;
}

export interface AdvancedOverrides {
  gpu?: "t4" | "l4" | "a10g" | "a100-40gb" | "a100-80gb";
  sfm?: "colmap" | "fastmap" | "instant";
  maxResolution?: number;
  iterations?: number;
  shDegree?: 0 | 1 | 2 | 3;
  blurThreshold?: number;
  maxFrames?: number;
}

export interface PresetConfig {
  gpu: NonNullable<AdvancedOverrides["gpu"]>;
  sfm: NonNullable<AdvancedOverrides["sfm"]>;
  maxResolution: number;
  iterations: number;
  shDegree: 0 | 1 | 2 | 3;
  timeoutSeconds: number;
  estimatedMinutes: [number, number];
  estimatedUsd: [number, number];
  label: string;
  description: string;
}

export const PRESETS: Record<QualityPreset, PresetConfig> = {
  draft: {
    gpu: "l4",
    sfm: "fastmap",
    maxResolution: 960,
    iterations: 7000,
    shDegree: 1,
    timeoutSeconds: 45 * 60,
    estimatedMinutes: [5, 10],
    estimatedUsd: [0.2, 0.5],
    label: "Draft",
    description: "Quick test. Lower resolution, fast SfM, cheap GPU.",
  },
  standard: {
    gpu: "a10g",
    sfm: "colmap",
    maxResolution: 1600,
    iterations: 15000,
    shDegree: 2,
    timeoutSeconds: 60 * 60,
    estimatedMinutes: [20, 35],
    estimatedUsd: [0.8, 1.5],
    label: "Standard",
    description: "Good balance. The default for most scenes.",
  },
  high: {
    gpu: "a100-40gb",
    sfm: "colmap",
    maxResolution: 0,
    iterations: 30000,
    shDegree: 3,
    timeoutSeconds: 90 * 60,
    estimatedMinutes: [45, 75],
    estimatedUsd: [2, 3],
    label: "High",
    description: "Full resolution, full SH, long training. For final delivery.",
  },
  max: {
    gpu: "a100-80gb",
    sfm: "colmap",
    maxResolution: 0,
    iterations: 50000,
    shDegree: 3,
    timeoutSeconds: 120 * 60,
    estimatedMinutes: [90, 150],
    estimatedUsd: [4, 7],
    label: "Max",
    description: "Overkill preset for tricky scenes. Expensive.",
  },
};

export interface JobRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: JobStatus;
  sourceType: SourceType;
  videoMode: VideoMode | null;
  frameStride: number | null;
  preset: QualityPreset;
  advanced: AdvancedOverrides | null;
  outputs: OutputOptions;
  inputPrefix: string;
  outputPrefix: string | null;
  modalCallId: string | null;
  progressPct: number | null;
  error: string | null;
  name: string | null;
}

export interface CreateJobRequest {
  name?: string;
  sourceType: SourceType;
  videoMode?: VideoMode;
  frameStride?: number;
  preset: QualityPreset;
  advanced?: AdvancedOverrides;
  outputs: OutputOptions;
  files: Array<{ name: string; size: number }>;
}

export interface CreateJobResponse {
  jobId: string;
  inputPrefix: string;
  uploads: Array<{
    fileName: string;
    key: string;
    url: string;
    method: "PUT";
  }>;
}

export interface JobProgress {
  status: JobStatus;
  progressPct: number | null;
  error: string | null;
  updatedAt: number;
  downloads?: {
    ply?: string;
    splat?: string;
    mesh?: string;
    preview?: string;
  };
}

export function resolvePreset(
  preset: QualityPreset,
  overrides: AdvancedOverrides | null | undefined,
): PresetConfig {
  const base = PRESETS[preset];
  if (!overrides) return base;
  return {
    ...base,
    gpu: overrides.gpu ?? base.gpu,
    sfm: overrides.sfm ?? base.sfm,
    maxResolution: overrides.maxResolution ?? base.maxResolution,
    iterations: overrides.iterations ?? base.iterations,
    shDegree: overrides.shDegree ?? base.shDegree,
  };
}
