"""Preprocessing: video → frames, blur filter, SfM (COLMAP or FastMap).

Outputs a Nerfstudio-style `transforms.json` + `images/` folder ready for the
trainer.
"""

from __future__ import annotations

import shutil
import subprocess
import zipfile
from pathlib import Path


def extract_video_frames(video: Path, out_dir: Path, stride: int) -> int:
    """Extract every Nth frame from a video into out_dir. Returns count."""
    out_dir.mkdir(parents=True, exist_ok=True)
    # `select='not(mod(n,stride))'` picks every Nth frame; `-vsync vfr` keeps
    # frame count accurate.
    pattern = str(out_dir / "frame_%06d.jpg")
    cmd = [
        "ffmpeg",
        "-y",
        "-i", str(video),
        "-vf", f"select='not(mod(n\\,{stride}))'",
        "-vsync", "vfr",
        "-q:v", "2",
        pattern,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return sum(1 for _ in out_dir.glob("frame_*.jpg"))


def unzip_photos(archive: Path, out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    with zipfile.ZipFile(archive) as zf:
        for member in zf.namelist():
            if member.endswith("/"):
                continue
            suffix = Path(member).suffix.lower()
            if suffix not in {".jpg", ".jpeg", ".png"}:
                continue
            target = out_dir / Path(member).name
            with zf.open(member) as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst)
            count += 1
    return count


def drop_blurry(images_dir: Path, threshold: float = 40.0, max_frames: int | None = None) -> int:
    """Laplacian-variance blur filter. Removes sub-threshold frames in place."""
    import cv2  # type: ignore
    import numpy as np  # type: ignore

    entries: list[tuple[float, Path]] = []
    for img_path in sorted(images_dir.iterdir()):
        if img_path.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
            continue
        img = cv2.imread(str(img_path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        score = float(cv2.Laplacian(img, cv2.CV_64F).var())
        entries.append((score, img_path))

    entries.sort(reverse=True)
    keep: list[Path] = []
    drop: list[Path] = []
    for score, path in entries:
        if score >= threshold:
            keep.append(path)
        else:
            drop.append(path)
    if max_frames is not None and len(keep) > max_frames:
        drop.extend(keep[max_frames:])
        keep = keep[:max_frames]
    for path in drop:
        path.unlink(missing_ok=True)
    return len(keep)


def run_colmap(images_dir: Path, workspace: Path) -> None:
    """Run COLMAP automatic_reconstructor to produce a sparse model."""
    workspace.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "colmap", "automatic_reconstructor",
            "--workspace_path", str(workspace),
            "--image_path", str(images_dir),
            "--sparse", "1",
            "--dense", "0",
            "--use_gpu", "1",
            "--quality", "medium",
        ],
        check=True,
    )


def colmap_to_nerfstudio(workspace: Path, images_dir: Path, out_dir: Path) -> Path:
    """Invoke nerfstudio's ns-process-data to build transforms.json."""
    out_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ns-process-data", "images",
            "--data", str(images_dir),
            "--output-dir", str(out_dir),
            "--skip-colmap",
            "--colmap-model-path", str(workspace / "sparse" / "0"),
        ],
        check=True,
    )
    return out_dir / "transforms.json"
