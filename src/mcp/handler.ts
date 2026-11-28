// Hand-rolled, stateless MCP server over Streamable HTTP (JSON responses, no SSE, no sessions).
import { z } from "zod";
import type { Env, Workspace } from "../env";
import { TOOLS, toolList, type ToolCtx } from "./tools";
import { setupDone } from "../services/msme";
import { UserError } from "../services/invoices";
import { formatZodError, cleanEmails } from "../services/schemas";

export const MAX_BODY_BYTES = 100 * 1024;
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05", "2025-11-25"];

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Accept",
  "Access-Control-Max-Age": "86400",
};

export const SERVER_INSTRUCTIONS =
  "You manage invoices and payment reminders for the user's business through Chaser. Invoices you create are saved as DRAFTS; " +
  "the user reviews them in the dashboard and normally presses Send there. When creating an invoice, always write the " +
  "reminder sequence yourself: 3 reminders is ideal, with the tone escalating (friendly before or at due date, polite shortly after, firm later, final last). " +
  "Write each reminder as a complete, ready-to-send email body in the user's voice. You may use the placeholders {{client_name}}, {{amount}}, " +
  "{{due_date}}, {{invoice_number}} and {{pay_link}}. Use amounts in major units (rupees, not paise). If the user has not given a client name, " +
  "amount or due date, ask before creating. After creating, give the user the review link. Never send unless the user asks you to: " +
  "if they ask you to send an invoice or nudge a client, first confirm the invoice number, amount and client email with them, then call send_invoice or " +
  "send_reminder. These work only if the owner has switched on \"Let Claude send for me\" in Settings; if it's off, the tool explains how the user can send. " +
  "Once an invoice is sent, reminders go out automatically on schedule. When the user names a UPI id for one invoice, " +
  "pass it as upi_id on that invoice; when they give their usual UPI id or business name, save it with update_settings. An MSME (Udyam) registration needs the owner's own declaration, so send them to Settings for that.";

type RpcId = string | number | null;
interface RpcMessage {
  jsonrpc?: string;
  id?: RpcId;
  method?: string;
  params?: Record<string, any>;
}

const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS_HEADERS };
const ok = (id: RpcId, result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: RpcId, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

export function rpcResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleMcp(req: Request, env: Env, ws: Workspace, base: string): Promise<Response> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_BODY_BYTES) return rpcResponse(err(null, -32600, "Request too large (max 100 KB)"), 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return rpcResponse(err(null, -32600, "Request too large (max 100 KB)"), 413);

  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return rpcResponse(err(null, -32700, "Parse error"), 400);
  }
  const ctx: ToolCtx = { env, ws, base };

  if (Array.isArray(msg)) {
    // Legacy JSON-RPC batch support (older protocol revisions).
    const out = (await Promise.all(msg.slice(0, 20).map((m) => dispatch(m, ctx)))).filter(Boolean);
    return out.length ? rpcResponse(out) : new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  const res = await dispatch(msg, ctx);
  return res ? rpcResponse(res) : new Response(null, { status: 202, headers: CORS_HEADERS });
}

async function dispatch(input: unknown, ctx: ToolCtx): Promise<object | null> {
  const msg = input as RpcMessage;
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return err(null, -32600, "Invalid Request");
  // Notifications (no id) and client responses get no reply.
  if (msg.id === undefined || msg.method === undefined) return null;
  const id = msg.id;
  switch (msg.method) {
    case "initialize": {
      const requested = msg.params?.protocolVersion;
      return ok(id, {
        protocolVersion: typeof requested === "string" && requested ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "chaser", title: "Chaser", version: "1.0.0" },
        instructions: SERVER_INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: toolList() });
    case "tools/call":
      return ok(id, await callTool(ctx, msg.params));
    case "resources/list":
      return ok(id, { resources: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      return err(id, -32601, "Method not found");
  }
}

const toolError = (text: string) => ({ content: [{ type: "text", text }], isError: true });

async function callTool(ctx: ToolCtx, params: Record<string, any> | undefined) {
  const name = params?.name;
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return toolError(`Unknown tool "${String(name).slice(0, 60)}". Available: ${TOOLS.map((t) => t.name).join(", ")}.`);
  // One-time setup (the MSME question and declaration) must be done by the owner in the browser first.
  if (!setupDone(ctx.ws)) {
    return toolError(
      `Chaser isn't ready yet: the owner must first answer a one-time question (is the business a registered MSME?) and sign a short declaration at ${ctx.base}/app/setup. ` +
        "It takes under a minute and can't be done through Claude. Ask the user to open that link, then try again.",
    );
  }
  const parsed = tool.schema.safeParse(cleanEmails(params?.arguments ?? {}));
  if (!parsed.success) return toolError(`Invalid input for ${tool.name}: ${formatZodError(parsed.error as z.ZodError)}. Fix these fields and call again.`);
  try {
    const text = await tool.run(ctx, parsed.data);
    return { content: [{ type: "text", text }] };
  } catch (e) {
    if (e instanceof UserError) return toolError(e.message);
    console.error(`tool ${tool.name} failed:`, e instanceof Error ? e.message : "unknown");
    return toolError("Chaser hit an unexpected error. Nothing was changed if the action did not complete. Please try again in a moment.");
  }
}
