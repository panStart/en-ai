import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

// 工作台：登录后落地页——两本"书"（语法书 + 日记本）
export default function Workspace() {
  const [learn, setLearn] = useState<{ done: number; total: number; streak: number } | null>(null);
  const [diary, setDiary] = useState<{ writtenToday: boolean; streak: number } | null>(null);
  const [diaryDates, setDiaryDates] = useState<Set<string>>(new Set()); // 本月写日记的日期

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

    // 日记状态：今天是否写了 + 全部写日记日期（热力图用）
    const today = new Date().toLocaleDateString("sv-SE");
    fetchJSON<{ diaries: Array<{ date: string }> }>(`/api/diaries`)
      .then((d) => {
        setDiaryDates(new Set(d.diaries.map((x) => x.date)));
        setDiary({
          writtenToday: d.diaries.some((x) => x.date === today),
          streak: d.diaries.length,
        });
      })
      .catch(() => setDiary({ writtenToday: false, streak: 0 }));
  }, []);

  return (
    <div className="mx-auto max-w-md px-4 py-6">
      <h1 className="text-xl font-bold text-slate-800 mb-5">🏠 我的工作台</h1>

      {/* 语法书 */}
      <a href="/learn" className="block rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-6 text-white shadow-md mb-4 active:scale-[0.98] transition-transform">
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
        {/* 本月日记热力图 */}
        {diary && (
          <div className="mt-4">
            <div className="grid grid-cols-7 gap-1">
              {(() => {
                const today = new Date().toLocaleDateString("sv-SE");
                const [y, m] = today.split("-").map(Number);
                const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
                const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // 周一=0
                const cells: React.ReactNode[] = [];
                for (let i = 0; i < firstDow; i++) cells.push(<div key={`e${i}`} />);
                for (let day = 1; day <= daysInMonth; day++) {
                  const ds = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const written = diaryDates.has(ds);
                  const isToday = ds === today;
                  cells.push(
                    <div
                      key={ds}
                      title={ds}
                      className={`aspect-square rounded-sm text-[8px] flex items-center justify-center ${
                        written
                          ? "bg-white text-orange-600 font-bold"
                          : isToday
                            ? "bg-white/40 text-white border border-white/70"
                            : "bg-white/20 text-white/60"
                      }`}
                    >
                      {day}
                    </div>
                  );
                }
                return cells;
              })()}
            </div>
            <p className="text-xs text-amber-50 mt-2">亮色 = 写了日记 · {diary.streak} 篇</p>
          </div>
        )}
      </a>
    </div>
  );
}
