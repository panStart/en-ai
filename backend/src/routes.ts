import Router from "@koa/router";
import { tipForSlot } from "./lib/tips.js";
import { getSchedule, saveSchedule, type Schedule } from "./lib/schedule.js";
import { pool } from "./lib/db.js";

// 所有路由带 /api 前缀
export const router = new Router({ prefix: "/api" });

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// GET /api/tip?date=2026-12-04&slot=0  → 返回当天第 slot 条语法（按难度顺序）
router.get("/tip", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const slot = Number(ctx.query.slot ?? 0);
  const schedule = await getSchedule();
  ctx.body = tipForSlot(date, slot, schedule.times.length);
});

// GET /api/schedule → 返回当前时间表（从 MySQL 读）
router.get("/schedule", async (ctx) => {
  ctx.body = await getSchedule();
});

// PUT /api/schedule → 保存时间表到 MySQL（body: { enabled, times }）
router.put("/schedule", async (ctx) => {
  const body = (ctx.request.body ?? {}) as Partial<Schedule>;
  const current = await getSchedule();
  const next: Schedule = {
    enabled: body.enabled ?? current.enabled,
    times: body.times ?? current.times,
  };
  await saveSchedule(next);
  ctx.body = next;
});

// GET /api/today → 今天已推送的记录（前端展示用）
router.get("/today", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const [rows] = await pool.query(
    "SELECT tip_id, tip_title, push_slot, push_date FROM push_records WHERE push_date = ? ORDER BY push_slot",
    [date]
  );
  ctx.body = { date, records: rows };
});

// GET /api/push-records?limit=20 → 历史回溯（按日期倒序）
router.get("/push-records", async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit ?? 20), 100);
  const [rows] = await pool.query(
    "SELECT tip_id, tip_title, push_date, push_slot, created_at FROM push_records ORDER BY push_date DESC, push_slot DESC LIMIT ?",
    [limit]
  );
  ctx.body = { records: rows };
});
