import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import matter from "gray-matter";

export type Tip = { id: string; title: string; content: string };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TIPS_DIR = path.join(__dirname, "..", "..", "content", "tips");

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
      };
    });
  return cache;
}

// 按 (日期, 槽位) 确定性取一条：同一天同一槽位，所有人看到同一条
export function tipForSlot(date: string, slot: number): Tip {
  const tips = load();
  const key = `${date}:${slot}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  const idx = ((h % tips.length) + tips.length) % tips.length;
  return tips[idx];
}
