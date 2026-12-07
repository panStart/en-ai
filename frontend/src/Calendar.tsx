import { useEffect, useState } from "react";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";
import type { Tip } from "./types";

type Stat = {
  stat_date: string;
  total_count: number;
  passed_count: number;
  reviewed_count: number;
};

type DayReview = {
  tip_id: string;
  tip_title: string;
  push_slot: number;
  result: string;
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
  // 点击某天回溯：date 选中，data 是那天的详情
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayReviews, setDayReviews] = useState<DayReview[] | null>(null);
  const [dayTips, setDayTips] = useState<Tip[] | null>(null);

  useEffect(() => {
    fetchJSON<{ stats: Stat[] }>("/api/calendar").then((d) => setStats(d.stats));
  }, []);

  // 点击某天：加载那天的语法 + 反馈
  const openDay = async (date: string) => {
    setSelectedDate(date);
    setDayReviews(null);
    setDayTips(null);
    const [rv, dl] = await Promise.all([
      fetchJSON<{ date: string; reviews: DayReview[] }>(`/api/day-reviews?date=${date}`),
      fetchJSON<{ date: string; tips: Tip[] }>(`/api/daily?date=${date}`),
    ]);
    setDayReviews(rv.reviews);
    setDayTips(dl.tips);
  };

  if (!stats) return <div className="text-sm text-slate-400 py-4">加载中…</div>;

  const today = new Date();
  const days: Array<{ date: string; stat?: Stat }> = [];
  const statMap = new Map(stats.map((s) => [s.stat_date, s]));

  for (let i = 83; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.push({ date: dateStr, stat: statMap.get(dateStr) });
  }

  const weeks: Array<typeof days> = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const totalPassed = stats.reduce((sum, s) => sum + s.passed_count, 0);
  const totalReviewed = stats.reduce((sum, s) => sum + s.reviewed_count, 0);

  // 月份标签：每列（周）判断是否是某月第一天，显示月份缩写
  const monthLabels: Array<{ label: string; show: boolean }> = weeks.map((week, wi) => {
    const firstDay = week[0];
    if (!firstDay) return { label: "", show: false };
    const d = new Date(firstDay.date);
    // 第一列或这个周的第一天是这个月的第一天所在周，显示月份
    const prevWeek = wi > 0 ? weeks[wi - 1][0] : null;
    const isFirstWeekOfMonth =
      wi === 0 ||
      (prevWeek !== null && new Date(prevWeek.date).getMonth() !== d.getMonth());
    return {
      label: `${d.getMonth() + 1}月`,
      show: isFirstWeekOfMonth,
    };
  });

  // 星期标签（周一/周三/周五，GitHub 风格隔行显示）
  const weekdayLabels = ["一", "", "三", "", "五", "", "日"];

  // 选中天的反馈 map: slot → result
  const reviewMap = new Map(dayReviews?.map((r) => [r.push_slot, r.result]) ?? []);

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-slate-700">学习日历</span>
        <span className="text-xs text-slate-400">点击日期回溯</span>
      </div>

      {/* 热力图（带月份和星期标签，严格对齐） */}
      <div className="flex gap-[3px] overflow-x-auto pb-2">
        {/* 星期标签列（固定宽，和方块行对齐） */}
        <div className="flex flex-col gap-[3px] mt-[17px] shrink-0 w-3">
          {weekdayLabels.map((wd, i) => (
            <div key={i} className="h-[11px] text-[9px] text-slate-400 leading-[11px] text-right">{wd}</div>
          ))}
        </div>
        <div className="shrink-0">
          {/* 月份标签行（每列固定11px，文字溢出可见，不撑开列） */}
          <div className="flex gap-[3px] mb-[3px] h-[14px]">
            {monthLabels.map((m, wi) => (
              <div
                key={wi}
                className="text-[9px] text-slate-400 leading-[14px] overflow-visible whitespace-nowrap"
                style={{ width: "11px" }}
              >
                {m.show ? m.label : ""}
              </div>
            ))}
          </div>
          {/* 方块网格 */}
          <div className="flex gap-[3px]">
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-[3px]">
                {week.map((day) => {
                  const lv = day.stat
                    ? level(day.stat.passed_count, day.stat.reviewed_count, day.stat.total_count)
                    : 0;
                  const hasData = !!day.stat;
                  return (
                    <button
                      key={day.date}
                      onClick={() => hasData && openDay(day.date)}
                      className="w-[11px] h-[11px] rounded-[2px] transition-transform hover:scale-125"
                      style={{
                        backgroundColor: COLORS[lv],
                        cursor: hasData ? "pointer" : "default",
                      }}
                      title={
                        day.stat
                          ? `${day.date}：通过${day.stat.passed_count} 复习${day.stat.reviewed_count}/${day.stat.total_count}（点击回溯）`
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

      {/* 图例 */}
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

      {/* 回溯弹窗：显示某天的 5 条语法 + 反馈状态 */}
      {selectedDate && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40"
          onClick={() => setSelectedDate(null)}
        >
          <div
            className="w-full max-w-md max-h-[80vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-3 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800">{selectedDate} 回溯</span>
              <button onClick={() => setSelectedDate(null)} className="text-slate-400 text-lg leading-none">×</button>
            </div>

            {!dayTips || !dayReviews ? (
              <div className="p-8 text-center text-sm text-slate-400">加载中…</div>
            ) : dayTips.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">该日无学习内容</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {dayTips.map((tip, i) => {
                  const result = reviewMap.get(i);
                  return (
                    <div key={i} className="px-5 py-4">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-600">{tip.level}</span>
                          <span className="text-xs text-slate-400">第 {i + 1} 条</span>
                        </div>
                        {result && (
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${result === "pass" ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                            {result === "pass" ? "✓ 通过" : "↻ 复习"}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-800 mb-1">{tip.title}</h4>
                      <div className="text-xs">
                        <Markdown>{tip.content}</Markdown>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
