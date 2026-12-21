import { useState } from "react";

/**
 * 圣诞树挂件
 * - mode="card"：缩小版卡片（图标 + 标题 + mini 热力图），挂在枝干
 * - mode="star"：纯发光星星（无文字），用于树顶
 * 吊绳连向枝干，卡片微倾斜 + 轻摆
 */
export default function TreeOrnament({
  icon,
  label,
  hint,
  href,
  style,
  tilt = -6,
  swayDelay = 0,
  mode = "card",
  heatmap,
}: {
  icon: string;
  label?: string;
  hint?: string;
  href: string;
  style?: React.CSSProperties;
  tilt?: number;
  swayDelay?: number;
  mode?: "card" | "star";
  heatmap?: React.ReactNode; // mini 热力图
}) {
  const [pressed, setPressed] = useState(false);

  // 树顶星星：纯发光星形，无文字
  if (mode === "star") {
    return (
      <button
        onClick={() => {
          setPressed(true);
          setTimeout(() => (window.location.href = href), 180);
        }}
        aria-label={label || "设置"}
        title={label || "设置"}
        className="ornament-sway fixed pointer-events-auto active:scale-90 transition-transform"
        style={{
          zIndex: 5,
          transform: "translate(-50%, -50%)",
          ...style,
        }}
      >
        {/* 发光星星 ⭐ */}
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

  // 缩小版卡片挂件（带热力图）
  return (
    <button
      onClick={() => {
        setPressed(true);
        setTimeout(() => (window.location.href = href), 180);
      }}
      aria-label={label}
      title={label}
      className="fixed pointer-events-auto flex flex-col items-center"
      style={{ zIndex: 5, ...style }}
    >
      {/* 吊绳：从卡片顶部向枝干方向延伸 */}
      <div
        className="w-px"
        style={{
          height: "26px",
          transform: `rotate(${tilt > 0 ? -tilt : tilt}deg)`,
          transformOrigin: "bottom center",
          background: "linear-gradient(to bottom, rgba(216,166,87,0.06), rgba(216,166,87,0.5))",
        }}
      />
      {/* 缩小版卡片 */}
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
        {/* 图标 + 标题行 */}
        <div className="flex items-center gap-1 w-full">
          <span className="text-sm leading-none">{icon}</span>
          <span
            className="text-[11px] font-semibold leading-none whitespace-nowrap"
            style={{ color: "#E6EAF0" }}
          >
            {label}
          </span>
          {hint && (
            <span
              className="text-[8px] leading-none ml-auto whitespace-nowrap"
              style={{ color: "#D8A657" }}
            >
              {hint}
            </span>
          )}
        </div>
        {/* mini 热力图 */}
        {heatmap && <div className="w-full">{heatmap}</div>}
      </div>
    </button>
  );
}
