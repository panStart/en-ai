import { useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";

type NoteItem = {
  tip_id: string;
  title: string;
  level: string;
  updated_at: string;
};
type ChatNote = { id: number; content: string; created_at: string };

// 笔记独立页：列表项支持右滑露出删除按钮
export default function Notes() {
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [chatNotes, setChatNotes] = useState<ChatNote[]>([]);
  const [openId, setOpenId] = useState<string | null>(null); // 当前展开删除的项
  const [detail, setDetail] = useState<ChatNote | null>(null); // AI 笔记详情视图
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    fetchJSON<{ notes: NoteItem[]; chatNotes: ChatNote[] }>("/api/notes/list").then((d) => {
      setNotes(d.notes);
      setChatNotes(d.chatNotes ?? []);
    });
  }, []);

  // 删除 AI 对话笔记
  const removeChatNote = async (id: number) => {
    await fetchJSON(`/api/ai/notes/${id}`, { method: "DELETE" }).catch(() => {});
    setChatNotes((c) => c.filter((x) => x.id !== id));
  };

  const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD

  // 左滑露出删除（阈值 50px），右滑收起
  const onTouchStart = (e: React.TouchEvent) => {
    touchX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: React.TouchEvent, id: string) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (dx < -50) setOpenId(id); // 左滑 > 50px → 展开删除
    else if (dx > 50) setOpenId(null); // 右滑 → 收起
    touchX.current = null;
  };

  const remove = async (tipId: string) => {
    try {
      await fetchJSON(`/api/notes?tip_id=${tipId}`, { method: "DELETE" });
      setNotes((n) => (n ?? []).filter((x) => x.tip_id !== tipId));
      setOpenId(null);
    } catch {
      // 失败保持原状
    }
  };

  // 删除展开时：点击其他任何地方优先收起（拦截该次点击的跳转）
  const cancelOnOutside = (e: React.MouseEvent) => {
    if (!openId) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-del-btn]")) return; // 删除按钮本身放行
    e.preventDefault();
    e.stopPropagation();
    setOpenId(null);
  };

  return (
    <main className="mx-auto max-w-md p-6" onClickCapture={cancelOnOutside}>
      <p className="text-sm text-slate-500">标记过的语法卡片，右滑可删除。</p>

      {/* AI 对话笔记 */}
      {chatNotes.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium text-slate-400 mb-2">🤖 AI 对话笔记 ({chatNotes.length})</p>
          <div className="space-y-2">
            {chatNotes.map((c) => (
              <div
                key={c.id}
                onClick={() => setDetail(c)}
                className="rounded-xl bg-white p-3 shadow-sm active:bg-slate-50 cursor-pointer"
              >
                <div className="text-sm font-medium text-slate-700 line-clamp-2">
                  {c.content.replace(/[#*`\->\n]/g, " ").trim().slice(0, 50) || "（无内容）"}
                </div>
                <div className="text-xs text-slate-400 mt-1 flex items-center justify-between">
                  <span>{new Date(c.created_at).toLocaleString("zh-CN")}</span>
                  <span className="text-indigo-400">查看 →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 卡片涂鸦笔记 */}
      {!notes ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : notes.length === 0 ? (
        chatNotes.length === 0 && (
          <div className="mt-4 rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
            还没有笔记——卡片上点 ✏️ 涂鸦，AI 对话里点 🔖 收藏
          </div>
        )
      ) : (
        <div className="mt-4 space-y-2">
          {notes.map((n) => (
            <div key={n.tip_id} className="relative overflow-hidden rounded-xl">
              {/* 底层：删除按钮（右滑露出） */}
              <button
                data-del-btn
                onClick={() => remove(n.tip_id)}
                className="absolute inset-y-0 right-0 w-24 bg-red-500 text-white text-sm font-medium flex items-center justify-center"
              >
                删除
              </button>
              {/* 上层：内容（右滑位移） */}
              <a
                href={`/review?date=${today}&tip=${n.tip_id}`}
                onTouchStart={onTouchStart}
                onTouchEnd={(e) => onTouchEnd(e, n.tip_id)}
                className="relative flex items-center justify-between bg-white p-3 shadow-sm transition-transform"
                style={{
                  transform: openId === n.tip_id ? "translateX(-96px)" : "translateX(0)",
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-700 truncate">
                    <span className="text-xs text-indigo-500 mr-1.5">{n.level}</span>
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-400">
                    最近标记 {new Date(n.updated_at).toLocaleString("zh-CN")}
                  </div>
                </div>
                <span className="text-xs text-slate-300 ml-2">查看 →</span>
              </a>
            </div>
          ))}
        </div>
      )}
      {/* AI 笔记详情视图 */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-50 overflow-y-auto">
          <div className="mx-auto max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => setDetail(null)}
                className="text-sm text-slate-500"
              >
                ← 返回
              </button>
              <button
                onClick={async () => {
                  await removeChatNote(detail.id);
                  setDetail(null);
                }}
                className="text-sm text-red-400"
              >
                删除
              </button>
            </div>
            <div className="text-xs text-slate-400 mb-3">
              {new Date(detail.created_at).toLocaleString("zh-CN")}
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm text-sm text-slate-700 leading-relaxed">
              <Markdown>{detail.content}</Markdown>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
