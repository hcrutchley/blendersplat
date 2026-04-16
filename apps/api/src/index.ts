import { Hono } from "hono";
import { ulid } from "ulid";
import type { CreateJobResponse } from "@blendersplat/shared";
import type { Env } from "./env";
import { checkPassword, clearSession, issueSession, requireAuth } from "./auth";
import {
  getJob,
  insertJob,
  listJobs,
  parseCreateJobRequest,
  updateJob,
} from "./jobs";
import { presignPut } from "./r2";
import { jobProgress } from "./progress";

const app = new Hono<{ Bindings: Env }>();

// Health check.
app.get("/api/health", (c) => c.json({ ok: true, app: c.env.PUBLIC_APP_NAME }));

// --- Auth ---

app.post("/api/login", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { password?: unknown } | null;
  const submitted = typeof body?.password === "string" ? body.password : "";
  const ok = await checkPassword(c.env, submitted);
  if (!ok) return c.json({ error: "invalid password" }, 401);
  await issueSession(c);
  return c.json({ ok: true });
});

app.post("/api/logout", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

app.get("/api/me", requireAuth, (c) => c.json({ ok: true }));

// --- Jobs ---

app.get("/api/jobs", requireAuth, async (c) => {
  const jobs = await listJobs(c.env);
  return c.json({ jobs });
});

app.post("/api/jobs", requireAuth, async (c) => {
  const raw = await c.req.json().catch(() => null);
  let req;
  try {
    req = parseCreateJobRequest(raw);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400);
  }

  const jobId = ulid().toLowerCase();
  const inputPrefix = `jobs/${jobId}/input`;

  await insertJob(c.env, {
    id: jobId,
    name: req.name ?? null,
    status: "uploading",
    sourceType: req.sourceType,
    videoMode: req.videoMode ?? null,
    frameStride: req.frameStride ?? null,
    preset: req.preset,
    advanced: req.advanced ?? null,
    outputs: req.outputs,
    inputPrefix,
  });

  // Presign one PUT per file. Multipart uploads are handled by the S3 JS SDK
  // transparently on the client side when using a signed PUT URL against R2
  // is not enough for >5 GB; we cap size client-side. For simplicity we use
  // single-PUT presigned URLs here — R2 accepts up to 5 GB per PUT which is
  // fine for typical phone-video scenes.
  const uploads: CreateJobResponse["uploads"] = [];
  for (const file of req.files) {
    const safeName = file.name.replace(/[^\w.\-]/g, "_").slice(0, 200);
    const key = `${inputPrefix}/${safeName}`;
    const url = await presignPut(c.env, key, 6 * 3600);
    uploads.push({ fileName: file.name, key, url, method: "PUT" });
  }

  return c.json<CreateJobResponse>({ jobId, inputPrefix, uploads });
});

app.post("/api/jobs/:id/commit", requireAuth, async (c) => {
  const id = c.req.param("id");
  const job = await getJob(c.env, id);
  if (!job) return c.json({ error: "not found" }, 404);
  if (job.status !== "uploading") {
    return c.json({ error: `cannot commit job in status ${job.status}` }, 409);
  }
  await updateJob(c.env, id, { status: "queued" });
  await c.env.JOBS_QUEUE.send({ jobId: id });
  return c.json({ ok: true });
});

app.get("/api/jobs/:id", requireAuth, async (c) => {
  const id = c.req.param("id");
  const job = await getJob(c.env, id);
  if (!job) return c.json({ error: "not found" }, 404);
  return c.json({ job });
});

app.get("/api/jobs/:id/progress", requireAuth, async (c) => {
  const id = c.req.param("id");
  const job = await getJob(c.env, id);
  if (!job) return c.json({ error: "not found" }, 404);
  const progress = await jobProgress(c.env, job);
  return c.json(progress);
});

app.delete("/api/jobs/:id", requireAuth, async (c) => {
  const id = c.req.param("id");
  const job = await getJob(c.env, id);
  if (!job) return c.json({ error: "not found" }, 404);
  // Best-effort delete of R2 objects with the job prefix. R2 list+delete is
  // eventually consistent but fine for cleanup.
  const prefixes = [job.inputPrefix];
  if (job.outputPrefix) prefixes.push(job.outputPrefix);
  for (const prefix of prefixes) {
    let cursor: string | undefined;
    do {
      const res = await c.env.BUCKET.list({ prefix, cursor });
      if (res.objects.length) {
        await c.env.BUCKET.delete(res.objects.map((o) => o.key));
      }
      cursor = res.truncated ? res.cursor : undefined;
    } while (cursor);
  }
  await c.env.DB.prepare("DELETE FROM jobs WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

// --- Static UI fallthrough ---
// Anything not matched above is served by the ASSETS binding (the built Vite app).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
