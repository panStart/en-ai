import Router from "@koa/router";
import { tipForSlot, dailyTips, tipById, allTips } from "./lib/tips.js";
import { getSchedule, saveSchedule, type Schedule } from "./lib/schedule.js";
import { pool } from "./lib/db.js";
import { signToken, verifyPassword, hashPassword, authRequired } from "./lib/auth.js";
import { rateLimit } from "./lib/rateLimit.js";
import { notifyTest } from "./lib/push.js";
import { healthCheck } from "./lib/health.js";
import { VERSION, uptimeSeconds } from "./lib/version.js";
import { bjDateStr, shiftDateStr } from "./lib/time.js";
import {
  aiConfigured,
  buildSystemPrompt,
  chatComplete,
  buildReport,
} from "./lib/ai.js";

// 所有路由带 /api 前缀
export const router = new Router({ prefix: "/api" });

// ---------- 运维：版本与健康检查（无需登录） ----------

// GET /api/version → 当前部署版本（灰度/回滚核对用）
router.get("/version", async (ctx) => {
  ctx.body = {
    version: VERSION.sha,
    startedAt: VERSION.startedAt,
    uptimeSeconds: uptimeSeconds(),
  };
});

// GET /api/health → 健康检查（监控探针打这里）
router.get("/health", async (ctx) => {
  const h = await healthCheck();
  ctx.status = h.status === "healthy" ? 200 : 503;
  ctx.body = h;
});

const todayStr = () => bjDateStr(); // 北京时间"今天"（容器是 UTC，见 time.ts）

// 登录/注册专用严格限流：每 IP 每 10 分钟最多 10 次
// 防密码暴力破解（爆破需要上千次尝试，10 次直接封死）
const authRateLimit = rateLimit({
  prefix: "rl:auth",
  windowSeconds: 600,
  max: 10,
});

// ---------- 用户系统 ----------

// POST /api/register → 注册（严格限流）
router.post("/register", authRateLimit, async (ctx) => {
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
router.post("/login", authRateLimit, async (ctx) => {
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

// ---------- 消息推送设置 ----------

// GET /api/notify → 查当前用户推送配置
router.get("/notify", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT notify_channel, wechat_sendkey, notify_email FROM users WHERE id = ?",
    [ctx.state.userId]
  );
  const r = (rows as Array<{ notify_channel: string; wechat_sendkey: string; notify_email: string }>)[0];
  ctx.body = {
    channel: r?.notify_channel ?? "none",
    sendkey: r?.wechat_sendkey ?? "",
    email: r?.notify_email ?? "",
  };
});

// PUT /api/notify → 保存推送配置 { channel, sendkey, email }
router.put("/notify", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { channel?: string; sendkey?: string; email?: string };
  const channel = body.channel ?? "none";
  if (!["none", "wechat", "email", "both"].includes(channel)) {
    ctx.status = 400;
    ctx.body = { error: "channel 必须是 none/wechat/email/both" };
    return;
  }
  const sendkey = (body.sendkey ?? "").trim();
  const email = (body.email ?? "").trim();
  if ((channel === "wechat" || channel === "both") && !sendkey) {
    ctx.status = 400;
    ctx.body = { error: "开启微信推送需要填写 SendKey" };
    return;
  }
  if ((channel === "email" || channel === "both") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    ctx.status = 400;
    ctx.body = { error: "开启邮件推送需要填写有效邮箱" };
    return;
  }
  await pool.query(
    "UPDATE users SET notify_channel = ?, wechat_sendkey = ?, notify_email = ? WHERE id = ?",
    [channel, sendkey, email, ctx.state.userId]
  );
  ctx.body = { ok: true };
});

// POST /api/notify/test → 立即发一条测试推送
router.post("/notify/test", authRequired, async (ctx) => {
  const result = await notifyTest(ctx.state.userId);
  if (!result.ok) {
    ctx.status = 400;
    ctx.body = { error: result.error };
    return;
  }
  ctx.body = { ok: true, message: "测试推送已发送，请查收" };
});

// GET /api/push-log → 最近 20 条推送日志
router.get("/push-log", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT channel, status, error, duration_ms, created_at FROM push_log WHERE user_id = ? ORDER BY id DESC LIMIT 20",
    [ctx.state.userId]
  );
  ctx.body = { logs: rows };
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

// ---------- 划词高亮（需登录） ----------

// GET /api/highlights?tip_id= → 某语法卡的高亮列表
router.get("/highlights", authRequired, async (ctx) => {
  const tipId = ctx.query.tip_id as string;
  if (!tipId) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id" };
    return;
  }
  const [rows] = await pool.query(
    `SELECT text, color, start_path, start_offset, end_path, end_offset
     FROM text_highlights WHERE user_id = ? AND tip_id = ? ORDER BY id`,
    [ctx.state.userId, tipId]
  );
  ctx.body = { tip_id: tipId, highlights: rows };
});

