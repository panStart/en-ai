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

// 学习反馈独立页：按入口分类只展示对应列表（无切换按钮）
// initialTab: pass=只看通过, fail=只看需复习, 无=全部反馈
export default function Reviews({ initialTab }: { initialTab?: "pass" | "fail" }) {
  const [reviews, setReviews] = useState<Review[] | null>(null);

  useEffect(() => {
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=200").then((d) => setReviews(d.records));
  }, []);

  const all = reviews ?? [];
  const list = initialTab ? all.filter((r) => r.result === initialTab) : all;
  const title = initialTab === "pass" ? "✓ 通过" : initialTab === "fail" ? "↻ 需复习" : "全部反馈";
  const accent = initialTab === "fail" ? "text-amber-600" : "text-emerald-600";

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-xl font-bold text-slate-800">
        <span className={accent}>{title}</span>
        <span className="text-slate-400 font-normal text-base ml-2">{list.length}</span>
      </h1>
      <p className="mt-1 text-sm text-slate-500">点任意记录查看那张卡片的详情。</p>

      {!reviews ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : list.length === 0 ? (
        <div className="mt-4 rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm">
          暂无记录
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {list.map((r, i) => (
            <a
              key={i}
              href={`/review?date=${r.push_date}&tip=${r.tip_id}`}
              className="w-full rounded-xl bg-white p-3 shadow-sm flex items-center justify-between text-left hover:bg-slate-50 active:bg-slate-100 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-700 truncate">
                  <span
                    className={`text-xs mr-1.5 ${r.result === "pass" ? "text-emerald-500" : "text-amber-500"}`}
                  >
                    {r.result === "pass" ? "✓" : "↻"}
                  </span>
                  {r.tip_title}
                </div>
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
