"""The actual training logic — called from pipeline.py's run_job function."""

from __future__ import annotations

import shutil
import tempfile
import traceback
from pathlib import Path
from typing import Any

from . import r2
from . import preprocess
from . import train
from . import postprocess


def _progress(job_id: str, progress_key: str, status: str, pct: int | None = None) -> None:
    payload: dict[str, Any] = {"status": status}
    if pct is not None:
        payload["pct"] = pct
    r2.put_json(progress_key, payload)


def execute(job_id: str, config: dict) -> dict:
    """Run the full pipeline. Any exception is caught and surfaced via error.txt."""
    progress_key = config["progressKey"]
    error_key = config["errorKey"]
    output_prefix = config["outputPrefix"].rstrip("/")

    try:
        workdir = Path(tempfile.mkdtemp(prefix=f"bsplat_{job_id}_"))
        _progress(job_id, progress_key, "preprocessing", pct=5)

        input_dir = workdir / "input"
        images_dir = workdir / "images"
        colmap_ws = workdir / "colmap"
        dataset_dir = workdir / "dataset"

        # 1. Pull inputs from R2.
        r2.download_prefix(config["inputPrefix"], input_dir)
        _progress(job_id, progress_key, "preprocessing", pct=15)

        # 2. Shape inputs into a flat `images/` folder.
        source_type = config["sourceType"]
        if source_type == "video":
            video = _first_file(input_dir, {".mp4", ".mov", ".mkv", ".webm"})
            if not video:
                raise RuntimeError("no video file found in input")
            stride = int(config.get("frameStride") or 1)
            if config.get("videoMode") == "timelapse":
                stride = 1
            preprocess.extract_video_frames(video, images_dir, stride=stride)
        elif source_type == "zip":
            archive = _first_file(input_dir, {".zip"})
            if not archive:
                raise RuntimeError("no .zip found in input")
            preprocess.unzip_photos(archive, images_dir)
        else:  # photos
            images_dir.mkdir(parents=True, exist_ok=True)
            for p in input_dir.iterdir():
                if p.suffix.lower() in {".jpg", ".jpeg", ".png"}:
                    shutil.copy2(p, images_dir / p.name)

        kept = preprocess.drop_blurry(images_dir)
        if kept < 8:
            raise RuntimeError(f"not enough usable frames after blur filter ({kept})")
        _progress(job_id, progress_key, "preprocessing", pct=35)

        # 3. Run COLMAP and wrap for Nerfstudio.
        preprocess.run_colmap(images_dir, colmap_ws)
        _progress(job_id, progress_key, "preprocessing", pct=70)

        preprocess.colmap_to_nerfstudio(colmap_ws, images_dir, dataset_dir)
        _progress(job_id, progress_key, "training", pct=0)

        # 4. Train.
        preset = config["resolved"]
        output_dir = workdir / "train"
        ply = train.train_splatfacto(
            dataset_dir=dataset_dir,
            output_dir=output_dir,
            iterations=int(preset["iterations"]),
            sh_degree=int(preset["shDegree"]),
            max_resolution=int(preset["maxResolution"]),
        )
        _progress(job_id, progress_key, "packaging", pct=90)

        # 5. Upload outputs.
        outputs = config.get("outputs", {})
        r2.upload_file(ply, f"{output_prefix}/splat.ply", content_type="application/octet-stream")

        # Locate the training config.yml for rendering / meshing.
        config_candidates = list(output_dir.glob("*/splatfacto/*/config.yml"))
        config_yml = config_candidates[-1] if config_candidates else None

        if outputs.get("splat"):
            splat_path = workdir / "splat.splat"
            postprocess.ply_to_splat(ply, splat_path)
            r2.upload_file(splat_path, f"{output_prefix}/splat.splat")

        if outputs.get("preview") and config_yml:
            preview_path = workdir / "preview.mp4"
            rendered = postprocess.render_turntable(config_yml, preview_path)
            if rendered:
                r2.upload_file(rendered, f"{output_prefix}/preview.mp4", content_type="video/mp4")

        if outputs.get("mesh") and config_yml:
            mesh_path = workdir / "mesh.glb"
            mesh = postprocess.extract_mesh(config_yml, mesh_path)
            if mesh and mesh.exists():
                r2.upload_file(mesh, f"{output_prefix}/mesh.glb")

        _progress(job_id, progress_key, "ready", pct=100)
        return {"ok": True, "outputPrefix": output_prefix}

    except Exception as exc:  # surface to Worker via R2
        tb = traceback.format_exc()
        msg = f"{exc}\n\n{tb}"
        try:
            r2.put_text(error_key, msg[:4000])
        except Exception:
            pass
        raise


def _first_file(directory: Path, suffixes: set[str]) -> Path | None:
    for p in sorted(directory.iterdir()):
        if p.suffix.lower() in suffixes:
            return p
    return None
