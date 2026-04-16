import type { QualityPreset } from "@blendersplat/shared";
import { PRESETS } from "@blendersplat/shared";

export function PresetCard({
  value,
  selected,
  onSelect,
}: {
  value: QualityPreset;
  selected: boolean;
  onSelect: (v: QualityPreset) => void;
}) {
  const p = PRESETS[value];
  return (
    <button
      onClick={() => onSelect(value)}
      className={`rounded-xl border p-4 text-left transition-colors ${
        selected
          ? "border-accent-500 bg-accent-500/5"
          : "border-zinc-800 hover:border-zinc-700"
      }`}
    >
      <div className="flex items-baseline justify-between">
        <div className="font-medium">{p.label}</div>
        <div className="text-xs text-zinc-500 font-mono">{p.gpu.toUpperCase()}</div>
      </div>
      <div className="mt-2 text-xs text-zinc-400">{p.description}</div>
      <div className="mt-3 flex gap-3 text-xs text-zinc-500 font-mono">
        <span>{p.estimatedMinutes[0]}–{p.estimatedMinutes[1]} min</span>
        <span>·</span>
        <span>~${p.estimatedUsd[0]}–${p.estimatedUsd[1]}</span>
      </div>
    </button>
  );
}
