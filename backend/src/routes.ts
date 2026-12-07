import Router from "@koa/router";
import { tipForSlot, dailyTips, tipById } from "./lib/tips.js";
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

// POST /api/review → 记录通过/不通过反馈（暂不关联用户）
router.post("/review", async (ctx) => {
  const body = ctx.request.body as {
    tip_id?: string;
    tip_title?: string;
    push_date?: string;
    push_slot?: number;
    result?: string;
  };
  if (!body.tip_id || !body.result || !["pass", "fail"].includes(body.result)) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id 和 result(pass/fail)" };
    return;
  }
  await pool.query(
    "INSERT INTO tip_reviews (tip_id, tip_title, push_date, push_slot, result) VALUES (?, ?, ?, ?, ?)",
    [body.tip_id, body.tip_title ?? "", body.push_date ?? todayStr(), body.push_slot ?? 0, body.result]
  );
  ctx.body = { ok: true, result: body.result };
});

// GET /api/daily?date= → 当天 5 条语法（按难度顺序，逐天递进）
router.get("/daily", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  ctx.body = { date, tips: dailyTips(date, 5) };
});

// GET /api/reviews?limit=50 → 学习反馈记录（我的页用）
router.get("/reviews", async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit ?? 50), 200);
  const [rows] = await pool.query(
    "SELECT tip_id, tip_title, push_date, push_slot, result, created_at FROM tip_reviews ORDER BY created_at DESC LIMIT ?",
    [limit]
  );
  ctx.body = { records: rows };
});

// GET /api/tip-by-id?id=X → 按 id 查一条语法（点记录再次查看用）
router.get("/tip-by-id", (ctx) => {
  const id = ctx.query.id as string;
  if (!id) {
    ctx.status = 400;
    ctx.body = { error: "需要 id 参数" };
    return;
  }
  const tip = tipById(id);
  if (!tip) {
    ctx.status = 404;
    ctx.body = { error: "未找到" };
    return;
  }
  ctx.body = tip;
});
