import { useEffect, useState } from "react";
import { usePushScheduler } from "./usePushScheduler";
import { fetchJSON } from "./api";
import type { Tip } from "./types";

export function PushToast({ times }: { times: string[] }) {
  const { pending, markSeen } = usePushScheduler(times);
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    if (!pending) return;
    setTip(null);
    fetchJSON<Tip>(`/api/tip?date=${pending.date}&slot=${pending.slot}`).then(
      setTip
    );
  }, [pending]);

  if (!pending || !tip) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 w-96 rounded-xl bg-white p-5 shadow-2xl ring-1 ring-black/5">
      <div className="text-xs text-gray-400">
        今日语法 · 第 {pending.slot + 1} 条
      </div>
      <h3 className="mt-1 text-lg font-bold">{tip.title}</h3>
      <div className="mt-2 whitespace-pre-wrap text-sm text-gray-700">
        {tip.content}
      </div>
      <button
        onClick={markSeen}
        className="mt-4 rounded-lg bg-black px-4 py-1.5 text-sm text-white"
      >
        知道了
      </button>
    </div>
  );
}
