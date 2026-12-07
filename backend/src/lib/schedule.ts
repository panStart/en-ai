import { pool } from "./db.js";

// 推送设置：一个开始时间（到点推当天 5 条）
export type Schedule = { enabled: boolean; startTime: string };

const DEFAULT: Schedule = { enabled: true, startTime: "09:00" };

export async function getSchedule(): Promise<Schedule> {
  const [rows] = await pool.query(
    "SELECT enabled, times FROM schedule ORDER BY id DESC LIMIT 1"
  );
  const r = (rows as Array<{ enabled: number; times: string }>)[0];
  if (!r) return DEFAULT;
  // times 字段现在存单个时间（如 "09:00"）
  return { enabled: !!r.enabled, startTime: r.times };
}

export async function saveSchedule(s: Schedule): Promise<void> {
  await pool.query(
    "UPDATE schedule SET enabled = ?, times = ? WHERE id = 1",
    [s.enabled ? 1 : 0, s.startTime]
  );
}
