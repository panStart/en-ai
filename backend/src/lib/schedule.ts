import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export type Schedule = { enabled: boolean; times: string[] };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(__dirname, "..", "..", "content", "schedule.json");

const DEFAULT: Schedule = { enabled: true, times: ["09:00", "21:00"] };

// 第 1 天：本地 JSON 文件存储（上线后换数据库，函数签名不变）
export function getSchedule(): Schedule {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8")) as Schedule;
  } catch {
    return DEFAULT;
  }
}

export function saveSchedule(s: Schedule): void {
  fs.writeFileSync(FILE, JSON.stringify(s, null, 2));
}
