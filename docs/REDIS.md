# Redis 缓存学习笔记

> 基于英语角项目实践。本文档回答两个问题：**Redis 缓存怎么做**，以及更重要的 **什么时候该用、什么时候不该用**。

## 一、本项目的实践：dailyTips 内容缓存

### 背景

`GET /api/daily` 每次请求都要：
1. 读 61 个 Markdown 文件
2. 解析 frontmatter
3. 按级别排序
4. 计算当天 5 条

但这些结果**一天内完全不变**（内容不变、日期不变）——典型的可缓存场景。

### 架构

```
请求 /api/daily?date=2026-12-10
  │
  ▼
Koa 路由 → dailyTips(date, 5)
  │
  ▼
1. 查 Redis（key = daily:2026-12-10:5）
   ├─ 命中 → 直接返回（日志：[cache] 命中）
   └─ 未命中 ↓（日志：[cache] 未命中）
2. 读 61 个 .md 文件 + 排序 + 计算 5 条
3. 写入 Redis（TTL = 到当天 23:59:59 的剩余秒数）
4. 返回结果
```

### 关键代码

**lib/redis.ts** — 连接与通用缓存：

```typescript
import Redis from "ioredis";

export const redis = new Redis({
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT) || 6379,
  maxRetriesPerRequest: 1,
  retryStrategy: (times) => Math.min(times * 200, 2000),
});

// 读：命中返回数据，未命中/出错返回 null（降级）
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const data = await redis.get(key);
    return data ? JSON.parse(data) as T : null;
  } catch {
    return null; // Redis 挂了 → 当作未命中 → 走数据库
  }
}

// 写：JSON 序列化 + TTL 过期
export async function cacheSet(key, value, ttlSeconds) {
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (e) { console.warn("[redis] 写入失败:", e.message); }
}
```

**lib/tips.ts** — Cache Aside 模式：

```typescript
export async function dailyTips(date: string, count = 5): Promise<Tip[]> {
  const cacheKey = `daily:${date}:${count}`;

  // 1. 先查缓存
  const cached = await cacheGet<Tip[]>(cacheKey);
  if (cached) return cached;

  // 2. 未命中 → 读文件计算
  const result = /* 读 61 个 md + 排序 + 取 5 条 */;

  // 3. 写缓存：TTL = 到当天结束的剩余秒数
  const endOfDay = new Date(`${date}T23:59:59`).getTime();
  const ttl = Math.max(60, Math.ceil((endOfDay - Date.now()) / 1000));
  await cacheSet(cacheKey, result, ttl);

  return result;
}
```

### TTL 为什么设"到当天结束"

- 内容按日期确定，**一天内不变** → 当天缓存有效
- 跨天后日期变了 → 新请求是新 key（`daily:2026-12-11:5`）→ 旧 key 过期即可
- 不用人工清缓存，自然过期

### 降级设计（重要）

Redis 挂了怎么办？**不能让缓存故障拖垮主流程**：

```
cacheGet 内部 try-catch → Redis 连不上返回 null
→ dailyTips 当作未命中 → 正常读文件计算 → 服务照常可用
```

这就是**降级**：缓存只是加速手段，不是必需依赖。缓存系统挂了，系统应该自动退化到"直查数据库"，而不是报错。

## 二、什么时候该用缓存

### 判断公式

**缓存收益 =（省掉的查询耗时 × 请求量）- 缓存维护成本**

三个条件同时满足才值得上缓存：

| 条件 | 说明 | 反例 |
|------|------|------|
| ① 查询耗时高 | 单次查询 >50ms（复杂 SQL/远程调用/大文件） | 单表主键查 <5ms |
| ② 请求量大 | QPS 上千，数据库扛不住 | 一天几十次请求 |
| ③ 数据不常变 | 读多写少，数据有"保鲜期" | 每秒都在变的实时数据 |

### 真实场景示例

**✅ 该用缓存的场景：**

| 场景 | 为什么 |
|------|--------|
| 首页配置/字典数据 | 几乎不变，查询量大 |
| 商品详情页（电商） | 读多写少，QPS 极高 |
| 热点文章内容 | 内容不变，访问集中 |
| 用户 Session 存储 | 频繁读写，内存快 |
| 排行榜/计数器 | 频繁更新，Redis 原子操作快 |

**❌ 不该用缓存的场景：**

