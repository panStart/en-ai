// 紧凑热力图（GitHub 风格）：7 行（周一~周日）× N 列（周），颜色按 level 分级
// 宽度自适应占满容器，列上方标月份

export type HeatmapCell = {
  date: string;
  level: number; // 0=无 1-4=强度
  today?: boolean;
};

export function buildHeatmapData(
  levelOf: (dateStr: string) => number,
  weeks = 16
): HeatmapCell[] {
  const today = new Date().toLocaleDateString("sv-SE");
  const todayDate = new Date(today + "T00:00:00Z");
  const dow = (todayDate.getUTCDay() + 6) % 7; // 周一=0
  const weekStart = new Date(todayDate.getTime() - dow * 24 * 3600 * 1000);
  const startDate = new Date(weekStart.getTime() - (weeks - 1) * 7 * 24 * 3600 * 1000);

  const cells: HeatmapCell[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(startDate.getTime() + i * 24 * 3600 * 1000);
    const ds = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    cells.push({ date: ds, level: levelOf(ds), today: ds === today });
  }
  return cells;
}

const SCHEMES = {
  green: ["bg-slate-100", "bg-emerald-200", "bg-emerald-400", "bg-emerald-600", "bg-emerald-700"],
  orange: ["bg-slate-100", "bg-amber-200", "bg-orange-400", "bg-orange-500", "bg-orange-600"],
  indigo: ["bg-slate-100", "bg-indigo-200", "bg-indigo-400", "bg-indigo-600", "bg-indigo-700"],
} as const;
const TODAY_RING = {
  green: "ring-emerald-400",
  orange: "ring-orange-500",
  indigo: "ring-indigo-400",
} as const;

export default function MiniHeatmap({
  cells,
  scheme = "green",
  onCellClick,
}: {
  cells: HeatmapCell[];
  scheme?: keyof typeof SCHEMES;
  onCellClick?: (date: string) => void;
}) {
  const colors = SCHEMES[scheme];
  const weeks = Math.ceil(cells.length / 7);
  const cols: HeatmapCell[][] = Array.from({ length: weeks }, (_, w) =>
    cells.slice(w * 7, w * 7 + 7)
  );

  // 月份标签：每列（周）取其首日的月份，与前列不同则显示
  const monthLabels: (string | null)[] = cols.map((week, wi) => {
    const m = new Date(week[0].date + "T00:00:00Z").getUTCMonth() + 1;
    if (wi === 0) return `${m}月`;
    const prevM = new Date(cols[wi - 1][0].date + "T00:00:00Z").getUTCMonth() + 1;
    return m !== prevM ? `${m}月` : null;
  });

  return (
    <div className="w-full">
      {/* 月份标签行 */}
      <div className="flex gap-[3px] mb-1">
        <div className="w-4 shrink-0" />
        {monthLabels.map((l, i) => (
          <div key={i} className="flex-1 text-[8px] text-slate-400 leading-none">
            {l}
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {/* 星期标签（行高与格子同步） */}
        <div className="flex flex-col gap-[3px] text-[8px] text-slate-300 w-4 shrink-0">
          {["一", "", "", "", "", "", "日"].map((l, i) => (
            <div key={i} className="flex-1 flex items-center justify-center min-h-[10px]">{l}</div>
          ))}
        </div>
        {/* 格子矩阵：列 flex-1 自适应宽度 */}
        <div className="flex-1 flex gap-[3px]">
          {cols.map((week, wi) => (
            <div key={wi} className="flex-1 flex flex-col gap-[3px]">
              {week.map((c) => (
                <div
                  key={c.date}
                  title={c.date}
                  onClick={(e) => {
                    if (!onCellClick) return;
                    e.preventDefault();
                    e.stopPropagation(); // 阻止冒泡到卡片链接
                    onCellClick(c.date);
                  }}
                  className={`w-full aspect-square rounded-[2px] ${
                    colors[Math.min(c.level, 4)]
                  } ${c.today ? `ring-2 ring-offset-1 ${TODAY_RING[scheme]}` : ""} ${onCellClick ? "cursor-pointer" : ""}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
