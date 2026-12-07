import Router from "@koa/router";
import { tipForSlot, dailyTips, tipById } from "./lib/tips.js";
import { getSchedule, saveSchedule, type Schedule } from "./lib/schedule.js";
import { pool } from "./lib/db.js";
import { signToken, verifyPassword, hashPassword, authRequired } from "./lib/auth.js";

// 所有路由带 /api 前缀
export const router = new Router({ prefix: "/api" });

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------- 用户系统 ----------

// POST /api/register → 注册
router.post("/register", async (ctx) => {
  const { username, password } = (ctx.request.body ?? {}) as { username?: string; password?: string };
  if (!username || !password) {
    ctx.status = 400;
    ctx.body = { error: "需要 username 和 password" };
    return;
  }
  if (username.length < 2 || password.length < 6) {
    ctx.status = 400;
    ctx.body = { error: "用户名至少2位，密码至少6位" };
    return;
  }
  // 查重
  const [exist] = await pool.query("SELECT id FROM users WHERE username = ?", [username]);
  if ((exist as Array<unknown>).length > 0) {
    ctx.status = 409;
    ctx.body = { error: "用户名已存在" };
    return;
  }
  const hash = hashPassword(password);
  const [result] = await pool.query("INSERT INTO users (username, password_hash) VALUES (?, ?)", [username, hash]);
  const userId = (result as { insertId: number }).insertId;
  ctx.body = { token: signToken(userId, username), username };
});

// POST /api/login → 登录
router.post("/login", async (ctx) => {
  const { username, password } = (ctx.request.body ?? {}) as { username?: string; password?: string };
  if (!username || !password) {
    ctx.status = 400;
    ctx.body = { error: "需要 username 和 password" };
    return;
  }
  const [rows] = await pool.query("SELECT id, username, password_hash FROM users WHERE username = ?", [username]);
  const user = (rows as Array<{ id: number; username: string; password_hash: string }>)[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    ctx.status = 401;
    ctx.body = { error: "用户名或密码错误" };
    return;
  }
  ctx.body = { token: signToken(user.id, user.username), username: user.username };
});

// GET /api/me → 查当前登录用户（验证 token）
router.get("/me", authRequired, async (ctx) => {
  ctx.body = { userId: ctx.state.userId, username: ctx.state.username };
});

// ---------- 学习进度 ----------

// GET /api/progress?date= → 查当前用户某天学到第几条
router.get("/progress", authRequired, async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const [rows] = await pool.query(
    "SELECT current_index FROM learn_progress WHERE user_id = ? AND learn_date = ?",
    [ctx.state.userId, date]
  );
  const r = (rows as Array<{ current_index: number }>)[0];
  ctx.body = { date, currentIndex: r?.current_index ?? 0 };
});

// POST /api/progress → 更新进度 { date, currentIndex }
router.post("/progress", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { date?: string; currentIndex?: number };
  const date = body.date ?? todayStr();
  const idx = Number(body.currentIndex ?? 0);
  await pool.query(
    "INSERT INTO learn_progress (user_id, learn_date, current_index) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE current_index = ?",
    [ctx.state.userId, date, idx, idx]
  );
  ctx.body = { ok: true, date, currentIndex: idx };
});

// ---------- 语法内容 ----------

// GET /api/tip?date=&slot= → 按 slot 查（固定每天 5 条）
router.get("/tip", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const slot = Number(ctx.query.slot ?? 0);
  ctx.body = tipForSlot(date, slot, 5);
});

// GET /api/tip-by-id?id= → 按 id 查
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

// GET /api/daily → 当天 5 条语法
router.get("/daily", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  ctx.body = { date, tips: dailyTips(date, 5) };
});

// ---------- 推送/时间表 ----------

// GET /api/schedule
router.get("/schedule", async (ctx) => {
  ctx.body = await getSchedule();
});

// PUT /api/schedule
router.put("/schedule", async (ctx) => {
  const body = (ctx.request.body ?? {}) as Partial<Schedule>;
  const current = await getSchedule();
  const next: Schedule = {
    enabled: body.enabled ?? current.enabled,
    startTime: body.startTime ?? current.startTime,
  };
  await saveSchedule(next);
  ctx.body = next;
});

// GET /api/today → 今天已推送的记录
router.get("/today", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const [rows] = await pool.query(
    "SELECT tip_id, tip_title, push_slot, push_date FROM push_records WHERE push_date = ? ORDER BY push_slot",
    [date]
  );
  ctx.body = { date, records: rows };
});

