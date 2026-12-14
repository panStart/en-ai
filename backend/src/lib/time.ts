// 业务时间统一 = 北京时间（UTC+8）
// 背景：Docker 容器默认 UTC，new Date() 的 getHours() 等本地方法拿到的是 UTC 时间，
// 导致"09:00 推送"实际在北京 17:00 触发。所有业务时间（推送触发/日期/streak）
// 必须显式按 +8 计算，不依赖运行环境时区。
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 北京时间日期字符串 YYYY-MM-DD（默认当前时刻；可传任意时间戳） */
export function bjDateStr(ms: number = Date.now()): string {
  const d = new Date(ms + TZ_OFFSET_MS); // +8h 后读 UTC 字段 = 北京时间
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 北京时间 HH:MM（cron 触发判断用） */
export function bjHHMM(ms: number = Date.now()): string {
  const d = new Date(ms + TZ_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** 日期字符串加/减天数，返回 YYYY-MM-DD（中国无夏令时，固定天长安全） */
export function shiftDateStr(dateStr: string, days: number): string {
  // dateStr 视为北京零点 → 换算回真实 UTC 时间戳 → 加减天 → 再按北京格式化
  const realUtcMs = Date.parse(dateStr + "T00:00:00Z") - TZ_OFFSET_MS;
  return bjDateStr(realUtcMs + days * DAY_MS);
}
