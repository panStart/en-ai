import { useEffect, useRef, useState } from "react";
import { HiOutlineBookmark, HiBookmark } from "react-icons/hi";
import { fetchJSON } from "./api";
import { Markdown } from "./Markdown";
import type { Tip } from "./types";

type Msg = { role: "user" | "assistant"; content: string };
type Session = { id: number; title: string; updated_at: string };

/**
 * AI 学习助手独立对话页（/assistant）
 * - 顶部返回按钮，可回到进入前的页面
 * - 支持自由对话（服务端限定只回答英语学习话题）
 * - 默认选项：① 详细解释「进入时的当前卡片标题」 ② 生成今天的学习报告
 */
export default function Assistant() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tip, setTip] = useState<{ id: string; title: string } | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [showHistory, setShowHistory] = useState(false); // 历史抽屉
  const [savedContents, setSavedContents] = useState<Set<string>>(new Set()); // 已收藏的回复内容
  const listRef = useRef<HTMLDivElement>(null);

  const loadSessions = () =>
    fetchJSON<{ sessions: Session[] }>("/api/ai/sessions").then((d) => setSessions(d.sessions));

  // 打开页面：恢复上次会话（刷新保持对话）；只拉历史列表，会话懒创建
  useEffect(() => {
    loadSessions();
    const savedSid = localStorage.getItem("ai_session_id");
    if (savedSid) {
      fetchJSON<{ messages: Msg[] }>(`/api/ai/sessions/${savedSid}`)
        .then((d) => {
          setMessages(d.messages);
          setSessionId(Number(savedSid));
          restoreSaved(d.messages);
        })
        .catch(() => localStorage.removeItem("ai_session_id")); // 会话失效则丢弃
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 取"进来时"的当前卡片，供默认选项 1 使用：
  // - 卡片入口（首页/回顾/统计卡点进来的单卡）带 ?tip=<id> → 用那张卡
  // - 否则回落到首页同口径（进度指向的那张）
  useEffect(() => {
    const tipParam = new URLSearchParams(window.location.search).get("tip");
    if (tipParam) {
      fetchJSON<Tip>(`/api/tip-by-id?id=${tipParam}`)
        .then((t) => {
          if (t) setTip({ id: t.id, title: t.title });
        })
        .catch(() => {});
      return;
    }
    Promise.all([
      fetchJSON<{ date: string; tips: Tip[] }>("/api/daily"),
      fetchJSON<{ currentIndex: number }>("/api/progress"),
    ])
      .then(([d, p]) => {
        if (!d.tips.length) return;
        const i = Math.min(p.currentIndex, d.tips.length - 1);
        setTip({ id: d.tips[i].id, title: d.tips[i].title });
      })
      .catch(() => {});
  }, []);

  // 新消息自动滚到底
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  const send = async (text: string, opts?: { report?: boolean }) => {
    const content = text.trim();
    if (!content || loading) return;
    setError("");
    // 懒创建：第一条消息才建会话（空对话不进历史）
    let sid = sessionId;
    if (!sid) {
      try {
        const d = await fetchJSON<{ id: number }>("/api/ai/sessions", { method: "POST" });
        sid = d.id;
        setSessionId(sid);
        localStorage.setItem("ai_session_id", String(sid)); // 刷新可恢复
      } catch {
        // 建会话失败仍可聊天（不存档）
      }
    }
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      if (opts?.report) {
        const r = await fetchJSON<{ report?: string; error?: string }>(
          "/api/ai/report",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: sid }),
          }
        );
        if (r.error || !r.report) throw new Error(r.error ?? "生成报告失败");
        setMessages((m) => [...m, { role: "assistant", content: r.report ?? "" }]);
      } else {
        const r = await fetchJSON<{ reply?: string; error?: string }>(
          "/api/ai/chat",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: next, tipId: tip?.id, sessionId: sid }),
          }
        );
        if (r.error || !r.reply) throw new Error(r.error ?? "请求失败");
        setMessages((m) => [...m, { role: "assistant", content: r.reply ?? "" }]);
      }
    } catch (e) {
      // 撤回未得到回复的用户消息，文案回填输入框，便于直接重试
      setMessages((m) => m.slice(0, -1));
      setInput(content);
      setError(e instanceof Error ? e.message : "请求失败，请稍后再试");
    } finally {
      setLoading(false);
    }
  };

  const explainOption = `详细解释「${tip?.title ?? "当前卡片"}」`;

  const goBack = () => window.history.back();

  // 打开历史会话：加载消息继续聊
  const openSession = async (id: number) => {
    try {
      const d = await fetchJSON<{ messages: Msg[] }>(`/api/ai/sessions/${id}`);
      setMessages(d.messages);
      setSessionId(id);
      localStorage.setItem("ai_session_id", String(id));
      restoreSaved(d.messages);
      setShowHistory(false);
    } catch {
      // 会话加载失败保持现状
    }
  };

  // 新对话：清空当前（会话在首条消息时懒创建）
  const newSession = () => {
    setSessionId(null);
    setMessages([]);
    localStorage.removeItem("ai_session_id");
    setShowHistory(false);
  };

  // 收藏/取消收藏 AI 回复（toggle，按内容标记，刷新可恢复）
  const saveNote = async (content: string) => {
    const saved = savedContents.has(content);
    try {
      if (saved) {
        // 已收藏 → 取消
        await fetchJSON(`/api/ai/notes/by-content?content=${encodeURIComponent(content)}`, {
          method: "DELETE",
        });
        setSavedContents((prev) => {
          const next = new Set(prev);
          next.delete(content);
          return next;
        });
      } else {
        // 未收藏 → 收藏
        await fetchJSON("/api/ai/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        });
        setSavedContents((prev) => new Set(prev).add(content));
      }
    } catch {
      // 失败静默
    }
  };

  // 恢复已收藏状态（按内容匹配 chat_notes）
  const restoreSaved = async (msgs: Msg[]) => {
    try {
      const d = await fetchJSON<{ chatNotes: Array<{ content: string }> }>("/api/notes/list");
      const saved = new Set(d.chatNotes.map((c) => c.content));
      setSavedContents(new Set(msgs.filter((m) => m.role === "assistant" && saved.has(m.content)).map((m) => m.content)));
    } catch {
      // 忽略
    }
  };

  const removeSession = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    await fetchJSON(`/api/ai/sessions/${id}`, { method: "DELETE" }).catch(() => {});
    loadSessions();
  };

  return (
    <>
      {/* 顶栏：返回按钮 + 标题 */}
      <header className="shrink-0 bg-white/80 backdrop-blur border-b border-slate-200 z-10">
        <div className="mx-auto max-w-md px-4 py-3 flex items-center gap-3">
          <button
            onClick={goBack}
            aria-label="返回"
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 active:scale-95"
          >
            <span className="text-xl leading-none">←</span>
          </button>
          <div className="flex-1">
            <h1 className="text-lg font-bold text-slate-800 leading-tight">
              AI 学习助手
            </h1>
            <p className="text-xs text-slate-400">只回答英语学习相关的问题</p>
          </div>
          {/* 历史会话按钮 */}
          <button
            onClick={() => setShowHistory(true)}
            aria-label="对话历史"
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 active:scale-95"
          >
            <span className="text-xl leading-none">🕘</span>
          </button>
        </div>
      </header>

      {/* 历史会话抽屉（左侧滑出） */}
      {showHistory && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/30" onClick={() => setShowHistory(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl flex flex-col">
            <div className="p-3 border-b border-slate-100">
              <button
                onClick={newSession}
                className="w-full rounded-lg bg-indigo-500 py-2 text-sm font-medium text-white hover:bg-indigo-600"
              >
                + 新对话
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sessions.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-4">暂无历史对话</p>
              )}
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  onClick={() => openSession(sess.id)}
                  className={`group flex items-center gap-2 rounded-lg px-3 py-2 text-sm cursor-pointer ${
                    sess.id === sessionId ? "bg-indigo-50 text-indigo-600" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex-1 truncate">{sess.title}</span>
                  <button
                    onClick={(e) => removeSession(sess.id, e)}
                    className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-400 text-xs px-1"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* 对话区（独立滚动） */}
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto mx-auto max-w-md w-full px-4 py-4"
      >
        {messages.length === 0 && !loading && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm mt-6">
            <div className="text-4xl mb-3">🤖</div>
            <p className="text-slate-700 font-semibold">我是你的英语学习助手</p>
            <p className="text-slate-400 text-sm mt-2 leading-relaxed">
              可以问我语法、单词、翻译和学习建议
              <br />
              其他话题我可帮不上忙哦
            </p>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex mb-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                m.role === "user"
                  ? "bg-indigo-600 text-white rounded-br-md"
                  : "bg-white text-slate-700 shadow-sm rounded-bl-md"
              }`}
            >
              {m.role === "assistant" ? (
                <>
                  <Markdown>{m.content}</Markdown>
                  <div className="mt-1.5 flex justify-end">
                    <button
                      onClick={() => saveNote(m.content)}
                      title={savedContents.has(m.content) ? "已存笔记" : "存为笔记"}
                      className="text-slate-300 hover:text-yellow-500 active:scale-90"
                    >
                      {savedContents.has(m.content) ? (
                        <HiBookmark className="text-base text-yellow-500" />
                      ) : (
                        <HiOutlineBookmark className="text-base" />
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <span className="whitespace-pre-wrap">{m.content}</span>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex mb-3 justify-start">
            <div className="rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm">
              <span className="inline-flex gap-1">
                <i className="h-2 w-2 rounded-full bg-slate-300 animate-bounce [animation-delay:0ms]"></i>
                <i className="h-2 w-2 rounded-full bg-slate-300 animate-bounce [animation-delay:150ms]"></i>
                <i className="h-2 w-2 rounded-full bg-slate-300 animate-bounce [animation-delay:300ms]"></i>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 底部：默认选项 + 输入框（固定不随对话滚动） */}
      <div className="shrink-0 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-md px-4 pt-3">
          {error && (
            <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
              {error}
            </p>
          )}
          {/* 默认选项 */}
          <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
            <button
              onClick={() => send(explainOption)}
              disabled={loading || !tip}
              className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-600 disabled:opacity-50 active:scale-95"
            >
              💡 详细解释「{tip?.title ?? "…"}」
            </button>
            <button
              onClick={() => send("生成今天的学习报告", { report: true })}
              disabled={loading}
              className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-600 disabled:opacity-50 active:scale-95"
            >
              📊 生成今天的学习报告
            </button>
          </div>
          {/* 输入框 */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2 pb-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="问问语法、单词、翻译…"
              maxLength={500}
              className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:bg-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40 active:scale-95"
            >
              发送
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
