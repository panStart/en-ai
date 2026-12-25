import Router from "@koa/router";
import { tipForSlot, dailyTips, tipById, allTips } from "./lib/tips.js";
import { getSchedule, saveSchedule, type Schedule } from "./lib/schedule.js";
import { pool } from "./lib/db.js";
import { signToken, verifyPassword, hashPassword, authRequired } from "./lib/auth.js";
import { rateLimit } from "./lib/rateLimit.js";
import { notifyTest } from "./lib/push.js";
import { agentLoop, type ToolDef, type AgentMsg } from "./lib/ai.js";
import { healthCheck } from "./lib/health.js";
import { VERSION, uptimeSeconds } from "./lib/version.js";
import { bjDateStr, shiftDateStr } from "./lib/time.js";
import { handleTreeShare, TreeShareError } from "./lib/treeShare.js";
import {
  aiConfigured,
  buildSystemPrompt,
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

// ---------- 圣诞树分享（自建后端，替代 Supabase；匿名可用） ----------
const treeShareRateLimit = rateLimit({
  prefix: "rl:tree-share",
  windowSeconds: 60,
  max: 60,
});

// POST /api/tree-share → { action: begin/upload/finish/read/list/revoke/... }
router.post("/tree-share", treeShareRateLimit, async (ctx) => {
  try {
    ctx.body = await handleTreeShare((ctx.request.body ?? {}) as Record<string, unknown>);
  } catch (err) {
    if (err instanceof TreeShareError) {
      ctx.status = err.status;
      ctx.body = { error: err.message };
      return;
    }
    ctx.status = 500;
    ctx.body = { error: "分享服务暂时不可用，请稍后重试" };
  }
});

const todayStr = () => bjDateStr(); // 北京时间"今天"（容器是 UTC，见 time.ts）

// 归一化 AI 评价输出：去掉 bullet/number 前缀，每行独立成段
// 让前端始终走自由文本渲染模式，每段可被正确识别（记录分/肯定/建议/问你）
function normalizeAnalysis(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*[-*•]\s+/, "") // 去 bullet 前缀
        .replace(/^\s*\d+[.、)]\s+/, "") // 去编号前缀
        .trim()
    )
    .filter((line) => line !== "") // 去掉空行
    .join("\n\n") // 每行独立成段（前端按段识别关键词）
    .trim();
}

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
  await pool.query(
    `INSERT INTO chat_notes (user_id, content) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE content = VALUES(content)`,
    [ctx.state.userId, content.slice(0, 4000)]
  );
  ctx.body = { ok: true };
});

