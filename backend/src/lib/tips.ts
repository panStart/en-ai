import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import matter from "gray-matter";

export type Tip = { id: string; title: string; content: string; level: string };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TIPS_DIR = path.join(__dirname, "..", "..", "content", "tips");

// 级别难度排序（由简到难）：A1 < A2 < B1 < B2 < C1 < C2
const LEVEL_ORDER: Record<string, number> = {
  A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6,
};

let cache: Tip[] | null = null;

function load(): Tip[] {
  if (cache) return cache;
  cache = fs
    .readdirSync(TIPS_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const { data, content } = matter(
        fs.readFileSync(path.join(TIPS_DIR, f), "utf8")
      );
      return {
        id: String(data.id ?? f.replace(/\.md$/, "")),
        title: String(data.title ?? f),
        content,
        level: String(data.level ?? "B1"),
      };
    })
    // 按 level 难度由简到难排序
    .sort((a, b) => (LEVEL_ORDER[a.level] ?? 9) - (LEVEL_ORDER[b.level] ?? 9));
  return cache;
}

// 起始日期：内容从 2026-12-07 开始按难度顺序推送
const START_DATE = new Date("2026-12-07").getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 按"天数 × 每日条数 + slot"顺序取，实现由简到难递进推送。
 * 第 1 天推最简单的几条，第 2 天推接下来的，逐天递进，循环往复。
 * slotCount = 每天推送条数（从 schedule 读）。
 */
export function tipForSlot(date: string, slot: number, slotCount = 2): Tip {
  const tips = load();
  const dayIndex = Math.max(
    0,
    Math.floor((new Date(date).getTime() - START_DATE) / DAY_MS)
  );
  const idx = (dayIndex * slotCount + slot) % tips.length;
  return tips[idx];
}

export function allTips(): Tip[] {
  return load();
}

// 按 id 查一条语法（我的页点记录再次查看用）
export function tipById(id: string): Tip | null {
  return load().find((t) => t.id === id) ?? null;
}

/**
 * 返回某天的 count 条语法（按难度顺序，逐天递进）。
 * 第 1 天取最简单的 count 条，第 2 天取接下来的 count 条，循环往复。
 */
export function dailyTips(date: string, count = 5): Tip[] {
  const tips = load();
  const dayIndex = Math.max(
    0,
    Math.floor((new Date(date).getTime() - START_DATE) / DAY_MS)
  );
  const start = (dayIndex * count) % tips.length;
  return Array.from({ length: count }, (_, i) => tips[(start + i) % tips.length]);
}
