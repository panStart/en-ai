# 消息推送（PUSH.md）

> 本文档单独记录「真·消息推送」的完整过程与涉及的技术。
> 对应代码：`backend/src/lib/push.ts`、`backend/src/lib/cron.ts`、`backend/src/routes.ts`（通知接口）、`frontend/src/NotifySettings.tsx`
> 上线时间：2026-12-11，commit `92d9e3e`

---

## 一、背景：为什么需要消息推送

### 推送前（只有"被动展示"）

```
node-cron 到点 → 写 push_records 表 → 结束
用户必须自己打开网站才能看到今天的 5 条语法
```

这不算推送，只是**数据落库**。用户不打开网站 = 没有收到任何东西。

### 推送后（主动触达）

```
node-cron 到点 → 写 push_records → 主动调用微信/邮件通道 → 手机微信弹窗、邮箱收信
```

**推送的本质：到点之后，服务端替你去调一次别人的 API（Server酱/SMTP），把消息送到你手上。**

---

## 二、整体架构

```
┌─────────────────────────────────────────────────────────┐
│  node-cron（每分钟执行一次，进程内）                       │
│                                                         │
│  if 当前时间 == schedule.startTime && schedule.enabled:  │
│     ① dailyTips(date, 5)          ← Redis 缓存兜底       │
│     ② INSERT IGNORE push_records  ← 网站可见的推送记录     │
│     ③ notifyAll(tips, date)       ← 新增：主动消息推送     │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│  push.ts · notifyAll()                                   │
│                                                         │
│  查 users 表 WHERE notify_channel != 'none'               │
│  串行遍历每个用户 → notifyOne(user, tips, date)            │
│                          │                              │
│          ┌───────────────┴───────────────┐              │
│          ▼                               ▼              │
│   通道A：微信 Server酱            通道B：邮件 QQ SMTP      │
│   sendWechat()                   sendEmail()            │
│   POST sctapi.ftqq.com           nodemailer →           │
│   /<SendKey>.send                smtp.qq.com:465        │
│          │                               │              │
│          └───────────┬───────────────────┘              │
│                      ▼                                  │
│         sendWithRetry()（各通道独立，最多 3 次尝试）        │
│                      │                                  │
│                      ▼                                  │
│              push_log 表（渠道/状态/错误/耗时）             │
└─────────────────────────────────────────────────────────┘
```

### 关键设计原则

| 原则 | 做法 | 为什么 |
|---|---|---|
| **解耦** | 推送包在独立的 try/catch 里，失败只记 push_log | 写库成功 ≠ 推送成功；推送挂了不能影响网站数据 |
| **双通道互不阻塞** | `Promise.allSettled([微信, 邮件])` | 微信失败不影响邮件发出 |
| **用户串行、通道并行** | 用户之间 for 顺序发，单用户的两个通道并行 | 避免并发打爆第三方 API |
| **可观测** | 每次发送写 push_log | 回答"到底发出去没有"，出问题一查便知 |
| **用户可控** | 渠道/配置存 users 表，设置页随时改 | 通知是用户资产，必须可配置可关闭 |

---

## 三、两个通道的技术细节

### 通道 A：微信 —— Server酱（Webhook 模式）

**原理**：Server酱 是一个第三方通知服务。你注册拿到一个 `SendKey`，之后任何程序向它的 API 发 HTTP 请求，它就把内容推到你微信上——本质是**替你封装了"微信模板消息"的发送权限**。

```
POST https://sctapi.ftqq.com/<SendKey>.send
Content-Type: application/x-www-form-urlencoded

title=英语角 · 2026-12-12 今日语法
desp=（Markdown 正文，5 条语法列表）
```

**成功判定**（重点）：HTTP 200 不等于成功！必须看响应体：

```json
{ "code": 0, "message": "", "data": { "pushid": "...", "error": "SUCCESS" } }
```

SendKey 填错时接口依然返回 200，但 `code != 0`。所以代码里是：

```typescript
if (data.code !== 0) {
  throw new Error(`Server酱返回 code=${data.code}: ${data.message}`);
}
```

**学到的知识点**：
- **Webhook/回调模式**：第三方服务只提供一个 URL，你 POST 它就干活
- **不能只看 HTTP 状态码**：业务成功要看业务字段
- SendKey = 凭证，泄露任何人都能向你的微信发消息 → 存服务器数据库/环境变量，不进 git

