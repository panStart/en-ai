import { createTransport, type Transporter } from "nodemailer";
import { pool } from "./db.js";

// ========== 消息推送：微信(Server酱) + 邮件(SMTP) ==========
// 设计原则：
// 1. 推送与主流程解耦——推送失败只记 push_log，不影响写 push_records
// 2. 失败重试 2 次（共 3 次尝试），仍失败标记 dead
// 3. 每次发送写 push_log，回答"到底发出去没有"

type NotifyUser = {
  id: number;
  username: string;
  notify_channel: string; // none | wechat | email | both
  wechat_sendkey: string;
  notify_email: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function logPush(
  userId: number,
  channel: string,
  status: "sent" | "failed" | "dead",
  error: string,
  durationMs: number
) {
  try {
    await pool.query(
      "INSERT INTO push_log (user_id, channel, status, error, duration_ms) VALUES (?, ?, ?, ?, ?)",
      [userId, channel, status, error.slice(0, 500), durationMs]
    );
  } catch (e) {
    console.error("[push] 写 push_log 失败", e);
  }
}

// ---- 通道 1：微信 Server酱 ----
export async function sendWechat(sendkey: string, title: string, desp: string): Promise<void> {
  const resp = await fetch(`https://sctapi.ftqq.com/${sendkey}.send`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ title, desp }),
  });
  const data = (await resp.json()) as { code?: number; message?: string };
  // code=0 成功；SendKey 错误时 API 也返回 200，但 code!=0
  if (data.code !== 0) {
    throw new Error(`Server酱返回 code=${data.code}: ${data.message || "unknown"}`);
  }
}

// ---- 通道 2：邮件 SMTP ----
function getMailer(): Transporter | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null; // 未配置授权码 → 不启用邮件通道
  return createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 465),
    secure: true, // 465 走 SSL
    auth: { user, pass },
  });
}

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const mailer = getMailer();
  if (!mailer) throw new Error("SMTP 未配置（缺 SMTP_HOST/SMTP_USER/SMTP_PASS 授权码）");
  await mailer.sendMail({
    from: `"英语角" <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
  });
}

// ---- 带重试的发送（失败 1s、2s 后各重试一次，共 3 次尝试）----
async function sendWithRetry(
  user: NotifyUser,
  channel: "wechat" | "email",
  title: string,
  content: { text: string; html: string }
): Promise<void> {
  const start = Date.now();
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (channel === "wechat") {
        await sendWechat(user.wechat_sendkey, title, content.text);
      } else {
        await sendEmail(user.notify_email, title, content.html);
      }
      await logPush(user.id, channel, "sent", "", Date.now() - start);
      console.log(`[push] ✅ ${channel} → ${user.username} 成功（第 ${attempt} 次尝试）`);
      return;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      console.warn(`[push] ${channel} → ${user.username} 第 ${attempt} 次失败: ${lastErr}`);
      if (attempt < 3) await sleep(attempt * 1000); // 1s、2s 退避
    }
  }
  // 3 次全失败：SendKey 错误类永久失败直接 dead，其余也标 dead（简单策略）
  await logPush(user.id, channel, "dead", lastErr, Date.now() - start);
}

// ---- 组装今日推送内容 ----
const SITE_URL = process.env.SITE_URL || "http://60.205.162.152";

function buildContent(tips: Array<{ title: string; level: string }>, date: string) {
  const lines = tips.map((t, i) => `${i + 1}. [${t.level}] ${t.title}`);
  // 微信 desp 是纯文本/Markdown，URL 必须写全（微信会自动识别成可点链接）
  const text = `📖 今日 ${tips.length} 条语法（${date}，由简到难）\n\n${lines.join("\n")}\n\n👉 打开网站开始学习：${SITE_URL}`;
  const html = `
    <h2>📖 今日 ${tips.length} 条语法</h2>
    <p style="color:#888">${date} · 由简到难递进</p>
    <ol>${tips.map((t) => `<li><b>${t.title}</b> <span style="color:#6366f1">${t.level}</span></li>`).join("")}</ol>
    <p><a href="${SITE_URL}">打开英语角开始学习 →</a></p>`;
  return { text, html };
}

// ---- 对单个用户推送 ----
async function notifyOne(user: NotifyUser, tips: Array<{ title: string; level: string }>, date: string) {
  const content = buildContent(tips, date);
  const title = `英语角 · ${date} 今日语法`;
  const ch = user.notify_channel;
  const tasks: Promise<void>[] = [];
  if ((ch === "wechat" || ch === "both") && user.wechat_sendkey) {
    tasks.push(sendWithRetry(user, "wechat", title, content));
  }
  if ((ch === "email" || ch === "both") && user.notify_email) {
    tasks.push(sendWithRetry(user, "email", title, content));
  }
  await Promise.allSettled(tasks); // 双通道互不阻塞
}

// ---- cron 调用入口：给所有开启通知的用户推送 ----
export async function notifyAll(
  tips: Array<{ title: string; level: string }>,
  date: string
): Promise<void> {
  const [rows] = await pool.query(
    "SELECT id, username, notify_channel, wechat_sendkey, notify_email FROM users WHERE notify_channel != 'none'"
  );
  const users = rows as NotifyUser[];
  if (users.length === 0) {
    console.log("[push] 无开启通知的用户，跳过");
    return;
  }
  for (const u of users) {
    await notifyOne(u, tips, date); // 串行发，避免并发打爆第三方
  }
}

// ---- 测试推送（设置页"发送测试"按钮）----
export async function notifyTest(userId: number): Promise<{ ok: boolean; error?: string }> {
  const [rows] = await pool.query(
    "SELECT id, username, notify_channel, wechat_sendkey, notify_email FROM users WHERE id = ?",
    [userId]
  );
  const user = (rows as NotifyUser[])[0];
  if (!user) return { ok: false, error: "用户不存在" };
  if (user.notify_channel === "none") return { ok: false, error: "通知渠道未开启" };
  if (user.notify_channel !== "email" && !user.wechat_sendkey) {
    return { ok: false, error: "未填写微信 SendKey" };
  }
  if (user.notify_channel !== "wechat" && !user.notify_email) {
    return { ok: false, error: "未填写收件邮箱" };
  }
  const fakeTips = [{ title: "这是一条测试推送", level: "A1" }];
  await notifyOne(user, fakeTips, "test");
  return { ok: true };
}
