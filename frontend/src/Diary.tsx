import { useEffect, useRef, useState } from "react";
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
type WeekGroup = {
  weekStart: string; // 周一
  weekEnd: string; // 周日
  diaries: DiaryListItem[];
  summary: string | null; // 缓存的周总结
};

const MOODS = ["😊", "😌", "😐", "😫", "😤"];

// ISO 周数（第 N 周）
function isoWeek(dateStr: string): number {
  const d = new Date(dateStr + "T00:00:00Z");
  const day = (d.getUTCDay() + 6) % 7; // 周一=0
  d.setUTCDate(d.getUTCDate() - day + 3); // 移到本周四（ISO 周定义锚点）
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const firstDay = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDay + 3);
  return 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
}

// 计算某日期所在周的周一（周一为一周起点）
function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  const day = d.getUTCDay(); // 0=周日
  const diff = day === 0 ? 6 : day - 1;
  const monday = new Date(d.getTime() - diff * 24 * 3600 * 1000);
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, "0")}-${String(monday.getUTCDate()).padStart(2, "0")}`;
}
function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  const t = new Date(d.getTime() + n * 24 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

export default function Diary() {
  const [view, setView] = useState<"list" | "week" | "write">("list");
  const [list, setList] = useState<DiaryListItem[]>([]);
  const [detail, setDetail] = useState<DiaryDetail | null>(null);
  const [weeks, setWeeks] = useState<WeekGroup[]>([]);
  // 周详情态
  const [week, setWeek] = useState<WeekGroup | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  // 写作态
  const [writeDate, setWriteDate] = useState("");
  const [content, setContent] = useState("");
  const [mood, setMood] = useState("");
  const [saving, setSaving] = useState(false);
  // AI 评价态
  const [analyzing, setAnalyzing] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [msg, setMsg] = useState("");
  // 评价历史版本
  const [history, setHistory] = useState<Array<{ id: number; content: string; guidance: string; created_at: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<number | null>(null); // 查看的历史版本 id
  // 富文本
  const [preview, setPreview] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // 插入格式到光标处（有选中则包裹选中）
  const insertMd = (before: string, after = "", block = false) => {
    const ta = taRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = content.slice(start, end);
    let inserted: string;
    if (block) {
      inserted = before + (selected || "内容");
    } else {
      inserted = before + (selected || "文本") + after;
    }
    const next = content.slice(0, start) + inserted + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + inserted.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  // 三色：重点红 / 高亮黄 / 标记蓝
  const COLORS = [
    { name: "重点", hex: "#e11d48", cls: "bg-rose-500" },
    { name: "高亮", hex: "#d97706", cls: "bg-amber-500" },
    { name: "标记", hex: "#2563eb", cls: "bg-blue-500" },
  ];
  const insertColor = (hex: string) => {
    insertMd(`<span style="color:${hex}">`, "</span>");
  };

  const today = new Date().toLocaleDateString("sv-SE");

  // 加载全部日记 → 按周分组
  const loadList = () => {
    fetchJSON<{ diaries: DiaryListItem[] }>("/api/diaries")
      .then((d) => {
        setList(d.diaries);
        // 按周一分组
        const map = new Map<string, DiaryListItem[]>();
        d.diaries.forEach((item) => {
          const ws = mondayOf(item.date);
          if (!map.has(ws)) map.set(ws, []);
          map.get(ws)!.push(item);
        });
        const groups: WeekGroup[] = [...map.entries()]
          .map(([weekStart, diaries]) => ({
            weekStart,
            weekEnd: addDays(weekStart, 6),
            diaries,
            summary: null,
          }))
          .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)); // 新周在前
        setWeeks(groups);
      })
      .catch(() => {});
  };
  useEffect(loadList, []);

  // 打开某天详情
  const openDate = async (date: string) => {
    setMsg("");
    try {
      const d = await fetchJSON<{ diary: DiaryDetail }>(`/api/diaries/${date}`);
      setDetail(d.diary);
      setContent(d.diary.content);
      setMood(d.diary.mood);
      setWriteDate(date);
      setGuidance("");
    } catch {
      setDetail(null);
      setContent("");
      setMood("");
      setWriteDate(date);
    }
    // 拉该天的 AI 评价历史
    fetchJSON<{ analyses: typeof history }>(`/api/diaries/${date}/analyses`)
      .then((r) => setHistory(r.analyses))
      .catch(() => setHistory([]));
    setShowHistory(false);
    setViewingVersion(null);
    setPreview(false);
    setView("write");
  };

  // 打开周详情（带出周总结缓存）
  const openWeek = async (w: WeekGroup) => {
    try {
      const r = await fetchJSON<{ summary: string | null }>(
        `/api/diaries/week-summary?week_start=${w.weekStart}`
      );
      setWeek({ ...w, summary: r.summary });
    } catch {
      setWeek(w);
    }
    setView("week");
  };

  // 生成/重新生成周总结（真实调用 LLM）
  const summarizeWeek = async () => {
    if (!week) return;
    setSummarizing(true);
    try {
      const r = await fetchJSON<{ summary: string }>("/api/diaries/week-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week_start: week.weekStart }),
      });
      setWeek((w) => (w ? { ...w, summary: r.summary } : w));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "生成失败");
    } finally {
      setSummarizing(false);
    }
  };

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
      setViewingVersion(null);
      loadList();
      // 刷新历史版本
      fetchJSON<{ analyses: typeof history }>(`/api/diaries/${writeDate}/analyses`)
        .then((r) => setHistory(r.analyses))
        .catch(() => {});
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "AI 评价失败");
    } finally {
      setAnalyzing(false);
    }
  };

  // ---------- 列表视图（今天入口 + 周归档卡） ----------
  if (view === "list") {
    const todayItem = list.find((d) => d.date === today);
    return (
      <div className="fixed inset-0 flex flex-col bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50">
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
                  {todayItem ? "📖 今天的日记" : "✏️ 写今天的日记"}
                </span>
                <span className="text-2xl">{todayItem?.mood || "📔"}</span>
              </div>
              <p className="text-indigo-100 text-sm mt-1 text-left">
                {todayItem?.preview ?? "记录今天，让 AI 给你一份评价"}
              </p>
            </button>

            {/* 周归档卡 */}
            {weeks.length === 0 ? (
              <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
                还没有日记，写下第一篇吧
              </div>
            ) : (
              <div className="space-y-3">
                {weeks.map((w) => (
                  <button
                    key={w.weekStart}
                    onClick={() => openWeek(w)}
                    className="w-full rounded-2xl bg-white p-4 shadow-sm text-left active:bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-700">
                        🗓 第{isoWeek(w.weekStart)}W（{w.weekStart.slice(5)}~{w.weekEnd.slice(5)}）
                      </span>
                      <span className="text-xs text-slate-400">{w.diaries.length} 篇 →</span>
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      {w.summary ? (
                        <span className="text-xs bg-emerald-50 text-emerald-600 rounded-full px-2 py-0.5">
                          🤖 AI 已总结
                        </span>
                      ) : (
                        <span className="text-xs bg-slate-100 text-slate-400 rounded-full px-2 py-0.5">
                          待 AI 总结
                        </span>
                      )}
                      {w.summary && (
                        <span className="text-xs text-slate-400 truncate flex-1">
                          {w.summary.replace(/[#*`>\n]/g, " ").slice(0, 30)}…
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ---------- 周详情视图（AI 总结 + 一周归档） ----------
  if (view === "week" && week) {
    return (
      <div className="fixed inset-0 flex flex-col bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50">
        <NavHeader title={`${week.weekStart.slice(5)} ~ ${week.weekEnd.slice(5)}`} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md p-4 pb-24">
            {/* AI 周总结 */}
            {week.summary ? (
              <div className="rounded-2xl bg-white p-4 shadow-sm mb-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-bold text-slate-700">🤖 本周总结</p>
                  <button
                    onClick={summarizeWeek}
                    disabled={summarizing}
                    className="text-xs text-indigo-400"
                  >
                    {summarizing ? "生成中…" : "🔄 重新生成"}
                  </button>
                </div>
                <div className="text-sm text-slate-600 leading-relaxed">
                  <Markdown>{week.summary}</Markdown>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-white p-6 shadow-sm text-center mb-4">
                <p className="text-slate-400 text-sm mb-3">本周还没有 AI 总结</p>
                <button
                  onClick={summarizeWeek}
                  disabled={summarizing}
                  className="rounded-lg bg-indigo-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
                >
                  {summarizing ? "🤖 生成中…" : "🤖 生成本周总结"}
                </button>
              </div>
            )}

            {/* 一周归档 */}
            <p className="text-xs font-medium text-slate-400 mb-2">本周归档（{week.diaries.length} 篇）</p>
            <div className="space-y-2">
              {week.diaries.map((d) => (
                <button
                  key={d.date}
                  onClick={() => openDate(d.date)}
                  className="w-full rounded-xl bg-white p-3 shadow-sm text-left active:bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700">
                      {d.date} {d.mood}
                    </span>
                    {!!d.has_analysis && <span className="text-xs text-indigo-400">🤖 已评价</span>}
                  </div>
                  <p className="text-xs text-slate-400 mt-1 truncate">{d.preview}</p>
                </button>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------- 写作/详情视图（无返回按钮） ----------
  return (
    <div className="fixed inset-0 flex flex-col bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50">
      <NavHeader title={writeDate === today ? "今天的日记" : `${writeDate} 的日记`} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-md p-4 pb-24">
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

          {/* 富文本工具栏（日记专用：标题/加粗/三色/列表/删除线） */}
          <div className="flex gap-1.5 mb-2 items-center flex-wrap">
            <button onClick={() => insertMd("## ", "", true)} title="标题" className="w-9 h-9 rounded-xl bg-white shadow-sm text-sm font-bold text-slate-700 active:scale-95">H</button>
            <button onClick={() => insertMd("**", "**")} title="加粗" className="w-9 h-9 rounded-xl bg-white shadow-sm text-sm font-bold text-slate-700 active:scale-95">B</button>
            <button onClick={() => insertMd("~~", "~~")} title="删除线" className="w-9 h-9 rounded-xl bg-white shadow-sm text-sm text-slate-700 line-through active:scale-95">S</button>
            <button onClick={() => insertMd("- ", "", true)} title="列表" className="w-9 h-9 rounded-xl bg-white shadow-sm text-slate-700 active:scale-95">•</button>
            <div className="w-px h-6 bg-slate-200 mx-0.5" />
            {COLORS.map((c) => (
              <button
                key={c.hex}
                onClick={() => insertColor(c.hex)}
                title={`${c.name}色`}
                className={`w-9 h-9 rounded-xl ${c.cls} shadow-sm text-white text-sm font-bold active:scale-95`}
              >
                A
              </button>
            ))}
            <button
              onClick={() => setPreview(!preview)}
              className={`ml-auto px-4 h-9 rounded-xl text-xs font-medium active:scale-95 ${preview ? "bg-indigo-500 text-white" : "bg-white text-slate-500 shadow-sm"}`}
            >
              {preview ? "编辑" : "预览"}
            </button>
          </div>

          {preview ? (
            <div className="w-full rounded-xl bg-white p-4 shadow-sm text-sm leading-relaxed min-h-[180px]">
              {content.trim() ? <Markdown>{content}</Markdown> : <p className="text-slate-300">还没有内容</p>}
            </div>
          ) : (
            <textarea
              ref={taRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="今天过得怎么样？写点什么吧…"
              rows={8}
              className="w-full rounded-xl bg-white p-4 text-sm leading-relaxed shadow-sm outline-none focus:ring-2 focus:ring-indigo-200 resize-none"
            />
          )}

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
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-bold text-slate-700">🤖 AI 评价</p>
                    {history.length > 1 && (
                      <button
                        onClick={() => setShowHistory(!showHistory)}
                        className="text-xs text-indigo-400"
                      >
                        🕘 历史版本 ({history.length}) {showHistory ? "▲" : "▼"}
                      </button>
                    )}
                  </div>

                  {/* 历史版本列表 */}
                  {showHistory && (
                    <div className="mb-3 space-y-1">
                      {history.map((h, i) => (
                        <button
                          key={h.id}
                          onClick={() => setViewingVersion(viewingVersion === h.id ? null : h.id)}
                          className={`w-full text-left rounded-lg px-3 py-2 text-xs ${
                            viewingVersion === h.id
                              ? "bg-indigo-50 text-indigo-600"
                              : "bg-slate-50 text-slate-500"
                          }`}
                        >
                          <span className="font-medium">{i === 0 ? "最新" : `第 ${history.length - i} 版`}</span>
                          <span className="text-slate-400 ml-2">{new Date(h.created_at).toLocaleString("zh-CN")}</span>
                          {h.guidance && <span className="text-slate-400 ml-2 truncate">· 方向：{h.guidance.slice(0, 20)}</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="text-sm text-slate-600 leading-relaxed">
                    <Markdown>
                      {viewingVersion
                        ? history.find((h) => h.id === viewingVersion)?.content ?? detail.ai_analysis
                        : detail.ai_analysis}
                    </Markdown>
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
