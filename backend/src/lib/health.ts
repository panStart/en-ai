import { pool } from "./db.js";
import { redis } from "./redis.js";
import { VERSION, uptimeSeconds } from "./version.js";

// 健康检查：存活探针 + 依赖连通性（Docker/K8s/Nginx 都可打这个接口）
export async function healthCheck() {
  // MySQL 连通
  let db = "ok";
  try {
    await pool.query("SELECT 1");
  } catch (e) {
    db = "fail: " + (e instanceof Error ? e.message : String(e));
  }

  // Redis 连通（挂了不算不健康——有降级，只标注）
  let redis_status = "ok";
  try {
    await redis.ping();
  } catch {
    redis_status = "degraded"; // 缓存不可用但服务能跑
  }

  const mem = process.memoryUsage();
  const status = db === "ok" ? "healthy" : "unhealthy";

  return {
    status,
    version: VERSION.sha,
    startedAt: VERSION.startedAt,
    uptimeSeconds: uptimeSeconds(),
    memory: {
      rssMB: Math.round(mem.rss / 1024 / 1024), // 常驻集
      heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
    },
    deps: { db, redis: redis_status },
  };
}
