import { useEffect, useState } from "react";
import { fetchJSON } from "./api";

type PushLog = {
  channel: string;
  status: string;
  error: string;
  duration_ms: number;
  created_at: string;
};

const CHANNELS = [
  { value: "none", label: "关闭" },
  { value: "wechat", label: "微信" },
  { value: "email", label: "邮件" },
  { value: "both", label: "微信+邮件" },
];

// 通知设置卡片：渠道选择 / SendKey / 邮箱 / 测试推送 / 最近推送日志
export default function NotifySettings() {
  const [channel, setChannel] = useState("none");
  const [sendkey, setSendkey] = useState("");
  const [email, setEmail] = useState("");
  const [logs, setLogs] = useState<PushLog[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadLogs = () =>
    fetchJSON<{ logs: PushLog[] }>("/api/push-log").then((d) => setLogs(d.logs));

  useEffect(() => {
    fetchJSON<{ channel: string; sendkey: string; email: string }>("/api/notify").then((d) => {
      setChannel(d.channel);
      setSendkey(d.sendkey);
      setEmail(d.email);
    });
    loadLogs();
  }, []);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await fetchJSON("/api/notify", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, sendkey, email }),
      });
      setMsg({ ok: true, text: "已保存" });
      loadLogs();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "保存失败" });
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setMsg(null);
    try {
      const d = await fetchJSON<{ message?: string }>("/api/notify/test", { method: "POST" });
      setMsg({ ok: true, text: d.message ?? "测试推送已发送" });
      setTimeout(loadLogs, 1000); // 稍后刷新日志
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "发送失败" });
      loadLogs();
    }
  };

  const statusIcon = (s: string) => (s === "sent" ? "✅" : s === "dead" ? "❌" : "⚠️");

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm mb-5">
      <div className="text-sm font-medium text-slate-700 mb-3">🔔 消息通知（到点主动推送）</div>

      {/* 渠道选择 */}
      <div className="flex gap-2 mb-3">
        {CHANNELS.map((c) => (
          <button
            key={c.value}
            onClick={() => setChannel(c.value)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              channel === c.value ? "bg-indigo-500 text-white" : "bg-slate-100 text-slate-500"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* 微信 SendKey */}
      {(channel === "wechat" || channel === "both") && (
        <input
          value={sendkey}
          onChange={(e) => setSendkey(e.target.value)}
          placeholder="Server酱 SendKey（SCT 开头）"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm mb-2 focus:outline-none focus:border-indigo-400"
        />
      )}

      {/* 收件邮箱 */}
      {(channel === "email" || channel === "both") && (
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="收件邮箱"
          type="email"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm mb-2 focus:outline-none focus:border-indigo-400"
        />
      )}

      {/* 操作按钮 */}
      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="flex-1 rounded-lg bg-indigo-500 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
        >
          {saving ? "保存中…" : "保存"}
        </button>
        <button
          onClick={sendTest}
          disabled={channel === "none"}
          className="flex-1 rounded-lg bg-white border border-indigo-500 py-2 text-sm font-medium text-indigo-500 hover:bg-indigo-50 disabled:opacity-40"
        >
          发送测试
        </button>
      </div>

      {msg && (
        <div className={`mt-2 text-xs ${msg.ok ? "text-emerald-600" : "text-red-500"}`}>{msg.text}</div>
      )}

      {/* 最近推送日志 */}
      {logs.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-2">
          <div className="text-xs text-slate-400 mb-1">最近推送记录</div>
          <div className="space-y-1">
            {logs.slice(0, 5).map((l, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {statusIcon(l.status)} {l.channel === "wechat" ? "微信" : "邮件"} ·{" "}
                  {new Date(l.created_at).toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className={l.status === "sent" ? "text-slate-400" : "text-red-400 truncate ml-2 max-w-[55%] text-right"}>
                  {l.status === "sent" ? `${l.duration_ms}ms` : l.error}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
