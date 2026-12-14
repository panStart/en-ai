import { useEffect, useRef, useState } from "react";
import { fetchJSON } from "./api";

type NoteItem = {
  tip_id: string;
  title: string;
  level: string;
  updated_at: string;
};

// 笔记独立页：列表项支持右滑露出删除按钮
export default function Notes() {
  const [notes, setNotes] = useState<NoteItem[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // 当前展开删除的项
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    fetchJSON<{ notes: NoteItem[] }>("/api/notes/list").then((d) => setNotes(d.notes));
  }, []);

  const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD

  // 右滑露出删除（阈值 50px）
  const onTouchStart = (e: React.TouchEvent) => {
    touchX.current = e.touches[0].clientX;
    setOpenId(null); // 滑动开始先收起其他
  };
  const onTouchEnd = (e: React.TouchEvent, id: string) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (dx > 50) setOpenId(id); // 右滑 > 50px → 展开删除
    else if (dx < -50) setOpenId(null);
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

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-xl font-bold text-slate-800">🖍 我的笔记</h1>
      <p className="mt-1 text-sm text-slate-500">标记过的语法卡片，右滑可删除。</p>

      {!notes ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : notes.length === 0 ? (
        <div className="mt-4 rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
          还没有笔记——在学习卡片底部点 ✏️ 画两笔试试
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {notes.map((n) => (
            <div key={n.tip_id} className="relative overflow-hidden rounded-xl">
              {/* 底层：删除按钮（右滑露出） */}
              <button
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
    </main>
  );
}
