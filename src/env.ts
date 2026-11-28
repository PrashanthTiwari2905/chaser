export interface Env {
  DB: D1Database;
  APP_URL: string;
  EMAIL_FROM: string;
  RESEND_API_KEY?: string;
  /** Google OAuth client (Sign in with Google + Gmail sending). Both unset = feature hidden. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Key for encrypting stored Gmail refresh tokens. Falls back to GOOGLE_CLIENT_SECRET. */
  TOKEN_SECRET?: string;
  /** Shown on /privacy and /terms for data deletion requests. */
  CONTACT_EMAIL?: string;
  /** Google Search Console "HTML tag" code, to prove you own the site for Google brand verification. */
  GOOGLE_SITE_VERIFICATION?: string;
  /** Gmail address (connected in some workspace) that sends system mail such as login codes. */
  SYSTEM_SENDER_EMAIL?: string;
  /** Local development only: print login codes to the terminal. Never set in production. */
  DEV_LOG_CODES?: string;
  /** Gmail SMTP with an App Password: the default sender for login codes and invoices. SMTP_PASS is a secret. */
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  /** RBI bank rate in percent, for MSMED Act late-payment interest (3x this, compounded monthly). Default 5.75. */
  RBI_BANK_RATE?: string;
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
  google_sub?: string | null;
  gmail_address?: string | null;
  gmail_refresh_token?: string | null;
  gmail_connected_at?: string | null;
  email_verified?: number;
  msme_udyam?: string | null;
  msme_size?: string | null;
  msme_activity?: string | null;
  msme_answered_at?: string | null;
  msme_declared_at?: string | null;
  msme_declaration?: string | null;
  claude_can_send?: number;
}

/** Fixed key for the reviewer demo workspace (seed/demo.sql). Emails here are always simulated. */
export const DEMO_TOKEN = "demo-chaser-reviewer-2026-key-0001";

/** Public base URL. Falls back to the request origin while APP_URL is still the placeholder. */
export function appUrl(env: Env, origin?: string): string {
  const configured = (env.APP_URL || "").trim();
  if (configured && !configured.includes("<")) return configured.replace(/\/+$/, "");
  return (origin || "").replace(/\/+$/, "");
}
