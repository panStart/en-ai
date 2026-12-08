import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type Stat = {
  stat_date: string;
  total_count: number;
  passed_count: number;
  reviewed_count: number;
};

// 颜色评判（用户指定逻辑）：
// 灰色 = 没有推送
// 蓝色 = 有推送但没学习
// 浅绿 = 存在复习的语法（reviewed > 0）
// 深绿 = 全部通过（reviewed === 0 且有学习记录）
function level(passed: number, reviewed: number, total: number): number {
  const learned = passed + reviewed;
  if (learned === 0) return -1; // 有推送但没学 → 蓝色（调用方用 isPending 判断）
  if (reviewed > 0) return 1;   // 有复习 → 浅绿
  return 4;                      // 全部通过 → 深绿
}

// 颜色：绿色系（复习越多越深绿）
const COLORS = ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"];

export function CalendarHeatmap() {
  const [stats, setStats] = useState<Stat[] | null>(null);
  const [streak, setStreak] = useState(0);
  const [totalDays, setTotalDays] = useState(0);
  const [pendingDates, setPendingDates] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchJSON<{ stats: Stat[]; streak: number; totalDays: number; pendingDates: string[] }>("/api/calendar").then((d) => {
      setStats(d.stats);
      setStreak(d.streak);
      setTotalDays(d.totalDays);
      setPendingDates(new Set(d.pendingDates));
    });
  }, []);

  if (!stats) return <div className="text-sm text-slate-400 py-4">加载中…</div>;

  const today = new Date();
  const statMap = new Map(stats.map((s) => [s.stat_date, s]));

  const todayWeekday = (today.getDay() + 6) % 7;
  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - todayWeekday);

  const totalWeeks = 12;
  const gridStart = new Date(startDate);
  gridStart.setDate(gridStart.getDate() - (totalWeeks - 1) * 7);

  // 生成网格：weeks[w][d] = 第 w 周的第 d 天（d=0 周一, d=6 周日）
  const weeks: Array<Array<{ date: string; stat?: Stat }>> = [];
  for (let w = 0; w < totalWeeks; w++) {
    const week: Array<{ date: string; stat?: Stat }> = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(gridStart);
      date.setDate(date.getDate() + w * 7 + d);
      const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      week.push({ date: dateStr, stat: statMap.get(dateStr) });
    }
    weeks.push(week);
  }

  const totalPassed = stats.reduce((sum, s) => sum + s.passed_count, 0);
  const totalReviewed = stats.reduce((sum, s) => sum + s.reviewed_count, 0);

  const monthLabels: Array<{ label: string; show: boolean }> = weeks.map((week, wi) => {
    const firstDay = week[0];
    if (!firstDay) return { label: "", show: false };
    const d = new Date(firstDay.date);
    const prevWeek = wi > 0 ? weeks[wi - 1][0] : null;
    const isFirstWeekOfMonth =
      wi === 0 ||
      (prevWeek !== null && new Date(prevWeek.date).getMonth() !== d.getMonth());
    return { label: `${d.getMonth() + 1}月`, show: isFirstWeekOfMonth };
  });

  const weekdayLabels = ["一", "", "三", "", "五", "", "日"];

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-slate-700">学习日历</span>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-emerald-600 font-medium">🔥 连续 {streak} 天</span>
          <span className="text-slate-400">累计 {totalDays} 天</span>
        </div>
      </div>

      {/* 月份标签行（和下方方块列对齐） */}
      <div className="flex gap-1 mb-1">
        <div className="w-3 shrink-0"></div>
        {monthLabels.map((m, wi) => (
          <div key={wi} className="flex-1 text-[9px] text-slate-400 overflow-visible whitespace-nowrap">
            {m.show ? m.label : ""}
          </div>
        ))}
      </div>

      {/* 7 行：每行 = 星期标签 + 12 个方块（行高由方块 aspectRatio 驱动，标签自动居中） */}
      {[0, 1, 2, 3, 4, 5, 6].map((rowIdx) => (
        <div key={rowIdx} className="flex gap-1 items-center mb-1 last:mb-0">
          <div className="w-3 shrink-0 text-[9px] text-slate-400 text-right">{weekdayLabels[rowIdx]}</div>
          {weeks.map((week, wi) => {
            const day = week[rowIdx];
            if (!day) return <div key={wi} className="flex-1" />;
            const isPending = pendingDates.has(day.date);
            const hasData = !!day.stat;
            const clickable = hasData || isPending;

            // 颜色：有推送未学=蓝色，有复习=浅绿，全部通过=深绿，无推送=灰色
            let color = COLORS[0]; // 默认灰色（无推送）
            if (isPending && !hasData) {
              color = "#3b82f6"; // 蓝色：有推送没学习
            } else if (hasData) {
              const lv = level(day.stat!.passed_count, day.stat!.reviewed_count, day.stat!.total_count);
              if (lv >= 0) color = COLORS[lv];
            }
            return (
              <a
                key={wi}
                href={clickable ? `/review?date=${day.date}` : undefined}
                className="flex-1 block rounded-[2px] transition-transform hover:scale-110"
                style={{
                  backgroundColor: color,
                  cursor: clickable ? "pointer" : "default",
                  aspectRatio: "1",
                }}
                title={
                  isPending && !hasData
                    ? `${day.date}：有推送待学习（点击开始）`
                    : hasData
                    ? `${day.date}：通过${day.stat!.passed_count} 复习${day.stat!.reviewed_count}/${day.stat!.total_count}（点击回顾）`
                    : `${day.date}：无推送`
                }
              />
            );
          })}
        </div>
      ))}

      <div className="flex items-center justify-between mt-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>少</span>
          {COLORS.map((c, i) => (
            <div key={i} className="w-3 h-3 rounded-[2px]" style={{ backgroundColor: c }} />
          ))}
          <span>多</span>
        </div>
        <div className="text-xs text-slate-400">{totalPassed + totalReviewed} 次反馈</div>
      </div>
    </div>
  );
}
