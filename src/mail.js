import { html, redirect, notFound, sameOrigin, esc } from "./util.js";
import { doc, consoleTabs } from "./pages.js";

const MAX_PER_SEND = 50;
const DAILY_CAP = 90; // emails per rolling 24h across all senders. Match your Resend plan.

const AUDIENCES = {
  one: "One person",
  journalists: "All journalists",
  editors: "All editors",
  managers: "Managers and admins",
  staff: "All staff (journalists and up)",
};
const ROLE_SETS = {
  journalists: ["journalist"],
  editors: ["editor"],
  managers: ["manager", "admin"],
  staff: ["journalist", "editor", "manager", "admin"],
};

const MSG = {
  bad: "Add a subject and a message.",
  nouser: "No active user has that email address.",
  none: "There are no active users in that group.",
  big: `Too many recipients. The limit is ${MAX_PER_SEND} per send.`,
  cap: "The daily sending limit has been reached. Try again tomorrow.",
  dup: "That looks like a duplicate of a message you just sent.",
  fail: "The email service refused the message. Check the logs.",
  nokey: "RESEND_API_KEY is not set on this Worker.",
};

const FORM_CSS = `<style>
.mailform{max-width:640px}
.mailform .field{margin-bottom:16px}
.mailform .field label{display:block;color:#9ca3af;font-size:.85rem;margin-bottom:6px}
.mailform input,.mailform select,.mailform textarea{width:100%}
.mailform textarea{font:inherit;font-size:1rem;background:#15151c;color:#fff;border:1px solid #33333f;border-radius:6px;padding:10px;line-height:1.6}
</style>`;

const fmt = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export async function mailPage(env, url, me) {
  const m = url.searchParams.get("m");
  const n = Math.min(MAX_PER_SEND, Math.max(0, parseInt(url.searchParams.get("n") || "0", 10) || 0));
  const { results } = await env.DB
    .prepare(
      `SELECT l.at, l.audience, l.recipients, l.subject, l.status,
              COALESCE(NULLIF(u.display_name,''), NULLIF(u.name,''), l.sent_by) AS who
       FROM mail_log l LEFT JOIN users u ON u.email = l.sent_by
       ORDER BY l.id DESC LIMIT 25`
    )
    .all();

  const banner =
    m === "sent"
      ? `<p style="margin:0 0 16px"><span class="badge s-active">Sent to ${n} recipient${n === 1 ? "" : "s"}.</span></p>`
      : MSG[m]
      ? `<p style="margin:0 0 16px"><span class="badge s-blocked">${esc(MSG[m])}</span></p>`
      : "";

  const rows = results
    .map(
      (r) => `<tr><td class="dim">${fmt(r.at)}</td><td>${esc(r.who)}</td><td>${esc(r.audience)}</td><td>${r.recipients}</td>
      <td dir="auto" style="white-space:normal">${esc(r.subject)}</td>
      <td>${
        r.status === "sent"
          ? `<span class="badge s-active">sent</span>`
          : r.status === "failed"
          ? `<span class="badge s-blocked">failed</span>`
          : `<span class="dim">unknown</span>`
      }</td></tr>`
    )
    .join("");

  return html(
    doc(
      "Console",
      `${FORM_CSS}<div class="wrap">${consoleTabs("mail")}<h2>Send email</h2>
<p class="dim" style="margin:6px 0 16px">Sent from ${esc(env.MAIL_FROM || "")}. Replies go to your own address (${esc(me.email)}).
Recipients must be active users, group sends are limited to ${MAX_PER_SEND} people, and the app stops at ${DAILY_CAP} emails per 24 hours.</p>
${banner}
<form class="mailform" method="post" action="/mail/send">
  <div class="field"><label>To</label><select name="audience">${Object.entries(AUDIENCES)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join("")}</select></div>
  <div class="field"><label>Email address (only for "One person")</label><input name="to" type="email" placeholder="name@example.com"></div>
  <div class="field"><label>Subject</label><input name="subject" maxlength="150" dir="auto" required></div>
  <div class="field"><label>Message</label><textarea name="body" rows="10" maxlength="5000" dir="auto" required></textarea></div>
  <button>Send</button>
</form>
<h2 style="margin-top:36px">Recent sends</h2>
<div class="tablewrap"><table><tr><th>When</th><th>By</th><th>To</th><th>Count</th><th>Subject</th><th>Status</th></tr>
${rows || `<tr><td colspan="6" class="dim">Nothing sent yet.</td></tr>`}</table></div></div>`
    )
  );
}

