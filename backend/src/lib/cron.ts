import cron from "node-cron";
import { getSchedule } from "./schedule.js";
import { tipForSlot } from "./tips.js";
import { pool } from "./db.js";

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// 当前时分，格式 "HH:MM"（和 schedule.times 对齐）
const HHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
};

// 每分钟检查：当前时间是否在时间表里，是则算出该推的语法 + 写入推送记录
async function checkAndPush() {
  const schedule = await getSchedule();
  if (!schedule.enabled) return;

  const now = HHMM();
  const slot = schedule.times.findIndex((t) => t === now);
  if (slot === -1) return; // 当前分钟不在时间表，跳过

  const date = todayStr();
  const tip = tipForSlot(date, slot, schedule.times.length);

  // 写入推送记录（UNIQUE KEY uk_date_slot + INSERT IGNORE 防重复）
  try {
    await pool.query(
      "INSERT IGNORE INTO push_records (tip_id, tip_title, push_date, push_slot) VALUES (?, ?, ?, ?)",
      [tip.id, tip.title, date, slot]
    );
    console.log(`[cron] 已记录推送: ${date} 第${slot + 1}条 ${tip.title}`);
  } catch (e) {
    console.error("[cron] 写记录失败", e);
  }
}

// 启动定时任务：每分钟跑一次 checkAndPush
export function startCron() {
  cron.schedule("* * * * *", () => {
    checkAndPush().catch((e) => console.error("[cron] error", e));
  });
  console.log("✅ 定时任务已启动（每分钟检查是否到推送时间）");
}
