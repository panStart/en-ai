import { useEffect, useState } from "react";
import { PushToast } from "./PushToast";
import Admin from "./Admin";
import { fetchJSON } from "./api";
import type { Schedule } from "./types";

function Home() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);

  useEffect(() => {
    fetchJSON<Schedule>("/api/schedule").then(setSchedule);
  }, []);

  if (!schedule) return <main className="p-8">加载中…</main>;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">淡庆每日英语语法 🚀</h1>
      <p className="mt-2 text-gray-500">
        每天 {schedule.times.length} 条 · 推送时间：
        {schedule.times.join("、")}
      </p>
      <p className="mt-1 text-xs text-green-600">自动部署已启用</p>
      <p className="mt-6 text-sm text-gray-400">
        请保持页面打开，到点会自动弹出当日语法。设置时间见{" "}
        <a className="underline" href="/admin">/admin</a>。
      </p>
      {schedule.enabled && <PushToast times={schedule.times} />}
    </main>
  );
}

// 极简路由：按 pathname 切换页面（不引入 react-router，保持轻量）
export default function App() {
  const path = window.location.pathname;
  if (path.startsWith("/admin")) return <Admin />;
  return <Home />;
}
