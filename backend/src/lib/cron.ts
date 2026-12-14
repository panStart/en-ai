import cron from "node-cron";
import { getSchedule } from "./schedule.js";
import { dailyTips } from "./tips.js";
import { pool } from "./db.js";
import { notifyAll } from "./push.js";
import { bjDateStr, bjHHMM } from "./time.js";

// 业务时间 = 北京时间（容器默认 UTC，不能用本地时间，详见 time.ts）
const todayStr = () => bjDateStr();
const HHMM = () => bjHHMM();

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
