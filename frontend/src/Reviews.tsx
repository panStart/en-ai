import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type Review = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  result: string;
  created_at: string;
};

// 学习反馈独立页：✓通过 / ↻需复习 两个 tab，点记录进入单卡展示
export default function Reviews({ initialTab }: { initialTab: "pass" | "fail" }) {
  const [tab, setTab] = useState<"pass" | "fail">(initialTab);
  const [reviews, setReviews] = useState<Review[] | null>(null);

  useEffect(() => {
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=200").then((d) => setReviews(d.records));
  }, []);

  const passList = reviews?.filter((r) => r.result === "pass") ?? [];
  const failList = reviews?.filter((r) => r.result === "fail") ?? [];
  const list = tab === "pass" ? passList : failList;

  return (
    <main className="mx-auto max-w-md p-6">
      <a href="/profile" className="text-sm text-slate-400">← 返回</a>
      <h1 className="mt-2 text-xl font-bold text-slate-800">学习反馈</h1>
      <p className="mt-1 text-sm text-slate-500">点任意记录查看那张卡片的详情。</p>

      {/* 两个 tab */}
      <div className="mt-4 flex gap-2">
        <button
          onClick={() => setTab("pass")}
          className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
            tab === "pass" ? "bg-emerald-500 text-white" : "bg-white text-slate-500 shadow-sm"
          }`}
        >
          ✓ 通过 ({passList.length})
        </button>
        <button
          onClick={() => setTab("fail")}
          className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
            tab === "fail" ? "bg-amber-500 text-white" : "bg-white text-slate-500 shadow-sm"
          }`}
        >
          ↻ 需要再复习 ({failList.length})
        </button>
      </div>

      {/* 记录列表 */}
      {!reviews ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : list.length === 0 ? (
        <div className="mt-3 rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm">
          暂无{tab === "pass" ? "通过" : "需复习"}记录
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {list.map((r, i) => (
            <a
              key={i}
              href={`/review?date=${r.push_date}&tip=${r.tip_id}`}
              className="w-full rounded-xl bg-white p-3 shadow-sm flex items-center justify-between text-left hover:bg-slate-50 active:bg-slate-100 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-700 truncate">{r.tip_title}</div>
                <div className="text-xs text-slate-400">{new Date(r.created_at).toLocaleString("zh-CN")}</div>
              </div>
              <span className="text-xs text-slate-300 ml-2">查看卡片 →</span>
            </a>
          ))}
        </div>
      )}
    </main>
  );
}
