// Runs every 5 minutes (see README). Sends every message whose time has come.
// Deploy with JWT verification OFF. Protected by the AUTOMAX_KEY secret.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN");
const WA_PHONE_ID = Deno.env.get("WHATSAPP_PHONE_ID");
const WA_TEMPLATE = Deno.env.get("WHATSAPP_TEMPLATE"); // approved template with ONE body variable {{1}}
const WA_LANG = Deno.env.get("WHATSAPP_LANG") ?? "en";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY");
const EMAIL_FROM = Deno.env.get("EMAIL_FROM"); // e.g. "Apex <notify@yourdomain.com>"

async function sendWhatsApp(to: string, text: string) {
  if (!WA_TOKEN || !WA_PHONE_ID) throw new Error("WhatsApp is not configured");
  const number = to.replace(/\D/g, "");
  const body = WA_TEMPLATE
    ? {
      messaging_product: "whatsapp",
      to: number,
      type: "template",
      template: {
        name: WA_TEMPLATE,
        language: { code: WA_LANG },
        components: [{
          type: "body",
          parameters: [{ type: "text", text: text.replace(/\s+/g, " ").slice(0, 900) }],
        }],
      },
    }
    : { messaging_product: "whatsapp", to: number, type: "text", text: { body: text } };
  const r = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(await r.text());
}

async function sendEmail(to: string, subject: string, text: string) {
  if (!RESEND_KEY || !EMAIL_FROM) throw new Error("Email is not configured");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text }),
  });
  if (!r.ok) throw new Error(await r.text());
}

Deno.serve(async (req) => {
  if (req.headers.get("x-api-key") !== Deno.env.get("AUTOMAX_KEY")) {
    return new Response("unauthorized", { status: 401 });
  }

  const { data: due, error } = await sb.from("scheduled_messages")
    .select("*")
    .eq("status", "pending")
    .lte("send_at", new Date().toISOString())
    .lt("attempts", 3)
    .order("send_at")
    .limit(50);
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0, failed = 0;
  for (const m of due ?? []) {
    const errors: string[] = [];
    let wa = m.wa_status, em = m.email_status;

    if (m.phone && wa !== "sent") {
      try { await sendWhatsApp(m.phone, m.text); wa = "sent"; }
      catch (e) { errors.push("whatsapp: " + (e as Error).message.slice(0, 300)); }
    }
    if (m.email && em !== "sent") {
      try { await sendEmail(m.email, m.subject ?? "Reminder", m.text); em = "sent"; }
      catch (e) { errors.push("email: " + (e as Error).message.slice(0, 300)); }
    }

    const done = errors.length === 0;
    const attempts = m.attempts + 1;
    await sb.from("scheduled_messages").update({
      wa_status: wa,
      email_status: em,
      attempts,
      error: errors.join(" | ") || null,
      status: done ? "sent" : attempts >= 3 ? "failed" : "pending",
      sent_at: done ? new Date().toISOString() : null,
    }).eq("id", m.id);
    done ? sent++ : failed++;
  }

  return new Response(JSON.stringify({ checked: due?.length ?? 0, sent, failed }), {
    headers: { "Content-Type": "application/json" },
  });
});
