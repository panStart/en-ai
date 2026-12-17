import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

// 工作台：登录后落地页——问候语 + 渐变背景 + 玻璃拟态卡片
export default function Workspace() {
  const [username, setUsername] = useState("");
  const [learn, setLearn] = useState<{
    done: number; total: number; streak: number;
    passed: number; reviewed: number; learnedDates: Set<string>;
  } | null>(null);
  const [diary, setDiary] = useState<{ writtenToday: boolean; streak: number } | null>(null);
  const [diaryDates, setDiaryDates] = useState<Set<string>>(new Set());
  const [quote, setQuote] = useState<string>(""); // 每日 AI 鼓励语

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me")
      .then((d) => setUsername(d.username))
      .catch(() => {});

    // 每日 AI 鼓励语（后端按天缓存）
    fetchJSON<{ quote: string }>("/api/daily-quote")
      .then((d) => setQuote(d.quote))
      .catch(() => {});

    Promise.all([
      fetchJSON<{ currentIndex: number }>("/api/progress"),
      fetchJSON<{ date: string; tips: unknown[] }>("/api/daily"),
      fetchJSON<{ stats: Array<{ stat_date: string; passed_count: number; reviewed_count: number }>; streak: number }>("/api/calendar"),
    ])
      .then(([p, d, c]) => {
        const passed = c.stats.reduce((sum, x) => sum + x.passed_count, 0);
        const reviewed = c.stats.reduce((sum, x) => sum + x.reviewed_count, 0);
        setLearn({
          done: Math.min(p.currentIndex, d.tips.length),
          total: d.tips.length,
          streak: c.streak,
          passed,
          reviewed,
          learnedDates: new Set(c.stats.map((x) => x.stat_date)),
        });
      })
      .catch(() => setLearn({ done: 0, total: 5, streak: 0, passed: 0, reviewed: 0, learnedDates: new Set() }));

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

  // 问候语（按时间）
  const hour = new Date().getHours();
  const greeting =
    hour < 6 ? "夜深了" : hour < 9 ? "早上好" : hour < 12 ? "上午好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  const todayLabel = new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" });

  return (
    <div className="min-h-full bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50">
      <div className="mx-auto max-w-md px-5 pt-8 pb-8">
        {/* 问候区 */}
        <div className="ws-fade mb-6" style={{ animationDelay: "0ms" }}>
          <p className="text-slate-500 text-sm">{todayLabel}</p>
          <h1 className="text-2xl font-bold text-slate-800 mt-1">
            {greeting}{username ? `，${username}` : ""} <span className="inline-block ws-wave">👋</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1 min-h-[20px]">
            {quote || "加载中…"}
          </p>
        </div>

        {/* 日记本卡 */}
        <a
          href="/diary"
          className="ws-fade block rounded-3xl bg-white/70 backdrop-blur-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-white active:scale-[0.98] transition-transform"
          style={{ animationDelay: "160ms" }}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-3xl shadow-lg shadow-orange-200">
              📔
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-slate-800">日记本</h2>
              <p className="text-slate-400 text-sm">
                {diary ? (diary.writtenToday ? "今天已记录 ✓" : "今天还没写") : "加载中…"}
              </p>
            </div>
            <span className="text-slate-300 text-xl">›</span>
          </div>
          {/* 本月日记热力图 */}
          {diary && (
            <div className="mt-5">
              <div className="grid grid-cols-7 gap-1">
                {(() => {
                  const today = new Date().toLocaleDateString("sv-SE");
                  const [y, m] = today.split("-").map(Number);
                  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
                  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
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
                        className={`aspect-square rounded-md text-[9px] flex items-center justify-center font-medium ${
                          written
                            ? "bg-gradient-to-br from-amber-400 to-orange-400 text-white"
                            : isToday
                              ? "bg-white text-orange-500 ring-2 ring-orange-300"
                              : "bg-slate-100 text-slate-300"
                        }`}
                      >
                        {day}
                      </div>
                    );
                  }
                  return cells;
                })()}
              </div>
              <p className="text-xs text-slate-400 mt-2">本月已记录 {diary.streak} 天</p>
            </div>
          )}
        </a>

        {/* 语法书卡 */}
        <a
          href="/learn"
          className="ws-fade block rounded-3xl bg-white/70 backdrop-blur-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-white mb-5 active:scale-[0.98] transition-transform"
          style={{ animationDelay: "80ms" }}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-3xl shadow-lg shadow-indigo-200">
              📖
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-slate-800">语法书</h2>
              <p className="text-slate-400 text-sm">
                {learn ? (learn.done >= learn.total ? "今日已学完 🎉" : `今日 ${learn.total} 条新语法`) : "加载中…"}
              </p>
            </div>
            <span className="text-slate-300 text-xl">›</span>
          </div>
          {learn && (
            <>
              {/* 统计行（嵌入卡内） */}
              <div className="mt-5 flex items-center gap-3">
                <span className="text-xs text-slate-500"><b className="text-emerald-500 text-sm">{learn.passed}</b> 通过</span>
                <span className="text-xs text-slate-500"><b className="text-amber-500 text-sm">{learn.reviewed}</b> 需复习</span>
                <span className="text-xs text-orange-400 font-medium">🔥 {learn.streak} 天</span>
                <span className="text-xs text-slate-400 ml-auto">{learn.done}/{learn.total}</span>
              </div>
              {/* 进度条（嵌入卡内） */}
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500"
                  style={{ width: `${(learn.done / Math.max(learn.total, 1)) * 100}%` }}
                />
              </div>
              {/* 学习热力图（本月，嵌入卡内） */}
              <div className="mt-4 grid grid-cols-7 gap-1">
                {(() => {
                  const today = new Date().toLocaleDateString("sv-SE");
                  const [y, m] = today.split("-").map(Number);
                  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
                  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
                  const cells: React.ReactNode[] = [];
                  for (let i = 0; i < firstDow; i++) cells.push(<div key={`e${i}`} />);
                  for (let day = 1; day <= daysInMonth; day++) {
                    const ds = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                    const learned = learn.learnedDates.has(ds);
                    const isToday = ds === today;
                    cells.push(
                      <div
                        key={ds}
                        title={ds}
                        className={`aspect-square rounded-md text-[9px] flex items-center justify-center font-medium ${
                          learned
                            ? "bg-gradient-to-br from-indigo-400 to-purple-400 text-white"
                            : isToday
                              ? "bg-white text-indigo-500 ring-2 ring-indigo-200"
                              : "bg-slate-100 text-slate-300"
                        }`}
                      >
                        {day}
                      </div>
                    );
                  }
                  return cells;
                })()}
              </div>
            </>
          )}
        </a>

        {/* 底部设置入口 */}
        <a
          href="/profile"
          className="ws-fade flex items-center justify-center gap-2 mt-6 py-3 rounded-2xl bg-white/60 backdrop-blur-xl text-sm text-slate-500 active:scale-[0.98] transition-transform"
          style={{ animationDelay: "240ms" }}
        >
          ⚙ 设置
        </a>
      </div>

      {/* 入场动画 + 挥手动画 */}
      <style>{`
        @keyframes wsFadeUp {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .ws-fade { opacity: 0; animation: wsFadeUp 0.5s ease-out forwards; }
        @keyframes wsWave {
          0%, 60%, 100% { transform: rotate(0); }
          10%, 30% { transform: rotate(14deg); }
          20%, 40% { transform: rotate(-8deg); }
        }
        .ws-wave { animation: wsWave 2s ease-in-out 0.5s; transform-origin: 70% 70%; }
      `}</style>
    </div>
  );
}
