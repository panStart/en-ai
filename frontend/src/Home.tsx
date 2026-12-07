import { useEffect, useState } from "react";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";
import type { Tip } from "./types";

type DailyData = { date: string; tips: Tip[] };
type ReviewRecord = { tip_id: string; push_date: string; push_slot: number; result: string };

export default function Home() {
  const [data, setData] = useState<DailyData | null>(null);
  const [idx, setIdx] = useState(0);
  // 每条卡片的反馈状态：{ slotIndex: "pass" | "fail" }
  const [reviews, setReviews] = useState<Record<number, "pass" | "fail">>({});

  useEffect(() => {
    // 取当天 5 条 + 当前进度 + 今天的反馈记录（恢复每条的状态）
    Promise.all([
      fetchJSON<DailyData>("/api/daily"),
      fetchJSON<{ date: string; currentIndex: number }>("/api/progress"),
      fetchJSON<{ records: ReviewRecord[] }>("/api/reviews?limit=200"),
    ]).then(([d, p, rv]) => {
      setData(d);
      setIdx(Math.min(p.currentIndex, d.tips.length));
      // 筛今天的反馈，按 slot 建状态 map
      const map: Record<number, "pass" | "fail"> = {};
      rv.records
        .filter((r) => r.push_date === d.date)
        .forEach((r) => {
          map[r.push_slot] = r.result as "pass" | "fail";
        });
      setReviews(map);
    });
  }, []);

  // 点通过/复习：记录反馈（覆盖之前） → 延迟切下一条
  const review = async (result: "pass" | "fail") => {
    if (!data) return;
    const tip = data.tips[idx];
    if (!tip) return;
    setReviews((prev) => ({ ...prev, [idx]: result }));
    await fetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tip_id: tip.id,
        tip_title: tip.title,
        push_date: data.date,
        push_slot: idx,
        result,
      }),
    });
    setTimeout(() => {
      setIdx((i) => i + 1);
    }, 500);
  };

  if (!data) {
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

  // 全部学完
  if (idx >= data.tips.length) {
    const passCount = Object.values(reviews).filter((v) => v === "pass").length;
    const failCount = Object.values(reviews).filter((v) => v === "fail").length;
    return (
      <div className="mx-auto max-w-md px-4 py-10 pb-24">
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
          <div className="text-5xl mb-4">🎉</div>
          <p className="text-slate-700 font-bold text-lg">今日已学习完毕</p>
          <p className="text-slate-400 text-sm mt-2">
            完成 {data.tips.length} 条语法 · {data.date}
          </p>
          <div className="flex justify-center gap-6 mt-3 text-sm">
            <span className="text-emerald-600">✓ 通过 {passCount}</span>
            <span className="text-amber-600">↻ 复习 {failCount}</span>
          </div>
          <p className="text-slate-400 text-xs mt-4 mb-6">明天继续，由简到难递进</p>
          <button
            onClick={() => { setIdx(0); }}
            className="w-full rounded-lg bg-indigo-500 py-3 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
          >
            ↻ 重新查看
          </button>
        </div>
      </div>
    );
  }

  const tip = data.tips[idx];
  const currentReview = reviews[idx]; // 之前的状态（通过/复习），无则 null

  return (
    <div className="mx-auto max-w-md px-4 py-5 pb-24">
      {/* 进度指示 */}
      <div className="mb-4">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
          <span>{data.date}</span>
          <span>{idx + 1} / {data.tips.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${((idx + 1) / data.tips.length) * 100}%` }}
          />
        </div>
      </div>

      {/* 语法卡 */}
      <div className="rounded-2xl bg-white shadow-md overflow-hidden">
        <div className="px-5 pt-4 flex items-center justify-between">
          <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
            {tip.level}
          </span>
          <span className="text-xs text-slate-400">第 {idx + 1} 条</span>
        </div>
        <h3 className="px-5 pt-2 text-xl font-bold text-slate-800">{tip.title}</h3>
        <div className="px-5 py-4">
          <Markdown>{tip.content}</Markdown>
        </div>

        {/* 底部按钮：已选的高亮，可重新点切换 */}
        <div className="border-t border-slate-100 flex">
          <button
            onClick={() => review("fail")}
            className={`flex-1 py-4 text-sm font-medium transition-colors border-r border-slate-100 ${
              currentReview === "fail"
                ? "bg-amber-100 text-amber-700 font-bold"
                : "text-amber-600 hover:bg-amber-50 active:bg-amber-100"
            }`}
          >
            ↻ 需要再复习
          </button>
          <button
            onClick={() => review("pass")}
            className={`flex-1 py-4 text-sm font-medium transition-colors ${
              currentReview === "pass"
                ? "bg-emerald-100 text-emerald-700 font-bold"
                : "text-emerald-600 hover:bg-emerald-50 active:bg-emerald-100"
            }`}
          >
            ✓ 通过
          </button>
        </div>
      </div>
    </div>
  );
}
