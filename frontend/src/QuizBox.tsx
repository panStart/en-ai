import { useRef, useState } from "react";
import { fetchJSON } from "./api";
import type { Tip } from "./types";

type QuizState = { selected: number; correct: boolean };

type Props = {
  tip: Tip;
  date: string;
  initial?: QuizState | null; // 已答状态（进入页面时恢复）
  onResult?: (tipId: string, selected: number, correct: boolean) => void;
};

const LETTERS = ["A", "B", "C", "D"];

// 测验题盒子：题干 + 4 选 1 + 即时对错反馈 + 解析（始终展开，不折叠）
// 答案判分在服务端（POST /api/quiz），这里只展示结果
export default function QuizBox({ tip, date, initial, onResult }: Props) {
  const [result, setResult] = useState<QuizState | null>(initial ?? null);
  const [submitting, setSubmitting] = useState(false);
  const touchStartY = useRef<number | null>(null); // 防滚动误触：记录 touch 起点

  if (!tip.quiz) return null;
  const { q, options, explain } = tip.quiz;

  const choose = async (i: number) => {
    if (result || submitting) return; // 已答过不能再改（重新答题可后续加）
    setSubmitting(true);
    try {
      const r = await fetchJSON<{ correct: boolean }>("/api/quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tip_id: tip.id, push_date: date, selected: i }),
      });
      const state = { selected: i, correct: r.correct };
      setResult(state);
      onResult?.(tip.id, i, r.correct);
    } catch {
      // 失败静默，可重点
    } finally {
      setSubmitting(false);
    }
  };

  const optionClass = (i: number) => {
    if (!result) {
      return "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-slate-700";
    }
    if (i === tip.quiz!.answer) return "border-emerald-400 bg-emerald-50 text-emerald-700 font-medium";
    if (i === result.selected) return "border-red-300 bg-red-50 text-red-600";
    return "border-slate-100 text-slate-400";
  };

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-500">
        📝 {result ? (result.correct ? "测验 ✓ 已答对" : "测验 ✗ 已答错") : "测一测"}
      </div>

      <div className="mt-2">
        <p className="text-sm text-slate-700 leading-6">{q}</p>
        <div className="mt-2 grid grid-cols-1 gap-1.5">
          {options.map((opt, i) => (
            <button
              key={i}
              onClick={() => choose(i)}
              onTouchStart={(e) => { touchStartY.current = e.touches[0].clientY; }}
              onTouchEnd={(e) => {
                if (touchStartY.current !== null && Math.abs(e.changedTouches[0].clientY - touchStartY.current) > 10) {
                  e.preventDefault();
                }
                touchStartY.current = null;
              }}
              disabled={!!result || submitting}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${optionClass(
                i
              )} ${!result ? "active:scale-[0.99]" : ""}`}
            >
              <span className="font-medium shrink-0">{LETTERS[i]}.</span>
              <span className="flex-1">{opt}</span>
              {result && i === tip.quiz!.answer && (
                <span className="shrink-0 text-emerald-500">✓</span>
              )}
              {result && i === result.selected && !result.correct && (
                <span className="shrink-0 text-red-400">✗</span>
              )}
            </button>
          ))}
        </div>
        {result && (
          <p
            className={`mt-2 rounded-lg px-3 py-2 text-xs leading-5 ${
              result.correct
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-700"
            }`}
          >
            {result.correct ? "🎉 答对了！" : `答错了，正确答案是 ${LETTERS[tip.quiz!.answer]}。`}
            {" "}
            {explain}
          </p>
        )}
      </div>
    </div>
  );
}
