import { useEffect, useState } from "react";
import { Markdown } from "./Markdown";
import { CalendarHeatmap } from "./Calendar";
import { fetchJSON, clearToken } from "./api";
import type { Tip } from "./types";

type Review = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  result: string;
  created_at: string;
};

type PushRecord = {
  tip_id: string;
  tip_title: string;
  push_date: string;
  push_slot: number;
  created_at: string;
};

export default function Profile() {
  const [username, setUsername] = useState("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [pushes, setPushes] = useState<PushRecord[] | null>(null);
  const [tab, setTab] = useState<"pass" | "fail">("pass");
  const [viewTip, setViewTip] = useState<Tip | null | undefined>(undefined);

  useEffect(() => {
    fetchJSON<{ username: string }>("/api/me").then((d) => setUsername(d.username));
    fetchJSON<{ records: Review[] }>("/api/reviews?limit=100").then((d) => setReviews(d.records));
    fetchJSON<{ records: PushRecord[] }>("/api/push-records?limit=30").then((d) => setPushes(d.records));
  }, []);

  // 点记录查看语法卡
  const openTip = async (tipId: string) => {
    setViewTip(null);
    const tip = await fetchJSON<Tip>(`/api/tip-by-id?id=${tipId}`);
    setViewTip(tip);
  };

  const passList = reviews?.filter((r) => r.result === "pass") ?? [];
  const failList = reviews?.filter((r) => r.result === "fail") ?? [];

  return (
    <div className="mx-auto max-w-md px-4 py-5 pb-24">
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
          <div>
            <div className="text-2xl font-bold">{passList.length}</div>
            <div className="text-xs text-indigo-100">通过</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{failList.length}</div>
            <div className="text-xs text-indigo-100">需复习</div>
          </div>
          <div>
            <div className="text-2xl font-bold">{passList.length + failList.length}</div>
            <div className="text-xs text-indigo-100">总反馈</div>
          </div>
        </div>
      </div>

      {/* 学习日历热力图 */}
      <div className="mb-5">
        <CalendarHeatmap />
      </div>

      {/* 学习反馈：两个小菜单（通过 / 需要再复习） */}
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => setTab("pass")}
          className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
            tab === "pass" ? "bg-emerald-500 text-white" : "bg-white text-slate-500 shadow-sm"
          }`}
        >
          ✓ 通过 ({passList.length})
        </button>
        <button
          onClick={() => setTab("fail")}
          className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
            tab === "fail" ? "bg-amber-500 text-white" : "bg-white text-slate-500 shadow-sm"
          }`}
        >
          ↻ 需要再复习 ({failList.length})
        </button>
      </div>

      {/* 当前 tab 的记录列表 */}
      {!reviews ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : (tab === "pass" ? passList : failList).length === 0 ? (
        <div className="rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm mb-5">
          暂无{tab === "pass" ? "通过" : "需复习"}记录
        </div>
      ) : (
        <div className="space-y-2 mb-5">
          {(tab === "pass" ? passList : failList).map((r, i) => (
            <button
              key={i}
              onClick={() => openTip(r.tip_id)}
              className="w-full rounded-xl bg-white p-3 shadow-sm flex items-center justify-between text-left hover:bg-slate-50 active:bg-slate-100 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-700 truncate">{r.tip_title}</div>
                <div className="text-xs text-slate-400">{new Date(r.created_at).toLocaleString("zh-CN")}</div>
              </div>
              <span className="text-xs text-slate-300 ml-2">点击查看 →</span>
            </button>
          ))}
        </div>
      )}

      {/* 推送记录 */}
      <h3 className="text-sm font-bold text-slate-700 mb-2">推送记录</h3>
      {!pushes ? (
        <div className="text-sm text-slate-400 py-4">加载中…</div>
      ) : pushes.length === 0 ? (
        <div className="rounded-xl bg-white p-4 text-sm text-slate-400 text-center shadow-sm mb-5">
          暂无推送记录
        </div>
      ) : (
        <div className="space-y-2 mb-5">
          {pushes.map((r, i) => (
            <button
              key={i}
              onClick={() => openTip(r.tip_id)}
              className="w-full rounded-xl bg-white p-3 shadow-sm flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
            >
              <div className="text-sm font-medium text-slate-700 truncate">{r.tip_title}</div>
              <div className="text-xs text-slate-400 ml-2">{r.push_date}</div>
            </button>
          ))}
        </div>
      )}

      {/* 设置入口 */}
      <a href="/admin" className="block rounded-xl bg-white p-4 shadow-sm text-sm text-slate-600 text-center hover:bg-slate-50">
        ⚙ 推送设置
      </a>

      {/* 语法卡查看弹窗 */}
      {viewTip !== undefined && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40"
          onClick={() => setViewTip(undefined)}
        >
          <div
            className="w-full max-w-md max-h-[80vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {viewTip === null ? (
              <div className="p-8 text-center text-sm text-slate-400">加载中…</div>
            ) : (
              <>
                <div className="px-5 pt-4 flex items-center justify-between">
                  <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
                    {viewTip.level}
                  </span>
                  <button onClick={() => setViewTip(undefined)} className="text-slate-400 text-lg leading-none">×</button>
                </div>
                <h3 className="px-5 pt-2 text-xl font-bold text-slate-800">{viewTip.title}</h3>
                <div className="px-5 py-4">
                  <Markdown>{viewTip.content}</Markdown>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