// POST /api/highlights → 添加/更新高亮 { tip_id, text, color, start_path, start_offset, end_path, end_offset }
router.post("/highlights", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as {
    tip_id?: string;
    text?: string;
    color?: string;
    start_path?: string;
    start_offset?: number;
    end_path?: string;
    end_offset?: number;
  };
  const text = (body.text ?? "").trim();
  if (!body.tip_id || !text) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id 和 text" };
    return;
  }
  if (text.length > 500) {
    ctx.status = 400;
    ctx.body = { error: "选中文本过长（最多 500 字）" };
    return;
  }
  const color = ["yellow", "green", "pink", "blue"].includes(body.color ?? "")
    ? body.color!
    : "yellow";
  await pool.query(
    `INSERT INTO text_highlights (user_id, tip_id, text, color, start_path, start_offset, end_path, end_offset)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE color = VALUES(color),
       start_path = VALUES(start_path), start_offset = VALUES(start_offset),
       end_path = VALUES(end_path), end_offset = VALUES(end_offset)`,
    [
      ctx.state.userId,
      body.tip_id,
      text,
      color,
      (body.start_path ?? "").slice(0, 120),
      body.start_offset ?? 0,
      (body.end_path ?? "").slice(0, 120),
      body.end_offset ?? 0,
    ]
  );
  ctx.body = { ok: true };
});

// DELETE /api/highlights?tip_id=&text= → 删除某文本的高亮
router.del("/highlights", authRequired, async (ctx) => {
  const tipId = ctx.query.tip_id as string;
  const text = ctx.query.text as string;
  if (!tipId || !text) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id 和 text" };
    return;
  }
  await pool.query(
    "DELETE FROM text_highlights WHERE user_id = ? AND tip_id = ? AND text = ?",
    [ctx.state.userId, tipId, text]
  );
  ctx.body = { ok: true };
});

// GET /api/review-today → 今天推给当前用户的复习语法（最多 3 条，轮转队列）
router.get("/review-today", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT tip_id FROM review_pushed WHERE user_id = ? AND pushed_date = ? ORDER BY last_pushed_at",
    [ctx.state.userId, todayStr()]
  );
  const tipIds = (rows as Array<{ tip_id: string }>).map((r) => r.tip_id);
  const tips = tipIds
    .map((id) => tipById(id))
    .filter((t): t is NonNullable<typeof t> => !!t);
  ctx.body = { date: todayStr(), tips };
});

