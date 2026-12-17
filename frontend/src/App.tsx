import { useEffect, useState } from "react";
import Home from "./Home";
import Profile from "./Profile";
import Admin from "./Admin";
import Login from "./Login";
import DayReview from "./DayReview";
import NotifySettings from "./NotifySettings";
import Status from "./Status";
import Reviews from "./Reviews";
import NavHeader from "./NavHeader";
import Notes from "./Notes";
import Assistant from "./Assistant";
import Workspace from "./Workspace";
import Diary from "./Diary";
import AiFab from "./AiFab";
import { getToken } from "./api";

export default function App() {
  const path = window.location.pathname;
  const query = new URLSearchParams(window.location.search);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    setLoggedIn(!!getToken());
  }, [path]);

  // AI 助手悬浮入口：登录后的业务页都显示（对话页自身不显示，避免重复入口）
  const showFab =
    loggedIn === true &&
    !path.startsWith("/login") &&
    !path.startsWith("/admin") &&
    !path.startsWith("/assistant");

  // 登录页
  if (path.startsWith("/login")) return <Login />;

  // Admin 不需要登录
  if (path.startsWith("/admin"))
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="推送时间设置" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <Admin />
          </div>
        </main>
      </div>
    );

  // AI 学习助手独立对话页（需要登录，有返回按钮）
  if (path.startsWith("/assistant")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <Assistant />
      </div>
    );
  }

  // 日记模块（需要登录）
  if (path.startsWith("/diary")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return <Diary />;
  }

  // 工作台（登录落地页）
  if (path === "/" || path.startsWith("/workspace")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <main className="flex-1 overflow-y-auto">
          <Workspace />
        </main>
        {/* 底部菜单（工作台/学习/我的） */}
        <nav className="shrink-0 bg-white/80 backdrop-blur-xl border-t border-slate-100 pb-[env(safe-area-inset-bottom)] z-10">
          <div className="mx-auto max-w-md flex">
            <a href="/workspace" className="flex-1 py-3 text-center text-sm text-indigo-600 font-semibold">🏠 工作台</a>
            <a href="/learn" className="flex-1 py-3 text-center text-sm text-slate-400">📖 学习</a>
            <a href="/profile" className="flex-1 py-3 text-center text-sm text-slate-400">👤 我的</a>
          </div>
        </nav>
        <AiFab />
      </div>
    );
  }

  // 消息推送设置页（需要登录，与推送时间设置一致的独立页面）
  if (path.startsWith("/notify")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="消息推送设置" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <NotifySettings />
          </div>
        </main>
        {showFab && <AiFab />}
      </div>
    );
  }

  // 学习反馈独立页（通过/需复习列表）
  if (path.startsWith("/reviews")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="学习反馈" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <Reviews initialTab={(query.get("tab") as "pass" | "fail") ?? "pass"} />
          </div>
        </main>
        {showFab && <AiFab />}
      </div>
    );
  }

  // 回顾页（需要登录）
  if (path.startsWith("/review")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    const date = query.get("date") ?? new Date().toISOString().slice(0, 10);
    const onlyTip = query.get("tip") ?? undefined; // 单卡模式（记录/笔记列表点进来）
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title={onlyTip ? "卡片详情" : `回顾 · ${date}`} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <DayReview date={date} onlyTipId={onlyTip} />
          </div>
        </main>
        {/* 回顾页的 AI 入口与操作按钮同排（DayReview.tsx），不再显示右侧悬浮入口 */}
      </div>
    );
  }

  // 笔记独立页
  if (path.startsWith("/notes")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="笔记" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <Notes />
          </div>
        </main>
        {showFab && <AiFab />}
      </div>
    );
  }

  // 系统状态页（版本/健康检查/依赖状态）
  if (path.startsWith("/status")) {
    if (loggedIn === null) return <div className="min-h-screen bg-slate-50" />;
    if (!loggedIn) {
      window.location.href = "/login";
      return null;
    }
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="系统状态" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md">
            <Status />
          </div>
        </main>
        {showFab && <AiFab />}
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
  // /learn = 学习首页（原 / 的学习内容挪到此）
  const isLearn = path.startsWith("/learn") || path === "/";

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-50">
      {/* 中间内容区（独立滚动） */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-md">
          {isProfile ? <Profile /> : isLearn ? <Home /> : <Home />}
        </div>
      </main>

      {/* 底部菜单（固定不滚动） */}
      <nav className="shrink-0 bg-white/80 backdrop-blur-xl border-t border-slate-100 pb-[env(safe-area-inset-bottom)] z-10">
        <div className="mx-auto max-w-md flex">
          <a href="/" className="flex-1 py-3 text-center text-sm text-slate-400">
            🏠 工作台
          </a>
          <a
            href="/"
            className={`flex-1 py-3 text-center text-sm ${!isProfile ? "text-indigo-600 font-semibold" : "text-slate-400"}`}
          >
            📖 学习
          </a>
          <a
            href="/profile"
            className={`flex-1 py-3 text-center text-sm ${isProfile ? "text-indigo-600 font-semibold" : "text-slate-400"}`}
          >
            👤 我的
          </a>
        </div>
      </nav>
      {/* 首页的 AI 入口与卡片操作按钮同排（Home.tsx），这里只给「我的」页显示右侧悬浮入口 */}
      {showFab && isProfile && <AiFab />}
    </div>
  );
}
