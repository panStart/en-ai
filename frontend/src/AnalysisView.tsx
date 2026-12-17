import { useState } from "react";
import { Markdown } from "./Markdown";

type Section = { num: number; title: string; body: string };

// 解析 AI 评价文本为编号段落（0. 信息量与RQ评分 / 1. 鼓励锚点 / 2. ...）
function parseAnalysis(text: string): Section[] {
  const lines = text.split("\n");
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const line of lines) {
    const m = line.match(/^(\d+)\.\s*(.+)$/);
    if (m) {
      if (current) sections.push(current);
      current = { num: Number(m[1]), title: m[2], body: "" };
    } else if (current) {
      current.body += (current.body ? "\n" : "") + line;
    }
  }
  if (current) sections.push(current);
  return sections;
}

// RQ 摘要（分数行）：从 body 提取"RQ总分：53，等级D"等
function rqSummary(body: string): string {
  const m = body.match(/RQ总分[：:]\s*(\d+)[，,]?\s*等级([A-D])?/);
  const info = body.match(/信息量判断[：:]\s*(\S+)/);
  const parts: string[] = [];
  if (info) parts.push(info[1]);
  if (m) parts.push(`RQ ${m[1]}${m[2] ? ` · ${m[2]}级` : ""}`);
  return parts.join(" · ");
}

// AI 评价结构化展示：
// - 0.RQ评分 → 折叠小行（分数不重要，点开看详情）
// - 1.鼓励锚点 → 高亮渐变卡
// - 6/11.明日微行动 → 行动清单卡
// - 其他 → 普通分节
export default function AnalysisView({ text }: { text: string }) {
  const [rqOpen, setRqOpen] = useState(false);
  const sections = parseAnalysis(text);

  // 解析失败（无编号结构）→ 原样 Markdown
  if (sections.length === 0) {
    return <Markdown>{text}</Markdown>;
  }

  return (
    <div className="space-y-3">
      {sections.map((sec) => {
        // 0. RQ 评分：折叠小行
        if (sec.num === 0) {
          return (
            <div key={sec.num}>
              <button
                onClick={() => setRqOpen(!rqOpen)}
                className="w-full flex items-center gap-2 text-xs text-slate-400 bg-slate-50 rounded-lg px-3 py-2"
              >
                <span>{rqSummary(sec.body) || "记录质量"}</span>
                <span className="ml-auto">{rqOpen ? "收起 ▲" : "详情 ▼"}</span>
              </button>
              {rqOpen && (
                <div className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  <Markdown>{sec.body}</Markdown>
                </div>
              )}
            </div>
          );
        }

        // 1. 鼓励锚点：高亮渐变卡
        if (sec.num === 1) {
          return (
            <div
              key={sec.num}
              className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white"
            >
              <p className="text-xs font-medium text-indigo-100 mb-1">✨ 鼓励锚点</p>
              <div className="text-sm leading-relaxed">
                <Markdown>{sec.body.trim()}</Markdown>
              </div>
            </div>
          );
        }

        // 6 / 11. 明日微行动：行动清单卡
        if (sec.num === 6 || sec.num === 11) {
          return (
            <div key={sec.num} className="rounded-xl bg-emerald-50 p-3.5">
              <p className="text-xs font-bold text-emerald-600 mb-1.5">🎯 {sec.title}</p>
              <div className="text-sm text-slate-600 leading-relaxed">
                <Markdown>{sec.body.trim()}</Markdown>
              </div>
            </div>
          );
        }

        // 其他分节：普通样式（编号标题加粗）
        return (
          <div key={sec.num}>
            <p className="text-xs font-bold text-slate-500 mb-1">{sec.title}</p>
            <div className="text-sm text-slate-600 leading-relaxed">
              <Markdown>{sec.body.trim()}</Markdown>
            </div>
          </div>
        );
      })}
    </div>
  );
}