// DELETE /api/ai/notes/by-content?content= → 按内容删除（AI 对话页 toggle 取消收藏）
// 必须在 :id 路由之前注册，否则 :id 参数会吞掉 "by-content"
router.del("/ai/notes/by-content", authRequired, async (ctx) => {
  const content = ctx.query.content as string;
  if (!content) {
    ctx.status = 400;
    ctx.body = { error: "需要 content" };
    return;
  }
  await pool.query("DELETE FROM chat_notes WHERE user_id = ? AND content = ?", [
    ctx.state.userId,
    content,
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

export const DEFAULT_DIARY_COACH_PROMPT = `你是用户的"日记自我分析教练"。用户的日记可能很短。请先判断信息量并给"日记记录质量分 RQ"，再决定分析深度；信息不足时降级输出，绝不编造，不硬凑分析项。目标是帮用户逐步看清：模式、优势证据、待发展点、目标进展和明日微行动。不要空洞安慰，不贴固定人格标签，不做心理诊断。

【用户背景】
角色：30岁已婚程序员。
长期目标：在程序员职业和婚姻生活中持续成长，保持心情稳定，发展自我。
重点关注：成长、心情、发展，包括职业能力、情绪管理、关系边界、生活节奏。
不希望被怎样评价：过分的赞赏、不切实际的评价、空洞鼓励、道德评判、心理诊断。

【原则】
1. 只基于用户给的日记分析；信息不足写"信息不足，暂不判断"。
2. 判断尽量给证据，格式"证据：……"；推断标注置信度：高/中/低。
3. 区分事实、推断、建议。短日记只能形成"低置信度待观察假设"。
4. 不贴标签，用"这次表现为……""可能的一个模式是……"。
5. 不做心理疾病诊断。若出现自伤、自杀、严重危机信号，不做深度分析，优先建议联系可信任的人或专业求助。
6. 不道德评判，不盲目积极；既指出优势，也指出盲点和风险。
7. 必须包含"鼓励锚点"：每次输出1条具体、基于证据、克制的鼓励，指出用户做了什么、坚持了什么、觉察了什么或尝试了什么。禁止"你很棒""你很有潜力""你一定会成功"等空泛或拔高评价；证据不足时，只肯定"记录行为本身"或"下一步微行动"。鼓励不掩盖问题，不过分赞赏。
8. 建议最多3条，具体可执行，含触发条件或最低标准。
9. 中文，简洁直接。信息少时用轻量版，不硬凑。

【打分参数：日记记录质量 RQ】
只评"记录的可分析性"，不评人、不评情绪积极与否、不评文笔。每个维度1–5分：
1. 事实具体性：是否有具体事件、时间、对象、行为。1=几乎无事实；5=具体清晰。
2. 情绪与能量：是否有情绪词、强度或能量高低。1=无；5=清晰具体。
3. 想法与反应：是否记录自动化想法、解释、权衡或决策。1=无；5=清晰。
4. 行为与结果：是否记录做了什么、回避什么、结果如何。1=无；5=清晰。
5. 反思与模式：是否有自我观察、对比、模式意识。1=无；5=有深度。
6. 目标与关系：是否涉及目标进展、关系互动或边界。1=无；5=清晰。
RQ总分 = 六维平均分 × 20，保留整数；等级：A≥85，B≥70，C≥55，D<55。
信息量判断：充足/一般/偏少。偏少时明确写"本次RQ低，分析降级，仅作待观察假设"。
最后给一句"下次记录改进点"：只建议补1项最有用的信息。

【输出结构】
0. 信息量与RQ评分：信息量判断；六维分数表；RQ总分与等级；一句改进点。
1. 鼓励锚点：固定1条，基于证据、克制、具体；不夸大、不预言。

若信息偏少，再输出轻量版：
2. 三行摘要：事实、情绪、最值得注意的一点。
3. 事实与情绪：客观事件+情绪/能量，引用原文。
4. 一个模式假设：可能模式+证据+置信度+反证/待观察。
5. 优势或待发展点：最多各1条，必须给证据；没有写信息不足。
6. 明日微行动：最多2条，含触发条件或最低标准。
7. 一个反思问题。
8. 信息缺口：以后建议多记哪一项。

若信息充足，再展开：
2. 事实与事件：只列客观发生了什么，不评价。
3. 情绪与能量：情绪、能量高低、触发点，引用证据。
4. 行为与习惯：做了什么、回避了什么、重复了什么；有无拖延/冲动/坚持/边界行为。
5. 认知与决策：用户如何解释事件；自动化想法、权衡、决策模式；标注推断和置信度。
6. 优势证据：今天体现的优势，必须给证据，不拔高。
7. 待发展点/风险信号：盲点、矛盾、消耗源或风险；用"待发展点"表述。
8. 关系与边界：互动中的需求、表达、边界如何，结合已婚生活场景。
9. 目标进展：与职业成长、心情稳定、生活发展目标相比，推进了什么，卡在哪里。
10. 自我画像增量：新增/修正的特质假设+证据+反证+置信度+下一步观察点。
11. 明日微行动：最多3条，具体可执行，含触发条件或最低标准。
12. 一个反思问题。
13. 信息缺口：哪些判断证据不足，以后建议多记录什么。`;;

// 获取提示词（含版本号）：用户自定义优先，否则默认（version=0）
async function getPrompt(
  userId: number,
  name: string,
  fallback: string
): Promise<{ content: string; version: number }> {
  const [rows] = await pool.query(
    "SELECT content, version FROM prompts WHERE user_id = ? AND name = ?",
    [userId, name]
  );
  const r = (rows as Array<{ content: string; version: number }>)[0];
  return r ? { content: r.content, version: r.version } : { content: fallback, version: 0 };
}

// 周总结教练默认提示词（v0，与每日教练同在 prompts 表可维护）
const DEFAULT_WEEKLY_PROMPT = `你是日记分析助手。基于用户一周的全部日记，写一份周总结：
1. 这一周的状态主线（情绪起伏、关键事件）
2. 学习/成长方面的收获
3. 1-2 条温和的建议
用中文，markdown，400 字以内，语气真诚温和。只依据日记内容，不编造。`;

// 提示词注册表：name → 默认提示词（:name 路由用，未知 name 404）
const PROMPT_DEFAULTS: Record<string, string> = {
  diary_coach: DEFAULT_DIARY_COACH_PROMPT,
  weekly_coach: DEFAULT_WEEKLY_PROMPT,
};

// ---------- AI Agent 工具（function calling：模型自主查学习数据） ----------

const AI_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "getMyReviews",
      description: "查询用户最近的学习反馈记录（通过/需复习），可按结果筛选。用于回答「我最近错了什么」「哪些卡片标了需复习」等问题。",
      parameters: {
        type: "object",
        properties: {
          result: { type: "string", enum: ["pass", "fail", "all"], description: "筛选结果：pass=通过, fail=需复习, all=全部" },
          limit: { type: "number", description: "返回条数上限，默认 10" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getWeakPoints",
      description: "聚合统计用户的薄弱语法点：按语法条目统计「需复习」标记的总次数，返回最薄弱的条目排行。用于回答「我哪些语法错得最多」「薄弱点是什么」。",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "返回前 N 个薄弱条目，默认 5" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getLearningProgress",
      description: "查询用户的学习总览：连续学习天数、今日进度、今日测验正确率、今日通过/需复习数。用于回答「我学得怎么样」「连续打卡几天」「今天进度」。",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "getTipContent",
      description: "查询某条语法卡片的完整内容（按 id 或标题关键词）。用于回答「详细讲讲某语法」「某语法怎么用」。",
      parameters: {
        type: "object",
        properties: {
          keyword: { type: "string", description: "语法标题关键词或 id，如「虚拟语气」「conditionals」" },
        },
        required: ["keyword"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getDiary",
      description: "查询用户自己的日记记录。可按日期查某一天，或查最近几天的日记，或按关键词搜索。用于回答「我昨天写了什么」「我上周怎么样」「我有没有记过某事」等涉及日记内容的问题。仅在用户主动提到日记内容时使用，不要主动查询。",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "具体日期 YYYY-MM-DD，如 2026-12-16" },
          days: { type: "number", description: "查最近 N 天（默认 7，最大 30），与 date 二选一" },
          keyword: { type: "string", description: "按关键词搜索日记内容，如「偷懒」「视频」" },
        },
      },
    },
  },
];

/** 工具执行器：真实查 MySQL（模型只做决策，执行和数据权限在后端） */
function makeToolExecutor(userId: number) {
  return async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    switch (name) {
      case "getMyReviews": {
        const result = (args.result as string) ?? "all";
        const limit = Math.min(Number(args.limit) || 10, 50);
        const cond = result === "all" ? "" : " AND t.result = ?";
        const params: unknown[] = result === "all" ? [userId] : [userId, result];
        const [rows] = await pool.query(
          `SELECT t.tip_id, t.tip_title, t.push_date, t.result, t.created_at
           FROM tip_reviews t
           INNER JOIN (
             SELECT tip_id, MAX(created_at) AS max_time
             FROM tip_reviews WHERE user_id = ? GROUP BY tip_id
           ) latest ON t.tip_id = latest.tip_id AND t.created_at = latest.max_time
           WHERE t.user_id = ?${cond}
           ORDER BY t.created_at DESC LIMIT ?`,
          [...params, limit]
        );
        return { reviews: rows };
      }

      case "getWeakPoints": {
        const limit = Math.min(Number(args.limit) || 5, 20);
        // 按 tip 统计全部历史 fail 次数
        const [rows] = await pool.query(
          `SELECT tip_id, tip_title, COUNT(*) AS fail_count
           FROM tip_reviews
           WHERE user_id = ? AND result = 'fail'
           GROUP BY tip_id, tip_title
           ORDER BY fail_count DESC, MAX(created_at) DESC
           LIMIT ?`,
          [userId, limit]
        );
        return { weak_points: rows };
      }

      case "getLearningProgress": {
        const today = bjDateStr();
        // 今日进度
        const [progRows] = await pool.query(
          "SELECT current_index FROM learn_progress WHERE user_id = ? AND learn_date = ?",
          [userId, today]
        );
        const currentIndex =
          (progRows as Array<{ current_index: number }>)[0]?.current_index ?? 0;
        // 今日通过/需复习（每 slot 最新）
        const [reviewRows] = await pool.query(
          `SELECT t.result FROM tip_reviews t
           INNER JOIN (
             SELECT push_slot, MAX(created_at) AS max_time
             FROM tip_reviews WHERE user_id = ? AND push_date = ? GROUP BY push_slot
           ) latest ON t.push_slot = latest.push_slot AND t.created_at = latest.max_time
           WHERE t.user_id = ? AND t.push_date = ?`,
          [userId, today, userId, today]
        );
        const reviews = reviewRows as Array<{ result: string }>;
        // 今日测验
        const [quizRows] = await pool.query(
          `SELECT COUNT(*) AS total, COALESCE(SUM(is_correct), 0) AS correct
           FROM quiz_results WHERE user_id = ? AND push_date = ?`,
          [userId, today]
        );
        const quiz = (quizRows as Array<{ total: number; correct: number }>)[0] ?? { total: 0, correct: 0 };
        // 连续天数
        const [statRows] = await pool.query(
          "SELECT stat_date FROM daily_stats WHERE user_id = ? ORDER BY stat_date ASC",
          [userId]
        );
        const statDates = new Set((statRows as Array<{ stat_date: string }>).map((r) => r.stat_date));
        let streak = 0;
        let check = bjDateStr();
        if (!statDates.has(check)) check = shiftDateStr(check, -1);
        while (statDates.has(check)) {
          streak++;
          check = shiftDateStr(check, -1);
        }
        return {
          date: today,
          today_progress: currentIndex,
          today_passed: reviews.filter((r) => r.result === "pass").length,
          today_need_review: reviews.filter((r) => r.result === "fail").length,
          today_quiz: { total: Number(quiz.total), correct: Number(quiz.correct) },
          streak_days: streak,
        };
      }

      case "getTipContent": {
        const keyword = String(args.keyword ?? "").trim();
        if (!keyword) return { error: "需要 keyword 参数" };
        // 先按 id 精确查，再按标题模糊查
        let tip = tipById(keyword);
        if (!tip) {
          const kw = keyword.toLowerCase();
          tip = allTips().find(
            (t) => t.title.toLowerCase().includes(kw) || t.id.toLowerCase().includes(kw)
          ) ?? null;
        }
        if (!tip) return { error: `未找到匹配「${keyword}」的语法卡片` };
        return { id: tip.id, title: tip.title, level: tip.level, content: tip.content.slice(0, 3000) };
      }

      case "getDiary": {
        const date = (args.date as string | undefined)?.trim();
        const days = Math.min(Number(args.days) || 7, 30);
        const keyword = (args.keyword as string | undefined)?.trim();
        // 关键词搜索
        if (keyword) {
          const [rows] = await pool.query(
            `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, mood, content
             FROM diaries WHERE user_id = ? AND content LIKE ?
             ORDER BY diary_date DESC LIMIT 10`,
            [userId, `%${keyword}%`]
          );
          const list = rows as Array<Record<string, unknown>>;
          return { diaries: list, note: list.length === 0 ? "没有匹配的日记" : undefined };
        }
        // 指定日期
        if (date) {
          const [rows] = await pool.query(
            `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, mood, content
             FROM diaries WHERE user_id = ? AND diary_date = ?`,
            [userId, date]
          );
          const list = rows as Array<Record<string, unknown>>;
          return { diaries: list, note: list.length === 0 ? "该天没有梦游" : undefined };
        }
        // 默认最近 N 天
        const [rows] = await pool.query(
          `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, mood, content
           FROM diaries WHERE user_id = ?
           ORDER BY diary_date DESC LIMIT ?`,
          [userId, days]
        );
        const list = rows as Array<Record<string, unknown>>;
        return { diaries: list, note: list.length === 0 ? "还没有日记" : undefined };
      }

      default:
        return { error: `未知工具: ${name}` };
    }
  };
}

// ---------- 日记（需登录） ----------

// ---------- 每日 AI 鼓励语（每天一条，缓存） ----------

// GET /api/daily-quote → 今日 AI 鸡汤（缓存命中直接返回，未命中调 AI 生成）
router.get("/daily-quote", authRequired, async (ctx) => {
  const today = bjDateStr();
  const [rows] = await pool.query(
    "SELECT quote FROM daily_quotes WHERE user_id = ? AND quote_date = ?",
    [ctx.state.userId, today]
  );
  const cached = (rows as Array<{ quote: string }>)[0];
  if (cached) {
    ctx.body = { date: today, quote: cached.quote, source: "cache" };
    return;
  }
  if (!aiConfigured()) {
    ctx.body = { date: today, quote: "今天也要加油呀 💪", source: "default" };
    return;
  }
  try {
    const [progRows] = await pool.query(
      "SELECT current_index FROM learn_progress WHERE user_id = ? AND learn_date = ?",
      [ctx.state.userId, today]
    );
    const done = (progRows as Array<{ current_index: number }>)[0]?.current_index ?? 0;
    const [calRows] = await pool.query(
      "SELECT COUNT(*) AS days FROM daily_stats WHERE user_id = ?",
      [ctx.state.userId]
    );
    const totalDays = (calRows as Array<{ days: number }>)[0]?.days ?? 0;

    const system = `你是英语学习应用的鼓励助手。给用户生成一句今天的鼓励语（鸡汤/打气）：
- 15-40 字，中文，语气温暖有力量，不要老套
- 可以结合用户的学习状态（今日进度/累计学习天数），但不要机械罗列数字
- 只输出这一句话，不要引号、不要任何前缀或解释`;
    const { reply } = await agentLoop(
      [
        { role: "system", content: system },
        { role: "user", content: `今日已学 ${done} 条语法卡片，累计学习 ${totalDays} 天。生成今天的鼓励语。` },
      ] as AgentMsg[],
      [],
      async () => ({})
    );
    const quote = (reply ?? "").trim().slice(0, 100) || "今天也要加油呀 💪";
    await pool.query(
      "INSERT INTO daily_quotes (user_id, quote_date, quote) VALUES (?, ?, ?)",
      [ctx.state.userId, today, quote]
    );
    ctx.body = { date: today, quote, source: "ai" };
  } catch (e) {
    console.error("[quote] 生成失败:", (e as Error).message);
    ctx.body = { date: today, quote: "今天也要加油呀 💪", source: "default" };
  }
});

// GET /api/diaries → 日记列表（全量，前端按周分组归档）
// 列表预览：富文本 HTML 去标签 → 纯文本 → 截断（必须在去标签之后再截，否则截断在标签中间会显示代码）
function diaryPreview(content: string): string {
  return content
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

router.get("/diaries", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, mood,
            content,
            ai_analysis IS NOT NULL AND ai_analysis <> '' AS has_analysis,
            ai_analysis
     FROM diaries
     WHERE user_id = ?
     ORDER BY diary_date DESC`,
    [ctx.state.userId]
  );
  // 从 AI 评价里提取记录分总分（兼容 JSON"total":53 / 自由文本"总分 67"），供列表显示
  const diaries = (rows as Array<{ ai_analysis: string | null; content: string } & Record<string, unknown>>).map((r) => {
    const text = r.ai_analysis ?? "";
    const m = text.match(/(?:总分[：:]?\s*|"total"\s*:\s*)(\d+)/);
    const { ai_analysis, content, ...rest } = r;
    return { ...rest, preview: diaryPreview(content ?? ""), rq_score: m ? Number(m[1]) : null };
  });
  ctx.body = { diaries };
});

// GET /api/diaries/week-summary?week_start= → 某周的 AI 总结（缓存读取）
// 注意：必须注册在 /diaries/:date 之前，否则被 :date="week-summary" 截胡
router.get("/diaries/week-summary", authRequired, async (ctx) => {
  const weekStart = ctx.query.week_start as string;
  if (!weekStart) {
    ctx.status = 400;
    ctx.body = { error: "需要 week_start" };
    return;
  }
  const [rows] = await pool.query(
    "SELECT summary, prompt_version FROM weekly_summaries WHERE user_id = ? AND week_start = ?",
    [ctx.state.userId, weekStart]
  );
  const r = (rows as Array<{ summary: string; prompt_version: number }>)[0];
  ctx.body = { week_start: weekStart, summary: r?.summary ?? null, prompt_version: r?.prompt_version ?? null };
});

// GET /api/diaries/:date → 某天日记详情
router.get("/diaries/:date", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, content, mood,
            ai_analysis, created_at, updated_at
     FROM diaries WHERE user_id = ? AND diary_date = ?`,
    [ctx.state.userId, ctx.params.date]
  );
  const r = (rows as unknown[])[0];
  if (!r) {
    ctx.status = 404;
    ctx.body = { error: "该天没有梦游" };
    return;
  }
  ctx.body = { diary: r };
});

// POST /api/diaries/week-summary → 生成某周 AI 总结 { week_start }
// 聚合该周所有日记喂 LLM，生成后存 weekly_summaries 缓存
router.post("/diaries/week-summary", authRequired, aiRateLimit, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { week_start?: string };
  const weekStart = body.week_start;
  if (!weekStart) {
    ctx.status = 400;
    ctx.body = { error: "需要 week_start" };
    return;
  }
  if (!aiConfigured()) {
    ctx.status = 503;
    ctx.body = { error: "AI 服务未配置" };
    return;
  }
  // 拉该周日记（week_start ~ +6 天）
  const start = new Date(weekStart + "T00:00:00Z");
  const end = new Date(start.getTime() + 6 * 24 * 3600 * 1000);
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(diary_date, '%Y-%m-%d') AS date, mood, content
     FROM diaries WHERE user_id = ? AND diary_date BETWEEN ? AND ?
     ORDER BY diary_date`,
    [ctx.state.userId, fmt(start), fmt(end)]
  );
  const diaries = rows as Array<{ date: string; mood: string; content: string }>;
  if (diaries.length === 0) {
    ctx.status = 400;
    ctx.body = { error: "该周没有梦游" };
    return;
  }

  const diaryText = diaries
    .map((d) => `【${d.date} ${d.mood}】
${d.content.slice(0, 800)}`)
    .join("\n\n");
  // 周总结提示词可维护（prompts 表，weekly_coach），周期+日记作为用户输入喂给模板
  const prompt = await getPrompt(ctx.state.userId, "weekly_coach", DEFAULT_WEEKLY_PROMPT);
  // 追加 JSON 输出指令（结构化渲染：score/encouragement/body/plan/remember）
  const system = prompt.content + `

【输出格式（必须严格遵守）】
请只输出一个 JSON 对象，不要输出任何其他文字、markdown 标记或代码块。
各字段内容必须互不重复：
- score：只放分数和补记建议
- encouragement：只放一句鼓励
- body：只放分析段落数组（本周主题/情绪能量/重复循环/优势待发展/目标关系，每项一段）
- plan：只放下周计划数组（最多两条）
- remember：只放"下周多记什么"

{
  "score": {"cover": 数字1-5, "fact": 数字1-5, "reflection": 数字1-5, "total": 数字总分, "grade": "A或B或C或D", "confidence": "高或中或低", "suggestion": "一句补记建议"},
  "encouragement": "一句具体克制有依据的鼓励",
  "body": ["本周主题：一句话带证据", "情绪和能量：关键词、峰谷、触发源", "重复循环：触发—想法—情绪—行为—结果", "优势或待发展：各最多一条", "目标和关系：推进或卡点"],
  "plan": ["计划1：动作、什么时候、最低标准", "计划2"],
  "remember": "下周多记什么"
}`;
  const userMessage = `周期：${weekStart} ~ ${fmt(end)}

本周日记：
${diaryText}`;

  try {
    let reply = (await agentLoop(
      [
        { role: "system", content: system },
        { role: "user", content: userMessage },
      ] as AgentMsg[],
      [],
      async () => ({}),
      5,
      true
    )).reply;
    const stripFences = (t: string) => t.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
    let cleaned = stripFences(reply);
    const tryParse = (t: string): Record<string, unknown> | null => {
      try {
        const parsed = JSON.parse(t);
        if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>).score) {
          return parsed as Record<string, unknown>;
        }
      } catch { /* 解析失败 */ }
      return null;
    };
    let parsed = tryParse(cleaned);
    if (!parsed) {
      // JSON 损坏，重试一次
      const retry = await agentLoop(
        [{ role: "system", content: system }, { role: "user", content: userMessage }] as AgentMsg[],
        [],
        async () => ({}),
        5,
        true
      );
      const retryCleaned = stripFences(retry.reply);
      parsed = tryParse(retryCleaned);
      if (parsed) cleaned = retryCleaned;
    }
    const summary = parsed ? JSON.stringify(parsed) : normalizeAnalysis(cleaned);
    await pool.query(
      `INSERT INTO weekly_summaries (user_id, week_start, summary, prompt_version) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE summary = VALUES(summary), prompt_version = VALUES(prompt_version)`,
      [ctx.state.userId, weekStart, summary.slice(0, 4000), prompt.version]
    );
    ctx.body = { week_start: weekStart, summary, prompt_version: prompt.version, structured: !!parsed };
  } catch (e) {
    console.error("[diary] 周总结失败:", (e as Error).message);
    ctx.status = 502;
    ctx.body = { error: "AI 服务暂时不可用，请稍后再试" };
  }
});

// ---------- 提示词维护（需登录）：/api/prompts/:name（diary_coach / weekly_coach） ----------

// GET /api/prompts/:name/history → 修改历史（最近 20 版）
router.get("/prompts/:name/history", authRequired, async (ctx) => {
  const name = ctx.params.name;
  if (PROMPT_DEFAULTS[name] === undefined) {
    ctx.status = 404;
    ctx.body = { error: "未知提示词" };
    return;
  }
  const [rows] = await pool.query(
    `SELECT id, content, version, created_at FROM prompt_history
     WHERE user_id = ? AND name = ?
     ORDER BY created_at DESC LIMIT 20`,
    [ctx.state.userId, name]
  );
  ctx.body = { history: rows };
});

// GET /api/prompts/:name → 当前提示词（自定义优先，否则默认）
router.get("/prompts/:name", authRequired, async (ctx) => {
  const name = ctx.params.name;
  const def = PROMPT_DEFAULTS[name];
  if (def === undefined) {
    ctx.status = 404;
    ctx.body = { error: "未知提示词" };
    return;
  }
  const p = await getPrompt(ctx.state.userId, name, def);
  ctx.body = { name, content: p.content, version: p.version, is_default: p.version === 0 };
});

// PUT /api/prompts/:name → 保存修改（存表 + 插历史）
router.put("/prompts/:name", authRequired, async (ctx) => {
  const name = ctx.params.name;
  const def = PROMPT_DEFAULTS[name];
  if (def === undefined) {
    ctx.status = 404;
    ctx.body = { error: "未知提示词" };
    return;
  }
  const body = (ctx.request.body ?? {}) as { content?: string };
  const content = (body.content ?? "").trim();
  if (!content || content.length > 8000) {
    ctx.status = 400;
    ctx.body = { error: "内容不能为空且不超过 8000 字" };
    return;
  }
  // 版本号 = 当前版本 + 1（首次自定义从 1 开始）
  const cur = await getPrompt(ctx.state.userId, name, def);
  const nextVersion = cur.version + 1;
  await pool.query(
    `INSERT INTO prompts (user_id, name, content, version) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE content = VALUES(content), version = VALUES(version)`,
    [ctx.state.userId, name, content, nextVersion]
  );
  await pool.query(
    "INSERT INTO prompt_history (user_id, name, content, version) VALUES (?, ?, ?, ?)",
    [ctx.state.userId, name, content, nextVersion]
  );
  ctx.body = { ok: true, version: nextVersion };
});

// GET /api/diaries/:date/analyses → 该天 AI 评价历史版本
router.get("/diaries/:date/analyses", authRequired, async (ctx) => {
  const [rows] = await pool.query(
    `SELECT id, content, guidance, prompt_version, created_at FROM diary_analyses
     WHERE user_id = ? AND diary_date = ?
     ORDER BY created_at DESC LIMIT 20`,
    [ctx.state.userId, ctx.params.date]
  );
  ctx.body = { analyses: rows };
});

// POST /api/diaries → 保存日记 { date, content, mood }（每天一篇，UPSERT）
router.post("/diaries", authRequired, async (ctx) => {
  const body = (ctx.request.body ?? {}) as { date?: string; content?: string; mood?: string };
  const date = body.date ?? bjDateStr();
  const content = (body.content ?? "").trim();
  if (!content) {
    ctx.status = 400;
    ctx.body = { error: "梦游内容不能为空" };
    return;
  }
  await pool.query(
    `INSERT INTO diaries (user_id, diary_date, content, mood)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE content = VALUES(content), mood = VALUES(mood)`,
    [ctx.state.userId, date, content.slice(0, 8000), (body.mood ?? "").slice(0, 10)]
  );
  ctx.body = { ok: true, date };
});

// POST /api/diaries/:date/analyze → AI 评价 { guidance? }
// 首次：日记 → 评价；迭代：日记 + 上一版评价 + 用户补充方向 → 重新生成
router.post("/diaries/:date/analyze", authRequired, aiRateLimit, async (ctx) => {
  const date = ctx.params.date;
  const body = (ctx.request.body ?? {}) as { guidance?: string };
  const [rows] = await pool.query(
    "SELECT content, ai_analysis FROM diaries WHERE user_id = ? AND diary_date = ?",
    [ctx.state.userId, date]
  );
  const diary = (rows as Array<{ content: string; ai_analysis: string | null }>)[0];
  if (!diary) {
    ctx.status = 404;
    ctx.body = { error: "该天没有梦游" };
    return;
  }
  if (!aiConfigured()) {
    ctx.status = 503;
    ctx.body = { error: "AI 服务未配置" };
    return;
  }

  const prompt = await getPrompt(ctx.state.userId, "diary_coach", DEFAULT_DIARY_COACH_PROMPT);
  // 追加结构化输出指令：模型按 JSON 字段输出，前端按字段渲染（无需正则猜测）
  const system = prompt.content + `

【输出格式（必须严格遵守）】
请只输出一个 JSON 对象，不要输出任何其他文字、markdown 标记或代码块。
各字段内容必须互不重复，每个字段只放自己的内容：
- score：只放分数和补记建议，不放分析内容
- encouragement：只放一句肯定，不放其他
- body：只放分析段落（今天发生了什么、情绪能量、模式或盲点），绝对不要放记录分/肯定/建议/问题的内容
- suggestions：只放建议，不重复 body 内容
- question：只放反思问题，不重复 body 内容

{
  "score": {"fact": 数字1-5, "emotion": 数字1-5, "reflection": 数字1-5, "total": 数字总分, "grade": "A或B或C或D", "info": "足或一般或少", "suggestion": "一句补记建议"},
  "encouragement": "一句具体克制有依据的肯定",
  "body": ["分析段落1：今天发生了什么、情绪能量怎么样，带用户原话", "分析段落2：一个模式或盲点，带证据和把握"],
  "suggestions": ["建议1：什么时候做什么、最低标准", "建议2"],
  "question": "一个反思问题"
}`;

  // 昨天的日记作为上下文（今天提到"昨天"时教练能接上）
  const y = new Date(date + "T00:00:00Z");
  y.setUTCDate(y.getUTCDate() - 1);
  const yesterday = `${y.getUTCFullYear()}-${String(y.getUTCMonth() + 1).padStart(2, "0")}-${String(y.getUTCDate()).padStart(2, "0")}`;
  const [yRows] = await pool.query(
    "SELECT content FROM diaries WHERE user_id = ? AND diary_date = ?",
    [ctx.state.userId, yesterday]
  );
  const yesterdayContent = ((yRows as Array<{ content: string }>)[0]?.content ?? "").slice(0, 600);

  const userMessage = yesterdayContent
    ? `日期：${date}

今天的日记：
${diary.content}

昨天（${yesterday}）的日记（供参考，今天的日记提到"昨天"时可结合上下文）：
${yesterdayContent}`
    : `日期：${date}

日记原文：
${diary.content}`;

  const messages: AgentMsg[] = [
    { role: "system", content: system },
    { role: "user", content: userMessage },
  ];
  // 迭代：带上上一版评价和用户的补充调整方向
  if (body.guidance && diary.ai_analysis) {
    messages.push(
      { role: "assistant", content: diary.ai_analysis },
      {
        role: "user",
        content: `我对上面的评价不太满意，请按这个方向调整：${body.guidance.trim().slice(0, 300)}\n\n请重新给出完整评价。`,
      }
    );
  }

  try {
    let reply = (await agentLoop(messages, [], async () => ({}), 5, true)).reply;
    // 去代码围栏（模型偶尔包 ```json ... ```）
    const stripFences = (t: string) => t.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
    let cleaned = stripFences(reply);
    // 尝试解析 JSON，损坏时重试一次模型调用
    const tryParse = (t: string): Record<string, unknown> | null => {
      try {
        const parsed = JSON.parse(t);
        if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>).score) {
          return parsed as Record<string, unknown>;
        }
      } catch { /* 解析失败 */ }
      return null;
    };
    let parsed = tryParse(cleaned);
    if (!parsed) {
      // JSON 损坏，重试一次
      const retry = await agentLoop(messages, [], async () => ({}), 5, true);
      const retryCleaned = stripFences(retry.reply);
      parsed = tryParse(retryCleaned);
      if (parsed) cleaned = retryCleaned;
    }
    let analysis: string;
    let structured = false;
    if (parsed) {
      analysis = JSON.stringify(parsed);
      structured = true;
    } else {
      analysis = normalizeAnalysis(cleaned);
    }
    await pool.query(
      "UPDATE diaries SET ai_analysis = ? WHERE user_id = ? AND diary_date = ?",
      [analysis.slice(0, 4000), ctx.state.userId, date]
    );
    // 存历史版本（每次生成/重新生成都留档）
    await pool.query(
      "INSERT INTO diary_analyses (user_id, diary_date, content, guidance, prompt_version) VALUES (?, ?, ?, ?, ?)",
      [ctx.state.userId, date, analysis.slice(0, 4000), (body.guidance ?? "").slice(0, 300), prompt.version]
    );
    ctx.body = { analysis, structured };
  } catch (e) {
    console.error("[diary] AI 评价失败:", (e as Error).message);
    ctx.status = 502;
    ctx.body = { error: "AI 服务暂时不可用，请稍后再试" };
  }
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
  const tip = body.tipId ? tipById(body.tipId) ?? null : null;
  try {
    // Agent 循环：模型自主调用工具查学习数据（多轮，最多 5 轮）
    const { reply, toolCallsLog } = await agentLoop(
      [
        { role: "system", content: buildSystemPrompt(tip) },
        ...messages,
      ] as AgentMsg[],
      AI_TOOLS,
      makeToolExecutor(ctx.state.userId)
    );
    // 存会话（侧边栏历史记录）
    if (body.sessionId) {
      await appendSession(
        ctx.state.userId,
        body.sessionId,
        messages[messages.length - 1].content,
        reply
      );
    }
    // toolCallsLog 返回给前端（可用于展示"AI 查了什么"）
    ctx.body = { reply, toolCalls: toolCallsLog };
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
