import { pool } from "./db.js";

export type Schedule = { enabled: boolean; times: string[] };

const DEFAULT: Schedule = { enabled: true, times: ["09:00", "21:00"] };

// 从 MySQL 读时间表（之前是 JSON 文件，现在迁移到数据库）
export async function getSchedule(): Promise<Schedule> {
  const [rows] = await pool.query(
    "SELECT enabled, times FROM schedule ORDER BY id DESC LIMIT 1"
  );
  const r = (rows as Array<{ enabled: number; times: string }>)[0];
  if (!r) return DEFAULT;
  return { enabled: !!r.enabled, times: r.times.split(",") };
}

// 保存时间表到 MySQL
export async function saveSchedule(s: Schedule): Promise<void> {
  const timesStr = s.times.join(",");
  await pool.query(
    "UPDATE schedule SET enabled = ?, times = ? WHERE id = 1",
    [s.enabled ? 1 : 0, timesStr]
  );
}
