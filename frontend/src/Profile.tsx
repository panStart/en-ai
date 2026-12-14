import { useEffect, useState } from "react";
import { CalendarHeatmap } from "./Calendar";
import { fetchJSON, clearToken } from "./api";

type Review = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  result: string;
  created_at: string;
};

export default function Profile() {
  const [username, setUsername] = useState("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [noteCount, setNoteCount] = useState(0);

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me").then((d) => setUsername(d.username));
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=100").then((d) => setReviews(d.records));
    // 有笔记才显示笔记入口
    fetchJSON<{ notes: unknown[] }>("/api/notes/list")
      .then((d) => setNoteCount(d.notes.length))
      .catch(() => {});
  }, []);

  const passList = reviews?.filter((r) => r.result === "pass") ?? [];
  const failList = reviews?.filter((r) => r.result === "fail") ?? [];

  return (
    <div className="mx-auto max-w-md px-4 py-5">
      {/* 统计卡片 */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-5 text-white shadow-md mb-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{username ? `${username} 的学习` : "我的学习"}</h2>
          <button
            onClick={() => { clearToken(); window.location.href = "/login"; }}
            className="text-xs text-indigo-100 hover:text-white"
          >
            退出登录
          </button>
        </div>
        <div className="mt-3 flex gap-4">
          <a href="/reviews?tab=pass" className="rounded-lg px-2 py-1 -mx-2 hover:bg-white/10">
            <div className="text-2xl font-bold">{passList.length}</div>
            <div className="text-xs text-indigo-100">通过 →</div>
          </a>
          <a href="/reviews?tab=fail" className="rounded-lg px-2 py-1 -mx-2 hover:bg-white/10">
            <div className="text-2xl font-bold">{failList.length}</div>
            <div className="text-xs text-indigo-100">需复习 →</div>
          </a>
          <a href="/reviews" className="rounded-lg px-2 py-1 -mx-2 hover:bg-white/10">
            <div className="text-2xl font-bold">{passList.length + failList.length}</div>
            <div className="text-xs text-indigo-100">总反馈 →</div>
          </a>
        </div>
      </div>

      {/* 学习日历热力图 */}
      <div className="mb-5">
        <CalendarHeatmap />
      </div>

      {/* 设置入口 */}
      <div className="space-y-2">
        {noteCount > 0 && (
          <a href="/notes" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
            🖍 笔记 ({noteCount})
          </a>
        )}
        <a href="/reviews" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
          ✓↻ 学习反馈
        </a>
        <a href="/status" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
          🛠 系统状态
        </a>
        <a href="/notify" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
          🔔 消息推送设置
        </a>
        <a href="/admin" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
          ⚙ 推送时间设置
        </a>
      </div>
    </div>
  );
}
