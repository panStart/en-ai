import type { Context, Next } from "koa";
import { redis } from "./redis.js";

/**
 * 固定窗口限流中间件（Redis 计数器实现）
 *
 * 原理：
 * 1. 每个请求对 key = "前缀:IP" 执行 INCR（原子 +1）
 * 2. 第一次 INCR 时设置 EXPIRE（窗口过期时间）
 * 3. 计数超过上限 → 返回 429 Too Many Requests
 * 4. 窗口结束 → key 自动过期 → 计数归零 → 新窗口开始
 *
 * 降级：Redis 挂了 → try-catch 捕获 → 放行（限流是保护手段，不是核心功能，
 *      不能因为限流系统故障就拒绝所有正常请求）
 *
 * 为什么用 INCR 而不是 GET+SET：
 * INCR 是 Redis 原子操作，高并发下不会出现"读到旧值再写回"的竞态。
 */
export function rateLimit(opts: {
  windowSeconds: number; // 时间窗口（秒）
  max: number;           // 窗口内最大请求数
  prefix: string;        // key 前缀（区分不同限流组）
}) {
  return async (ctx: Context, next: Next) => {
    // 用 X-Real-IP（Nginx 传的真实 IP），配合 app.proxy=true
    const ip = (ctx.get("X-Real-IP") || ctx.ip || "unknown").trim();
    const key = `${opts.prefix}:${ip}`;

    try {
      // 原子计数 +1
      const count = await redis.incr(key);

      // 第一次请求 → 设置窗口过期（防止进程崩溃导致 key 永不过期）
      if (count === 1) {
        await redis.expire(key, opts.windowSeconds);
      }

      // 超限 → 429
      if (count > opts.max) {
        const ttl = await redis.ttl(key);
        ctx.status = 429;
        ctx.set("Retry-After", String(ttl > 0 ? ttl : opts.windowSeconds));
        ctx.body = { error: "请求过于频繁，请稍后再试" };
        console.warn(`[rate-limit] 429: ${key} (${count}/${opts.max})`);
        return;
      }

      // 正常放行，附带限流信息头（前端/运维可观测）
      ctx.set("X-RateLimit-Limit", String(opts.max));
      ctx.set("X-RateLimit-Remaining", String(Math.max(0, opts.max - count)));
    } catch (e) {
      // Redis 挂了 → 降级放行
      console.warn("[rate-limit] Redis 异常，限流降级放行:", (e as Error).message);
    }

    await next();
  };
}
