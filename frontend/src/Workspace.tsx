import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

// 工作台：登录后落地页——两本"书"（语法书 + 日记本）
export default function Workspace() {
  const [learn, setLearn] = useState<{ done: number; total: number; streak: number } | null>(null);
  const [diary, setDiary] = useState<{ writtenToday: boolean; streak: number } | null>(null);

  useEffect(() => {
    // 学习状态：进度 + 连续天数
    Promise.all([
      fetchJSON<{ currentIndex: number }>("/api/progress"),
      fetchJSON<{ date: string; tips: unknown[] }>("/api/daily"),
      fetchJSON<{ streak: number }>("/api/calendar"),
    ])
      .then(([p, d, c]) => {
        setLearn({ done: Math.min(p.currentIndex, d.tips.length), total: d.tips.length, streak: c.streak });
      })
      .catch(() => setLearn({ done: 0, total: 5, streak: 0 }));

    // 日记状态：今天是否写了 + 本月记录数
    const today = new Date().toLocaleDateString("sv-SE");
    fetchJSON<{ diaries: Array<{ date: string }> }>(`/api/diaries?month=${today.slice(0, 7)}`)
      .then((d) => {
        setDiary({
          writtenToday: d.diaries.some((x) => x.date === today),
          streak: d.diaries.length, // 本月记录数（连续天数需另算，先用记录数）
        });
      })
      .catch(() => setDiary({ writtenToday: false, streak: 0 }));
  }, []);

  return (
    <div className="mx-auto max-w-md px-4 py-6">
      <h1 className="text-xl font-bold text-slate-800 mb-5">🏠 我的工作台</h1>

      {/* 语法书 */}
      <a href="/" className="block rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-6 text-white shadow-md mb-4 active:scale-[0.98] transition-transform">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-4xl mb-3">📖</div>
            <h2 className="text-xl font-bold">语法书</h2>
            <p className="text-indigo-100 text-sm mt-1">
              {learn ? (learn.done >= learn.total ? "今日已学完 🎉" : `今日 ${learn.total} 条新语法`) : "加载中…"}
            </p>
          </div>
          <span className="text-indigo-200 text-2xl mt-2">→</span>
        </div>
        {learn && (
          <div className="mt-4">
            <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all"
                style={{ width: `${(learn.done / Math.max(learn.total, 1)) * 100}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-indigo-100 mt-1.5">
              <span>进度 {learn.done}/{learn.total}</span>
              <span>🔥 连续 {learn.streak} 天</span>
            </div>
          </div>
        )}
      </a>

      {/* 日记本 */}
      <a href="/diary" className="block rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-6 text-white shadow-md active:scale-[0.98] transition-transform">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-4xl mb-3">📔</div>
            <h2 className="text-xl font-bold">日记本</h2>
            <p className="text-amber-50 text-sm mt-1">
              {diary ? (diary.writtenToday ? "今天已记录 ✓" : "今天还没写") : "加载中…"}
            </p>
          </div>
          <span className="text-amber-100 text-2xl mt-2">→</span>
        </div>
        {diary && (
          <p className="text-xs text-amber-50 mt-4">
            {diary.streak > 0 ? `本月已记录 ${diary.streak} 篇` : "写下第一篇日记吧"}
            {" · "}AI 评价帮你看见影响
          </p>
        )}
      </a>
    </div>
  );
}
