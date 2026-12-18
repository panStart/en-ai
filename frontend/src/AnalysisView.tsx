import { useState } from "react";
import { Markdown } from "./Markdown";

type Section = { title: string; body: string };
type ConvSection = { kind: "rq" | "affirm" | "suggestion" | "question" | "para"; text: string };

// 结构化 JSON 输出（模型按字段输出，前端按字段渲染）
type JsonAnalysis = {
  score?: {
    fact?: number;
    emotion?: number;
    reflection?: number;
    total?: number;
    grade?: string;
    info?: string;
    suggestion?: string;
  };
  encouragement?: string;
  body?: string[];
  suggestions?: string[];
  question?: string;
};

// 尝试解析 JSON 结构化输出，失败返回 null（容忍代码围栏）
function parseJsonAnalysis(text: string): JsonAnalysis | null {
  const trimmed = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && parsed.score) {
      return parsed as JsonAnalysis;
    }
    return null;
  } catch {
    return null;
  }
}

// 结构化解析（旧格式）：编号段（0. xxx）或 bullet 段（- xxx）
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

// 自由文本解析（降级模式）：按段落关键词分类
function parseConversational(text: string): ConvSection[] {
  let paragraphs = text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length <= 1) {
    paragraphs = text.split(/\n/).map((p) => p.trim()).filter(Boolean);
  }
  return paragraphs.map((p) => {
    if (/^(?:本周)?记录分/.test(p)) return { kind: "rq" as const, text: p };
    if (/^肯定/.test(p)) return { kind: "affirm" as const, text: p };
    if (/小建议|^建议[：:]/.test(p)) return { kind: "suggestion" as const, text: p };
    if (/^问[你一]/.test(p)) return { kind: "question" as const, text: p };
    return { kind: "para" as const, text: p };
  });
}

// 记录分摘要行（自由文本降级用）
function rqSummary(body: string): string {
  const m = body.match(/(?:RQ)?总分[：:]?\s*约?\s*(\d+)(?:[，,]\s*(?:等级)?([A-D]))?/);
  const info = body.match(/信息量(?:判断)?[：:]?\s*(充足|足|偏少|一般|少)/);
  const parts: string[] = [];
  if (info) parts.push(info[1]);
  if (m) parts.push(`RQ ${m[1]}${m[2] ? ` · ${m[2]}级` : ""}`);
  return parts.join(" · ");
}

// AI 评价渲染：优先 JSON 结构化（按字段渲染），降级自由文本/旧格式
export default function AnalysisView({ text }: { text: string }) {
  const [rqOpen, setRqOpen] = useState(false);

  // ---------- JSON 结构化模式（首选） ----------
  const json = parseJsonAnalysis(text);
  if (json) {
    const s = json.score ?? {};
    const rqLine = [
      s.info ?? "",
      s.total != null ? `RQ ${s.total}${s.grade ? ` · ${s.grade}级` : ""}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    return (
      <div className="space-y-3">
        {/* 记录分：折叠行 */}
        {s.total != null && (
          <div>
            <button
              onClick={() => setRqOpen(!rqOpen)}
              className="w-full flex items-center gap-2 text-sm text-slate-400 bg-slate-50 rounded-lg px-3 py-2"
            >
              <span>{rqLine || "记录分"}</span>
              <span className="ml-auto">{rqOpen ? "收起 ▲" : "详情 ▼"}</span>
            </button>
            {rqOpen && (
              <div className="mt-1.5 text-sm text-slate-500 leading-relaxed space-y-1">
                {s.fact != null && <p>事实具体性 {s.fact}/5</p>}
                {s.emotion != null && <p>情绪和行为 {s.emotion}/5</p>}
                {s.reflection != null && <p>反思和目标 {s.reflection}/5</p>}
                {s.total != null && (
                  <p>
                    总分 {s.total}（{s.grade ?? ""}级）
                  </p>
                )}
                {s.suggestion && <p>补记建议：{s.suggestion}</p>}
              </div>
            )}
          </div>
        )}

        {/* 肯定 → 渐变卡 */}
        {json.encouragement && (
          <div className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white">
            <p className="text-xs font-medium text-indigo-100 mb-1">✨ 肯定</p>
            <div className="text-base leading-relaxed">
              <Markdown>{json.encouragement}</Markdown>
            </div>
          </div>
        )}

        {/* 自由段落 */}
        {json.body?.map((p, i) => (
          <div key={i} className="text-base text-slate-600 leading-relaxed">
            <Markdown>{p}</Markdown>
          </div>
        ))}

        {/* 建议 → 绿卡 */}
        {json.suggestions && json.suggestions.length > 0 && (
          <div className="rounded-xl bg-emerald-50 p-3.5">
            <p className="text-sm font-bold text-emerald-600 mb-1.5">🎯 小建议</p>
            <div className="text-base text-slate-600 leading-relaxed space-y-1">
              {json.suggestions.map((sug, i) => (
                <p key={i}>{sug}</p>
              ))}
            </div>
          </div>
        )}

        {/* 反思问题 → 蓝卡（与建议绿卡区分） */}
        {json.question && (
          <div className="rounded-xl bg-blue-50 p-3.5">
            <p className="text-sm font-bold text-blue-600 mb-1.5">💭 反思一下</p>
            <div className="text-base text-slate-600 leading-relaxed">
              <Markdown>{json.question}</Markdown>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- 降级：旧结构化模式（编号/bullet） ----------
  const sections = parseAnalysis(text);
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

  // ---------- 降级：自由文本模式（历史数据） ----------
  const conv = parseConversational(text);
  return (
    <div className="space-y-3">
      {conv.map((s, i) => {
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
        if (s.kind === "affirm") {
          return (
            <div
              key={i}
              className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white"
            >
              <p className="text-xs font-medium text-indigo-100 mb-1">✨ 肯定</p>
              <div className="text-base leading-relaxed">
                <Markdown>{s.text.replace(/^肯定一句?[：:]?\s*/, "")}</Markdown>
              </div>
            </div>
          );
        }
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
        if (s.kind === "question") {
          return (
            <div key={i} className="rounded-xl bg-blue-50 p-3.5">
              <p className="text-sm font-bold text-blue-600 mb-1.5">💭 反思一下</p>
              <div className="text-base text-slate-600 leading-relaxed">
                <Markdown>{s.text.replace(/^问[你一]句?[：:]?\s*/, "")}</Markdown>
              </div>
            </div>
          );
        }
        return (
          <div key={i} className="text-base text-slate-600 leading-relaxed">
            <Markdown>{s.text}</Markdown>
          </div>
        );
      })}
    </div>
  );
}
