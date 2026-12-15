import cron from "node-cron";
import { getSchedule } from "./schedule.js";
import { dailyTips } from "./tips.js";
import { pool } from "./db.js";
import { notifyAll } from "./push.js";
import { bjDateStr, bjHHMM } from "./time.js";

// 业务时间 = 北京时间（容器默认 UTC，不能用本地时间，详见 time.ts）
const todayStr = () => bjDateStr();
const HHMM = () => bjHHMM();

// 推送复习队列：每个用户取最多 3 条"最新反馈=需复习"的语法
// 轮转规则：按 last_pushed_at 升序（最久没推的优先），推送后更新 last_pushed_at=NOW() 挪到队尾
async function pushReviewQueue(date: string) {
  const [users] = await pool.query(
    "SELECT DISTINCT user_id FROM tip_reviews WHERE result = 'fail'"
  );
  const userIds = (users as Array<{ user_id: number }>).map((r) => r.user_id);
  for (const userId of userIds) {
    try {
      // 每个 tip 只取最新一次反馈，保留仍为 fail 的；按上次推送时间升序取 3 条
      const [rows] = await pool.query(
        `SELECT t.tip_id
         FROM tip_reviews t
         INNER JOIN (
           SELECT tip_id, MAX(created_at) AS max_time
           FROM tip_reviews WHERE user_id = ? GROUP BY tip_id
         ) latest ON t.tip_id = latest.tip_id AND t.created_at = latest.max_time
         LEFT JOIN review_pushed rp ON rp.user_id = t.user_id AND rp.tip_id = t.tip_id
         WHERE t.user_id = ? AND t.result = 'fail'
         ORDER BY COALESCE(rp.last_pushed_at, '1970-01-01 00:00:00') ASC
         LIMIT 3`,
        [userId, userId]
      );
      const tipIds = (rows as Array<{ tip_id: string }>).map((r) => r.tip_id);
      if (tipIds.length === 0) continue;
      for (const tipId of tipIds) {
        await pool.query(
          `INSERT INTO review_pushed (user_id, tip_id, pushed_date, last_pushed_at)
           VALUES (?, ?, ?, NOW())
           ON DUPLICATE KEY UPDATE pushed_date = VALUES(pushed_date), last_pushed_at = NOW()`,
          [userId, tipId, date]
        );
      }
      console.log(`[cron] 用户${userId} 复习队列推送 ${tipIds.length} 条: ${tipIds.join(", ")}`);
    } catch (e) {
      console.error(`[cron] 用户${userId} 复习队列失败`, e);
    }
  }
}

// 每分钟检查：当前时间是否 = startTime，是则把当天 5 条全部写入推送记录
async function checkAndPush() {
  const schedule = await getSchedule();
  if (!schedule.enabled) return;

  if (HHMM() !== schedule.startTime) return; // 不是开始时间，跳过

  const date = todayStr();
  const tips = await dailyTips(date, 5);

  for (let i = 0; i < tips.length; i++) {
    try {
      await pool.query(
        "INSERT IGNORE INTO push_records (tip_id, tip_title, push_date, push_slot) VALUES (?, ?, ?, ?)",
        [tips[i].id, tips[i].title, date, i]
      );
    } catch (e) {
      console.error("[cron] 写记录失败", e);
    }
  }
  console.log(`[cron] 已推送 ${date} 的 ${tips.length} 条语法（开始时间 ${schedule.startTime}）`);

  // 复习队列（每用户最多 3 条，轮转）
  await pushReviewQueue(date);

  // 主动推送（微信/邮件）——与写库解耦，失败只记 push_log
  try {
    await notifyAll(tips, date);
  } catch (e) {
    console.error("[cron] 消息推送失败", e);
  }
}

export function startCron() {
  cron.schedule("* * * * *", () => {
    checkAndPush().catch((e) => console.error("[cron] error", e));
  });
  console.log("✅ 定时任务已启动（每分钟检查是否到推送开始时间）");
}
