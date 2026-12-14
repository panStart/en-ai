import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type NoteItem = {
  tip_id: string;
  title: string;
  level: string;
  updated_at: string;
};

// 笔记独立页：列出所有做过涂鸦标记的语法卡片，点进去看单卡
export default function Notes() {
  const [notes, setNotes] = useState<NoteItem[] | null>(null);

  useEffect(() => {
    fetchJSON<{ notes: NoteItem[] }>("/api/notes/list").then((d) => setNotes(d.notes));
  }, []);

  const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD

  return (
    <main className="mx-auto max-w-md p-6">
      <a href="/profile" className="text-sm text-slate-400">← 返回</a>
      <h1 className="mt-2 text-xl font-bold text-slate-800">🖍 我的笔记</h1>
      <p className="mt-1 text-sm text-slate-500">用记号笔标记过的语法卡片。</p>

      {!notes ? (
        <div className="text-sm text-slate-400 py-4 text-center">加载中…</div>
      ) : notes.length === 0 ? (
        <div className="mt-4 rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
          还没有笔记——在学习卡片顶部点 ✏️ 画两笔试试
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {notes.map((n) => (
            <a
              key={n.tip_id}
              href={`/review?date=${today}&tip=${n.tip_id}`}
              className="w-full rounded-xl bg-white p-3 shadow-sm flex items-center justify-between text-left hover:bg-slate-50 active:bg-slate-100 transition-colors"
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
          ))}
        </div>
      )}
    </main>
  );
}
