import { useEffect, useRef, useState } from "react";
// @ts-ignore —— galaxy 原版 JS 模块（不改造，允许 JS）
import { Experience } from "./galaxy/scene/Experience.js";

/**
 * 星河圣诞树 React 集成（非 iframe，可自定义）
 * 直接挂载 galaxy-christmas-tree 原版 Experience（核心渲染不改造）：
 * - 8.7万粒子星河树 + 螺旋生长 + Bloom 泛光 + 流星
 * - 自定义控制：主题切换、树/星云模式、自动旋转
 * - 不加载手势（mediapipe 40M）/ 音频 / 照片功能
 */
export default function GalaxyScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const expRef = useRef<any>(null);
  const [theme, setTheme] = useState("classicEmerald");
  const [mode, setMode] = useState<"TREE" | "NEBULA">("TREE");
  const [autoRotate, setAutoRotate] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // 挂载原版 Experience（核心渲染引擎）
    const exp = new Experience(canvas, {
      onFirstFrame: () => {},
      onError: (msg: string) => console.warn("[GalaxyScene]", msg),
    });
    expRef.current = exp;
    exp.setAutoRotate(autoRotate);
    return () => {
      // 清理：停止循环 + 标记不活跃
      exp.active = false;
      if (exp.rafId) cancelAnimationFrame(exp.rafId);
      expRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 主题切换（粉金星河/冰蓝极光/经典绿金/紫罗兰星云）
  const themes = [
    { id: "classicEmerald", label: "🎄" },
    { id: "pinkGold", label: "🌸" },
    { id: "iceAurora", label: "❄️" },
    { id: "violetNebula", label: "🔮" },
  ];
  const switchTheme = (id: string) => {
    setTheme(id);
    expRef.current?.setTheme(id);
  };
  const switchMode = () => {
    const next = mode === "TREE" ? "NEBULA" : "TREE";
    setMode(next);
    expRef.current?.setMode(next);
  };
  const toggleRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    expRef.current?.setAutoRotate(next);
  };

  return (
    <div className="fixed inset-0" style={{ zIndex: 0 }}>
      {/* 星河画布 */}
      <canvas ref={canvasRef} className="w-full h-full block" />
      {/* 自定义控制角标（右下，低调） */}
      <div
        className="absolute bottom-4 right-4 flex items-center gap-1.5 pointer-events-auto"
        style={{ zIndex: 6 }}
      >
        <button
          onClick={toggleRotate}
          title={autoRotate ? "暂停旋转" : "继续旋转"}
          className="w-8 h-8 rounded-full flex items-center justify-center text-xs active:scale-90 transition-transform"
          style={{
            background: "rgba(23,28,36,0.7)",
            border: "1px solid rgba(216,166,87,0.3)",
            color: "#D8A657",
          }}
        >
          {autoRotate ? "⏸" : "▶"}
        </button>
        <button
          onClick={switchMode}
          title={mode === "TREE" ? "散开为星云" : "聚合成圣诞树"}
          className="px-2.5 h-8 rounded-full text-xs active:scale-90 transition-transform"
          style={{
            background: "rgba(23,28,36,0.7)",
            border: "1px solid rgba(216,166,87,0.3)",
            color: "#D8A657",
          }}
        >
          {mode === "TREE" ? "星云" : "树"}
        </button>
        {/* 主题切换 */}
        {themes.map((t) => (
          <button
            key={t.id}
            onClick={() => switchTheme(t.id)}
            title={`切换主题 ${t.id}`}
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm active:scale-90 transition-transform ${
              theme === t.id ? "ring-2" : ""
            }`}
            style={{
              background: "rgba(23,28,36,0.7)",
              border: "1px solid rgba(216,166,87,0.3)",
              ...(theme === t.id ? { boxShadow: "0 0 10px rgba(240,208,144,0.5)" } : {}),
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
