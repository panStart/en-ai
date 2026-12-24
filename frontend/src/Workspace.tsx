import { useEffect, useState } from "react";
import { fetchJSON } from "./api";
import TreeOrnament from "./TreeOrnament";
import MiniHeatmap, { buildHeatmapData } from "./MiniHeatmap";
import GalaxyFrame from "./GalaxyFrame";

// 工作台：梦乡主题落地页——问候语 + 圣诞树粒子背景 + 树上挂件
export default function Workspace() {
  const [username, setUsername] = useState("");
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === "undefined") return false;
    const saved = localStorage.getItem("mengxiang-theme");
    if (saved) return saved === "night";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });
  const [learn, setLearn] = useState<{
    done: number; total: number; streak: number;
    passed: number; reviewed: number; learnedDates: Set<string>;
    levelOf: (d: string) => number;
  } | null>(null);
  const [diary, setDiary] = useState<{ writtenToday: boolean; streak: number } | null>(null);
  const [quote, setQuote] = useState<string>("");
  const [diaryVisible, setDiaryVisible] = useState(false); // 点👋切换梦游记卡显示
  // 热力图数据（挂件 mini 热力图用）
  const [diaryDates, setDiaryDates] = useState<Set<string>>(new Set());

  // 主题切换（localStorage 持久化 + data-theme 属性）
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", darkMode ? "night" : "day");
    localStorage.setItem("mengxiang-theme", darkMode ? "night" : "day");
  }, [darkMode]);

  // 监听 galaxy iframe 的明暗切换（CustomEvent，直接函数调用）
  useEffect(() => {
    const onToggle = () => setDarkMode((v) => !v);
    document.addEventListener("mengxiang-toggle-theme", onToggle);
    return () => document.removeEventListener("mengxiang-toggle-theme", onToggle);
  }, []);

  // 页面切后台暂停环境动效，切回恢复（动效状态机）
  useEffect(() => {
    const rm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const onVis = () => {
      document.documentElement.setAttribute(
        "data-motion",
        document.visibilityState === "hidden" ? "paused" : rm ? "static" : "playing"
      );
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // 初始化动效状态（尊重 reduced-motion）
  useEffect(() => {
    const rm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.documentElement.setAttribute("data-motion", rm ? "static" : "playing");
  }, []);

  // 滚动视差（云层 8-12px 位移）
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const onScroll = () => {
      const y = window.scrollY;
      document.querySelectorAll<HTMLElement>(".ambient-cloud").forEach((el, i) => {
        el.style.marginTop = `${Math.min(y * (0.03 + i * 0.015), 12)}px`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me")
      .then((d) => setUsername(d.username))
      .catch(() => {});

    fetchJSON<{ quote: string }>("/api/daily-quote")
      .then((d) => setQuote(d.quote))
      .catch(() => {});

    Promise.all([
      fetchJSON<{ currentIndex: number }>("/api/progress"),
      fetchJSON<{ date: string; tips: unknown[] }>("/api/daily"),
      fetchJSON<{ stats: Array<{ stat_date: string; passed_count: number; reviewed_count: number }>; streak: number; pendingDates: string[] }>("/api/calendar"),
    ])
      .then(([p, d, c]) => {
        const passed = c.stats.reduce((sum, x) => sum + x.passed_count, 0);
        const reviewed = c.stats.reduce((sum, x) => sum + x.reviewed_count, 0);
        const pendingSet = new Set(c.pendingDates ?? []);
        setLearn({
          done: Math.min(p.currentIndex, d.tips.length),
          total: d.tips.length,
          streak: c.streak,
          passed,
          reviewed,
          learnedDates: new Set(c.stats.map((x) => x.stat_date)),
          levelOf: (d: string) => {
            const st = c.stats.find((x) => x.stat_date === d);
            if (!st) return pendingSet.has(d) ? 1 : 0;
            const learned = st.passed_count + st.reviewed_count;
            if (learned === 0) return pendingSet.has(d) ? 1 : 0;
            return st.reviewed_count > 0 ? 2 : 4;
          },
        });
      })
      .catch(() => setLearn({ done: 0, total: 5, streak: 0, passed: 0, reviewed: 0, learnedDates: new Set(), levelOf: () => 0 }));

    const today = new Date().toLocaleDateString("sv-SE");
    fetchJSON<{ diaries: Array<{ date: string }> }>(`/api/diaries`)
      .then((d) => {
        setDiaryDates(new Set(d.diaries.map((x) => x.date)));
        setDiary({
          writtenToday: d.diaries.some((x) => x.date === today),
          streak: d.diaries.length,
        });
      })
      .catch(() => setDiary({ writtenToday: false, streak: 0 }));
  }, []);

  const hour = new Date().getHours();
  const greeting =
    hour < 6 ? "夜深了" : hour < 9 ? "早上好" : hour < 12 ? "上午好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  const todayLabel = new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" });

  return (
    <div className="min-h-full relative">
      {/* 夜间模式：galaxy-christmas-tree 原版全能力（iframe，同源自定义 UI） */}
      {darkMode && <GalaxyFrame />}
      {darkMode && (
        <>
          {/* 语法书 icon：当天有学习 → 亮+粒子，未学 → 淡 */}
          <TreeOrnament
            mode="icon"
            icon="📖"
            label="语法书"
            href="/learn"
            tilt={-8}
            active={!!learn && learn.done > 0}
            style={{ top: "var(--orn-left-top, 46%)", left: "var(--orn-left-left, 18%)" }}
          />
          {/* 梦游记 icon：当天已记录 → 亮+粒子，未写 → 淡（点👋切换显示） */}
          {diaryVisible && (
            <TreeOrnament
              mode="icon"
              icon="📔"
              label="梦游记"
              href="/diary"
              tilt={7}
              active={!!diary?.writtenToday}
              style={{ top: "var(--orn-right-top, 52%)", left: "var(--orn-right-left, 78%)" }}
            />
          )}
          {/* 设置：树顶纯发光星星（无文字） */}
          <TreeOrnament
            mode="star"
            icon="⭐"
            label="设置"
            href="/profile"
            swayDelay={0.5}
            style={{ top: "var(--orn-top-top, 22%)", left: "var(--orn-top-left, 50%)" }}
          />
        </>
      )}

      {/* pointer-events-none：空白区点击穿透到 iframe（层级修复） */}
      <div className="mx-auto max-w-md px-5 pt-8 pb-8 relative z-10 pointer-events-none">
        {/* 问候区（文字不拦截点击，只按钮可点，避免遮挡 iframe 右上角按钮） */}
        <div className="ws-fade mb-6" style={{ animationDelay: "0ms" }}>
          <div className="flex items-center justify-between">
            <p className="text-sm" style={{ color: "var(--color-text-2)" }}>{todayLabel}</p>
            {!darkMode && (
              <button
                onClick={() => setDarkMode((v) => !v)}
                className="w-9 h-9 rounded-full glass-card flex items-center justify-center text-lg active:scale-90 transition-transform pointer-events-auto"
                title="切换到夜间模式"
              >
                🌙
              </button>
            )}
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: "var(--color-text-1)" }}>
            {greeting}{username ? `，${username}` : ""}{" "}
            <span
              className="inline-block ws-wave cursor-pointer select-none active:scale-90 transition-transform pointer-events-auto"
              onClick={() => setDiaryVisible((v) => !v)}
              title="点击展开/收起梦游记"
            >
              👋
            </span>
          </h1>
          <p className="text-sm mt-1 min-h-[20px]" style={{ color: "var(--color-text-3)" }}>
            {quote || "加载中…"}
          </p>
        </div>

        {/* 白天模式：原来的两个大卡片排版 */}
        {!darkMode && (
          <>
            {/* 梦游记卡（点👋切换显示） */}
            {diaryVisible && (
            <a
              href="/diary"
              className="ws-fade glass-card block p-6 mb-5 active:scale-[0.98] transition-transform hero-breathe pointer-events-auto"
              style={{ animationDelay: "160ms" }}
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 icon-diary flex items-center justify-center text-3xl shadow-lg shadow-orange-200/50">
                  📔
                </div>
                <div className="flex-1">
                  <h2 className="text-lg font-bold" style={{ color: "var(--color-text-1)" }}>梦游记</h2>
                  <p className="text-sm" style={{ color: "var(--color-text-3)" }}>
                    {diary ? (diary.writtenToday ? "今天已记录 ✓" : "今天还没写") : "加载中…"}
                  </p>
                </div>
                <span className="text-xl" style={{ color: "var(--color-text-3)" }}>›</span>
              </div>
              <div className="mt-5">
                <MiniHeatmap
                  scheme="orange"
                  cells={buildHeatmapData((d) => (diaryDates.has(d) ? 3 : 0), 12)}
                  onCellClick={(d) => (window.location.href = `/diary?date=${d}`)}
                />
                <p className="text-xs mt-2" style={{ color: "var(--color-text-3)" }}>本月已记录 {diary?.streak ?? 0} 天</p>
              </div>
            </a>
            )}

            {/* 语法书卡 */}
            <a
              href="/learn"
              className="ws-fade glass-card block p-6 mb-5 active:scale-[0.98] transition-transform pointer-events-auto"
              style={{ animationDelay: "80ms" }}
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 icon-learn flex items-center justify-center text-3xl shadow-lg shadow-indigo-200/50">
                  📖
                </div>
                <div className="flex-1">
                  <h2 className="text-lg font-bold" style={{ color: "var(--color-text-1)" }}>语法书</h2>
                  <p className="text-sm" style={{ color: "var(--color-text-3)" }}>
                    {learn ? (learn.done >= learn.total ? "今日已学完 🎉" : `今日 ${learn.total} 条新语法`) : "加载中…"}
                  </p>
                </div>
                <span className="text-xl" style={{ color: "var(--color-text-3)" }}>›</span>
              </div>
              {learn && (
                <>
                  <div className="mt-5 flex items-center gap-3">
                    <span className="text-xs" style={{ color: "var(--color-text-2)" }}><b className="text-emerald-500 text-sm">{learn.passed}</b> 通过</span>
                    <span className="text-xs" style={{ color: "var(--color-text-2)" }}><b className="text-amber-500 text-sm">{learn.reviewed}</b> 需复习</span>
                    <span className="text-xs text-orange-400 font-medium">🔥 {learn.streak} 天</span>
                    <span className="text-xs ml-auto" style={{ color: "var(--color-text-3)" }}>{learn.done}/{learn.total}</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden mt-2 progress-track">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 progress-fill transition-all duration-500"
                      style={{ width: `${(learn.done / Math.max(learn.total, 1)) * 100}%` }}
                    />
                  </div>
                  <div className="mt-4">
                    <MiniHeatmap
                      scheme="green"
                      cells={buildHeatmapData(learn.levelOf, 12)}
                      onCellClick={(d) => (window.location.href = `/review?date=${d}`)}
                    />
                  </div>
                </>
              )}
            </a>

            {/* 设置入口（白天模式） */}
            <div className="ws-fade text-center mt-8" style={{ animationDelay: "240ms" }}>
              <a href="/profile" className="text-xs active:opacity-60 pointer-events-auto" style={{ color: "var(--color-text-3)" }}>
                ⚙ 设置
              </a>
            </div>
          </>
        )}
      </div>

      {/* 入场动画 */}
      <style>{`
        @keyframes wsFadeUp {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .ws-fade { opacity: 0; animation: wsFadeUp 0.5s ease-out forwards; }
        @keyframes wsWave {
          0%, 60%, 100% { transform: rotate(0); }
          10%, 30% { transform: rotate(14deg); }
          20%, 40% { transform: rotate(-8deg); }
        }
        .ws-wave { animation: wsWave 2s ease-in-out 0.5s; transform-origin: 70% 70%; }
      `}</style>
    </div>
  );
}
