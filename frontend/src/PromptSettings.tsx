import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type HistoryItem = { id: number; content: string; version: number; created_at: string };

// 提示词维护：日记自我分析教练（修改 + 历史版本）
export default function PromptSettings() {
  const [content, setContent] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isDefault, setIsDefault] = useState(true);
  const [version, setVersion] = useState(0); // 当前版本号（0=默认版）
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [viewVersion, setViewVersion] = useState<HistoryItem | null>(null);

  const load = () => {
    fetchJSON<{ content: string; version: number; is_default: boolean }>("/api/prompts/diary_coach")
      .then((d) => {
        setContent(d.content);
        setIsDefault(d.is_default);
        setVersion(d.version);
      })
      .catch(() => {});
    fetchJSON<{ history: HistoryItem[] }>("/api/prompts/diary_coach/history")
      .then((d) => setHistory(d.history))
      .catch(() => {});
  };
  useEffect(load, []);

  const save = async () => {
    if (!content.trim()) return;
    setSaving(true);
    try {
      await fetchJSON("/api/prompts/diary_coach", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      load(); // 刷新历史
    } catch {
      // 静默
    } finally {
      setSaving(false);
    }
  };

  const restore = (h: HistoryItem) => {
    setContent(h.content);
    setViewVersion(null);
    setSaved(false);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-5 pb-10">
      <p className="text-sm text-slate-500 mb-3">日记自我分析教练</p>

      {/* 编辑器 */}
      <textarea
        value={viewVersion ? viewVersion.content : content}
        onChange={(e) => {
          setContent(e.target.value);
          setSaved(false);
          setViewVersion(null);
        }}
        rows={14}
        readOnly={!!viewVersion}
        className={`w-full rounded-xl bg-white p-4 text-sm leading-relaxed shadow-sm outline-none focus:ring-2 focus:ring-indigo-200 resize-none font-mono ${
          viewVersion ? "text-slate-400" : ""
        }`}
      />

      <div className="flex gap-2 mt-3">
        <button
          onClick={save}
          disabled={saving || !content.trim()}
          className={`flex-1 rounded-lg py-3 text-sm font-medium active:scale-[0.98] ${
            saved
              ? "bg-slate-100 text-slate-400"
              : "bg-gradient-to-r from-indigo-500 to-purple-600 text-white"
          } disabled:opacity-50`}
        >
          {saving ? "保存中…" : saved ? "✓ 已保存" : "保存"}
        </button>
        {viewVersion && (
          <button
            onClick={() => restore(viewVersion)}
            className="rounded-lg px-4 py-3 text-sm font-medium bg-indigo-50 text-indigo-600"
          >
            恢复此版
          </button>
        )}
      </div>

      {!isDefault && !viewVersion && (
        <p className="text-xs text-slate-400 mt-2 text-center">
          当前版本 <span className="text-indigo-500 font-medium">v{version}</span>（已自定义）
        </p>
      )}

      {/* 修改历史 */}
      {history.length > 0 && (
        <div className="mt-6">
          <p className="text-xs font-medium text-slate-400 mb-2">修改历史（{history.length}）</p>
          <div className="space-y-2">
            {history.map((h, i) => (
              <button
                key={h.id}
                onClick={() => setViewVersion(viewVersion?.id === h.id ? null : h)}
                className={`w-full rounded-xl bg-white p-3 shadow-sm text-left active:bg-slate-50 ${
                  viewVersion?.id === h.id ? "ring-2 ring-indigo-300" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700">
                    <span className="text-indigo-500 mr-1.5">v{h.version}</span>
                    {i === 0 ? "最新" : ""}
                  </span>
                  <span className="text-xs text-slate-400">
                    {new Date(h.created_at).toLocaleString("zh-CN")}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 truncate">
                  {h.content.slice(0, 60)}…
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