// GET /api/daily → 当天 5 条语法
router.get("/daily", async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  ctx.body = { date, tips: await dailyTips(date, 5) };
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

// GET /api/calendar → 学习日历数据 + 连续天数 + 推送未学提醒
router.get("/calendar", authRequired, async (ctx) => {
  const [statRows] = await pool.query(
    "SELECT stat_date, total_count, passed_count, reviewed_count FROM daily_stats WHERE user_id = ? ORDER BY stat_date ASC",
    [ctx.state.userId]
  );
  const stats = statRows as Array<{ stat_date: string }>;
  const statDates = new Set(stats.map((s) => s.stat_date));

  // 有推送但没学习记录的日期（待学习提醒）
  const [pushRows] = await pool.query(
    "SELECT DISTINCT push_date FROM push_records ORDER BY push_date ASC"
  );
  const pendingDates = (pushRows as Array<{ push_date: string }>)
    .map((r) => r.push_date)
    .filter((d) => !statDates.has(d));

  // 连续学习天数（按北京时间逐日回溯）
  let streak = 0;
  let checkDate = bjDateStr();
  if (!statDates.has(checkDate)) {
    checkDate = shiftDateStr(checkDate, -1);
  }
  while (statDates.has(checkDate)) {
    streak++;
    checkDate = shiftDateStr(checkDate, -1);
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

// ---------- 语法测验（需登录） ----------

// POST /api/quiz → 提交答案 { tip_id, push_date, selected }
// 服务端用题库正确答案判分（不信任前端），重复提交覆盖旧记录
router.post("/quiz", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as {
    tip_id?: string;
    push_date?: string;
    selected?: number;
  };
  if (!body.tip_id || body.push_date === undefined || typeof body.selected !== "number") {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id、push_date、selected" };
    return;
  }
  const tip = tipById(body.tip_id);
  if (!tip?.quiz) {
    ctx.status = 404;
    ctx.body = { error: "该语法没有测验题" };
    return;
  }
  if (body.selected < 0 || body.selected >= tip.quiz.options.length) {
    ctx.status = 400;
    ctx.body = { error: "selected 超出选项范围" };
    return;
  }
  const isCorrect = body.selected === tip.quiz.answer ? 1 : 0;
  await pool.query(
    `INSERT INTO quiz_results (user_id, tip_id, push_date, selected, is_correct)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE selected = VALUES(selected), is_correct = VALUES(is_correct)`,
    [ctx.state.userId, tip.id, body.push_date, body.selected, isCorrect]
  );
  // 返回判分结果 + 解析（前端即时反馈）
  ctx.body = {
    correct: !!isCorrect,
    answer: tip.quiz.answer,
    explain: tip.quiz.explain,
  };
});

// GET /api/quiz-results?date= → 某天的答题记录（回顾页恢复状态用）
router.get("/quiz-results", authRequired, async (ctx) => {
  const date = (ctx.query.date as string) ?? todayStr();
  const [rows] = await pool.query(
    "SELECT tip_id, selected, is_correct FROM quiz_results WHERE user_id = ? AND push_date = ?",
    [ctx.state.userId, date]
  );
  ctx.body = { date, results: rows };
});

// ---------- 卡片笔记（记号笔涂鸦，需登录） ----------

// GET /api/notes/list → 当前用户的全部笔记（卡片涂鸦 + AI 对话收藏）
// 过滤空笔记（strokes = '[]'）：早期清除只存了空数组没删行，这类行不该出现在列表里
router.get("/notes/list", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT tip_id, updated_at FROM note_strokes WHERE user_id = ? AND strokes <> '[]' AND strokes <> '' ORDER BY updated_at DESC",
    [ctx.state.userId]
  );
  const tips = allTips();
  const list = (rows as Array<{ tip_id: string; updated_at: string }>).map((r) => {
    const t = tips.find((x) => x.id === r.tip_id);
    return {
      tip_id: r.tip_id,
      title: t?.title ?? r.tip_id,
      level: t?.level ?? "",
      updated_at: r.updated_at,
    };
  });
  // AI 对话收藏（存了笔记的 AI 回复）
  const [chatRows] = await pool.query(
    "SELECT id, content, created_at FROM chat_notes WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
    [ctx.state.userId]
  );
  ctx.body = { notes: list, chatNotes: chatRows };
});

// POST /api/ai/notes → 收藏一条 AI 回复为笔记 { content }
router.post("/ai/notes", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { content?: string };
  const content = (body.content ?? "").trim();
  if (!content) {
    ctx.status = 400;
    ctx.body = { error: "content 不能为空" };
    return;
  }
  await pool.query("INSERT INTO chat_notes (user_id, content) VALUES (?, ?)", [
    ctx.state.userId,
    content.slice(0, 4000),
  ]);
  ctx.body = { ok: true };
});

// DELETE /api/ai/notes/:id → 删除一条 AI 对话笔记
router.del("/ai/notes/:id", authRequired, async (ctx) => {
  await pool.query("DELETE FROM chat_notes WHERE id = ? AND user_id = ?", [
    ctx.params.id,
    ctx.state.userId,
  ]);
  ctx.body = { ok: true };
});

// GET /api/notes?tip_id= → 某语法卡片的涂鸦笔记
router.get("/notes", authRequired, async (ctx) => {
  const tipId = ctx.query.tip_id as string;
  if (!tipId) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id" };
    return;
  }
  const [rows] = await pool.query(
    "SELECT strokes FROM note_strokes WHERE user_id = ? AND tip_id = ?",
    [ctx.state.userId, tipId]
  );
  const r = (rows as Array<{ strokes: string }>)[0];
  ctx.body = { tip_id: tipId, strokes: r ? JSON.parse(r.strokes) : [] };
});

