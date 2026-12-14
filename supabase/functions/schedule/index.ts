// Receives "send this message at this time" requests from the Apex page.
// Deploy with JWT verification OFF. Access is protected by the AUTOMAX_KEY secret instead.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-api-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (req.headers.get("x-api-key") !== Deno.env.get("AUTOMAX_KEY")) {
    return json({ error: "unauthorized" }, 401);
  }

  const b = await req.json().catch(() => ({}));
  if (b.ping) return json({ ok: true });

  const ref = String(b.ref ?? "").slice(0, 100);
  if (!ref) return json({ error: "ref is required" }, 400);

  if (b.cancel) {
    const { error } = await sb.from("scheduled_messages")
      .update({ status: "cancelled" })
      .eq("ref", ref).eq("status", "pending");
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }

  const sendAt = new Date(b.send_at);
  const text = String(b.text ?? "").trim();
  const phone = String(b.phone ?? "").trim();
  const email = String(b.email ?? "").trim();
  if (isNaN(sendAt.getTime())) return json({ error: "bad send_at" }, 400);
  if (!text || text.length > 1000) return json({ error: "bad text" }, 400);
  if (!phone && !email) return json({ error: "phone or email required" }, 400);
  if (phone && !/^\+\d{8,15}$/.test(phone)) return json({ error: "bad phone" }, 400);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return json({ error: "bad email" }, 400);

  // Same ref again (for example after a reschedule) replaces the earlier message.
  const { error } = await sb.from("scheduled_messages").upsert({
    ref,
    send_at: sendAt.toISOString(),
    phone: phone || null,
    email: email || null,
    subject: String(b.subject ?? "Reminder").slice(0, 150),
    text,
    status: "pending",
    wa_status: null,
    email_status: null,
    attempts: 0,
    error: null,
    sent_at: null,
  }, { onConflict: "ref" });

  return error ? json({ error: error.message }, 500) : json({ ok: true });
});
