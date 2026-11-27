// Sends the exact MCP requests Claude would send, to the LOCAL server (Claude itself can't reach localhost).
// Usage: npm run fake-claude                   -> create_invoice for Acme Corp (like the demo prompt)
//        npm run fake-claude -- list           -> list_invoices
//        npm run fake-claude -- get INV-0004   -> get_invoice
//        npm run fake-claude -- paid INV-0004  -> mark_paid
const URL_ = process.env.MCP_URL || "http://localhost:8787/mcp/demo-chaser-reviewer-2026-key-0001";
const [cmd = "create", arg] = process.argv.slice(2);

const calls = {
  create: ["create_invoice", {
    client_name: "Acme Corp",
    client_email: "accounts@acme.example",
    title: "April 2026 design work",
    items: [{ description: "Design work, April 2026", quantity: 1, unit_price: 85000 }],
    due_in_days: 15,
    notes: "Payment by UPI or bank transfer within 15 days.",
    reminders: [
      { days_from_due: -2, tone: "friendly", subject: "Quick heads-up: {{invoice_number}} is due soon",
        body: "Hi {{client_name}},\n\nHope the new designs are going down well! Just a friendly note that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.\n\nYou can pay by UPI here: {{pay_link}}\n\nThanks!" },
      { days_from_due: 3, tone: "polite", subject: "Following up on invoice {{invoice_number}}",
        body: "Hi {{client_name}},\n\nInvoice {{invoice_number}} for {{amount}} was due on {{due_date}} and I haven't seen the payment yet. Could you check on it when you get a moment?\n\n{{pay_link}}\n\nThank you." },
      { days_from_due: 7, tone: "firm", subject: "Action needed: invoice {{invoice_number}} is a week overdue",
        body: "Hi {{client_name}},\n\nInvoice {{invoice_number}} for {{amount}} is now a week past due. Please arrange payment this week, or reply to let me know when I can expect it.\n\n{{pay_link}}\n\nRegards" },
    ],
  }],
  list: ["list_invoices", {}],
  get: ["get_invoice", { invoice_number: arg || "INV-0004" }],
  paid: ["mark_paid", { invoice_number: arg || "INV-0004" }],
};
if (!calls[cmd]) { console.log("Commands: create | list | get <number> | paid <number>"); process.exit(1); }
const [name, args] = calls[cmd];

const res = await fetch(URL_, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
}).catch(() => null);
if (!res) { console.log("Could not reach the local server. Start it first with: npm run local"); process.exit(1); }
const data = await res.json();
console.log(`\n[Claude called ${name}]\n`);
console.log(data.result?.content?.[0]?.text ?? JSON.stringify(data, null, 2));
console.log();
