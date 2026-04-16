import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Env } from "./env";

const COOKIE_NAME = "bsplat_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return b64url(new Uint8Array(sig));
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(secret: string, payload: string): Promise<string> {
  const sig = await hmac(secret, payload);
  return `${payload}.${sig}`;
}

async function verify(secret: string, token: string): Promise<string | null> {
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return null;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = await hmac(secret, payload);
  if (!timingSafeEqual(sig, expected)) return null;
  const [issuedAtStr] = payload.split(":");
  const issuedAt = Number(issuedAtStr);
  if (!Number.isFinite(issuedAt)) return null;
  if (Date.now() / 1000 - issuedAt > SESSION_TTL_SECONDS) return null;
  return payload;
}

export async function issueSession(c: Context<{ Bindings: Env }>): Promise<void> {
  const payload = `${Math.floor(Date.now() / 1000)}:ok`;
  const token = await sign(c.env.SESSION_SECRET, payload);
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSession(c: Context<{ Bindings: Env }>): void {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
}

export const requireAuth: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return c.json({ error: "unauthorized" }, 401);
  const ok = await verify(c.env.SESSION_SECRET, token);
  if (!ok) return c.json({ error: "unauthorized" }, 401);
  await next();
};

export async function checkPassword(env: Env, submitted: string): Promise<boolean> {
  const expected = env.APP_PASSWORD;
  if (!expected) return false;
  if (submitted.length !== expected.length) {
    // still do the compare to not leak length via timing, but fail
    await hmac(env.SESSION_SECRET, submitted);
    return false;
  }
  return timingSafeEqual(submitted, expected);
}
