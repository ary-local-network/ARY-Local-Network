import { redirect, notFound, sameOrigin } from "./util.js";

export async function contactRoute(request, url, env, user) {
  const m = url.pathname.match(/^\/by\/([a-z0-9_]{3,30})\/contact$/);
  if (!m) return notFound();
  if (!sameOrigin(request, url)) return notFound();
  if (!user) return redirect("/login");
  const back = (code) => redirect(`/by/${m[1]}?m=${code}#contact`);

  const t = await env.DB
    .prepare(
      `SELECT email, COALESCE(NULLIF(display_name,''), name) AS name FROM users
       WHERE handle = ? AND status = 'active' AND contact_enabled = 1 AND role != 'viewer'`
    )
    .bind(m[1]).first();
  if (!t) return notFound();
  if (t.email === user.email) return back("self");

  const msg = String((await request.formData()).get("message") || "").trim().slice(0, 3000);
  if (msg.length < 10) return back("short");

  const recent = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM contact_log WHERE from_email = ? AND at > strftime('%s','now') - 3600")
    .bind(user.email).first();
  if (recent.n >= 3) return back("slow");

  const sender = String(user.name || user.email).replace(/[\r\n]+/g, " ").slice(0, 80);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [t.email],
      reply_to: user.email,
      subject: `Message from ${sender} via ARY News`,
      text:
        `${sender} (${user.email}) wrote to you through your ARY News profile:\n\n${msg}\n\n--\n` +
        `Reply to this email to answer them directly.`,
    }),
  });
  if (!res.ok) {
    console.log("MAIL FAIL", res.status, await res.text());
    return back("fail");
  }
  await env.DB.prepare("INSERT INTO contact_log (from_email, to_email) VALUES (?, ?)").bind(user.email, t.email).run();
  return back("sent");
}
