import { useEffect, useState } from "react";
import { fetchJSON, clearToken } from "./api";

export default function Profile() {
  const [username, setUsername] = useState("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [noteCount, setNoteCount] = useState(0); // 卡片涂鸦笔记数

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me").then((d) => setUsername(d.username));
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=100").then((d) => setReviews(d.records));
    // 笔记总数 = 卡片涂鸦 + AI对话
    fetchJSON<{ notes: unknown[] }>("/api/notes/list")
      .then((d) => setNoteCount(d.notes.length))
      .catch(() => {});
  }, []);

  const passList = reviews?.filter((r) => r.result === "pass") ?? [];
  const failList = reviews?.filter((r) => r.result === "fail") ?? [];

  return (
    <div className="mx-auto max-w-md px-4 py-6">
      {/* 用户卡 */}
      <div className="rounded-3xl bg-gradient-to-br from-indigo-500 to-purple-600 p-5 text-white shadow-md mb-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{username || "我的"}</h2>
          <button
            onClick={() => { clearToken(); window.location.href = "/login"; }}
            className="text-xs text-indigo-100 hover:text-white"
          >
            退出登录
          </button>
        </div>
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
