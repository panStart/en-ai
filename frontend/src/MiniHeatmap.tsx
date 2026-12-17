// 紧凑热力图（GitHub 风格）：7 行（周一~周日）× N 列（周），颜色按 level 分级
// 用于工作台卡片内嵌

const DAY_LABELS = ["一", "", "", "", "", "", "日"]; // 只标周一/周日省空间

export type HeatmapCell = {
  date: string;
  level: number; // 0=无 1-4=强度
  today?: boolean;
};

// 生成最近 weeks 周的格子数据（从今天所在周往前推）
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

export default function MiniHeatmap({
  cells,
  scheme = "green",
}: {
  cells: HeatmapCell[];
  scheme?: keyof typeof SCHEMES;
}) {
  const colors = SCHEMES[scheme];
  const weeks = Math.ceil(cells.length / 7);
  // 按列（周）分组：列 = 周，行 = 周一~周日
  const cols: HeatmapCell[][] = Array.from({ length: weeks }, (_, w) =>
    cells.slice(w * 7, w * 7 + 7)
  );

  return (
    <div className="flex gap-1.5">
      {/* 星期标签 */}
      <div className="flex flex-col gap-[3px] text-[8px] text-slate-300 leading-[10px] pr-0.5">
        {DAY_LABELS.map((l, i) => (
          <div key={i} className="h-[10px]">{l}</div>
        ))}
      </div>
      {/* 格子矩阵 */}
      <div className="flex gap-[3px]">
        {cols.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {week.map((c) => (
              <div
                key={c.date}
                title={`${c.date}${c.level > 0 ? ` · ${c.level}` : ""}`}
                className={`w-[10px] h-[10px] rounded-[2px] ${
                  colors[Math.min(c.level, 4)]
                } ${c.today ? "ring-1 ring-slate-400" : ""}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
