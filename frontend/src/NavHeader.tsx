// 子页面统一导航栏：返回 icon + 页面名称（仅此两样）
export default function NavHeader({ title }: { title: string }) {
  return (
    <header className="shrink-0 bg-white border-b border-b-slate-200 z-10">
      <div className="mx-auto max-w-md px-4 h-12 flex items-center gap-3">
        <button
          onClick={() => window.history.back()}
          aria-label="返回"
          className="w-8 h-8 -ml-1 flex items-center justify-center text-xl text-slate-600 active:opacity-50"
        >
          ←
        </button>
        <h1 className="text-base font-bold text-slate-800">{title}</h1>
      </div>
    </header>
  );
}
