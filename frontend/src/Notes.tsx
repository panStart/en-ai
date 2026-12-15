import { useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";

type NoteItem = { tip_id: string; title: string; level: string; updated_at: string };
type ChatNote = { id: number; content: string; created_at: string };

// 笔记页：tab 切换（卡片涂鸦 / AI 对话），统一左滑删除样式
export default function Notes() {
  const [tab, setTab] = useState<"card" | "ai">("card");
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [chatNotes, setChatNotes] = useState<ChatNote[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ChatNote | null>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    fetchJSON<{ notes: NoteItem[]; chatNotes: ChatNote[] }>("/api/notes/list").then((d) => {
      setNotes(d.notes);
      setChatNotes(d.chatNotes ?? []);
    });
  }, []);

  const today = new Date().toLocaleDateString("sv-SE");

  const onTouchStart = (e: React.TouchEvent) => {
    touchX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: React.TouchEvent, id: string) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (dx < -50) setOpenId(id);
    else if (dx > 50) setOpenId(null);
    touchX.current = null;
  };

  const removeCard = async (tipId: string) => {
    await fetchJSON(`/api/notes?tip_id=${tipId}`, { method: "DELETE" }).catch(() => {});
    setNotes((n) => (n ?? []).filter((x) => x.tip_id !== tipId));
    setOpenId(null);
  };
  const removeChat = async (id: number) => {
    await fetchJSON(`/api/ai/notes/${id}`, { method: "DELETE" }).catch(() => {});
    setChatNotes((c) => c.filter((x) => x.id !== id));
    setOpenId(null);
  };

  const SwipeRow = ({
    id,
    onDelete,
    onClick,
    children,
  }: {
    id: string;
    onDelete: () => void;
    onClick?: () => void;
    children: React.ReactNode;
  }) => (
    <div className="relative overflow-hidden rounded-xl">
      <button
        data-del-btn
        onClick={onDelete}
        className="absolute inset-y-0 right-0 w-24 bg-red-500 text-white text-sm font-medium flex items-center justify-center"
      >
        删除
      </button>
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={(e) => onTouchEnd(e, id)}
        onClick={onClick}
        className="relative flex items-center justify-between bg-white p-3 shadow-sm transition-transform cursor-pointer"
        style={{ transform: openId === id ? "translateX(-96px)" : "translateX(0)" }}
      >
        {children}
      </div>
    </div>
  );

  // 点击任意地方收起左滑删除
  const cancelOnOutside = (e: React.MouseEvent) => {
    if (!openId) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-del-btn]")) return;
    setOpenId(null);
  };

  return (
    <main className="mx-auto max-w-md p-6" onClickCapture={cancelOnOutside}>
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => { setTab("card"); setOpenId(null); }}
          className={`flex-1 rounded-lg py-2 text-sm font-medium ${tab === "card" ? "bg-indigo-500 text-white" : "bg-white text-slate-500 shadow-sm"}`}
        >
          🖍 卡片笔记 ({notes?.length ?? 0})
        </button>
        <button
          onClick={() => { setTab("ai"); setOpenId(null); }}
          className={`flex-1 rounded-lg py-2 text-sm font-medium ${tab === "ai" ? "bg-indigo-500 text-white" : "bg-white text-slate-500 shadow-sm"}`}
        >
          🤖 AI 笔记 ({chatNotes.length})
        </button>
      </div>

      {tab === "card" && (
        !notes ? (
          <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
        ) : notes.length === 0 ? (
          <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
            还没有卡片笔记——学习卡片底部点 ✏️ 涂鸦
          </div>
        ) : (
          <div className="space-y-2">
            {notes.map((n) => (
              <SwipeRow key={n.tip_id} id={n.tip_id} onDelete={() => removeCard(n.tip_id)} onClick={() => (window.location.href = `/review?date=${today}&tip=${n.tip_id}`)}>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-700 truncate">
                    <span className="text-xs text-indigo-500 mr-1.5">{n.level}</span>
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-400">最近标记 {new Date(n.updated_at).toLocaleString("zh-CN")}</div>
                </div>
                <span className="text-xs text-slate-300 ml-2">查看 →</span>
              </SwipeRow>
            ))}
          </div>
        )
      )}

      {tab === "ai" && (
        chatNotes.length === 0 ? (
          <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
            还没有 AI 笔记——AI 对话里点 🔖 收藏
          </div>
        ) : (
          <div className="space-y-2">
            {chatNotes.map((c) => (
              <SwipeRow key={c.id} id={String(c.id)} onDelete={() => removeChat(c.id)} onClick={() => setDetail(c)}>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-700 line-clamp-2">
                    {c.content.replace(/[#*`>\-\n]/g, " ").trim().slice(0, 50) || "（无内容）"}
                  </div>
                  <div className="text-xs text-slate-400">{new Date(c.created_at).toLocaleString("zh-CN")}</div>
                </div>
                <span className="text-xs text-slate-300 ml-2">查看 →</span>
              </SwipeRow>
            ))}
          </div>
        )
      )}

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-50 overflow-y-auto" onClick={() => setDetail(null)}>
          <header className="sticky top-0 bg-white border-b border-slate-200 z-10">
            <div className="mx-auto max-w-md px-4 h-12 flex items-center gap-3">
              <button onClick={() => setDetail(null)} className="w-8 h-8 -ml-1 flex items-center justify-center text-xl text-slate-600">←</button>
              <h1 className="text-base font-bold text-slate-800">卡片详情</h1>
            </div>
          </header>
          <div className="mx-auto max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs text-slate-400 mb-3">{new Date(detail.created_at).toLocaleString("zh-CN")}</div>
            <div className="rounded-xl bg-white p-4 shadow-sm text-sm text-slate-700 leading-relaxed">
              <Markdown>{detail.content}</Markdown>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
