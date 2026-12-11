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

// 消息推送设置独立页面（/notify）——与推送时间设置页风格一致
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
      setMsg({ ok: true, text: "已保存，到点后按所选渠道自动推送" });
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
    <main className="mx-auto max-w-md p-6">
      <a href="/profile" className="text-sm text-slate-400">← 返回</a>
      <h1 className="mt-2 text-xl font-bold text-slate-800">消息推送设置</h1>
      <p className="mt-1 text-sm text-slate-500">
        选择推送渠道，到点后服务器主动推送到你的微信/邮箱（与推送时间设置联动）。
      </p>

      {/* 渠道选择 */}
      <div className="mt-6">
        <label className="text-sm text-slate-700">推送渠道</label>
        <div className="mt-2 flex gap-2">
          {CHANNELS.map((c) => (
            <button
              key={c.value}
              onClick={() => setChannel(c.value)}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                channel === c.value
                  ? "bg-indigo-500 text-white"
                  : "bg-white border border-slate-200 text-slate-500 hover:bg-slate-50"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* 微信 SendKey */}
      {(channel === "wechat" || channel === "both") && (
        <div className="mt-4">
          <label className="text-sm text-slate-700">Server酱 SendKey</label>
          <input
            value={sendkey}
            onChange={(e) => setSendkey(e.target.value)}
            placeholder="SCT 开头，在 sct.ftqq.com 获取"
            className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
          />
          <p className="mt-1 text-xs text-slate-400">微信服务通知收到推送，来自 Server酱</p>
        </div>
      )}

      {/* 收件邮箱 */}
      {(channel === "email" || channel === "both") && (
        <div className="mt-4">
          <label className="text-sm text-slate-700">收件邮箱</label>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            type="email"
            className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
          />
          <p className="mt-1 text-xs text-slate-400">邮件由服务器 QQ 邮箱发出，注意查收垃圾箱</p>
        </div>
      )}

      {/* 操作按钮 */}
      <div className="mt-6 flex gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="flex-1 rounded-lg bg-indigo-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50 transition-colors"
        >
          {saving ? "保存中…" : "保存"}
        </button>
        <button
          onClick={sendTest}
          disabled={channel === "none"}
          className="flex-1 rounded-lg bg-white border border-indigo-500 px-6 py-2.5 text-sm font-medium text-indigo-500 hover:bg-indigo-50 disabled:opacity-40 transition-colors"
        >
          发送测试
        </button>
      </div>

      {msg && (
        <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-600" : "text-red-500"}`}>{msg.text}</p>
      )}

      {/* 最近推送日志 */}
      <div className="mt-8 border-t border-slate-200 pt-4">
        <h2 className="text-sm font-medium text-slate-700">最近推送记录</h2>
        {logs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">暂无记录，点"发送测试"试一下</p>
        ) : (
          <div className="mt-2 space-y-2">
            {logs.slice(0, 10).map((l, i) => (
              <div key={i} className="rounded-lg bg-white p-3 shadow-sm flex items-center justify-between text-sm">
                <span className="text-slate-600">
                  {statusIcon(l.status)} {l.channel === "wechat" ? "微信" : "邮件"}
                  <span className="text-slate-400 text-xs ml-2">
                    {new Date(l.created_at).toLocaleString("zh-CN")}
                  </span>
                </span>
                <span
                  className={`text-xs ml-2 text-right max-w-[55%] truncate ${
                    l.status === "sent" ? "text-slate-400" : "text-red-400"
                  }`}
                >
                  {l.status === "sent" ? `${l.duration_ms}ms` : l.error}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
