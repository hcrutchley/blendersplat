"""Optional post-processing: compressed .splat, mesh extraction, preview render."""

from __future__ import annotations

import struct
import subprocess
from pathlib import Path

import numpy as np


def ply_to_splat(ply_path: Path, out_path: Path) -> Path:
    """Convert a Gaussian Splat .ply to the compact 32-byte-per-splat .splat.

    Format is the community-standard one used by antimatter15's viewer:
      position (float32 * 3), scale (float32 * 3),
      color (uint8 * 4), rotation (uint8 * 4)
    """
    from plyfile import PlyData  # type: ignore

    ply = PlyData.read(str(ply_path))
    v = ply["vertex"].data
    n = len(v)

    xyz = np.stack([v["x"], v["y"], v["z"]], axis=1).astype(np.float32)
    scales = np.exp(np.stack([v["scale_0"], v["scale_1"], v["scale_2"]], axis=1)).astype(np.float32)
    rot = np.stack([v["rot_0"], v["rot_1"], v["rot_2"], v["rot_3"]], axis=1).astype(np.float32)
    rot /= np.linalg.norm(rot, axis=1, keepdims=True) + 1e-8

    # DC SH → RGB.
    SH_C0 = 0.28209479177387814
    dc = np.stack([v["f_dc_0"], v["f_dc_1"], v["f_dc_2"]], axis=1).astype(np.float32)
    rgb = (0.5 + SH_C0 * dc).clip(0.0, 1.0)
    alpha = 1.0 / (1.0 + np.exp(-v["opacity"].astype(np.float32)))
    rgba = np.concatenate([rgb, alpha[:, None]], axis=1)
    rgba8 = (rgba * 255).astype(np.uint8)

    rot8 = ((rot * 128) + 128).clip(0, 255).astype(np.uint8)

    with open(out_path, "wb") as f:
        for i in range(n):
            f.write(struct.pack("<3f", *xyz[i]))
            f.write(struct.pack("<3f", *scales[i]))
            f.write(struct.pack("<4B", *rgba8[i]))
            f.write(struct.pack("<4B", *rot8[i]))
    return out_path


def render_turntable(
    config_path: Path,
    out_path: Path,
    num_frames: int = 120,
) -> Path | None:
    """Render a turntable MP4 via Nerfstudio's ns-render.

    Returns the mp4 path or None if rendering fails (non-fatal).
    """
    try:
        subprocess.run(
            [
                "ns-render", "spiral",
                "--load-config", str(config_path),
                "--output-path", str(out_path),
                "--frame-rate", "30",
                "--output-format", "video",
                "--seconds", str(max(2, num_frames // 30)),
            ],
            check=True,
        )
        return out_path if out_path.exists() else None
    except subprocess.CalledProcessError:
        return None


def extract_mesh(config_path: Path, out_path: Path) -> Path | None:
    """Run SuGaR-style mesh extraction. Best-effort; returns None on failure."""
    try:
        subprocess.run(
            [
                "ns-export", "poisson",
                "--load-config", str(config_path),
                "--output-dir", str(out_path.parent),
            ],
            check=True,
        )
        candidate = out_path.parent / "mesh.glb"
        if candidate.exists():
            return candidate
        # Fall back to obj if glb wasn't produced.
        obj = next(out_path.parent.glob("*.obj"), None)
        return obj
    except subprocess.CalledProcessError:
        return None
