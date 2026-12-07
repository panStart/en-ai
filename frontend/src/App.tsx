import { useEffect, useState } from "react";
import Admin from "./Admin";
import History from "./History";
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
    // 查今天的推送记录，并每 30 秒轮询（服务端 cron 到点会写入新记录，轮询拿到就更新）
    const load = () => fetchJSON<TodayData>("/api/today").then(setToday);
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  if (!schedule || !today) return <main className="p-8">加载中…</main>;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">每日英语语法 🚀</h1>
      <p className="mt-2 text-gray-500">
        每天 {schedule.times.length} 条 · 推送时间：{schedule.times.join("、")}
      </p>
      <p className="mt-1 text-xs text-green-600">服务端定时推送 · 自动部署已启用</p>

      <div className="mt-6 flex gap-4 text-sm">
        <a className="underline" href="/admin">推送设置</a>
        <a className="underline" href="/history">历史记录</a>
      </div>

      <h2 className="mt-8 text-lg font-bold">今日已推送（{today.date}）</h2>
      {today.records.length === 0 ? (
        <p className="mt-2 text-sm text-gray-400">
          今天还没到推送时间，到点后这里会自动出现。
        </p>
      ) : (
        <div className="mt-3 space-y-4">
          {today.records.map((r) => (
            <TipCard key={r.tip_id} tipId={r.tip_id} slot={r.push_slot} />
          ))}
        </div>
      )}
    </main>
  );
}

// 取一条语法的完整内容展示
function TipCard({ tipId, slot }: { tipId: string; slot: number }) {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    fetchJSON<Tip>(`/api/tip?date=${new Date().toISOString().slice(0, 10)}&slot=${slot}`).then(setTip);
  }, [slot]);
  if (!tip) return <div className="rounded-xl bg-white p-4 shadow">加载中…</div>;
  return (
    <div className="rounded-xl bg-white p-5 shadow ring-1 ring-black/5">
      <div className="flex items-center gap-2 text-xs text-gray-400">
        <span>第 {slot + 1} 条</span>
        <span className="rounded bg-blue-100 px-1.5 py-0.5 font-medium text-blue-700">{tip.level}</span>
      </div>
      <h3 className="mt-1 text-lg font-bold">{tip.title}</h3>
      <div className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{tip.content}</div>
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
