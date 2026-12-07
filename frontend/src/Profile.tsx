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

type PushRecord = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  created_at: string;
};

export default function Profile() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [pushes, setPushes] = useState<PushRecord[] | null>(null);

  useEffect(() => {
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=50").then((d) => setReviews(d.records));
    fetchJSON<{ records: PushRecord[] }>("/api/push-records?limit=30").then((d) => setPushes(d.records));
  }, []);

  const passCount = reviews?.filter((r) => r.result === "pass").length ?? 0;
  const failCount = reviews?.filter((r) => r.result === "fail").length ?? 0;

  return (
    <div className="mx-auto max-w-md px-4 py-5">
      {/* 统计卡片 */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-5 text-white shadow-md mb-5">
        <h2 className="text-lg font-bold">我的学习</h2>
        <div className="mt-3 flex gap-4">
          <div>
            <div className="text-2xl font-bold">{passCount}</div>
            <div className="text-xs text-indigo-100">通过</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{failCount}</div>
            <div className="text-xs text-indigo-100">需复习</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{passCount + failCount}</div>
            <div className="text-xs text-indigo-100">总反馈</div>
          </div>
        </div>
      </div>

      {/* 学习反馈记录 */}
      <h3 className="text-sm font-bold text-slate-700 mb-2">学习反馈</h3>
      {!reviews ? (
        <div className="text-sm text-slate-400 py-4">加载中…</div>
      ) : reviews.length === 0 ? (
        <div className="rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm">
          暂无学习记录，去首页学习吧
        </div>
      ) : (
        <div className="space-y-2 mb-5">
          {reviews.map((r, i) => (
            <div key={i} className="rounded-xl bg-white p-3 shadow-sm flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-700 truncate">{r.tip_title}</div>
                <div className="text-xs text-slate-400">{new Date(r.created_at).toLocaleString("zh-CN")}</div>
              </div>
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${r.result === "pass" ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                {r.result === "pass" ? "✓ 通过" : "↻ 复习"}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 推送记录 */}
      <h3 className="text-sm font-bold text-slate-700 mb-2">推送记录</h3>
      {!pushes ? (
        <div className="text-sm text-slate-400 py-4">加载中…</div>
      ) : pushes.length === 0 ? (
        <div className="rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm">
          暂无推送记录
        </div>
      ) : (
        <div className="space-y-2 mb-5">
          {pushes.map((r, i) => (
            <div key={i} className="rounded-xl bg-white p-3 shadow-sm flex items-center justify-between">
              <div className="text-sm font-medium text-slate-700 truncate">{r.tip_title}</div>
              <div className="text-xs text-slate-400 ml-2">{r.push_date}</div>
            </div>
          ))}
        </div>
      )}

      {/* 设置入口 */}
      <a href="/admin" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
        ⚙ 推送设置
      </a>
    </div>
  );
}
