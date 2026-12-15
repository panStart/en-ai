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
  const [noteCount, setNoteCount] = useState(0); // 卡片涂鸦笔记数
  const [aiNoteCount, setAiNoteCount] = useState(0); // AI对话笔记数

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me").then((d) => setUsername(d.username));
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=100").then((d) => setReviews(d.records));
    // 笔记总数 = 卡片涂鸦 + AI对话
    fetchJSON<{ notes: unknown[]; chatNotes: unknown[] }>("/api/notes/list")
      .then((d) => { setNoteCount(d.notes.length); setAiNoteCount(d.chatNotes?.length ?? 0); })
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
          <div className="rounded-lg px-2 py-1 -mx-2">
            <div className="text-2xl font-bold">{passList.length + failList.length}</div>
            <div className="text-xs text-indigo-100">总反馈</div>
          </div>
          {noteCount > 0 && (
            <a href="/notes" className="rounded-lg px-2 py-1 -mx-2 hover:bg-white/10">
              <div className="text-2xl font-bold text-yellow-300">{noteCount + aiNoteCount}</div>
              <div className="text-xs text-yellow-200">笔记 →</div>
            </a>
          )}
        </div>
      </div>

      {/* 学习日历热力图 */}
      <div className="mb-5">
        <CalendarHeatmap />
      </div>

      {/* 设置入口 */}
      <div className="space-y-2">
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
