import { useState } from "react";
import { fetchJSON, setToken } from "./api";

export default function Login() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!username || !password) {
      setMsg("请输入用户名和密码");
      return;
    }
    setLoading(true);
    setMsg("");
    try {
      const data = await fetchJSON<{ token: string; username: string }>(
        `/api/${mode}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        }
      );
      setToken(data.token);
      window.location.href = "/";
    } catch (e) {
      const err = e as { message?: string };
      setMsg(mode === "login" ? "用户名或密码错误" : "注册失败，用户名可能已存在");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-purple-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">📖</div>
          <h1 className="text-xl font-bold text-slate-800">每日英语语法</h1>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-md">
          {/* tab 切换 */}
          <div className="flex gap-2 mb-5">
            <button
              onClick={() => { setMode("login"); setMsg(""); }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium ${mode === "login" ? "bg-indigo-500 text-white" : "bg-slate-100 text-slate-500"}`}
            >
              登录
            </button>
            <button
              onClick={() => { setMode("register"); setMsg(""); }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium ${mode === "register" ? "bg-indigo-500 text-white" : "bg-slate-100 text-slate-500"}`}
            >
              注册
            </button>
          </div>

          <input
            type="text"
            placeholder="用户名"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm mb-3 focus:border-indigo-400 focus:outline-none"
          />
          <input
            type="password"
            placeholder={mode === "register" ? "密码（至少6位）" : "密码"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm mb-3 focus:border-indigo-400 focus:outline-none"
          />

          {msg && <div className="text-sm text-red-500 mb-3">{msg}</div>}

          <button
            onClick={submit}
            disabled={loading}
            className="w-full rounded-lg bg-indigo-500 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-50"
          >
            {loading ? "请稍候…" : mode === "login" ? "立即登录" : "注册新账号"}
          </button>
        </div>

        <p className="text-center text-xs text-slate-400 mt-4">
          {mode === "register" ? "已有账号？点登录" : "没有账号？点注册"}
        </p>
      </div>
    </div>
  );
}
