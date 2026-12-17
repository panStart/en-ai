import { useEffect, useState } from "react";
import { Markdown } from "./Markdown";
import { fetchJSON } from "./api";
import NavHeader from "./NavHeader";

type DiaryListItem = {
  date: string;
  mood: string;
  preview: string;
  has_analysis: number;
};
type DiaryDetail = {
  date: string;
  content: string;
  mood: string;
  ai_analysis: string | null;
};

const MOODS = ["😊", "😌", "😐", "😫", "😤"];

// 日记模块：列表 + 写作 + AI 评价（当前分析 + 对以后的影响，支持补充方向迭代）
export default function Diary() {
  const [view, setView] = useState<"list" | "write">("list");
  const [list, setList] = useState<DiaryListItem[]>([]);
  const [detail, setDetail] = useState<DiaryDetail | null>(null);
  // 写作态
  const [writeDate, setWriteDate] = useState("");
  const [content, setContent] = useState("");
  const [mood, setMood] = useState("");
  const [saving, setSaving] = useState(false);
  // AI 评价态
  const [analyzing, setAnalyzing] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [msg, setMsg] = useState("");

  const today = new Date().toLocaleDateString("sv-SE");

  const loadList = () => {
    const month = today.slice(0, 7);
    fetchJSON<{ diaries: DiaryListItem[] }>(`/api/diaries?month=${month}`)
      .then((d) => setList(d.diaries))
      .catch(() => {});
  };
  useEffect(loadList, []);

  // 打开某天（有日记 → 详情；没有 → 写作）
  const openDate = async (date: string) => {
    setMsg("");
    try {
      const d = await fetchJSON<{ diary: DiaryDetail }>(`/api/diaries/${date}`);
      setDetail(d.diary);
      setView("write");
      setContent(d.diary.content);
      setMood(d.diary.mood);
      setWriteDate(date);
      setGuidance("");
    } catch {
      setDetail(null);
      setContent("");
      setMood("");
      setWriteDate(date);
      setView("write");
    }
  };

  // 保存（UPSERT，覆盖时清空旧评价）
  const save = async () => {
    if (!content.trim()) {
      setMsg("写点什么再保存吧");
      return;
    }
    setSaving(true);
    setMsg("");
    try {
      await fetchJSON("/api/diaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: writeDate, content, mood }),
      });
      // 保存后立刻重新打开详情（拿到新的 updated 状态）
      const d = await fetchJSON<{ diary: DiaryDetail }>(`/api/diaries/${writeDate}`);
      setDetail(d.diary);
      loadList();
      setMsg("已保存 ✓");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  // AI 评价（首次 / 带方向迭代）
  const analyze = async () => {
    setAnalyzing(true);
    setMsg("");
    try {
      const r = await fetchJSON<{ analysis: string }>(`/api/diaries/${writeDate}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guidance: guidance.trim() || undefined }),
      });
      setDetail((d) => (d ? { ...d, ai_analysis: r.analysis } : d));
      setGuidance("");
      loadList();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "AI 评价失败");
    } finally {
      setAnalyzing(false);
    }
  };

  // ---------- 列表视图 ----------
  if (view === "list") {
    return (
      <div className="fixed inset-0 flex flex-col bg-slate-50">
        <NavHeader title="日记本" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md p-4 pb-24">
            {/* 今天入口 */}
            <button
              onClick={() => openDate(today)}
              className="w-full rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-5 text-white shadow-md mb-4 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">
                  {list.some((d) => d.date === today) ? "📖 今天的日记" : "✏️ 写今天的日记"}
                </span>
                <span className="text-2xl">{list.find((d) => d.date === today)?.mood || "📔"}</span>
              </div>
              <p className="text-indigo-100 text-sm mt-1 text-left">
                {list.find((d) => d.date === today)?.preview ?? "记录今天，让 AI 给你一份评价"}
              </p>
            </button>

            {/* 本月日记列表 */}
            <p className="text-xs font-medium text-slate-400 mb-2">{today.slice(0, 7)} 的日记</p>
            {list.length === 0 ? (
              <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
                本月还没有日记
              </div>
            ) : (
              <div className="space-y-2">
                {list
                  .filter((d) => d.date !== today)
                  .map((d) => (
                    <button
                      key={d.date}
                      onClick={() => openDate(d.date)}
                      className="w-full rounded-xl bg-white p-3 shadow-sm text-left active:bg-slate-50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-slate-700">
                          {d.date} {d.mood}
                        </span>
                        {!!d.has_analysis && (
                          <span className="text-xs text-indigo-400">🤖 已评价</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 truncate">{d.preview}</p>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ---------- 写作/详情视图 ----------
  return (
    <div className="fixed inset-0 flex flex-col bg-slate-50">
      <NavHeader title={writeDate === today ? "今天的日记" : `${writeDate} 的日记`} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-md p-4 pb-24">
          <button
            onClick={() => { setView("list"); loadList(); }}
            className="text-sm text-slate-400 mb-3"
          >
            ← 日记列表
          </button>

          {/* 心情选择 */}
          <div className="flex gap-2 mb-3">
            {MOODS.map((m) => (
              <button
                key={m}
                onClick={() => setMood(mood === m ? "" : m)}
                className={`w-10 h-10 rounded-full text-xl flex items-center justify-center transition-colors ${
                  mood === m ? "bg-indigo-100 scale-110" : "bg-white shadow-sm"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* 正文编辑 */}
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="今天过得怎么样？写点什么吧…"
            rows={8}
            className="w-full rounded-xl bg-white p-4 text-sm leading-relaxed shadow-sm outline-none focus:ring-2 focus:ring-indigo-200 resize-none"
          />

          {/* 保存 */}
          <button
            onClick={save}
            disabled={saving}
            className="w-full rounded-lg bg-indigo-500 py-3 mt-3 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            {saving ? "保存中…" : "保存"}
          </button>
          {msg && <p className="mt-2 text-xs text-center text-slate-500">{msg}</p>}

          {/* AI 评价区 */}
          {detail && (
            <div className="mt-5">
              {detail.ai_analysis ? (
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-sm font-bold text-slate-700 mb-2">🤖 AI 评价</p>
                  <div className="text-sm text-slate-600 leading-relaxed">
                    <Markdown>{detail.ai_analysis}</Markdown>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white p-6 shadow-sm text-center">
                  <p className="text-slate-400 text-sm mb-3">还没有 AI 评价</p>
                  <button
                    onClick={analyze}
                    disabled={analyzing}
                    className="rounded-lg bg-indigo-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
                  >
                    {analyzing ? "🤖 分析中…" : "🤖 让 AI 评价这篇日记"}
                  </button>
                </div>
              )}

              {/* 迭代：补充调整方向重新生成（已有评价时显示） */}
              {detail.ai_analysis && (
                <div className="mt-3 rounded-2xl bg-indigo-50/60 p-4">
                  <p className="text-xs font-medium text-indigo-500 mb-2">
                    💬 不满意？补充方向，重新生成评价
                  </p>
                  <textarea
                    value={guidance}
                    onChange={(e) => setGuidance(e.target.value)}
                    placeholder="例如：多分析我的情绪变化 / 从工作角度展开 / 建议更具体一些…"
                    rows={2}
                    className="w-full rounded-lg bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-200 resize-none"
                  />
                  <button
                    onClick={analyze}
                    disabled={analyzing || !guidance.trim()}
                    className="w-full rounded-lg bg-indigo-500 py-2.5 mt-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-40"
                  >
                    {analyzing ? "🤖 重新生成中…" : "🔄 按新方向重新生成"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
