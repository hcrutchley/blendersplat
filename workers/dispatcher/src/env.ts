export interface QueueJobMessage {
  jobId: string;
}

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;

  MODAL_TOKEN_ID: string;
  MODAL_TOKEN_SECRET: string;
  MODAL_APP_NAME: string;
  MODAL_FUNCTION_NAME: string;
  MODAL_WORKSPACE: string;
  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
}
