import { HiCog } from "react-icons/hi";

// 统一导航栏：← 返回(可选) + 页面标题 + 右侧动作（默认🏠工作台 / ⚙设置）
export default function NavHeader({
  title,
  back = true,
  right = "home", // "home" 工作台icon | "settings" 设置icon | "none"
  onBack, // 自定义返回（页内视图切换时用；默认 history.back）
}: {
  title: string;
  back?: boolean;
  right?: "home" | "settings" | "none";
  onBack?: () => void;
}) {
  return (
    <header className="shrink-0 bg-white/70 backdrop-blur-xl border-b border-white/50 z-10">
      <div className="mx-auto max-w-md px-4 h-12 flex items-center">
        {/* 左：返回 / 占位 */}
        <div className="w-9">
          {back && (
            <button
              onClick={() => (onBack ? onBack() : window.history.back())}
              aria-label="返回"
              className="w-9 h-9 -ml-2 flex items-center justify-center text-xl text-slate-600 active:opacity-50"
            >
              ←
            </button>
          )}
        </div>
        {/* 中：标题 */}
        <h1 className="flex-1 text-center text-base font-bold text-slate-800 truncate">{title}</h1>
        {/* 右：动作 */}
        <div className="w-9 flex justify-end">
          {right === "home" && (
            <a
              href="/"
              aria-label="工作台"
              className="w-9 h-9 -mr-2 flex items-center justify-center text-xl text-slate-600 active:opacity-50"
            >
              🏠
            </a>
          )}
          {right === "settings" && (
            <a
              href="/profile"
              aria-label="设置"
              className="w-9 h-9 -mr-2 flex items-center justify-center text-slate-600 active:opacity-50"
            >
              <HiCog className="text-xl" />
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
