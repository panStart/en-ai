import { useState } from "react";

/**
 * 圣诞树挂件（发光球）：挂在树上，点击跳转对应模块
 * - 柔光球 + emoji，带轻微摆动动画
 * - 吊绳细线连向树的方向
 */
export default function TreeOrnament({
  icon,
  label,
  href,
  style,
  swayDelay = 0,
}: {
  icon: string;
  label: string;
  href: string;
  style?: React.CSSProperties;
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
      className="fixed pointer-events-auto flex flex-col items-center group"
      style={{ zIndex: 5, ...style }}
    >
      {/* 吊绳（从球顶向上，连向树） */}
      <div
        className="w-px h-8"
        style={{
          background: "linear-gradient(to bottom, rgba(216,166,87,0.05), rgba(216,166,87,0.45))",
        }}
      />
      {/* 挂件球 */}
      <div
        className={`ornament-sway w-12 h-12 rounded-full flex items-center justify-center text-xl shadow-lg transition-transform active:scale-90 ${
          pressed ? "scale-90" : ""
        }`}
        style={{
          animationDelay: `${swayDelay}s`,
          background: "radial-gradient(circle at 35% 30%, rgba(216,166,87,0.85), rgba(125,211,192,0.45) 70%)",
          border: "1px solid rgba(255,255,255,0.18)",
          boxShadow: "0 4px 18px rgba(216,166,87,0.30), 0 0 22px rgba(125,211,192,0.18)",
        }}
      >
        {icon}
      </div>
      {/* 标签 */}
      <span
        className="mt-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full"
        style={{
          color: "#E6EAF0",
          background: "rgba(23,28,36,0.72)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        {label}
      </span>
    </button>
  );
}
