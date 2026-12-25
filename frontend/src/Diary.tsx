import { useEffect, useState } from "react";
import RichEditor from "./RichEditor";
import AnalysisView from "./AnalysisView";
import WeeklyAnalysisView from "./WeeklyAnalysisView";
import { ListSkeleton } from "./Skeleton";
import { fetchJSON } from "./api";
import NavHeader from "./NavHeader";

// 梦游写作模板占位（暗纹）：引导记录事实/情绪/想法/行为/观察
const DIARY_PLACEHOLDER = `1. 事实：今天发生了什么（1-3件，具体到人/事/行为）
2. 情绪/能量：情绪词 + 强度0-10 + 能量高/中/低
3. 想法/反应：我当时怎么想的（尽量写原话）
4. 行为/结果：我做了什么、没做什么、结果如何
5. 自我观察：我注意到自己什么（一个模式/矛盾/选择）
可选：
6. 关系/边界：和伴侣/同事/家人互动中的需求或边界
7. 目标进展：职业成长/心情/生活推进或卡点
8. 明日一件事：只写1件最小行动`;

type DiaryListItem = {
  date: string;
  mood: string;
  preview: string;
  has_analysis: number;
  rq_score: number | null;
  is_draft?: boolean;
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
  summaryVersion: number | null; // 周总结所用提示词版本（0=默认）
};

const MOODS = ["😊", "😌", "😐", "😫", "😤"];

