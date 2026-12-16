import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type NoteItem = { tip_id: string; title: string; level: string; updated_at: string };

// 笔记页：卡片涂鸦笔记列表，左滑删除
export default function Notes() {
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    fetchJSON<{ notes: NoteItem[] }>("/api/notes/list").then((d) => setNotes(d.notes));
  }, []);

  const today = new Date().toLocaleDateString("sv-SE");

  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX; };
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

  const cancelOnOutside = (e: React.MouseEvent) => {
    if (!openId) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-del-btn]")) return;
    setOpenId(null);
  };

  return (
    <main className="mx-auto max-w-md p-6" onClickCapture={cancelOnOutside}>
      {!notes ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : notes.length === 0 ? (
        <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
          还没有笔记——学习卡片底部点 ✏️ 涂鸦
        </div>
      ) : (
        <div className="space-y-2">
          {notes.map((n) => (
            <div key={n.tip_id} className="relative overflow-hidden rounded-xl">
              <button
                data-del-btn
                onClick={() => removeCard(n.tip_id)}
                className="absolute inset-y-0 right-0 w-24 bg-red-500 text-white text-sm font-medium flex items-center justify-center"
              >
                删除
              </button>
              <a
                href={`/review?date=${today}&tip=${n.tip_id}`}
                onTouchStart={onTouchStart}
                onTouchEnd={(e) => onTouchEnd(e, n.tip_id)}
                className="relative flex items-center justify-between bg-white p-3 shadow-sm transition-transform"
                style={{ transform: openId === n.tip_id ? "translateX(-96px)" : "translateX(0)" }}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-700 truncate">
                    <span className="text-xs text-indigo-500 mr-1.5">{n.level}</span>
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-400">最近标记 {new Date(n.updated_at).toLocaleString("zh-CN")}</div>
                </div>
                <span className="text-xs text-slate-300 ml-2">查看 →</span>
              </a>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
