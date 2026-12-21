import { useState } from "react";
import { Markdown } from "./Markdown";

/** 周总结 JSON 结构化输出 */
type WeeklyJson = {
  score?: {
    cover?: number;
    fact?: number;
    reflection?: number;
    total?: number;
    grade?: string;
    confidence?: string;
    suggestion?: string;
  };
  encouragement?: string;
  body?: string[];
  plan?: string[];
  remember?: string;
};

// 尝试解析 JSON（容忍代码围栏），失败返回 null
function parseWeeklyJson(text: string): WeeklyJson | null {
  const trimmed = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "").trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && parsed.score) {
      return parsed as WeeklyJson;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 周总结结构化渲染：
 * - 记录分 → 折叠行
 * - 鼓励一句 → 渐变卡
 * - body 段落 → 正文
 * - 下周计划 → 绿卡
 * - 下周多记 → 蓝卡
 * 自由文本（旧数据）→ 原样 Markdown
 */
export default function WeeklyAnalysisView({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const json = parseWeeklyJson(text);

  // 旧数据：自由文本降级
  if (!json) {
    return <Markdown>{text}</Markdown>;
  }

  const s = json.score ?? {};
  const rqLine = [
    s.confidence ? `可信度${s.confidence}` : "",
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
            onClick={() => setOpen(!open)}
            className="w-full flex items-center gap-2 text-sm text-slate-400 bg-slate-50 rounded-lg px-3 py-2"
          >
            <span>{rqLine || "记录分"}</span>
            <span className="ml-auto">{open ? "收起 ▲" : "详情 ▼"}</span>
          </button>
          {open && (
            <div className="mt-1.5 text-sm text-slate-500 leading-relaxed space-y-1">
              {s.cover != null && <p>记录覆盖和连续性 {s.cover}/5</p>}
              {s.fact != null && <p>事实和情绪 {s.fact}/5</p>}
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

      {/* 鼓励一句：渐变卡 */}
      {json.encouragement && (
        <div className="rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 p-3.5 text-white">
          <p className="text-xs font-medium text-indigo-100 mb-1">✨ 鼓励</p>
          <div className="text-base leading-relaxed">
            <Markdown>{json.encouragement}</Markdown>
          </div>
        </div>
      )}

      {/* 正文段落 */}
      {json.body?.map((p, i) => (
        <div key={i} className="text-base text-slate-600 leading-relaxed">
          <Markdown>{p}</Markdown>
        </div>
      ))}

      {/* 下周计划：绿卡 */}
      {json.plan && json.plan.length > 0 && (
        <div className="rounded-xl bg-emerald-50 p-3.5">
          <p className="text-sm font-bold text-emerald-600 mb-1.5">🎯 下周计划</p>
          <div className="text-base text-slate-600 leading-relaxed space-y-1">
            {json.plan.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
      )}

      {/* 下周多记：蓝卡 */}
      {json.remember && (
        <div className="rounded-xl bg-blue-50 p-3.5">
          <p className="text-sm font-bold text-blue-600 mb-1.5">💭 下周多记</p>
          <div className="text-base text-slate-600 leading-relaxed">
            <Markdown>{json.remember}</Markdown>
          </div>
        </div>
      )}
    </div>
  );
}
