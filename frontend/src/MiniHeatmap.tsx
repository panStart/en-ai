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

// 色阶用 CSS 变量（--hm-{scheme}-{level}），夜间模式自动适配
const LEVELS = ["l0", "l1", "l2", "l3", "l4"];

export default function MiniHeatmap({
  cells,
  scheme = "green",
  onCellClick,
}: {
  cells: HeatmapCell[];
  scheme?: "green" | "orange" | "indigo";
  onCellClick?: (date: string) => void;
}) {
  const weeks = Math.ceil(cells.length / 7);
  const cols: HeatmapCell[][] = Array.from({ length: weeks }, (_, w) =>
    cells.slice(w * 7, w * 7 + 7)
  );

  // 月份标签：每列（周）取其首日的月份，与前列不同则显示（只显示数字，不带"月"）
  const monthLabels: (string | null)[] = cols.map((week, wi) => {
    const m = new Date(week[0].date + "T00:00:00Z").getUTCMonth() + 1;
    if (wi === 0) return `${m}`;
    const prevM = new Date(cols[wi - 1][0].date + "T00:00:00Z").getUTCMonth() + 1;
    return m !== prevM ? `${m}` : null;
  });

  return (
    <div className="w-full">
      {/* 月份标签行（与格子列精确对齐） */}
      <div className="flex gap-1.5 mb-1">
        <div className="w-4 shrink-0" />
        <div className="flex-1 flex gap-[3px]">
          {monthLabels.map((l, i) => (
            <div key={i} className="flex-1 text-[8px] leading-none text-center" style={{ color: "var(--color-text-3)" }}>
              {l}
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-1.5">
        {/* 星期标签（行高与格子同步） */}
        <div className="flex flex-col gap-[3px] text-[8px] w-4 shrink-0" style={{ color: "var(--color-text-3)", opacity: 0.6 }}>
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
                  className={`hm-cell hm-${scheme} hm-${LEVELS[Math.min(c.level, 4)]} ${
                    c.today ? "hm-today" : ""
                  } ${onCellClick ? "cursor-pointer" : ""}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