| 场景 | 为什么 |
|------|--------|
| 小项目低流量 | 请求量小，省不了多少，反而多一层复杂度 |
| 强一致性要求（如转账余额） | 缓存和 DB 可能不一致，钱不能错 |
| 数据每秒都变 | 缓存永远是旧的，还得频繁失效 |
| 单表主键查询 | 本来就 <5ms，缓存收益为 0 |

### 本项目的诚实评估

**英语角项目（几百用户）其实不需要这个缓存**：

```
读 61 个文件 ≈ 5ms
每天请求次数 ≈ 几十次
缓存收益 ≈ 5ms × 几十 = 几百毫秒/天 → 用户无感知
```

做它的原因是**学习目的**——练手 Redis 的基本操作、TTL、降级设计。这些是工作里（Java + Redis）天天用的。

**生产环境的判断原则（YAGNI）**：
> 不要提前设计用不到的优化。有瓶颈再优化——先测量，再动手。

## 三、什么时候不该用（及替代方案）

| 情况 | 替代方案 |
|------|---------|
| 数据强一致（转账、库存） | 直接操作 DB + 事务；或"先写 DB 再删缓存" |
| 写多读少 | 不缓存，或极短 TTL |
| 小流量项目 | 不加缓存，直接查（简单可靠） |
| 缓存与 DB 不一致 | Cache Aside：先写 DB → 再删缓存（不是更新缓存） |

## 四、缓存三大经典问题（面试高频）

| 问题 | 定义 | 解决思路 |
|------|------|---------|
| **缓存穿透** | 查**不存在**的数据，缓存永远不命中，每次打到 DB（如查 id=-1 的商品） | 缓存空值（短 TTL）；布隆过滤器 |
| **缓存击穿** | **热点 key 过期瞬间**，大量并发同时打到 DB | 互斥锁（只让一个请求重建缓存）；逻辑过期 |
| **缓存雪崩** | **大量 key 同时过期**（或 Redis 宕机），DB 瞬间被打挂 | TTL 加随机值；Redis 集群高可用；服务降级 |

本项目对应关系：
- **穿透风险**：`daily:{date}` 的 date 是前端传的，恶意传 `date=9999-99-99` 会查不到 → 可加日期格式校验
- **击穿风险**：每天 0 点 TTL 集中过期 → 但请求量小，无实际风险
- **雪崩风险**：Redis 宕机 → 已有降级设计，直接直查文件

## 五、Redis 与本项目其他组件的关系

```
Nginx（网关）
  → Koa（业务逻辑）
      ├─ Redis（缓存/状态） ← 加速读
      ├─ MySQL（持久化）     ← 真相来源
      └─ node-cron（定时）   ← 每天推送
PM2（进程守护）
  → 管 Koa 进程活着
```

**缓存 vs 数据库的定位**：
- MySQL：**真相来源**（source of truth），数据永久保存
- Redis：**加速层**，数据可丢（丢了重新从 MySQL 加载即可）

所以 Redis 挂了不影响数据安全，只影响性能——这也是为什么必须做降级。

## 六、常用 Redis 命令速查

```bash
# 服务器上操作
redis-cli                 # 进入 Redis 命令行
redis-cli ping            # 测试连通 → PONG
redis-cli keys '*'        # 查看所有 key（生产慎用，阻塞）
redis-cli get daily:2026-12-10:5   # 查看缓存内容
redis-cli ttl daily:2026-12-10:5   # 查看剩余过期秒数
redis-cli del daily:2026-12-10:5   # 手动删除缓存（测试用）
redis-cli flushall        # 清空所有（危险，仅测试环境）
```

**Node.js 里（ioredis）：**
```typescript
await redis.set("key", "value", "EX", 60);  // 写入，60秒过期
await redis.get("key");                      // 读取
await redis.del("key");                      // 删除
```

## 七、验证缓存是否生效

部署后请求两次 `/api/daily`，看 PM2 日志：

```bash
pm2 logs en-ai-backend --out --lines 20
```

第一次（未命中）：
```
[cache] 未命中: daily:2026-12-10:5
[cache] 已写入: daily:2026-12-10:5（xxx 秒后过期）
```

第二次（命中）：
```
[cache] 命中: daily:2026-12-10:5
```

看到"命中"两次都是，说明缓存生效。
