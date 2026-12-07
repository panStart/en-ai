import { useEffect, useState } from "react";
import Home from "./Home";
import Profile from "./Profile";
import Admin from "./Admin";
import Login from "./Login";
import DayReview from "./DayReview";
import { getToken } from "./api";

export default function App() {
  const path = window.location.pathname;
  const query = new URLSearchParams(window.location.search);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    setLoggedIn(!!getToken());
  }, [path]);

  // 登录页
  if (path.startsWith("/login")) return <Login />;

  // Admin 不需要登录
  if (path.startsWith("/admin")) return <Admin />;

  // 回顾页（需要登录）
  if (path.startsWith("/review")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    const date = query.get("date") ?? new Date().toISOString().slice(0, 10);
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-slate-200">
          <div className="mx-auto max-w-md px-4 py-3 flex items-center gap-3">
            <a href="/profile" className="text-sm text-slate-500">← 返回</a>
            <h1 className="text-lg font-bold text-slate-800">回顾 · {date}</h1>
          </div>
        </header>
        <DayReview date={date} />
      </div>
    );
  }

  // 其他页需要登录
  if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
  if (!loggedIn) {
    window.location.href = "/login";
    return null;
  }

  const isProfile = path.startsWith("/profile");

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-md px-4 py-3">
          <h1 className="text-lg font-bold text-slate-800">📖 每日英语语法</h1>
        </div>
      </header>

      {isProfile ? <Profile /> : <Home />}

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
    </div>
  );
}
