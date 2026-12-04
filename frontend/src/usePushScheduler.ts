import { useEffect, useState } from "react";
import type { PushEvent } from "./types";

const todayStr = () => new Date().toISOString().slice(0, 10);
const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
const SEEN = "grammar:lastSeen";

/**
 * 站内推送调度核心：
 *  ① 补漏：离开期间错过的今日时间点，打开时补显最后一条
 *  ② 到点弹：设下一个时间点的定时器
 */
export function usePushScheduler(times: string[]) {
  const [pending, setPending] = useState<PushEvent | null>(null);

  useEffect(() => {
    if (!times.length) return;
    const lastSeen = Number(localStorage.getItem(SEEN) ?? Date.now());
    const today = todayStr();
    const nm = nowMin();

    // ① 补漏
    const missed = times
      .map((t, slot) => ({ t, slot, fire: new Date(`${today}T${t}:00`).getTime() }))
      .filter((x) => toMin(x.t) <= nm && x.fire > lastSeen);
    if (missed.length) {
      const last = missed[missed.length - 1];
      setPending({ date: today, slot: last.slot, key: `${today}:${last.slot}` });
    }

    // ② 到点定时器
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const nm2 = nowMin();
      const next = times
        .map((t, slot) => ({ slot, m: toMin(t) }))
        .filter((x) => x.m > nm2)
        .sort((a, b) => a.m - b.m)[0];
      if (!next) return; // 今天排满，跨天由次日打开处理
      const ms = (next.m - nm2) * 60000 - new Date().getSeconds() * 1000;
      timer = setTimeout(() => {
        const d = todayStr();
        setPending({ date: d, slot: next.slot, key: `${d}:${next.slot}` });
        arm();
      }, ms);
    };
    arm();
    return () => clearTimeout(timer);
  }, [times]);

  const markSeen = () => {
    localStorage.setItem(SEEN, String(Date.now()));
    setPending(null);
  };

  return { pending, markSeen };
}
