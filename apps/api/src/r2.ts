import { AwsClient } from "aws4fetch";
import type { Env } from "./env";

function endpoint(env: Env): string {
  return `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
}

function client(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
}

export async function presignPut(
  env: Env,
  key: string,
  expiresSeconds = 3600,
): Promise<string> {
  const url = new URL(`${endpoint(env)}/${env.R2_BUCKET_NAME}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await client(env).sign(
    new Request(url, { method: "PUT" }),
    { aws: { signQuery: true } },
  );
  return signed.url;
}

export async function presignGet(
  env: Env,
  key: string,
  expiresSeconds = 3600,
): Promise<string> {
  const url = new URL(`${endpoint(env)}/${env.R2_BUCKET_NAME}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await client(env).sign(
    new Request(url, { method: "GET" }),
    { aws: { signQuery: true } },
  );
  return signed.url;
}

export async function objectExists(env: Env, key: string): Promise<boolean> {
  const head = await env.BUCKET.head(key);
  return head !== null;
}

export async function readText(env: Env, key: string): Promise<string | null> {
  const obj = await env.BUCKET.get(key);
  if (!obj) return null;
  return obj.text();
}
