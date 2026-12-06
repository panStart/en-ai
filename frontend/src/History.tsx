import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type Record = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  created_at: string;
};

type HistoryData = { records: Record[] };

export default function History() {
  const [data, setData] = useState<HistoryData | null>(null);

  useEffect(() => {
    fetchJSON<HistoryData>("/api/push-records?limit=50").then(setData);
  }, []);

  if (!data) return <main className="p-8">加载中…</main>;

  return (
    <main className="mx-auto max-w-2xl p-8">
      <a href="/" className="text-sm text-gray-400">← 返回首页</a>
      <h1 className="mt-2 text-2xl font-bold">推送历史记录</h1>
      <p className="mt-1 text-sm text-gray-500">
        回溯每次推送的语法（最近 50 条）
      </p>

      {data.records.length === 0 ? (
        <p className="mt-6 text-sm text-gray-400">暂无推送记录。</p>
      ) : (
        <div className="mt-6 space-y-2">
          {data.records.map((r, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-lg bg-white p-3 shadow-sm"
            >
              <div>
                <div className="font-medium">{r.tip_title}</div>
                <div className="text-xs text-gray-400">
                  {r.push_date} · 第 {r.push_slot + 1} 条
                </div>
              </div>
              <div className="text-xs text-gray-400">
                {new Date(r.created_at).toLocaleString("zh-CN")}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