### 通道 B：邮件 —— SMTP + nodemailer

**原理**：SMTP（Simple Mail Transfer Protocol）是邮件传输协议，端口 465 走 SSL。你的服务器作为"发信方"连上 QQ 的 SMTP 服务器，认证后把邮件"投递"过去，QQ 再投到收件箱。

```
你的后端 ──SSL 465──▶ smtp.qq.com ──▶ 收件箱 349046786@qq.com
         (授权码认证)
```

**QQ 邮箱为什么需要"授权码"而不是密码**：
- 密码是登录凭证，授权码是**给第三方程序专用的受限凭证**
- 可以随时在 QQ 邮箱里单独撤销，不影响正常登录
- 生成路径：QQ邮箱 → 设置 → 账号与安全（或发信设置）→ IMAP/SMTP 服务 → 开启（短信验证）→ 得到 16 位授权码

**代码要点**：

```typescript
import { createTransport, type Transporter } from "nodemailer";

function getMailer(): Transporter | null {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null; // 未配置 → 邮件通道自动禁用
  return createTransport({
    host: SMTP_HOST,
    port: 465,
    secure: true,          // 465 必须 SSL
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}
```

- **环境变量缺省降级**：没配授权码时 `getMailer()` 返回 null，邮件通道静默禁用（不崩溃）
- 配置在服务器 `/opt/en-ai/backend/.env`，**不进 git**

**学到的知识点**：
- SMTP 协议、SSL 端口 465 vs 明文 25
- 授权码 vs 密码的凭证分离设计
- nodemailer 的 Transport 抽象（同一套 sendMail 可换 SES/SparkPost 等传输器）

---

## 四、失败处理：重试 + 死信

外部依赖（Server酱、QQ SMTP）**随时可能失败**：网络抖动、第三方宕机、配额用完。策略：

```typescript
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    await 实际发送();
    await logPush(user, channel, "sent", "", 耗时);
    return;                       // 成功即返回
  } catch (e) {
    lastErr = e.message;
    if (attempt < 3) await sleep(attempt * 1000);  // 第1次失败等1s，第2次等2s
  }
}
await logPush(user, channel, "dead", lastErr, 耗时);  // 3 次全失败 → 死信
```

| 概念 | 本项目对应 |
|---|---|
| 重试（Retry） | 最多 3 次尝试 |
| 退避（Backoff） | 固定简化版：1s、2s |
| 死信（Dead Letter） | push_log.status = `dead`，人工看 error 决定处理 |
| 熔断/告警 | 未做（进阶方向：连续 dead 触发通知管理员） |

---

## 五、push_log：推送的"黑匣子"

```sql
CREATE TABLE push_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  channel VARCHAR(10) NOT NULL,     -- wechat / email
  status VARCHAR(10) NOT NULL,      -- sent / failed / dead
  error VARCHAR(500) NOT NULL DEFAULT '',
  duration_ms INT NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_time (user_id, created_at)
);
```

- 每次发送（含每次重试成功后的最终结果）记一行
- 设置页底部直接展示最近 5 条：✅/❌ + 耗时/错误信息
- 排查问题的第一站：`SELECT * FROM push_log ORDER BY id DESC LIMIT 20;`

**为什么不能只用 console.log**：日志会滚走、和应用日志混在一起、不能按用户查询。结构化的表才能回答"这个用户昨天的推送成功了吗"。

---

## 六、接口与前端

### 4 个接口（都要求登录）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/notify` | 读当前用户配置 `{channel, sendkey, email}` |
| PUT | `/api/notify` | 保存配置；校验：开微信必须有 SendKey，开邮件必须是合法邮箱 |
| POST | `/api/notify/test` | 立即给当前用户发一条测试推送 |
| GET | `/api/push-log` | 最近 20 条推送日志 |

### users 表新增字段

```sql
notify_channel  VARCHAR(10)  DEFAULT 'none'   -- none / wechat / email / both
wechat_sendkey  VARCHAR(128) DEFAULT ''
notify_email    VARCHAR(100) DEFAULT ''
```

### 设置页（我的 → 🔔 消息通知）

