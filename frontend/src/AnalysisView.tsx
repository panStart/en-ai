import { useState } from "react";
import { Markdown } from "./Markdown";

type Section = { title: string; body: string };

// 解析 AI 评价为段落，兼容两种提示词版本的输出：
// - 编号多行段（v0/v1）："0. RQ：信息量少；..."（首行编号标题，后续行是正文）
// - bullet 单行段（v2）："- 记录分：事实具体性 4、..."（整行 - 标题：正文）
// 编号式文档里的子 bullet 归入正文，不拆成新段落。
function parseAnalysis(text: string): Section[] {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const numbered = /^\d+\.\s/.test(lines[0] ?? "");
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const line of lines) {
    const m = numbered
      ? line.match(/^(\d+)\.\s*(.+)$/)
      : line.match(/^-\s+(.+)$/);
    if (m) {
      if (current) sections.push(current);
      const raw = (numbered ? m[2] : m[1]).trim();
      // 单行段落：标题在第一个"："前，其余归正文；无"："则整行作标题
      const sep = raw.search(/[：:]/);
      current =
        sep >= 0
          ? { title: raw.slice(0, sep).trim(), body: raw.slice(sep + 1).trim() }
          : { title: raw, body: "" };
    } else if (current) {
      current.body += (current.body ? "\n" : "") + line;
    }
  }
  if (current) sections.push(current);
  return sections;
}

// 记录分摘要行：兼容 v0"RQ总分：53，等级D" / v1"总分53（D）" / v2"总分 67，C"
function rqSummary(body: string): string {
  const m = body.match(/(?:RQ)?总分[：:]?\s*(\d+)(?:[，,]\s*(?:等级)?([A-D]))?/);
  const info = body.match(/信息量(?:判断)?[：:]?\s*(充足|足|偏少|一般|少)/);
  const parts: string[] = [];
  if (info) parts.push(info[1]);
  if (m) parts.push(`RQ ${m[1]}${m[2] ? ` · ${m[2]}级` : ""}`);
  return parts.join(" · ");
}

// AI 评价结构化展示（按标题关键词识别，兼容各版提示词）：
// - 记录分/RQ → 折叠小行（分数不重要，点开看详情）
// - 鼓励 → 高亮渐变卡
// - 小行动/微行动 → 行动清单卡
// - 其他 → 普通分节
export default function AnalysisView({ text }: { text: string }) {
  const [rqOpen, setRqOpen] = useState(false);
  const sections = parseAnalysis(text);

  // 解析失败（无任何段落结构）→ 原样 Markdown
  if (sections.length === 0) {
    return (
      <div className="text-base">
        <Markdown>{text}</Markdown>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sections.map((sec, i) => {
        // 记录分 / RQ：折叠小行
        if (/记录分|RQ/.test(sec.title)) {
          return (
            <div key={i}>
              <button
                onClick={() => setRqOpen(!rqOpen)}
                className="w-full flex items-center gap-2 text-sm text-slate-400 bg-slate-50 rounded-lg px-3 py-2"
              >
                <span>{rqSummary(sec.body) || "记录质量"}</span>
                <span className="ml-auto">{rqOpen ? "收起 ▲" : "详情 ▼"}</span>
              </button>
              {rqOpen && (
                <div className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                  <Markdown>{sec.body}</Markdown>
                </div>
              )}
            </div>
          );
        }

        // 鼓励：高亮渐变卡
        if (/鼓励/.test(sec.title)) {
          return (
            <div
              key={i}
              className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white"
            >
              <p className="text-xs font-medium text-indigo-100 mb-1">✨ {sec.title}</p>
              <div className="text-base leading-relaxed">
                <Markdown>{sec.body.trim()}</Markdown>
              </div>
            </div>
          );
        }

        // 小行动 / 微行动：行动清单卡
        if (/小行动|微行动/.test(sec.title)) {
          return (
            <div key={i} className="rounded-xl bg-emerald-50 p-3.5">
              <p className="text-sm font-bold text-emerald-600 mb-1.5">🎯 {sec.title}</p>
              <div className="text-base text-slate-600 leading-relaxed">
                <Markdown>{sec.body.trim()}</Markdown>
              </div>
            </div>
          );
        }

        // 其他分节：普通样式
        return (
          <div key={i}>
            <p className="text-sm font-bold text-slate-500 mb-1">{sec.title}</p>
            <div className="text-base text-slate-600 leading-relaxed">
              <Markdown>{sec.body.trim()}</Markdown>
            </div>
          </div>
        );
      })}
    </div>
  );
}
