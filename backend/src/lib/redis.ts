import Redis from "ioredis";

// Redis 连接（默认连本机 6379，可用 REDIS_HOST 覆盖）
export const redis = new Redis({
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT) || 6379,
  // 连接失败不阻塞启动：缓存是"锦上添花"，Redis 挂了应降级为直查数据库
  maxRetriesPerRequest: 1,
  retryStrategy: (times) => Math.min(times * 200, 2000),
});

redis.on("error", (err) => {
  // 只打印不抛出：Redis 不可用时应用继续跑（降级）
  console.warn("[redis] 连接异常（缓存降级为直查）:", err.message);
});
redis.on("connect", () => {
  console.log("✅ Redis 已连接");
});

// 通用缓存读取：命中返回解析后的数据，未命中/出错返回 null
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const data = await redis.get(key);
    if (data) {
      console.log(`[cache] 命中: ${key}`);
      return JSON.parse(data) as T;
    }
    console.log(`[cache] 未命中: ${key}`);
    return null;
  } catch {
    return null; // Redis 挂了 → 当作未命中 → 走数据库
  }
}

// 通用缓存写入：value 会被 JSON 序列化，ttlSeconds 为过期秒数
export async function cacheSet(
  key: string,
  value: unknown,
  ttlSeconds: number
): Promise<void> {
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    console.log(`[cache] 已写入: ${key}（${ttlSeconds}s 后过期）`);
  } catch (e) {
    console.warn("[redis] 写入失败:", (e as Error).message);
  }
}
