import Home from "./Home";
import Profile from "./Profile";
import Admin from "./Admin";

// 极简路由 + 底部菜单
export default function App() {
  const path = window.location.pathname;
  const isAdmin = path.startsWith("/admin");
  const isProfile = path.startsWith("/profile");

  return (
    <div className="min-h-screen bg-slate-50">
      {/* 顶部标题栏（非 Admin 页显示） */}
      {!isAdmin && (
        <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-slate-200">
          <div className="mx-auto max-w-md px-4 py-3">
            <h1 className="text-lg font-bold text-slate-800">📖 每日英语语法</h1>
          </div>
        </header>
      )}

      {/* 页面内容 */}
      {isAdmin ? <Admin /> : isProfile ? <Profile /> : <Home />}

      {/* 底部菜单（首页 + 我的，Admin 页不显示） */}
      {!isAdmin && (
        <nav className="fixed bottom-0 left-0 right-0 z-10 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-md flex">
            <a
              href="/"
              className={`flex-1 py-3 text-center text-sm ${!isProfile ? "text-indigo-600 font-semibold" : "text-slate-400"}`}
            >
              🏠 首页
            </a>
            <a
              href="/profile"
              className={`flex-1 py-3 text-center text-sm ${isProfile ? "text-indigo-600 font-semibold" : "text-slate-400"}`}
            >
              👤 我的
            </a>
          </div>
        </nav>
      )}
    </div>
  );
}
