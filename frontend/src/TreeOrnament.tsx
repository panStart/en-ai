import { useState } from "react";

/**
 * 圣诞树挂件
 * - mode="icon"：纯 icon 挂件（夜间模式），active 时亮+粒子特效，inactive 淡
 * - mode="card"：缩小版卡片（白天备用）
 * - mode="star"：树顶发光星星（设置）
 */
export default function TreeOrnament({
  icon,
  label,
  href,
  style,
  tilt = -6,
  swayDelay = 0,
  mode = "icon",
  active = true,
  heatmap,
  hint,
}: {
  icon: string;
  label: string;
  href: string;
  style?: React.CSSProperties;
  tilt?: number;
  swayDelay?: number;
  mode?: "icon" | "card" | "star";
  active?: boolean; // 当天是否跟进（亮/淡）
  heatmap?: React.ReactNode;
  hint?: string;
}) {
  const [pressed, setPressed] = useState(false);

  const go = () => {
    setPressed(true);
    setTimeout(() => (window.location.href = href), 180);
  };

  // ===== 树顶星星 =====
  if (mode === "star") {
    return (
      <button
        onClick={go}
        aria-label={label}
        title={label}
        className="ornament-sway fixed pointer-events-auto active:scale-90 transition-transform"
        style={{ zIndex: 5, transform: "translate(-50%, -50%)", ...style }}
      >
        <div
          className={`text-2xl leading-none transition-transform ${pressed ? "scale-90" : ""}`}
          style={{
            filter: "drop-shadow(0 0 10px rgba(240,208,144,0.9)) drop-shadow(0 0 22px rgba(240,208,144,0.5))",
          }}
        >
          ⭐
        </div>
      </button>
    );
  }

  // ===== icon 挂件（夜间模式）：纯图标 + 状态亮度 + 粒子特效 =====
  if (mode === "icon") {
    return (
      <button
        onClick={go}
        aria-label={label}
        title={label}
        className="ornament-sway fixed pointer-events-auto active:scale-90 transition-transform"
        style={{
          zIndex: 5,
          transform: `translate(-50%, -50%) rotate(${tilt}deg)`,
          ...style,
        }}
      >
        <div
          className={`relative w-11 h-11 rounded-full flex items-center justify-center text-xl transition-all ${
            pressed ? "scale-90" : ""
          }`}
          style={{
            background: active
              ? "radial-gradient(circle at 35% 30%, rgba(240,208,144,0.95), rgba(216,166,87,0.55) 70%)"
              : "radial-gradient(circle at 35% 30%, rgba(160,150,130,0.35), rgba(120,115,105,0.18) 70%)",
            border: `1px solid ${active ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.08)"}`,
            boxShadow: active
              ? "0 4px 18px rgba(240,208,144,0.40), 0 0 22px rgba(240,208,144,0.25)"
              : "none",
            opacity: active ? 1 : 0.45,
          }}
        >
          {icon}
          {/* 粒子特效：active 时 4 个小光点环绕 */}
          {active && (
            <>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="orn-particle"
                  style={{
                    animationDelay: `${i * 0.6}s`,
                    top: i === 0 ? "-3px" : i === 1 ? "auto" : "calc(50% - 2px)",
                    bottom: i === 1 ? "-3px" : "auto",
                    left: i === 2 ? "-3px" : i === 3 ? "auto" : "calc(50% - 2px)",
                    right: i === 3 ? "-3px" : "auto",
                  }}
                />
              ))}
            </>
          )}
        </div>
      </button>
    );
  }

  // ===== card 挂件（缩小版卡片，备用） =====
  return (
    <button
      onClick={go}
      aria-label={label}
      title={label}
      className="fixed pointer-events-auto flex flex-col items-center"
      style={{ zIndex: 5, ...style }}
    >
      <div
        className="w-px"
        style={{
          height: "26px",
          transform: `rotate(${tilt > 0 ? -tilt : tilt}deg)`,
          transformOrigin: "bottom center",
          background: "linear-gradient(to bottom, rgba(216,166,87,0.06), rgba(216,166,87,0.5))",
        }}
      />
      <div
        className={`ornament-sway rounded-2xl px-2.5 py-2 flex flex-col items-center gap-1.5 transition-transform active:scale-95 ${
          pressed ? "scale-95" : ""
        }`}
        style={{
          animationDelay: `${swayDelay}s`,
          width: "88px",
          transform: `rotate(${tilt}deg)`,
          transformOrigin: "top center",
          background: "rgba(23,28,36,0.90)",
          border: "1px solid rgba(216,166,87,0.35)",
          boxShadow: "0 6px 22px rgba(216,166,87,0.22), 0 0 18px rgba(216,166,87,0.12)",
        }}
      >
        <div className="flex items-center gap-1 w-full">
          <span className="text-sm leading-none">{icon}</span>
          {hint && (
            <span className="text-[8px] leading-none ml-auto whitespace-nowrap" style={{ color: "#D8A657" }}>
              {hint}
            </span>
          )}
        </div>
        {heatmap && <div className="w-full">{heatmap}</div>}
      </div>
    </button>
  );
}