// GET /api/push-records?limit=20 → 推送历史
router.get("/push-records", async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit ?? 20), 100);
  const [rows] = await pool.query(
    "SELECT tip_id, tip_title, push_date, push_slot, created_at FROM push_records ORDER BY push_date DESC, push_slot DESC LIMIT ?",
    [limit]
  );
  ctx.body = { records: rows };
});

// ---------- 学习反馈（需登录） ----------

// POST /api/review → 记录通过/不通过（关联当前用户）
router.post("/review", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as {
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
    "INSERT INTO tip_reviews (tip_id, tip_title, push_date, push_slot, result, user_id) VALUES (?, ?, ?, ?, ?, ?)",
    [body.tip_id, body.tip_title ?? "", body.push_date ?? todayStr(), body.push_slot ?? 0, body.result, ctx.state.userId]
  );
  // 同时更新学习进度（学到下一条）
  const date = body.push_date ?? todayStr();
  await pool.query(
    "INSERT INTO learn_progress (user_id, learn_date, current_index) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE current_index = ?",
    [ctx.state.userId, date, (body.push_slot ?? 0) + 1, (body.push_slot ?? 0) + 1]
  );
  // 更新日历统计（记录当天的通过/复习数）
  if (body.result === "pass") {
    await pool.query(
      "INSERT INTO daily_stats (user_id, stat_date, passed_count) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE passed_count = passed_count + 1",
      [ctx.state.userId, date]
    );
  } else {
    await pool.query(
      "INSERT INTO daily_stats (user_id, stat_date, reviewed_count) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE reviewed_count = reviewed_count + 1",
      [ctx.state.userId, date]
    );
  }
  ctx.body = { ok: true, result: body.result };
});

// GET /api/reviews?limit=50 → 当前用户的学习反馈记录
// 按 tip_id 去重：同一条语法多次反馈只取最新一次
router.get("/reviews", authRequired, async (ctx) => {
  const limit = Math.min(Number(ctx.query.limit ?? 50), 200);
  const [rows] = await pool.query(
    `SELECT t.tip_id, t.tip_title, t.push_date, t.push_slot, t.result, t.created_at
     FROM tip_reviews t
     INNER JOIN (
       SELECT tip_id, MAX(created_at) AS max_time
       FROM tip_reviews WHERE user_id = ? GROUP BY tip_id
     ) latest ON t.tip_id = latest.tip_id AND t.created_at = latest.max_time
     WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT ?`,
    [ctx.state.userId, ctx.state.userId, limit]
  );
  ctx.body = { records: rows };
});

// GET /api/calendar → 学习日历数据 + 连续天数 + 推送状态（有推送未学=特别提醒）
router.get("/calendar", authRequired, async (ctx) => {
  const [statRows] = await pool.query(
    "SELECT stat_date, total_count, passed_count, reviewed_count FROM daily_stats WHERE user_id = ? ORDER BY stat_date ASC",
    [ctx.state.userId]
  );
  const stats = statRows as Array<{ stat_date: string }>;

  // 查所有推送日期（有 push_records 的日期）
  const [pushRows] = await pool.query(
    "SELECT DISTINCT push_date FROM push_records ORDER BY push_date ASC"
  );
  const pushDates = (pushRows as Array<{ push_date: string }>).map((r) => r.push_date);
  const statDates = new Set(stats.map((s) => s.stat_date));

  // 有推送但没学习记录的日期（待学习提醒）
  const pendingDates = pushDates.filter((d) => !statDates.has(d));

  // 连续学习天数
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  let streak = 0;
  const today = new Date();
  let checkDate = new Date(today);
  if (!statDates.has(todayStr())) {
    checkDate.setDate(checkDate.getDate() - 1);
  }
  while (true) {
    const ds = `${checkDate.getFullYear()}-${String(checkDate.getMonth() + 1).padStart(2, "0")}-${String(checkDate.getDate()).padStart(2, "0")}`;
    if (statDates.has(ds)) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  ctx.body = { stats, streak, totalDays: stats.length, pendingDates };
});

// GET /api/day-reviews?date= → 某天每条卡片的反馈状态（日历回溯用）
router.get("/day-reviews", authRequired, async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const [rows] = await pool.query(
    `SELECT t.tip_id, t.tip_title, t.push_slot, t.result, t.created_at
     FROM tip_reviews t
     INNER JOIN (
       SELECT push_slot, MAX(created_at) AS max_time
       FROM tip_reviews WHERE user_id = ? AND push_date = ? GROUP BY push_slot
     ) latest ON t.push_slot = latest.push_slot AND t.created_at = latest.max_time
     WHERE t.user_id = ? AND t.push_date = ?
     ORDER BY t.push_slot`,
    [ctx.state.userId, date, ctx.state.userId, date]
  );
  ctx.body = { date, reviews: rows };
});
