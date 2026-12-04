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

  const updateTime = (i: number, v: string) => {
    const times = [...schedule.times];
    times[i] = v;
    setSchedule({ ...schedule, times });
  };
  const addTime = () =>
    setSchedule({ ...schedule, times: [...schedule.times, "12:00"] });
  const removeTime = (i: number) =>
    setSchedule({ ...schedule, times: schedule.times.filter((_, j) => j !== i) });

  const save = async () => {
    const next = await fetchJSON<Schedule>("/api/schedule", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(schedule),
    });
    setSchedule(next);
    setMsg("已保存");
  };

  return (
    <main className="mx-auto max-w-xl p-8">
      <a href="/" className="text-sm text-gray-400">← 返回首页</a>
      <h1 className="mt-2 text-2xl font-bold">推送设置</h1>
      <p className="mt-1 text-sm text-gray-500">
        每个时间点 = 一次推送。加一条时间，每日频次 +1。
      </p>

      <label className="mt-6 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={schedule.enabled}
          onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })}
        />
        启用推送
      </label>

      <div className="mt-4 space-y-2">
        {schedule.times.map((t, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="time"
              value={t}
              onChange={(e) => updateTime(i, e.target.value)}
              className="rounded border px-2 py-1"
            />
            <span className="text-xs text-gray-400">第 {i + 1} 条</span>
            <button onClick={() => removeTime(i)} className="text-xs text-red-500">
              删除
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex gap-3">
        <button onClick={addTime} className="rounded border px-3 py-1 text-sm">
          + 加一个时间
        </button>
        <button
          onClick={save}
          className="rounded bg-black px-4 py-1 text-sm text-white"
        >
          保存
        </button>
      </div>
      {msg && <p className="mt-3 text-sm text-green-600">{msg}</p>}
      <p className="mt-6 text-xs text-gray-400">
        当前每日频次：{schedule.times.length} 次
      </p>
    </main>
  );
}
