import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type Stat = {
  stat_date: string;
  total_count: number;
  passed_count: number;
  reviewed_count: number;
};

// 完成度 → 颜色深度（GitHub 风格）
function level(passed: number, reviewed: number, total: number): number {
  const learned = passed + reviewed;
  if (learned === 0) return 0;
  const ratio = learned / total;
  if (ratio >= 1) return 4; // 全部学完，最深绿
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.5) return 2;
  if (ratio >= 0.25) return 1;
  return 1;
}

const COLORS = ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"];

export function CalendarHeatmap() {
  const [stats, setStats] = useState<Stat[] | null>(null);

  useEffect(() => {
    fetchJSON<{ stats: Stat[] }>("/api/calendar").then((d) => setStats(d.stats));
  }, []);

  if (!stats) return <div className="text-sm text-slate-400 py-4">加载中…</div>;

  // 建最近 12 周（84 天）的日期网格，按周排列（7 行 × 12 列）
  const today = new Date();
  const days: Array<{ date: string; stat?: Stat }> = [];
  const statMap = new Map(stats.map((s) => [s.stat_date, s]));

  for (let i = 83; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.push({ date: dateStr, stat: statMap.get(dateStr) });
  }

  // 按周分组（每 7 天一列）
  const weeks: Array<typeof days> = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const totalPassed = stats.reduce((sum, s) => sum + s.passed_count, 0);
  const totalReviewed = stats.reduce((sum, s) => sum + s.reviewed_count, 0);

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-slate-700">学习日历</span>
        <span className="text-xs text-slate-400">近 12 周</span>
      </div>

      {/* 热力图 */}
      <div className="flex gap-[3px] overflow-x-auto pb-2">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {week.map((day) => {
              const lv = day.stat
                ? level(day.stat.passed_count, day.stat.reviewed_count, day.stat.total_count)
                : 0;
              return (
                <div
                  key={day.date}
                  className="w-[11px] h-[11px] rounded-[2px] transition-colors"
                  style={{ backgroundColor: COLORS[lv] }}
                  title={
                    day.stat
                      ? `${day.date}：通过${day.stat.passed_count} 复习${day.stat.reviewed_count}/${day.stat.total_count}`
                      : `${day.date}：未学习`
                  }
                />
              );
            })}
          </div>
        ))}
      </div>

      {/* 图例 */}
      <div className="flex items-center justify-between mt-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>少</span>
          {COLORS.map((c, i) => (
            <div key={i} className="w-[11px] h-[11px] rounded-[2px]" style={{ backgroundColor: c }} />
          ))}
          <span>多</span>
        </div>
        <div className="text-xs text-slate-400">
          共 {totalPassed + totalReviewed} 次反馈
        </div>
      </div>
    </div>
  );
}