- 四选一渠道按钮：**关闭 / 微信 / 邮件 / 微信+邮件**
- 按渠道动态显示 SendKey、邮箱输入框
- **保存**（PUT）+ **发送测试**（POST test）
- 实时展示最近 5 条 push_log

---

## 七、完整时序（一次真实的 09:00 推送）

```
09:00:00  cron 每分钟 tick
09:00:00  HHMM() == "09:00" ✓ 且 schedule.enabled ✓
09:00:00  dailyTips("2026-12-12", 5)
            └─ Redis 查 daily:2026-12-12:5 → 命中则直接返回
09:00:00  ×5 INSERT IGNORE push_records        （网站日历数据就位）
09:00:00  notifyAll(tips, date)
            └─ SELECT ... FROM users WHERE notify_channel != 'none'
                 └─ 用户 pch (both)
                      ├─ [并行] sendWechat → Server酱 API → code=0 ✅ → push_log(sent, ~1s)
                      └─ [并行] sendEmail  → SMTP 465     → 成功 ✅  → push_log(sent, ~1.3s)
09:00:01  微信弹窗 + 邮箱收信
09:00:01  console: [cron] 已推送 ... / [push] ✅ ...
```

---

## 八、上线过程记录（实操步骤）

| # | 步骤 | 结果 |
|---|---|---|
| 1 | 注册 Server酱（sct.ftqq.com）拿 SendKey | `SCT496454T...` |
| 2 | curl 直接调 API 发测试消息验证 SendKey | `code:0` 微信收到 ✅ |
| 3 | 服务器 DB 迁移：users 加 3 字段 + 建 push_log 表 | ✅ |
| 4 | 写 `push.ts`（双通道 + 重试 + 日志） | `npx tsc` 编译通过 |
| 5 | cron.ts 挂 `notifyAll()` | 与写库解耦 |
| 6 | routes.ts 加 4 个接口 + 校验 | ✅ |
| 7 | 前端 NotifySettings 卡片挂进 Profile | `pnpm build` 通过 |
| 8 | push 到 GitHub → CI/CD 自动部署 | rsync + pm2 restart |
| 9 | 端到端：登录 → 测试推送 → 查 push_log | wechat sent 873ms ✅ |
| 10 | QQ 邮箱开 SMTP 拿 16 位授权码（用户操作） | `krjwjuwahxrxcafh` |
| 11 | 授权码写入服务器 .env + pm2 restart + 渠道改 both | ✅ |
| 12 | 双通道测试 | email sent 1325ms + wechat sent 1053ms ✅ |

**踩坑记录**：
- `@types/nodemailer` 是命名导出风格，`import nodemailer from` + `nodemailer.Transporter` 报 TS2503 → 改为 `import { createTransport, type Transporter }`
- 本地 backend 是 pnpm 项目，`npm install` 遇 ERESOLVE 冲突失败 → 用 `pnpm add nodemailer`
- QQ SMTP 授权码**只显示一次**，关闭重置即失效

---

## 九、学到的服务端知识点汇总

1. **第三方集成（Webhook）**：推送 = 到点替你调一次别人的 API
2. **协议**：HTTP API（Server酱）与 SMTP 协议（邮件）是两种完全不同的集成方式
3. **异步失败隔离**：外部依赖不可靠，必须 try/catch 包住且不影响主流程
4. **重试与退避**：3 次尝试 + 递增等待；失败到头进"死信"
5. **业务成功 ≠ HTTP 200**：要看响应体里的业务字段（code=0）
6. **结构化推送日志**：push_log 表比 console.log 强在可按用户查询、可展示、可告警
7. **用户偏好设计**：通知渠道是用户资产 → 存库、可配、可关
8. **凭证管理**：SendKey/授权码放 .env 和数据库，不进 git；授权码可随时撤销

---

## 十、进阶方向（未做）

- **Web Push 浏览器推送**：需先做 HTTPS/域名（方案 E），用 Service Worker + VAPID
- **推送内容个性化**：根据错题（fail 记录）只推需要复习的语法
- **死信告警**：push_log 连续 dead 自动通知管理员
- **每周学习报告**：聚合 SQL + 定时生成，走同一套推送通道
- **推送配额控制**：Server酱免费版有每日条数上限，需监控余量
