import { useRef, useState, type DragEvent } from "react";
import type { SourceType } from "@blendersplat/shared";

export function Dropzone({
  sourceType,
  files,
  onChange,
}: {
  sourceType: SourceType;
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const accept = sourceType === "video"
    ? "video/*"
    : sourceType === "zip"
      ? ".zip,application/zip"
      : "image/*";
  const multiple = sourceType === "photos";

  function handleFiles(list: FileList | null) {
    if (!list) return;
    const arr = Array.from(list);
    if (!multiple) {
      onChange(arr.slice(0, 1));
    } else {
      onChange(arr);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  return (
    <div>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          dragging ? "border-accent-500 bg-accent-500/5" : "border-zinc-800 hover:border-zinc-700"
        }`}
      >
        <div className="text-sm">
          {files.length > 0
            ? `${files.length} file${files.length > 1 ? "s" : ""} selected — click to replace`
            : sourceType === "photos"
              ? "Drop photos here, or click to browse"
              : sourceType === "zip"
                ? "Drop a .zip of photos here, or click to browse"
                : "Drop your video here, or click to browse"}
        </div>
        <div className="text-xs text-zinc-500 mt-1">
          {sourceType === "photos" && "20–500 photos is the sweet spot. JPG or PNG."}
          {sourceType === "video" && "Any mp4/mov. 20 s to 2 min works well."}
          {sourceType === "zip" && "Zip your photo folder and drop it in."}
        </div>
        <input
          ref={inputRef}
          className="hidden"
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>
      {files.length > 0 && files.length <= 8 && (
        <ul className="mt-3 space-y-1 text-xs font-mono text-zinc-500">
          {files.map((f) => (
            <li key={f.name}>{f.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
