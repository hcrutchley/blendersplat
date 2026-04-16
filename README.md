# BlenderSplat

A tiny, personal-use web app for training 3D Gaussian Splats from your own
photos or video, for use in VFX (Blender, Nuke).

- **Frontend + API** on Cloudflare (Workers, R2, D1, Queues). Deployed from
  this GitHub repo.
- **GPU compute** on [Modal](https://modal.com) — the frontend never touches a
  GPU.
- **Trainer**: [gsplat](https://github.com/nerfstudio-project/gsplat) via
  Nerfstudio's `splatfacto` (Apache-2.0 — commercial-safe).
- Output is a standard `.ply` Gaussian splat that drops into Blender (via the
  KIRI 3DGS Render addon) or Nuke 17's native splat nodes.

Single-user site — one shared password, stored as a Cloudflare secret.

## Architecture at a glance

```
Browser  ──►  Cloudflare Worker (Hono API, React UI)
                │
                ├── R2 (photos, videos, .ply outputs)     ◄──┐
                ├── D1 (job state: queued → ready)           │
                └── Queue ──► Dispatcher Worker ──► Modal ───┘
                                   ▲            (spawn GPU training)
                                   └── cron polls R2 for progress.json / error.txt
```

The Worker is the only thing the browser talks to. It hands out presigned R2
URLs for uploads, writes job metadata to D1, and publishes a message to a
Cloudflare Queue. The dispatcher Worker consumes that, calls the Modal web
endpoint to `spawn()` the GPU job, and records the Modal call id. Modal does
the heavy lifting and writes `progress.json` / the final `.ply` back to R2. A
cron in the dispatcher flips the D1 row to `ready` when it sees the output.

## Quality presets

| Preset | GPU | SfM | Max res | Iters | SH | Time | Cost |
|---|---|---|---|---|---|---|---|
| **Draft** | L4 | FastMap-style | 960 px | 7,000 | 1 | 5–10 min | ~$0.20–0.50 |
| **Standard** | A10G | COLMAP | 1600 px | 15,000 | 2 | 20–35 min | ~$0.80–1.50 |
| **High** | A100-40GB | COLMAP | native | 30,000 | 3 | 45–75 min | ~$2–3 |
| **Max** | A100-80GB | COLMAP | native | 50,000 | 3 | 90+ min | ~$4–7 |

You can pick a preset per job, or flip the Advanced disclosure to override
individual knobs (GPU, iterations, resolution cap, SH degree, blur threshold,
max frames).

## Video handling

- **Normal video** — a slider picks every Nth frame (1–60, default 10).
- **Timelapse** — every frame is kept.
- Frames are run through a Laplacian-variance blur filter before SfM.

## Outputs (per-job)

- `.ply` splat — always on, the Blender / Nuke interchange format.
- Compressed `.splat` — optional, smaller file, fine for quick web viewing.
- Mesh (`.glb`) — optional, via Nerfstudio's Poisson export (SuGaR-style).
- Turntable preview MP4 — optional, rendered from 8 novel views.

## One-time setup

Prerequisites: a Cloudflare account, a Modal account, `pnpm`, `node 20+`,
`python 3.11+`, the `wrangler` and `modal` CLIs.

### 1. Cloudflare resources

```bash
# Create the D1 database
wrangler d1 create blendersplat
# → copy the database_id into apps/api/wrangler.toml and workers/dispatcher/wrangler.toml

# Create the R2 bucket
wrangler r2 bucket create blendersplat

# Create the Queue
wrangler queues create blendersplat-jobs
wrangler queues create blendersplat-jobs-dlq

# Apply schema
pnpm migrate:remote
```

### 2. Cloudflare secrets

Run these inside `apps/api/` (shared password + session signing + R2 S3 keys):

```bash
wrangler secret put APP_PASSWORD           # the single password you'll use to sign in
wrangler secret put SESSION_SECRET         # random 32+ byte hex/string
wrangler secret put R2_ACCESS_KEY_ID       # from R2 → Manage API Tokens
wrangler secret put R2_SECRET_ACCESS_KEY
wrangler secret put R2_BUCKET_NAME         # `blendersplat`
wrangler secret put R2_ACCOUNT_ID          # your Cloudflare account id
```

And inside `workers/dispatcher/`:

```bash
wrangler secret put MODAL_TOKEN_ID         # from `modal token new`
wrangler secret put MODAL_TOKEN_SECRET
wrangler secret put MODAL_WORKSPACE        # your Modal workspace slug
wrangler secret put MODAL_APP_NAME         # blendersplat
wrangler secret put MODAL_FUNCTION_NAME    # web
wrangler secret put R2_ACCOUNT_ID
wrangler secret put R2_BUCKET_NAME
```

### 3. Modal secrets

Create two named secrets in your Modal workspace:

```bash
modal secret create r2-credentials \
  R2_ACCOUNT_ID=... \
  R2_ACCESS_KEY_ID=... \
  R2_SECRET_ACCESS_KEY=... \
  R2_BUCKET_NAME=blendersplat

# Any random strings — the dispatcher Worker sends these as headers so only
# the Worker can trigger training.
modal secret create modal-ingress \
  INGRESS_TOKEN_ID=<random> \
  INGRESS_TOKEN_SECRET=<random>
```

Then update the dispatcher Worker secrets `MODAL_TOKEN_ID` / `MODAL_TOKEN_SECRET`
to match the ingress values (they're used as `x-modal-token-id` / `x-modal-token-secret`
headers against the FastAPI endpoint).

### 4. Deploy

Push to `main` — the GitHub Action deploys both Workers (via
`cloudflare/wrangler-action`) and the Modal app (`modal deploy`).

```
.github/workflows/deploy.yml
```

Required GitHub Actions secrets:

- `CLOUDFLARE_API_TOKEN` — scoped to Workers + D1 + R2 + Queues.
- `CLOUDFLARE_ACCOUNT_ID`.
- `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`.

## Local dev

```bash
pnpm install
pnpm --filter @blendersplat/api dev          # http://127.0.0.1:8787
pnpm --filter @blendersplat/web dev          # http://127.0.0.1:5173 (proxies /api to Worker)
```

For local iteration without burning Modal GPU time, mock `spawn()` in
`modal_app/pipeline.py` to write a canned progress.json and dummy splat.ply
back to R2.

## Using the outputs

### Blender

1. Install the [KIRI 3DGS Render addon](https://github.com/Kiri-Innovation/3dgs-render-blender-addon).
2. Import the downloaded `.ply`.
3. Use the addon's Eevee integration to composite with your scene.

### Nuke

Nuke 17 has native Gaussian splat support via `GeoImport` / `SplatRender`
nodes. Drop the `.ply` in and you can move a virtual camera through the scene.

## Licensing

Trainer is [gsplat](https://github.com/nerfstudio-project/gsplat) +
[Nerfstudio](https://github.com/nerfstudio-project/nerfstudio) — Apache-2.0.
We intentionally avoid the original INRIA 3DGS code because that's
non-commercial research only.

This repo is unlicensed by default — it's a personal project scaffolded for
your VFX experiments.
