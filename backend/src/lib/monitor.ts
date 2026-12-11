import cron from "node-cron";
import os from "os";
import { pool } from "./db.js";
import { sendWechat } from "./push.js";
import { VERSION, uptimeSeconds } from "./version.js";

// ========== 轻量监控告警 ==========
// 每 10 分钟检查：①内存使用率 ②push_log 连续死信 ③进程重启(崩溃)检测
// 超阈值 → Server酱微信告警；同一告警 30 分钟内只发一次（降噪）

const ALERT_KEY = process.env.ALERT_SENDKEY || ""; // 告警专用 SendKey（不配则跳过告警）
const CHECK_EVERY = "*/10 * * * *"; // 每 10 分钟
const NOISE_WINDOW_MS = 30 * 60 * 1000; // 降噪窗口：30 分钟

// 降噪：alertKey → 上次发送时间
const lastSent = new Map<string, number>();

function shouldSend(alertKey: string): boolean {
  const last = lastSent.get(alertKey) ?? 0;
  if (Date.now() - last < NOISE_WINDOW_MS) return false;
  lastSent.set(alertKey, Date.now());
  return true;
}

async function alert(title: string, desp: string, dedupeKey: string) {
  if (!ALERT_KEY) return;
  if (!shouldSend(dedupeKey)) {
    console.log(`[monitor] 告警降噪跳过（30分钟内已发过）: ${dedupeKey}`);
    return;
  }
  try {
    await sendWechat(ALERT_KEY, title, desp);
    console.log(`[monitor] ✅ 告警已发送: ${title}`);
  } catch (e) {
    console.error("[monitor] 告警发送失败", e);
  }
}

// 检查 1：内存使用率（容器内读到的是宿主机内存）
async function checkMemory() {
  const total = os.totalmem();
  const free = os.freemem();
  const usedPct = Math.round(((total - free) / total) * 100);
  if (usedPct >= 85) {
    await alert(
      "⚠️ 服务器内存告警",
      `内存使用率 ${usedPct}%（阈值 85%）\n进程 RSS: ${Math.round(process.memoryUsage().rss / 1048576)}MB\n版本: ${VERSION.sha}`,
      "mem-high"
    );
  }
}

// 检查 2：push_log 最近 10 分钟死信 >= 2 → 推送通道可能挂了
async function checkDeadLetters() {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS cnt FROM push_log WHERE status = 'dead' AND created_at > NOW() - INTERVAL 10 MINUTE"
  );
  const cnt = (rows as Array<{ cnt: number }>)[0]?.cnt ?? 0;
  if (cnt >= 2) {
    const [sample] = await pool.query(
      "SELECT channel, error FROM push_log WHERE status = 'dead' ORDER BY id DESC LIMIT 1"
    );
    const s = (sample as Array<{ channel: string; error: string }>)[0];
    await alert(
      "🚨 推送通道连续失败",
      `最近10分钟 ${cnt} 条死信\n通道: ${s?.channel}\n错误: ${s?.error}\n请到 /notify 页面检查 SendKey/SMTP 配置`,
      "push-dead"
    );
  }
}

// 检查 3：进程重启检测（启动时间太"新"且最近有崩溃痕迹 = 曾经崩过）
// 原理：记录本次启动时间，若进程运行 < 5 分钟，说明刚重启过（PM2/Docker 拉起）
async function checkRestart() {
  const up = uptimeSeconds();
  if (up > 0 && up < 300) {
    // 只在启动后第一个 10 分钟窗口内告警一次
    await alert(
      "🔄 后端进程已重启",
      `检测到进程刚启动 ${up}s（可能是崩溃后被拉起）\n版本: ${VERSION.sha}\n请查看 error.log 排查崩溃原因`,
      "process-restart"
    );
  }
}

export function startMonitor() {
  if (!ALERT_KEY) {
    console.log("⚠️ 监控已启动但未配置 ALERT_SENDKEY，告警将跳过");
  }
  cron.schedule(CHECK_EVERY, async () => {
    try {
      await Promise.all([checkMemory(), checkDeadLetters(), checkRestart()]);
    } catch (e) {
      console.error("[monitor] 检查失败", e); // 监控自己不能崩
    }
  });
  console.log(`✅ 监控告警已启动（${CHECK_EVERY}，降噪窗口 30 分钟）`);
}