export async function mailSend(request, url, env, me) {
  if (!sameOrigin(request, url)) return notFound();
  const f = await request.formData();
  const back = (m, n = 0) => redirect(`/mail?m=${m}${n ? `&n=${n}` : ""}`);

  const audience = String(f.get("audience") || "");
  const subject = String(f.get("subject") || "").replace(/[\r\n]+/g, " ").trim().slice(0, 150);
  const body = String(f.get("body") || "").trim().slice(0, 5000);
  if (!env.RESEND_API_KEY) return back("nokey");
  if (!subject || !body || !Object.hasOwn(AUDIENCES, audience)) return back("bad");

  let rows;
  let label = AUDIENCES[audience];
  if (audience === "one") {
    const to = String(f.get("to") || "").trim().toLowerCase();
    const u = await env.DB
      .prepare("SELECT email FROM users WHERE email = ? AND status = 'active'").bind(to).first();
    if (!u) return back("nouser");
    rows = [u];
    label = u.email;
  } else {
    const roles = ROLE_SETS[audience];
    rows = (
      await env.DB
        .prepare(`SELECT email FROM users WHERE status = 'active' AND role IN (${roles.map(() => "?").join(",")})`)
        .bind(...roles).all()
    ).results;
    if (!rows.length) return back("none");
  }
  if (rows.length > MAX_PER_SEND) return back("big");

  const used = (
    await env.DB
      .prepare("SELECT COALESCE(SUM(recipients), 0) AS n FROM mail_log WHERE status != 'failed' AND at > strftime('%s','now') - 86400")
      .first()
  ).n;
  if (used + rows.length > DAILY_CAP) return back("cap");

  const dup = await env.DB
    .prepare("SELECT 1 AS x FROM mail_log WHERE sent_by = ? AND subject = ? AND audience = ? AND at > strftime('%s','now') - 30")
    .bind(me.email, subject, label).first();
  if (dup) return back("dup");

  const logged = await env.DB
    .prepare("INSERT INTO mail_log (sent_by, audience, recipients, subject, status) VALUES (?,?,?,?, 'sending')")
    .bind(me.email, label, rows.length, subject).run();
  const logId = logged.meta.last_row_id;

  const sender = String(me.name || me.email).replace(/[\r\n]+/g, " ").slice(0, 80);
  const footer = `Sent by ${sender} via ARY News. Reply to this email to answer them directly.`;
  const text = `${body}\n\n--\n${footer}`;
  const htmlBody =
    `<div style="font-family:system-ui,sans-serif;line-height:1.6;color:#111">${esc(body).replace(/\r?\n/g, "<br>")}` +
    `<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"><p style="color:#666;font-size:13px">${esc(footer)}</p></div>`;

  let ok = false;
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(
        rows.map((r) => ({ from: env.MAIL_FROM, to: [r.email], reply_to: me.email, subject, text, html: htmlBody }))
      ),
    });
    ok = res.ok;
    if (!ok) console.log("MAIL FAIL", res.status, await res.text());
  } catch (e) {
    console.log("MAIL ERROR", String(e));
  }

  await env.DB.prepare("UPDATE mail_log SET status = ? WHERE id = ?").bind(ok ? "sent" : "failed", logId).run();
  return ok ? back("sent", rows.length) : back("fail");
}