// POST /api/notes → 保存涂鸦 { tip_id, strokes }（按用户+语法整体覆盖）
// strokes 为空数组 = 用户清除了笔记：直接删行，不留空记录（否则卡片会一直出现在笔记列表）
router.post("/notes", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { tip_id?: string; strokes?: unknown };
  if (!body.tip_id || !Array.isArray(body.strokes)) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id 和 strokes 数组" };
    return;
  }
  if (body.strokes.length > 200) {
    ctx.status = 400;
    ctx.body = { error: "笔画过多（最多 200 笔）" };
    return;
  }
  if (body.strokes.length === 0) {
    await pool.query("DELETE FROM note_strokes WHERE user_id = ? AND tip_id = ?", [
      ctx.state.userId,
      body.tip_id,
    ]);
    ctx.body = { ok: true, deleted: true };
    return;
  }
  await pool.query(
    `INSERT INTO note_strokes (user_id, tip_id, strokes) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE strokes = VALUES(strokes)`,
    [ctx.state.userId, body.tip_id, JSON.stringify(body.strokes)]
  );
  ctx.body = { ok: true };
});

// DELETE /api/notes?tip_id= → 删除某语法的笔记
router.del("/notes", authRequired, async (ctx) => {
  const tipId = ctx.query.tip_id as string;
  if (!tipId) {
    ctx.status = 400;
    ctx.body = { error: "需要 tip_id" };
    return;
  }
  await pool.query("DELETE FROM note_strokes WHERE user_id = ? AND tip_id = ?", [
    ctx.state.userId,
    tipId,
  ]);
  ctx.body = { ok: true };
});

// ---------- AI 学习助手（需登录） ----------
// 限定只回答英语学习相关话题（限制在 lib/ai.ts 的系统提示词里硬性约束）

// AI 专用限流：每 IP 每分钟最多 20 次（模型调用成本高，比普通接口更严）
const aiRateLimit = rateLimit({
  prefix: "rl:ai",
  windowSeconds: 60,
  max: 20,
});

// ---------- AI 对话会话（侧边栏历史记录） ----------

// 追加一轮对话到会话（消息存 JSON，自动用首条用户消息做标题）
async function appendSession(
  userId: number,
  sessionId: number,
  userContent: string,
  reply: string
): Promise<void> {
  try {
    const [rows] = await pool.query(
      "SELECT messages, title FROM chat_sessions WHERE id = ? AND user_id = ?",
      [sessionId, userId]
    );
    const r = (rows as Array<{ messages: string; title: string }>)[0];
    if (!r) return; // 会话不属于该用户则静默跳过
    const msgs = JSON.parse(r.messages) as Array<{ role: string; content: string }>;
    msgs.push({ role: "user", content: userContent }, { role: "assistant", content: reply });
    const title = r.title === "新对话" && userContent ? userContent.slice(0, 30) : r.title;
    await pool.query(
      "UPDATE chat_sessions SET messages = ?, title = ? WHERE id = ?",
      [JSON.stringify(msgs.slice(-200)), title, sessionId]
    );
  } catch (e) {
    console.error("[ai] 存会话失败:", (e as Error).message);
  }
}

// POST /api/ai/sessions → 新建会话（打开 AI 页面即创建）
router.post("/ai/sessions", authRequired, async (ctx) => {
  const [result] = await pool.query(
    "INSERT INTO chat_sessions (user_id, messages) VALUES (?, '[]')",
    [ctx.state.userId]
  );
  ctx.body = { id: (result as { insertId: number }).insertId };
});

// GET /api/ai/sessions → 会话列表（侧边栏，最近 50 条）
router.get("/ai/sessions", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT id, title, updated_at FROM chat_sessions WHERE user_id = ? AND messages != '[]' ORDER BY updated_at DESC LIMIT 50",
    [ctx.state.userId]
  );
  ctx.body = { sessions: rows };
});

// GET /api/ai/sessions/:id → 会话消息
router.get("/ai/sessions/:id", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    "SELECT messages FROM chat_sessions WHERE id = ? AND user_id = ?",
    [ctx.params.id, ctx.state.userId]
  );
  const r = (rows as Array<{ messages: string }>)[0];
  if (!r) {
    ctx.status = 404;
    ctx.body = { error: "会话不存在" };
    return;
  }
  ctx.body = { messages: JSON.parse(r.messages) };
});

// DELETE /api/ai/sessions/:id → 删除会话
router.del("/ai/sessions/:id", authRequired, async (ctx) => {
  await pool.query("DELETE FROM chat_sessions WHERE id = ? AND user_id = ?", [
    ctx.params.id,
    ctx.state.userId,
  ]);
  ctx.body = { ok: true };
});

