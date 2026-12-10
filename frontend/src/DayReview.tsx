import { useEffect, useState, useRef } from "react";
import { HiCheck, HiRefresh } from "react-icons/hi";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";
import type { Tip } from "./types";
import { LEVEL_CN } from "./types";

type DayReview = {
  tip_id: string;
  tip_title: string;
  push_slot: number;
  result: string;
};

export default function DayReview({ date }: { date: string }) {
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [reviews, setReviews] = useState<Record<number, "pass" | "fail">>({});
  const [idx, setIdx] = useState(0);
  // 触摸手势
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    Promise.all([
      fetchJSON<{ date: string; tips: Tip[] }>(`/api/daily?date=${date}`),
      fetchJSON<{ date: string; reviews: DayReview[] }>(`/api/day-reviews?date=${date}`),
    ]).then(([d, rv]) => {
      setTips(d.tips);
      setIdx(0);
      const map: Record<number, "pass" | "fail"> = {};
      rv.reviews.forEach((r) => {
        map[r.push_slot] = r.result as "pass" | "fail";
      });
      setReviews(map);
    });
  }, [date]);

  // 改状态（覆盖之前）
  const review = async (result: "pass" | "fail") => {
    if (!tips) return;
    const tip = tips[idx];
    if (!tip) return;
    setReviews((prev) => ({ ...prev, [idx]: result }));
    await fetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tip_id: tip.id,
        tip_title: tip.title,
        push_date: date,
        push_slot: idx,
        result,
      }),
    });
  };

  if (!tips) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-6 shadow-sm animate-pulse">
          <div className="h-4 w-16 bg-slate-200 rounded mb-3"></div>
          <div className="h-6 w-3/4 bg-slate-200 rounded mb-4"></div>
          <div className="h-3 w-full bg-slate-100 rounded mb-2"></div>
          <div className="h-3 w-5/6 bg-slate-100 rounded"></div>
        </div>
      </div>
    );
  }

  if (tips.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <p className="text-slate-500 text-sm">该日期无学习内容</p>
        </div>
      </div>
    );
  }

  if (idx >= tips.length) {
    const passCount = Object.values(reviews).filter((v) => v === "pass").length;
    const failCount = Object.values(reviews).filter((v) => v === "fail").length;
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">✓</div>
          <p className="text-slate-700 font-bold text-lg">{date} 回顾完毕</p>
          <div className="flex justify-center gap-6 mt-3 text-sm">
            <span className="text-emerald-600">✓ 通过 {passCount}</span>
            <span className="text-amber-600">↻ 复习 {failCount}</span>
          </div>
          <button
            onClick={() => setIdx(0)}
            className="w-full rounded-lg bg-indigo-500 py-3 mt-6 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
          >
            ↻ 重新查看
          </button>
        </div>
      </div>
    );
  }

  const tip = tips[idx];
  const currentReview = reviews[idx];
  // 该日期是否有学习记录：没有 = 纯预览（只读，不显示通过/复习按钮，避免查看产生记录）
  const hasRecords = Object.keys(reviews).length > 0;

  // 触摸手势：左右滑动切换
  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    // 水平滑动距离 > 50 且大于垂直滑动（避免误触发上下滚动）
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) {
        setIdx((i) => Math.max(i - 1, 0)); // 右滑 = 上一个
      } else {
        setIdx((i) => i + 1); // 左滑 = 下一个
      }
    }
    touchStart.current = null;
  };

  return (
    <div className="mx-auto max-w-md px-4 py-5 pb-28">
      {/* 进度指示（置顶 sticky） */}
      <div className="sticky top-0 z-10 bg-slate-50 pt-3 pb-3 mb-4">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
          <span>{date} · 回顾</span>
          <span>{idx + 1} / {tips.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${((idx + 1) / tips.length) * 100}%` }}
          />
        </div>
      </div>

      {/* 语法卡（支持左右滑动切换） */}
      <div
        className="rounded-2xl bg-white shadow-md overflow-hidden"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="px-5 pt-4 flex items-center justify-between">
          <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
            {tip.level} · {LEVEL_CN[tip.level]?.cn ?? tip.level}
          </span>
          <span className="text-xs text-slate-400">第 {idx + 1} 条</span>
        </div>
        <h3 className="px-5 pt-2 text-xl font-bold text-slate-800">{tip.title}</h3>
        <div className="px-5 py-4">
          <Markdown>{tip.content}</Markdown>
        </div>
      </div>

      {/* 底部操作区：上一行导航（桌面+手机都能用），下一行通过/复习（仅已有记录的日期） */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2.5">
        {/* 导航行：上一个 / 下一个（修复桌面无法切换） */}
        <div className="flex gap-8 text-sm font-medium">
          <button
            onClick={() => setIdx((i) => Math.max(i - 1, 0))}
            disabled={idx === 0}
            className="text-slate-500 hover:text-slate-700 disabled:opacity-30"
          >
            ← 上一个
          </button>
          <button
            onClick={() => setIdx((i) => i + 1)}
            className="text-indigo-600 hover:text-indigo-800"
          >
            {idx < tips.length - 1 ? "下一个 →" : "完成 →"}
          </button>
        </div>

        {/* 通过/复习 icon：仅当该日期有学习记录时显示（只读预览不产生记录） */}
        {hasRecords && (
          <div className="flex gap-6">
            <button
              onClick={() => review("fail")}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all active:scale-90 ${
                currentReview === "fail"
                  ? "bg-amber-500 text-white scale-110"
                  : "bg-white text-amber-500 border-2 border-amber-200"
              }`}
            >
              <HiRefresh className="text-2xl" />
            </button>
            <button
              onClick={() => review("pass")}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all active:scale-90 ${
                currentReview === "pass"
                  ? "bg-emerald-500 text-white scale-110"
                  : "bg-white text-emerald-500 border-2 border-emerald-200"
              }`}
            >
              <HiCheck className="text-2xl" />
            </button>
          </div>
        )}

        {/* 只读预览提示 */}
        {!hasRecords && (
          <div className="text-xs text-slate-400 bg-white/80 px-3 py-1 rounded-full">
            该日未学习 · 仅预览
          </div>
        )}
      </div>
    </div>
  );
}
