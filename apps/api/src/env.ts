export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  JOBS_QUEUE: Queue<QueueJobMessage>;
  ASSETS: Fetcher;

  PUBLIC_APP_NAME: string;
  R2_PUBLIC_ENDPOINT: string;

  APP_PASSWORD: string;
  SESSION_SECRET: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
  R2_ACCOUNT_ID: string;
}

export interface QueueJobMessage {
  jobId: string;
}
