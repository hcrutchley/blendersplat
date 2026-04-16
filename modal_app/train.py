"""Training: invoke Nerfstudio's splatfacto (gsplat) on the prepared dataset."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path


def train_splatfacto(
    dataset_dir: Path,
    output_dir: Path,
    iterations: int,
    sh_degree: int,
    max_resolution: int,
) -> Path:
    """Run `ns-train splatfacto` and return the final `.ply` path.

    Nerfstudio writes checkpoints to
    `<output_dir>/<experiment>/<timestamp>/nerfstudio_models`. After training
    we invoke `ns-export gaussian-splat` to dump the splat as a .ply.
    """
    output_dir.mkdir(parents=True, exist_ok=True)

    downscale_factor = 1
    if max_resolution > 0:
        # ns-process-data already wrote images; splatfacto's --pipeline.datamanager
        # supports downscale factors via the dataparser.
        downscale_factor = _downscale_for(max_resolution, dataset_dir)

    train_cmd = [
        "ns-train", "splatfacto",
        "--data", str(dataset_dir),
        "--output-dir", str(output_dir),
        "--max-num-iterations", str(iterations),
        "--pipeline.model.sh-degree", str(sh_degree),
        "--viewer.quit-on-train-completion", "True",
        "nerfstudio-data",
        "--downscale-factor", str(downscale_factor),
    ]
    subprocess.run(train_cmd, check=True)

    # Locate the most recent experiment run under output_dir.
    runs = sorted(output_dir.glob("*/splatfacto/*"), key=lambda p: p.stat().st_mtime)
    if not runs:
        raise RuntimeError("splatfacto produced no output")
    run_dir = runs[-1]
    config = run_dir / "config.yml"

    export_dir = output_dir / "export"
    export_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ns-export", "gaussian-splat",
            "--load-config", str(config),
            "--output-dir", str(export_dir),
        ],
        check=True,
    )

    # ns-export writes `splat.ply` inside export_dir.
    ply = export_dir / "splat.ply"
    if not ply.exists():
        # Fall back to first .ply we can find.
        candidates = list(export_dir.rglob("*.ply"))
        if not candidates:
            raise RuntimeError("no .ply in export dir")
        ply = candidates[0]
        shutil.copy2(ply, export_dir / "splat.ply")
        ply = export_dir / "splat.ply"
    return ply


def _downscale_for(max_resolution: int, dataset_dir: Path) -> int:
    """Pick a power-of-two downscale that brings the longer edge ≤ max_resolution."""
    try:
        from PIL import Image  # type: ignore
    except ImportError:
        return 1
    images = sorted((dataset_dir / "images").glob("*"))
    if not images:
        return 1
    with Image.open(images[0]) as im:
        long_edge = max(im.size)
    factor = 1
    while long_edge // factor > max_resolution and factor < 8:
        factor *= 2
    return factor
