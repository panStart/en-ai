import { useEffect, useState } from "react";
import Admin from "./Admin";
import History from "./History";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";
import type { Schedule, Tip } from "./types";

type TodayData = {
  date: string;
  records: Array<{ tip_id: string; tip_title: string; push_slot: number; push_date: string }>;
};

function Home() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [today, setToday] = useState<TodayData | null>(null);

  useEffect(() => {
    fetchJSON<Schedule>("/api/schedule").then(setSchedule);
    const load = () => fetchJSON<TodayData>("/api/today").then(setToday);
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  if (!schedule || !today) return <div className="p-8 text-center">加载中…</div>;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      {/* 顶部标题栏 */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-md px-4 py-3 flex items-center justify-between">
          <h1 className="text-lg font-bold text-slate-800">📖 每日英语语法</h1>
          <div className="flex gap-3 text-xs">
            <a className="text-slate-500" href="/history">历史</a>
            <a className="text-slate-500" href="/admin">设置</a>
          </div>
        </div>
      </header>

      {/* 内容区（H5 卡片） */}
      <main className="mx-auto max-w-md px-4 py-5">
        <div className="mb-4 text-center">
          <p className="text-sm text-slate-500">
            每天 {schedule.times.length} 条 · {today.date}
          </p>
        </div>

        {today.records.length === 0 ? (
          <EmptyCard />
        ) : (
          <div className="space-y-4">
            {today.records.map((r) => (
              <TipCard key={r.tip_id + r.push_slot} tipId={r.tip_id} slot={r.push_slot} pushDate={r.push_date} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function EmptyCard() {
  return (
    <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
      <div className="text-4xl mb-3">📭</div>
      <p className="text-slate-500 text-sm">今天还没到推送时间</p>
      <p className="text-slate-400 text-xs mt-1">到点后这里会自动出现语法卡</p>
    </div>
  );
}

function TipCard({ tipId, slot, pushDate }: { tipId: string; slot: number; pushDate: string }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const [reviewed, setReviewed] = useState<"pass" | "fail" | null>(null);

  useEffect(() => {
    fetchJSON<Tip>(`/api/tip?date=${pushDate}&slot=${slot}`).then(setTip);
  }, [pushDate, slot]);

  const review = async (result: "pass" | "fail") => {
    if (!tip || reviewed) return;
    setReviewed(result);
    await fetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tip_id: tip.id,
        tip_title: tip.title,
        push_date: pushDate,
        push_slot: slot,
        result,
      }),
    });
  };

  if (!tip) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-sm animate-pulse">
        <div className="h-4 w-16 bg-slate-200 rounded mb-3"></div>
        <div className="h-6 w-3/4 bg-slate-200 rounded mb-4"></div>
        <div className="h-3 w-full bg-slate-100 rounded mb-2"></div>
        <div className="h-3 w-5/6 bg-slate-100 rounded"></div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white shadow-md overflow-hidden">
      {/* 卡片头部：等级标签 */}
      <div className="px-5 pt-4 flex items-center justify-between">
        <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
          {tip.level}
        </span>
        <span className="text-xs text-slate-400">第 {slot + 1} 条</span>
      </div>

      {/* 卡片标题 */}
      <h3 className="px-5 pt-2 text-xl font-bold text-slate-800">{tip.title}</h3>

      {/* 卡片内容（Markdown 渲染） */}
      <div className="px-5 py-4">
        <Markdown>{tip.content}</Markdown>
      </div>

      {/* 底部操作按钮：通过 / 不通过 */}
      {reviewed ? (
        <div className="border-t border-slate-100 px-5 py-3 text-center text-sm">
          {reviewed === "pass" ? (
            <span className="text-emerald-600">✓ 已记录：通过</span>
          ) : (
            <span className="text-amber-600">↻ 已记录：需要再复习</span>
          )}
        </div>
      ) : (
        <div className="border-t border-slate-100 flex">
          <button
            onClick={() => review("fail")}
            className="flex-1 py-3.5 text-sm font-medium text-amber-600 hover:bg-amber-50 transition-colors border-r border-slate-100"
          >
            ↻ 需要再复习
          </button>
          <button
            onClick={() => review("pass")}
            className="flex-1 py-3.5 text-sm font-medium text-emerald-600 hover:bg-emerald-50 transition-colors"
          >
            ✓ 通过
          </button>
        </div>
      )}
    </div>
  );
}

// 极简路由
export default function App() {
  const path = window.location.pathname;
  if (path.startsWith("/admin")) return <Admin />;
  if (path.startsWith("/history")) return <History />;
  return <Home />;
}
