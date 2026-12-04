import Router from "@koa/router";
import { tipForSlot } from "./lib/tips.js";
import { getSchedule, saveSchedule, type Schedule } from "./lib/schedule.js";

// 所有路由带 /api 前缀
export const router = new Router({ prefix: "/api" });

// GET /api/tip?date=2026-12-04&slot=0  → 返回当天第 slot 条语法
router.get("/tip", (ctx) => {
  const date =
    (ctx.query.date as string) ?? new Date().toISOString().slice(0, 10);
  const slot = Number(ctx.query.slot ?? 0);
  ctx.body = tipForSlot(date, slot);
});

// GET /api/schedule → 返回当前时间表
router.get("/schedule", (ctx) => {
  ctx.body = getSchedule();
});

// PUT /api/schedule → 保存时间表（body: { enabled, times }）
router.put("/schedule", (ctx) => {
  const body = (ctx.request.body ?? {}) as Partial<Schedule>;
  const current = getSchedule();
  const next: Schedule = {
    enabled: body.enabled ?? current.enabled,
    times: body.times ?? current.times,
  };
  saveSchedule(next);
  ctx.body = next;
});
