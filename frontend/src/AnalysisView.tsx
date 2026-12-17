import { useState } from "react";
import { Markdown } from "./Markdown";

type Section = { title: string; body: string };
type ConvSection = { kind: "rq" | "affirm" | "suggestion" | "para"; text: string };

// 结构化解析：编号段（0. xxx）或 bullet 段（- xxx）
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

// 自由文本解析：朋友型教练输出（自然段落，无编号/bullet）
function parseConversational(text: string): ConvSection[] {
  let paragraphs = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length <= 1) {
    paragraphs = text.split(/\n/).map((p) => p.trim()).filter(Boolean);
  }
  return paragraphs.map((p) => {
    if (/^(?:本周)?记录分/.test(p)) return { kind: "rq" as const, text: p };
    if (/肯定一句|^肯定[：:]/.test(p)) return { kind: "affirm" as const, text: p };
    if (/小建议|^建议[：:]/.test(p)) return { kind: "suggestion" as const, text: p };
    return { kind: "para" as const, text: p };
  });
}

// 记录分摘要行：兼容 v0"RQ总分：53" / v2"总分 67" / v3"总分约53，D"
function rqSummary(body: string): string {
  const m = body.match(/(?:RQ)?总分[：:]?\s*约?\s*(\d+)(?:[，,]\s*(?:等级)?([A-D]))?/);
  const info = body.match(/信息量(?:判断)?[：:]?\s*(充足|足|偏少|一般|少)/);
  const parts: string[] = [];
  if (info) parts.push(info[1]);
  if (m) parts.push(`RQ ${m[1]}${m[2] ? ` · ${m[2]}级` : ""}`);
  return parts.join(" · ");
}

// AI 评价结构化展示：
// - 记录分/RQ → 折叠小行（分数不重要，点开看详情）
// - 鼓励/肯定 → 高亮渐变卡
// - 小行动/建议 → 行动清单卡
// - 其他 → 普通分节
export default function AnalysisView({ text }: { text: string }) {
  const [rqOpen, setRqOpen] = useState(false);
  const sections = parseAnalysis(text);

  // ---------- 结构化模式（编号/bullet 段） ----------
  if (sections.length > 0) {
    return (
      <div className="space-y-3">
        {sections.map((sec, i) => {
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

          if (/鼓励|肯定/.test(sec.title)) {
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

          if (/小行动|微行动|建议/.test(sec.title)) {
            return (
              <div key={i} className="rounded-xl bg-emerald-50 p-3.5">
                <p className="text-sm font-bold text-emerald-600 mb-1.5">🎯 {sec.title}</p>
                <div className="text-base text-slate-600 leading-relaxed">
                  <Markdown>{sec.body.trim()}</Markdown>
                </div>
              </div>
            );
          }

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

  // ---------- 自由文本模式（朋友型教练：自然段落） ----------
  const conv = parseConversational(text);
  return (
    <div className="space-y-3">
      {conv.map((s, i) => {
        // 记录分 → 折叠行
        if (s.kind === "rq") {
          return (
            <div key={i}>
              <button
                onClick={() => setRqOpen(!rqOpen)}
                className="w-full flex items-center gap-2 text-sm text-slate-400 bg-slate-50 rounded-lg px-3 py-2"
              >
                <span>{rqSummary(s.text) || "记录分"}</span>
                <span className="ml-auto">{rqOpen ? "收起 ▲" : "详情 ▼"}</span>
              </button>
              {rqOpen && (
                <div className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                  <Markdown>{s.text}</Markdown>
                </div>
              )}
            </div>
          );
        }

        // 肯定一句 → 渐变卡
        if (s.kind === "affirm") {
          return (
            <div
              key={i}
              className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white"
            >
              <p className="text-xs font-medium text-indigo-100 mb-1">✨ 肯定</p>
              <div className="text-base leading-relaxed">
                <Markdown>{s.text.replace(/^肯定一句[：:]?\s*/, "")}</Markdown>
              </div>
            </div>
          );
        }

        // 小建议 → 绿卡
        if (s.kind === "suggestion") {
          return (
            <div key={i} className="rounded-xl bg-emerald-50 p-3.5">
              <p className="text-sm font-bold text-emerald-600 mb-1.5">🎯 小建议</p>
              <div className="text-base text-slate-600 leading-relaxed">
                <Markdown>{s.text.replace(/^两个?小?建议[：:]?\s*/, "")}</Markdown>
              </div>
            </div>
          );
        }

        // 普通段落
        return (
          <div key={i} className="text-base text-slate-600 leading-relaxed">
            <Markdown>{s.text}</Markdown>
          </div>
        );
      })}
    </div>
  );
}
