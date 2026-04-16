import type { Env } from "./env";

// Modal exposes user-defined web endpoints (ASGI/FastAPI apps) at a stable URL
// derived from workspace + app + label. We treat the Modal app as an opaque
// HTTP service with two endpoints:
//   POST /spawn   → { jobId, config } → { callId }
//   GET  /health  → { ok: true }
//
// Authentication uses Modal proxy tokens passed as a header the Modal app
// validates inside the endpoint handler.

function endpointBase(env: Env): string {
  return `https://${env.MODAL_WORKSPACE}--${env.MODAL_APP_NAME}-${env.MODAL_FUNCTION_NAME}.modal.run`;
}

export async function spawnModalJob(
  env: Env,
  jobId: string,
  config: unknown,
): Promise<string> {
  const res = await fetch(`${endpointBase(env)}/spawn`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-modal-token-id": env.MODAL_TOKEN_ID,
      "x-modal-token-secret": env.MODAL_TOKEN_SECRET,
    },
    body: JSON.stringify({ jobId, config }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`modal spawn failed (${res.status}): ${text.slice(0, 500)}`);
  }
  const body = (await res.json()) as { callId?: string };
  if (!body.callId) throw new Error("modal spawn returned no callId");
  return body.callId;
}
