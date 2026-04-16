"""Modal entrypoint for the BlenderSplat training pipeline.

Exposes a FastAPI web endpoint `/spawn` that the Cloudflare dispatcher Worker
calls to start a training run. The actual training runs asynchronously via
`<gpu_fn>.spawn(...)`; progress is written back to R2 so the Worker cron can
read canonical state from R2 rather than polling Modal itself.
"""

from __future__ import annotations

import os
from typing import Any

import modal

APP_NAME = os.environ.get("MODAL_APP_NAME", "blendersplat")

app = modal.App(APP_NAME)

# Heavy image — COLMAP + CUDA + Nerfstudio. Built once and cached by Modal.
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "git", "wget", "build-essential", "ffmpeg", "colmap",
        "libglu1-mesa", "libgl1", "libglib2.0-0",
    )
    .pip_install(
        "torch==2.3.1",
        "torchvision==0.18.1",
        "numpy<2",
        "opencv-python-headless",
        "pillow",
        "plyfile",
        "boto3",
        "fastapi",
        "pydantic",
    )
    .pip_install(
        "gsplat",
        "nerfstudio",
        extra_options="--no-build-isolation",
    )
)

r2_secret = modal.Secret.from_name("r2-credentials")
ingress_secret = modal.Secret.from_name("modal-ingress")


def _run(job_id: str, config: dict) -> dict:
    from . import runner
    return runner.execute(job_id, config)


# One function per GPU tier. Modal pins the GPU at function-declaration time,
# so to let the preset picker actually choose a GPU we expose several.
@app.function(image=image, gpu="T4", timeout=60 * 45, secrets=[r2_secret])
def run_t4(job_id: str, config: dict) -> dict:
    return _run(job_id, config)


@app.function(image=image, gpu="L4", timeout=60 * 45, secrets=[r2_secret])
def run_l4(job_id: str, config: dict) -> dict:
    return _run(job_id, config)


@app.function(image=image, gpu="A10G", timeout=60 * 60, secrets=[r2_secret])
def run_a10g(job_id: str, config: dict) -> dict:
    return _run(job_id, config)


@app.function(image=image, gpu="A100-40GB", timeout=60 * 90, secrets=[r2_secret])
def run_a100_40gb(job_id: str, config: dict) -> dict:
    return _run(job_id, config)


@app.function(image=image, gpu="A100-80GB", timeout=60 * 60 * 2, secrets=[r2_secret])
def run_a100_80gb(job_id: str, config: dict) -> dict:
    return _run(job_id, config)


_GPU_FUNCTIONS = {
    "t4": run_t4,
    "l4": run_l4,
    "a10g": run_a10g,
    "a100-40gb": run_a100_40gb,
    "a100-80gb": run_a100_80gb,
}


@app.function(image=image, secrets=[ingress_secret], timeout=30)
@modal.asgi_app()
def web() -> Any:
    from fastapi import FastAPI, Header, HTTPException
    from pydantic import BaseModel

    api = FastAPI()

    expected_id = os.environ["INGRESS_TOKEN_ID"]
    expected_secret = os.environ["INGRESS_TOKEN_SECRET"]

    class SpawnRequest(BaseModel):
        jobId: str
        config: dict

    def check(token_id: str | None, token_secret: str | None) -> None:
        if token_id != expected_id or token_secret != expected_secret:
            raise HTTPException(status_code=401, detail="unauthorized")

    @api.get("/health")
    def health() -> dict:
        return {"ok": True}

    @api.post("/spawn")
    def spawn(
        req: SpawnRequest,
        x_modal_token_id: str | None = Header(default=None),
        x_modal_token_secret: str | None = Header(default=None),
    ) -> dict:
        check(x_modal_token_id, x_modal_token_secret)
        gpu_tier = (req.config.get("resolved", {}) or {}).get("gpu") or "a10g"
        fn = _GPU_FUNCTIONS.get(gpu_tier, run_a10g)
        call = fn.spawn(req.jobId, req.config)
        return {"callId": call.object_id, "gpu": gpu_tier}

    return api
