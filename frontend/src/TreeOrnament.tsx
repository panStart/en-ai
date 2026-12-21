import { useState } from "react";

/**
 * 圣诞树挂件（缩小版模块卡片）：真挂在树枝上
 * - mini 卡片（图标 + 标题 + 一行小字）
 * - 吊绳连向树干方向，卡片微倾斜 + 轻摆
 * - 点击进入对应模块
 */
export default function TreeOrnament({
  icon,
  label,
  hint,
  href,
  style,
  tilt = -6,
  swayDelay = 0,
}: {
  icon: string;
  label: string;
  hint: string;
  href: string;
  style?: React.CSSProperties;
  tilt?: number; // 挂饰自然倾斜角（度）
  swayDelay?: number;
}) {
  const [pressed, setPressed] = useState(false);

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
      {/* 吊绳：从卡片顶部向树干方向倾斜延伸 */}
      <div
        className="w-px"
        style={{
          height: "34px",
          transform: `rotate(${tilt > 0 ? -tilt : tilt}deg)`,
          transformOrigin: "bottom center",
          background: "linear-gradient(to bottom, rgba(216,166,87,0.06), rgba(216,166,87,0.5))",
        }}
      />
      {/* 缩小版卡片挂件 */}
      <div
        className={`ornament-sway rounded-2xl px-3 py-2.5 flex flex-col items-center gap-1 transition-transform active:scale-95 ${
          pressed ? "scale-95" : ""
        }`}
        style={{
          animationDelay: `${swayDelay}s`,
          width: "88px",
          transform: `rotate(${tilt}deg)`,
          transformOrigin: "top center",
          background: "rgba(23,28,36,0.88)",
          border: "1px solid rgba(216,166,87,0.35)",
          boxShadow: "0 6px 22px rgba(216,166,87,0.22), 0 0 18px rgba(216,166,87,0.12)",
        }}
      >
        <span className="text-xl leading-none">{icon}</span>
        <span
          className="text-xs font-semibold leading-none"
          style={{ color: "#E6EAF0" }}
        >
          {label}
        </span>
        <span
          className="text-[9px] leading-none"
          style={{ color: "#D8A657" }}
        >
          {hint}
        </span>
      </div>
    </button>
  );
}
