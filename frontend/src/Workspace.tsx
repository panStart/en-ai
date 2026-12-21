import { useEffect, useState } from "react";
import { fetchJSON } from "./api";
import ChristmasTree, { type AnchorPct } from "./ChristmasTree";
import TreeOrnament from "./TreeOrnament";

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
  // 树枝锚点（3D 投影到屏幕坐标），挂件精确对位
  const [anchors, setAnchors] = useState<{
    left: AnchorPct;
    right: AnchorPct;
    top: AnchorPct;
  } | null>(null);

  // 主题切换（localStorage 持久化 + data-theme 属性）
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", darkMode ? "night" : "day");
    localStorage.setItem("mengxiang-theme", darkMode ? "night" : "day");
  }, [darkMode]);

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
      {/* three.js 圣诞树粒子背景（金色为主），并输出树枝锚点 */}
      <ChristmasTree onAnchorPoints={setAnchors} />
      {/* 挂件：用 3D 投影锚点精确定位到树枝上 */}
      {anchors && (
        <>
          <TreeOrnament
            icon="📖"
            label="语法书"
            hint={learn ? `${learn.done}/${learn.total}` : "…"}
            href="/learn"
            tilt={-8}
            swayDelay={0}
            style={{ top: `${anchors.left.topPct}%`, left: `${anchors.left.leftPct}%`, transform: "translate(-50%, -100%)" }}
          />
          <TreeOrnament
            icon="📔"
            label="梦游记"
            hint={diary ? (diary.writtenToday ? "今天已记" : "今天还没写") : "…"}
            href="/diary"
            tilt={7}
            swayDelay={1.1}
            style={{ top: `${anchors.right.topPct}%`, left: `${anchors.right.leftPct}%`, transform: "translate(-50%, -100%)" }}
          />
          {/* 设置：树顶小星星 ⚙ */}
          <a
            href="/profile"
            aria-label="设置"
            title="设置"
            className="ornament-sway fixed flex flex-col items-center pointer-events-auto active:scale-90 transition-transform"
            style={{
              zIndex: 5,
              top: `${anchors.top.topPct}%`,
              left: `${anchors.top.leftPct}%`,
              transform: "translate(-50%, -100%)",
            }}
          >
            {/* 短吊绳（连向树顶） */}
            <div
              className="w-px"
              style={{
                height: "18px",
                background: "linear-gradient(to bottom, rgba(216,166,87,0.05), rgba(216,166,87,0.5))",
              }}
            />
            {/* 星形挂件（设置） */}
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-lg"
              style={{
                background: "radial-gradient(circle at 35% 30%, rgba(240,208,144,0.95), rgba(216,166,87,0.55) 70%)",
                border: "1px solid rgba(255,255,255,0.25)",
                boxShadow: "0 4px 20px rgba(240,208,144,0.45), 0 0 26px rgba(240,208,144,0.30)",
              }}
            >
              ⚙
            </div>
            <span
              className="mt-1 text-[9px] font-medium px-2 py-0.5 rounded-full"
              style={{
                color: "#F0D090",
                background: "rgba(23,28,36,0.75)",
                border: "1px solid rgba(216,166,87,0.25)",
              }}
            >
              设置
            </span>
          </a>
        </>
      )}

      <div className="mx-auto max-w-md px-5 pt-8 pb-8 relative z-10">
        {/* 问候区 */}
        <div className="ws-fade mb-6" style={{ animationDelay: "0ms" }}>
          <div className="flex items-center justify-between">
            <p className="text-sm" style={{ color: "var(--color-text-2)" }}>{todayLabel}</p>
            {/* 暗色模式切换 */}
            <button
              onClick={() => setDarkMode((v) => !v)}
              className="w-9 h-9 rounded-full glass-card flex items-center justify-center text-lg active:scale-90 transition-transform"
              title={darkMode ? "切换到薄暮模式" : "切换到夜间模式"}
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: "var(--color-text-1)" }}>
            {greeting}{username ? `，${username}` : ""}{" "}
            <span
              className="inline-block ws-wave cursor-pointer select-none active:scale-90 transition-transform"
              title="梦乡"
            >
              👋
            </span>
          </h1>
          <p className="text-sm mt-1 min-h-[20px]" style={{ color: "var(--color-text-3)" }}>
            {quote || "加载中…"}
          </p>
        </div>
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
