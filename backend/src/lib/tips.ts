import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import matter from "gray-matter";
import { cacheGet, cacheSet } from "./redis.js";

export type Quiz = {
  q: string;
  options: string[];
  answer: number; // 正确选项下标
  explain: string;
};
export type Tip = {
  id: string;
  title: string;
  content: string;
  level: string;
  quiz?: Quiz;
};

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
      const quiz = data.quiz as Quiz | undefined;
      return {
        id: String(data.id ?? f.replace(/\.md$/, "")),
        title: String(data.title ?? f),
        content,
        level: String(data.level ?? "B1"),
        // 测验题（frontmatter quiz 字段），有才带出
        quiz:
          quiz && Array.isArray(quiz.options) && quiz.options.length === 4
            ? {
                q: String(quiz.q),
                options: quiz.options.map(String),
                answer: Number(quiz.answer),
                explain: String(quiz.explain ?? ""),
              }
            : undefined,
      };
    })
    // 按 level 难度由简到难排序
    .sort((a, b) => (LEVEL_ORDER[a.level] ?? 9) - (LEVEL_ORDER[b.level] ?? 9));
  return cache;
}

// 起始日期：内容从 2026-12-15 开始按难度顺序推送（清库后从今天重新起算，第 1 天 = 最简单的 5 条）
const START_DATE = new Date("2026-12-15").getTime();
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
 *
 * Redis 缓存策略（Cache Aside）：
 * 1. 先查 Redis（key = daily:{date}:{count}）
 * 2. 命中 → 直接返回（不读文件）
 * 3. 未命中 → 读文件计算 → 写入 Redis（TTL = 到当天结束的剩余秒数）→ 返回
 * 4. Redis 挂了 → cacheGet 返回 null → 降级直查文件（不影响可用性）
 *
 * 为什么 TTL 设为"到当天结束"：内容一天内不变（按日期确定），
 * 跨天后日期变了，key 自然不同，旧 key 过期即可。
 */
export async function dailyTips(date: string, count = 5): Promise<Tip[]> {
  const cacheKey = `daily:${date}:${count}`;

  // 1. 先查缓存
  const cached = await cacheGet<Tip[]>(cacheKey);
  if (cached) return cached;

  // 2. 缓存未命中 → 计算
  const tips = load();
  const dayIndex = Math.max(
    0,
    Math.floor((new Date(date).getTime() - START_DATE) / DAY_MS)
  );
  const start = (dayIndex * count) % tips.length;
  const result = Array.from(
    { length: count },
    (_, i) => tips[(start + i) % tips.length]
  );

  // 3. 写入缓存：TTL = 到当天 23:59:59 的剩余秒数（最小 60 秒）
  const endOfDay = new Date(`${date}T23:59:59`).getTime();
  const ttl = Math.max(60, Math.ceil((endOfDay - Date.now()) / 1000));
  await cacheSet(cacheKey, result, ttl);

  return result;
}
