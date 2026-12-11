import { useEffect, useState, useCallback } from "react";
import { fetchJSON } from "./api";

type Version = { version: string; startedAt: string; uptimeSeconds: number };
type Health = {
  status: string;
  version: string;
  startedAt: string;
  uptimeSeconds: number;
  memory: { rssMB: number; heapUsedMB: number };
  deps: { db: string; redis: string };
};

function fmtUptime(s: number): string {
  if (s < 60) return `${s} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分钟`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时 ${Math.floor((s % 3600) / 60)} 分`;
  return `${Math.floor(s / 86400)} 天 ${Math.floor((s % 86400) / 3600)} 小时`;
}

const ok = (v: string) => v === "ok";
const badge = (v: string) =>
  ok(v)
    ? "bg-emerald-100 text-emerald-600"
    : v === "degraded"
      ? "bg-amber-100 text-amber-600"
      : "bg-red-100 text-red-600";

// 系统状态页：版本 / 健康检查 / 运行时长（运维信息总览）
export default function Status() {
  const [health, setHealth] = useState<Health | null>(null);
  const [version, setVersion] = useState<Version | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [h, v] = await Promise.all([
        fetchJSON<Health>("/api/health"),
        fetchJSON<Version>("/api/version"),
      ]);
      setHealth(h);
      setVersion(v);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const healthy = health?.status === "healthy";

  return (
    <main className="mx-auto max-w-md p-6">
      <a href="/profile" className="text-sm text-slate-400">← 返回</a>
      <div className="mt-2 flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">系统状态</h1>
        <button
          onClick={load}
          disabled={loading}
          className="text-sm text-indigo-500 hover:text-indigo-700 disabled:opacity-50"
        >
          {loading ? "刷新中…" : "↻ 刷新"}
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-500">线上版本、健康检查与依赖状态（相当于迷你运维面板）。</p>

      {err && (
        <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-500">
          加载失败：{err}（服务可能正在重启，稍后再试）
        </div>
      )}

      {!err && !health && <div className="mt-6 text-sm text-slate-400">加载中…</div>}

      {health && (
        <>
          {/* 总体状态 */}
          <div
            className={`mt-5 rounded-2xl p-5 text-white shadow-md ${
              healthy ? "bg-gradient-to-br from-emerald-500 to-teal-600" : "bg-gradient-to-br from-red-500 to-orange-600"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold">{healthy ? "✅ 服务健康" : "❌ 服务异常"}</span>
              <span className="text-xs bg-white/20 rounded-full px-2 py-0.5">{health.status}</span>
            </div>
            <div className="mt-3 flex gap-5 text-sm">
              <div>
                <div className="text-xl font-bold">{fmtUptime(health.uptimeSeconds)}</div>
                <div className="text-white/80 text-xs">运行时长</div>
              </div>
              <div>
                <div className="text-xl font-bold">{health.memory.rssMB} MB</div>
                <div className="text-white/80 text-xs">进程内存 RSS</div>
              </div>
            </div>
          </div>

          {/* 版本信息 */}
          <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
            <div className="text-sm font-medium text-slate-700 mb-2">📦 部署版本</div>
            <div className="font-mono text-sm text-indigo-600 break-all">
              {version?.version ?? health.version}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              启动于 {new Date(health.startedAt).toLocaleString("zh-CN")}
            </div>
          </div>

          {/* 依赖状态 */}
          <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
            <div className="text-sm font-medium text-slate-700 mb-3">🔌 依赖检查</div>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">MySQL 数据库</span>
                <span className={`text-xs rounded-full px-2 py-0.5 ${badge(health.deps.db)}`}>
                  {ok(health.deps.db) ? "连通" : health.deps.db}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Redis 缓存</span>
                <span className={`text-xs rounded-full px-2 py-0.5 ${badge(health.deps.redis)}`}>
                  {ok(health.deps.redis)
                    ? "连通"
                    : health.deps.redis === "degraded"
                      ? "降级中（服务可用）"
                      : health.deps.redis}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Node 进程堆内存</span>
                <span className="text-xs text-slate-400">{health.memory.heapUsedMB} MB</span>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-400 leading-5">
            数据来自 <code className="text-slate-500">/api/health</code> 与{" "}
            <code className="text-slate-500">/api/version</code>，每次刷新实时获取。
            CI 每次部署后也会自动打这两个接口做健康自验。
          </p>
        </>
      )}
    </main>
  );
}
