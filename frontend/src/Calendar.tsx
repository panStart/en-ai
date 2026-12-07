import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type Stat = {
  stat_date: string;
  total_count: number;
  passed_count: number;
  reviewed_count: number;
};

function level(passed: number, reviewed: number, total: number): number {
  const learned = passed + reviewed;
  if (learned === 0) return 0;
  const ratio = learned / total;
  if (ratio >= 1) return 4;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

const COLORS = ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"];

export function CalendarHeatmap() {
  const [stats, setStats] = useState<Stat[] | null>(null);
  const [streak, setStreak] = useState(0);
  const [totalDays, setTotalDays] = useState(0);

  useEffect(() => {
    fetchJSON<{ stats: Stat[]; streak: number; totalDays: number }>("/api/calendar").then((d) => {
      setStats(d.stats);
      setStreak(d.streak);
      setTotalDays(d.totalDays);
    });
  }, []);

  if (!stats) return <div className="text-sm text-slate-400 py-4">加载中…</div>;

  const today = new Date();
  const statMap = new Map(stats.map((s) => [s.stat_date, s]));

  // 从今天往前推，找到最近的上一个周一，作为网格起点
  // JS getDay(): 周日=0, 周一=1...周六=6
  // 我们要周一为一周第一天，所以偏移 = (getDay()+6)%7
  const todayWeekday = (today.getDay() + 6) % 7; // 周一=0, 周日=6
  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - todayWeekday); // 回到本周一

  // 从 startDate 往前推 11 周（共 12 周），生成网格
  const totalWeeks = 12;
  const gridStart = new Date(startDate);
  gridStart.setDate(gridStart.getDate() - (totalWeeks - 1) * 7);

  // 生成 12 周 × 7 天的网格，每列周一到周日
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
        <span className="text-xs text-slate-400">点击日期回顾</span>
      </div>

      {/* 连续学习天数 + 总天数 醒目展示 */}
      <div className="flex items-center gap-4 mb-4 rounded-lg bg-gradient-to-r from-orange-50 to-amber-50 p-3">
        <div className="text-center">
          <div className="text-2xl font-bold text-orange-500">{streak}</div>
          <div className="text-[10px] text-orange-400">连续学习天</div>
        </div>
        <div className="text-center">
          <div className="text-2xl font-bold text-slate-600">{totalDays}</div>
          <div className="text-[10px] text-slate-400">累计学习天</div>
        </div>
        {streak > 0 && (
          <div className="ml-auto text-2xl animate-pulse">🔥</div>
        )}
      </div>

      <div className="flex gap-1">
        <div className="flex flex-col gap-1 mt-[18px] shrink-0" style={{ width: "14px" }}>
          {weekdayLabels.map((wd, i) => (
            <div key={i} className="text-[9px] text-slate-400 leading-[14px] text-right">{wd}</div>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex gap-1 mb-1 h-[14px]">
            {monthLabels.map((m, wi) => (
              <div key={wi} className="flex-1 text-[9px] text-slate-400 leading-[14px] overflow-visible whitespace-nowrap">
                {m.show ? m.label : ""}
              </div>
            ))}
          </div>
          <div className="flex gap-1">
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1 flex-1">
                {week.map((day) => {
                  const lv = day.stat
                    ? level(day.stat.passed_count, day.stat.reviewed_count, day.stat.total_count)
                    : 0;
                  const hasData = !!day.stat;
                  return (
                    <a
                      key={day.date}
                      href={hasData ? `/review?date=${day.date}` : undefined}
                      className="block rounded-[2px] transition-transform hover:scale-110"
                      style={{
                        backgroundColor: COLORS[lv],
                        cursor: hasData ? "pointer" : "default",
                        aspectRatio: "1",
                      }}
                      title={
                        day.stat
                          ? `${day.date}：通过${day.stat.passed_count} 复习${day.stat.reviewed_count}/${day.stat.total_count}（点击回顾）`
                          : `${day.date}：未学习`
                      }
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between mt-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>少</span>
          {COLORS.map((c, i) => (
            <div key={i} className="w-[11px] h-[11px] rounded-[2px]" style={{ backgroundColor: c }} />
          ))}
          <span>多</span>
        </div>
        <div className="text-xs text-slate-400">{totalPassed + totalReviewed} 次反馈</div>
      </div>
    </div>
  );
}
