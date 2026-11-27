export interface Env {
  DB: D1Database;
  APP_URL: string;
  EMAIL_FROM: string;
  RESEND_API_KEY?: string;
}

export interface Workspace {
  id: number;
  name: string;
  email: string;
  token: string;
  sender_name: string;
  upi_id: string | null;
  next_invoice_seq: number;
  created_at: string;
}

/** Fixed key for the reviewer demo workspace (seed/demo.sql). Emails here are always simulated. */
export const DEMO_TOKEN = "demo-chaser-reviewer-2026-key-0001";

/** Public base URL. Falls back to the request origin while APP_URL is still the placeholder. */
export function appUrl(env: Env, origin?: string): string {
  const configured = (env.APP_URL || "").trim();
  if (configured && !configured.includes("<")) return configured.replace(/\/+$/, "");
  return (origin || "").replace(/\/+$/, "");
}