// 保存成功梦境粒子反馈（从按钮中心散出 8 个小点，动画结束自动移除）
function spawnDreamParticles() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const btn = document.querySelector("[data-save-btn]") as HTMLElement | null;
  const rect = btn?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight - 100;
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:9999;";
  document.body.appendChild(container);
  const colors = ["#7C8CE8", "#B8A9E8", "#F5EFE6", "#8B9BE8", "#7C8CE8", "#B8A9E8", "#F5EFE6", "#8B9BE8"];
  for (let i = 0; i < 8; i++) {
    const p = document.createElement("span");
    const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.5;
    const dist = 30 + Math.random() * 30;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 20;
    const size = 4 + Math.random() * 4;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-radius:50%;background:${colors[i]};opacity:1;transition:transform 0.7s cubic-bezier(0.25,0.8,0.25,1),opacity 0.7s ease-out;`;
    container.appendChild(p);
    requestAnimationFrame(() => {
      p.style.transform = `translate(${dx}px,${dy}px) scale(0.3)`;
      p.style.opacity = "0";
    });
  }
  setTimeout(() => container.remove(), 800);
}

// 列表预览去 HTML 标签（含被截断的未闭合标签，如 "<div><span style=..." 残片）
function stripHtml(html: string | undefined): string {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, " ") // 完整标签
    .replace(/<[^>]*$/g, " ") // 截断在标签中间的残片
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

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

// 日期偏移（±N 天），返回 YYYY-MM-DD
function shiftDate(dateStr: string, offset: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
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
  const [saved, setSaved] = useState(false); // 已保存态
  const [draftSaved, setDraftSaved] = useState(false); // 草稿自动保存提示
  // AI 评价态
  const [analyzing, setAnalyzing] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [msg, setMsg] = useState("");
  // 评价历史版本
  const [history, setHistory] = useState<Array<{ id: number; content: string; guidance: string; prompt_version: number; created_at: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<number | null>(null); // 查看的历史版本 id


  const today = new Date().toLocaleDateString("sv-SE");

  // 自动草稿保存（防抖 800ms，写 localStorage，防止意外丢失）
  useEffect(() => {
    if (!writeDate || !content.trim()) return;
    setDraftSaved(false);
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(`mengxiang-draft-${writeDate}`, content);
        setDraftSaved(true);
        setTimeout(() => setDraftSaved(false), 2000);
      } catch { /* localStorage 满/禁用时静默 */ }
    }, 800);
    return () => clearTimeout(timer);
  }, [content, writeDate]);

  // 加载全部梦游 → 按周分组 → 批量拉取每周总结状态
  const loadList = () => {
    fetchJSON<{ diaries: DiaryListItem[] }>("/api/diaries")
      .then(async (d) => {
        // 扫描本地草稿（自动暂存在 localStorage、尚未保存到服务器的日期）→ 列表也展示，避免"写了但看不到"
        const draftItems: DiaryListItem[] = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k || !k.startsWith("mengxiang-draft-")) continue;
            const date = k.slice("mengxiang-draft-".length);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
            if (d.diaries.some((x) => x.date === date)) continue; // 服务器已有正本
            const draft = localStorage.getItem(k) ?? "";
            const text = stripHtml(draft);
            if (!text) continue;
            draftItems.push({ date, mood: "", preview: text.slice(0, 80), has_analysis: 0, rq_score: null, is_draft: true });
          }
        } catch { /* localStorage 不可用 */ }
        const all = [...d.diaries, ...draftItems].sort((a, b) => (a.date < b.date ? 1 : -1));
        setList(all);
        // 按周一分组
        const map = new Map<string, DiaryListItem[]>();
        all.forEach((item) => {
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
            summaryVersion: null,
          }))
          .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)); // 新周在前
        // 批量拉取各周的 summary 状态（让列表卡显示"已总结/待总结"）
        await Promise.all(
          groups.map(async (g) => {
            try {
              const r = await fetchJSON<{ summary: string | null; prompt_version: number | null }>(
                `/api/diaries/week-summary?week_start=${g.weekStart}`
              );
              g.summary = r.summary;
              g.summaryVersion = r.prompt_version;
            } catch {
              // 忽略单周失败
            }
          })
        );
        setWeeks(groups);
      })
      .catch(() => {});
  };
  useEffect(loadList, []);
  // URL ?date= 直达某天（工作台热力图点进来）
  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("date");
    if (d) openDate(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 打开某天详情
  const openDate = async (date: string) => {
    setMsg("");
    try {
      const d = await fetchJSON<{ diary: DiaryDetail }>(`/api/diaries/${date}`);
      setDetail(d.diary);
      // 若日记内容为空但有草稿，恢复草稿
      const draft = localStorage.getItem(`mengxiang-draft-${date}`);
      setContent(d.diary.content || draft || "");
      setMood(d.diary.mood);
      setWriteDate(date);
      setGuidance("");
    } catch {
      setDetail(null);
      // 无日记时恢复草稿
      const draft = localStorage.getItem(`mengxiang-draft-${date}`);
      setContent(draft || "");
      setMood("");
      setWriteDate(date);
    }
    // 拉该天的 AI 评价历史
    fetchJSON<{ analyses: typeof history }>(`/api/diaries/${date}/analyses`)
      .then((r) => setHistory(r.analyses))
      .catch(() => setHistory([]));
    setShowHistory(false);
    setViewingVersion(null);
    setView("write");
  };

  // 打开周详情（带出周总结缓存）
  const openWeek = async (w: WeekGroup) => {
    try {
      const r = await fetchJSON<{ summary: string | null; prompt_version: number | null }>(
        `/api/diaries/week-summary?week_start=${w.weekStart}`
      );
      setWeek({ ...w, summary: r.summary, summaryVersion: r.prompt_version });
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
      const r = await fetchJSON<{ summary: string; prompt_version: number }>("/api/diaries/week-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week_start: week.weekStart }),
      });
      setWeek((w) => (w ? { ...w, summary: r.summary, summaryVersion: r.prompt_version } : w));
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
      setSaved(true);
      try { localStorage.removeItem(`mengxiang-draft-${writeDate}`); } catch { /* ignore */ }
      spawnDreamParticles(); // 保存成功梦境粒子反馈
    } catch {
      setMsg("保存失败，请检查网络后重试（内容仍在输入框里，草稿已暂存本地）");
    } finally {
      setSaving(false);
    }
  };

  const analyze = async () => {
    // 自动保存：编辑区有内容但未保存时，先保存再评价（不用手动点保存）
    if (content.trim() && !saved) {
      await save();
    }
    if (!content.trim()) {
      setMsg("写点什么再生成吧");
      return;
    }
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
      setMsg(e instanceof Error ? e.message : "梦境失败");
    } finally {
      setAnalyzing(false);
    }
  };

  // ---------- 列表视图（今天入口 + 周归档卡） ----------
  if (view === "list") {
    const todayItem = list.find((d) => d.date === today);
    return (
      <div className="fixed inset-0 flex flex-col bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50">
        <NavHeader title="梦游记" />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md p-4 pb-24">
            {/* 今天入口 */}
            <button
              onClick={() => openDate(today)}
              className="w-full rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 p-5 text-white shadow-md mb-4 active:scale-[0.99]"
            >
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">
                  {todayItem ? "📖 梦" : "✏️ 梦"}
                </span>
                <span className="text-2xl">{todayItem?.mood || "📔"}</span>
              </div>
              <p className="text-indigo-100 text-sm mt-1 text-left">
                {stripHtml(todayItem?.preview) ?? "记录今天，生成梦境"}
              </p>
            </button>

            {/* 周归档：过完的周归档成周卡，本周进行中则逐日展示 */}
            {!list.length && weeks.length === 0 ? (
              <ListSkeleton rows={3} />
            ) : weeks.length === 0 ? (
              <div className="rounded-xl bg-white p-6 text-sm text-slate-400 text-center shadow-sm">
                还没有梦，写下第一篇吧
              </div>
            ) : (
              <div className="space-y-3">
                {weeks.map((w) =>
                  w.weekEnd < today ? (
                    /* 完整周 → 周归档卡 */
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
                            ✨ AI 已总结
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
                  ) : (
                    /* 本周进行中 → 逐日卡片 */
                    w.diaries.map((d) => (
                      <button
                        key={d.date}
                        onClick={() => openDate(d.date)}
                        className="w-full rounded-2xl bg-white p-4 shadow-sm text-left active:bg-gradient-to-br from-indigo-50 via-purple-50 to-rose-50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-700">
                            {d.mood || "📔"} {d.date.slice(5)}
                            {d.date === shiftDate(today, -1) && (
                              <span className="ml-1 text-xs font-normal text-slate-400">昨天</span>
                            )}
                            {d.is_draft && (
                              <span className="ml-1 text-xs font-normal text-amber-500">本地草稿·未保存</span>
                            )}
                          </span>
                          {d.rq_score !== null && (
                            <span className="text-xs text-indigo-500 font-medium">RQ {d.rq_score}</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 truncate">
                          {stripHtml(d.preview) || "（空）"}
                        </p>
                      </button>
                    ))
                  )
                )}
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
        <NavHeader title={`第${isoWeek(week.weekStart)}W`} onBack={() => setView("list")} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-md p-4 pb-24">
            {/* AI 周总结：一周写满（7天）才显示生成入口 */}
            {week.summary ? (
              <div className="rounded-2xl bg-white p-4 shadow-sm mb-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-bold text-slate-700">
                    ✨ 本周总结
                    {week.summaryVersion !== null && (
                      <span className="ml-1.5 text-xs font-normal text-indigo-400">
                        v{week.summaryVersion}
                      </span>
                    )}
                  </p>
                  <button
                    onClick={summarizeWeek}
                    disabled={summarizing}
                    className="text-xs text-indigo-400"
                  >
                    {summarizing ? "生成中…" : "🔄 重新生成"}
                  </button>
                </div>
                <div className="text-base text-slate-600 leading-relaxed">
                  <WeeklyAnalysisView text={week.summary} />
                </div>
              </div>
            ) : week.weekEnd < today ? (
              <div className="rounded-2xl bg-white p-6 shadow-sm text-center mb-4">
                <p className="text-slate-400 text-sm mb-3">本周还没有 AI 总结</p>
                <button
                  onClick={summarizeWeek}
                  disabled={summarizing}
                  className="rounded-lg bg-gradient-to-r from-indigo-500 to-purple-600 px-6 py-2.5 text-sm font-medium text-white active:scale-[0.98] disabled:opacity-50"
                >
                  {summarizing ? "🤖 生成中…" : "🤖 生成本周总结"}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white p-5 shadow-sm text-center mb-4">
                <p className="text-slate-400 text-sm">
                  📝 本周进行中（已写 <span className="text-indigo-500 font-medium">{week.diaries.length}</span> 篇），过完这周后可生成 AI 周总结
                </p>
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
                    {d.rq_score !== null && (
                      <span className="text-xs text-indigo-500 font-medium">RQ {d.rq_score}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1 truncate">{stripHtml(d.preview)}</p>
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
      <NavHeader
        title={writeDate === today ? "今天 · 梦" : writeDate === shiftDate(today, -1) ? `${writeDate}  · 梦 · 昨天` : `${writeDate}  · 梦`}
        onBack={() => setView(week && week.diaries.some((d) => d.date === writeDate) ? "week" : "list")}
      />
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

          {/* 富文本编辑器（自定义，样式统一） */}
          <RichEditor value={content} onChange={(v) => { setContent(v); setSaved(false); }} placeholder={DIARY_PLACEHOLDER} />

          <div className="flex gap-2 mt-3">
            <button
              data-save-btn
              onClick={save}
              disabled={saving}
              className={`flex-1 rounded-lg py-3 text-sm font-medium active:scale-[0.98] ${
                saved
                  ? "bg-slate-100 text-slate-400"
                  : "bg-indigo-500 text-white hover:bg-indigo-600"
              } disabled:opacity-50`}
            >
              {saving ? "收梦中…" : saved ? "✓ 已为你收好" : "保存"}
            </button>
            <button
              onClick={detail?.ai_analysis ? analyze : analyze}
              disabled={analyzing || !content.trim()}
              className="flex-1 rounded-lg py-3 text-sm font-medium text-white bg-gradient-to-r from-indigo-500 to-purple-600 active:scale-[0.98] disabled:opacity-50"
            >
              {analyzing ? "生成中…" : "✨ 生成梦境 "}
            </button>
          </div>
          {draftSaved && <p className="mt-1 text-xs text-center" style={{ color: "var(--color-text-3)" }}>草稿已存本地（记得点保存）</p>}
          {msg && <p className="mt-2 text-xs text-center text-red-400">{msg}</p>}

          {/* AI 评价区 */}
          {detail && (
            <div className="mt-5">
              {detail.ai_analysis ? (
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-bold text-slate-700">梦境</p>
                    {history.length > 1 && (
                      <button
                        onClick={() => setShowHistory(!showHistory)}
                        className="text-xs text-indigo-400"
                      >
                        历史梦境 ({history.length}) {showHistory ? "▲" : "▼"}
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
                          <span className="font-medium">
                            <span className="text-indigo-500 mr-1">v{h.prompt_version}</span>
                            {i === 0 ? "最新" : ""}
                          </span>
                          <span className="text-slate-400 ml-2">{new Date(h.created_at).toLocaleString("zh-CN")}</span>
                          {h.guidance && <span className="text-slate-400 ml-2 truncate">· 方向：{h.guidance.slice(0, 20)}</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  <AnalysisView
                    text={
                      viewingVersion
                        ? history.find((h) => h.id === viewingVersion)?.content ?? detail.ai_analysis
                        : detail.ai_analysis
                    }
                  />
                </div>
              ) : (
                null
              )}

              {detail.ai_analysis && (
                <div className="mt-3 rounded-2xl bg-indigo-50/60 p-4">
                  <p className="text-xs font-medium text-indigo-500 mb-2">
                    💬 不满意？补充方向，重新生成梦境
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
                    {analyzing ? "重新生成中…" : "按新方向重新生成"}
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
