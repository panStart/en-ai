import { useEffect, useState } from "react";
import { fetchJSON } from "./api";
import type { Schedule } from "./types";

export default function Admin() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetchJSON<Schedule>("/api/schedule").then(setSchedule);
  }, []);

  if (!schedule) return <main className="p-8">加载中…</main>;

  // const save = async () => {
  //   const next = await fetchJSON<Schedule>("/api/schedule", {
  //     method: "PUT",
  //     headers: { "Content-Type": "application/json" },
  //     body: JSON.stringify(schedule),
  //   });
  //   setSchedule(next);
  //   setMsg("已保存，到点自动推送当天 5 条");
  // };

  return (
    <main className="mx-auto max-w-md p-6">
      <a href="/" className="text-sm text-slate-400">← 返回</a>
      <h1 className="mt-2 text-xl font-bold text-slate-800">推送设置</h1>
      <p className="mt-1 text-sm text-slate-500">
        设置每天开始推送的时间，到点自动生成当天 5 条语法。
      </p>

      <label className="mt-6 flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={schedule.enabled}
          onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })}
        />
        启用推送
      </label>

      <div className="mt-4">
        <label className="text-sm text-slate-700">每天推送开始时间</label>
        <div className="mt-2">
          <input
            type="time"
            value={schedule.startTime}
            onChange={(e) => setSchedule({ ...schedule, startTime: e.target.value })}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
          />
        </div>
        <p className="mt-1 text-xs text-slate-400">
          到这个时间，服务器自动把当天 5 条语法写入推送记录
        </p>
      </div>

      <button
        onClick={save}
        className="mt-6 rounded-lg bg-indigo-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
      >
        保存
      </button>
      {msg && <p className="mt-3 text-sm text-emerald-600">{msg}</p>}
    </main>
  );
}