// POST /api/ai/chat → 对话 { messages: [{role, content}], tipId?, sessionId? }
// messages 只收 user/assistant（系统提示词由服务端拼装，不信任前端传入）
router.post("/ai/chat", authRequired, aiRateLimit, async (ctx) => {
  const body = (ctx.request.body ?? {}) as {
    messages?: Array<{ role?: string; content?: string }>;
    tipId?: string;
    sessionId?: number;
  };
  const raw = Array.isArray(body.messages) ? body.messages : [];
  const messages = raw
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(-12) // 只保留最近 12 条，防上下文爆炸
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: (m.content as string).trim().slice(0, 1500),
    }));
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    ctx.status = 400;
    ctx.body = { error: "messages 需以 user 消息结尾" };
    return;
  }
  if (!aiConfigured()) {
    ctx.status = 503;
    ctx.body = {
      error: "AI 助手尚未配置模型接口（后端需设置 AI_BASE_URL / AI_API_KEY / AI_MODEL）",
    };
    return;
  }
  const tip = body.tipId ? tipById(body.tipId) : null;
  try {
    const reply = await chatComplete([
      { role: "system", content: buildSystemPrompt(tip) },
      ...messages,
    ]);
    // 存会话（侧边栏历史记录）
    if (body.sessionId) {
      await appendSession(
        ctx.state.userId,
        body.sessionId,
        messages[messages.length - 1].content,
        reply
      );
    }
    ctx.body = { reply };
  } catch (e) {
    console.error("[ai] chat 失败:", (e as Error).message);
    ctx.status = 502;
    ctx.body = { error: "AI 服务暂时不可用，请稍后再试" };
  }
});

// POST /api/ai/report → 今日学习报告 { date? }
// 服务端汇总真实学习数据后交给 AI 润色；AI 未配置/失败时降级为模板报告
router.post("/ai/report", authRequired, aiRateLimit, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { date?: string; sessionId?: number };
  const date = body.date ?? todayStr();
  const userId = ctx.state.userId;

  const tips = await dailyTips(date, 5);
  const [progRows] = await pool.query(
    "SELECT current_index FROM learn_progress WHERE user_id = ? AND learn_date = ?",
    [userId, date]
  );
  const currentIndex =
    (progRows as Array<{ current_index: number }>)[0]?.current_index ?? 0;

  // 每张卡片只取最新一次反馈，统计通过/需复习
  const [reviewRows] = await pool.query(
    `SELECT t.push_slot, t.result
     FROM tip_reviews t
     INNER JOIN (
       SELECT push_slot, MAX(created_at) AS max_time
       FROM tip_reviews WHERE user_id = ? AND push_date = ? GROUP BY push_slot
     ) latest ON t.push_slot = latest.push_slot AND t.created_at = latest.max_time
     WHERE t.user_id = ? AND t.push_date = ?`,
    [userId, date, userId, date]
  );
  const reviews = reviewRows as Array<{ result: string }>;
  const passed = reviews.filter((r) => r.result === "pass").length;
  const needReview = reviews.filter((r) => r.result === "fail").length;

  const [quizRows] = await pool.query(
    "SELECT COUNT(*) AS total, COALESCE(SUM(is_correct), 0) AS correct FROM quiz_results WHERE user_id = ? AND push_date = ?",
    [userId, date]
  );
  const quiz = (quizRows as Array<{ total: number; correct: number }>)[0] ?? {
    total: 0,
    correct: 0,
  };

  // 连续学习天数（与 /api/calendar 同口径）
  const [statRows] = await pool.query(
    "SELECT stat_date FROM daily_stats WHERE user_id = ? ORDER BY stat_date ASC",
    [userId]
  );
  const statDates = new Set(
    (statRows as Array<{ stat_date: string }>).map((r) => r.stat_date)
  );
  let streak = 0;
  let check = bjDateStr();
  if (!statDates.has(check)) check = shiftDateStr(check, -1);
  while (statDates.has(check)) {
    streak++;
    check = shiftDateStr(check, -1);
  }

  const { report, source } = await buildReport({
    date,
    totalTips: tips.length,
    currentIndex,
    passed,
    needReview,
    quizTotal: Number(quiz.total),
    quizCorrect: Number(quiz.correct),
    streak,
  });
  // 存会话（侧边栏历史记录）
  if (body.sessionId) {
    await appendSession(userId, body.sessionId, "生成今天的学习报告", report);
  }
  ctx.body = { report, source, date };
});
