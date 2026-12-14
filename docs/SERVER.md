# 服务端架构文档

> 本文档记录英语角项目的服务端（后端）架构设计、技术选型、模块说明、接口清单。
> 前端部分在此简单带过，详见代码仓库 frontend/ 目录。

## 技术栈

| 层 | 技术 | 版本 | 作用 |
|----|------|------|------|
| 运行时 | Node.js | 20.x | JS 服务端运行环境 |
| 框架 | Koa | 2.x | HTTP 服务框架 |
| 路由 | @koa/router | 13.x | 路由管理 |
| 数据库 | MySQL | 8.0.46 | 数据持久化 |
| ORM/驱动 | mysql2 | 3.x | MySQL 连接池（Promise API） |
| 定时任务 | node-cron | 3.x | 每日定时推送 |
| 鉴权 | jsonwebtoken (JWT) | 9.x | 用户登录 token |
| 密码 | bcryptjs | 2.x | 密码哈希 |
| 配置 | dotenv | 16.x | 环境变量管理 |
| 中间件 | @koa/cors, koa-bodyparser | — | 跨域、请求体解析 |

## 项目结构

```
backend/
├─ src/
│  ├─ index.ts          # 入口：Koa 实例 + 4 个中间件 + 启动 cron
│  ├─ routes.ts         # 所有 API 路由
│  └─ lib/
│     ├─ db.ts           # MySQL 连接池
│     ├─ tips.ts         # 语法内容读取（Markdown）+ 按难度排序 + 每日5条
│     ├─ schedule.ts     # 推送时间配置（MySQL schedule 表）
│     ├─ cron.ts         # 定时任务（到点推送当天5条）
│     └─ auth.ts         # JWT 鉴权（注册/登录/中间件）
├─ content/
│  ├─ tips/*.md          # 61 条语法卡（A1-B2，frontmatter 标注级别）
│  └─ schedule.json      # 旧 JSON 配置（已迁移到 MySQL，保留兼容）
├─ .env                  # 环境变量（不入 git）
├─ .env.example          # 环境变量模板
├─ package.json
└─ tsconfig.json
```

## 中间件链（index.ts）

```
请求进入
  ├─ ① 全局错误处理（try-catch，洋葱最外圈）
  ├─ ② CORS 跨域（CORS_ORIGIN 环境变量配置）
  ├─ ③ bodyParser（解析 JSON 请求体）
  ├─ ④ 路由（router.routes + allowedMethods）
  ▼
响应返回
```

## 数据库设计

### 数据库：en_grammar

| 表 | 用途 | 关键字段 |
|----|------|---------|
| users | 用户 | id, username(唯一), password_hash, created_at |
| schedule | 推送配置 | id, enabled, times(存单个时间如"09:00") |
| push_records | 推送记录 | tip_id, tip_title, push_date, push_slot, created_at |
| tip_reviews | 学习反馈 | tip_id, tip_title, push_date, push_slot, result(pass/fail), user_id, created_at |
| learn_progress | 学习进度 | user_id, learn_date, current_index |
| daily_stats | 日历统计 | user_id, stat_date, total_count, passed_count, reviewed_count |

### 建表 SQL

```sql
CREATE DATABASE en_grammar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notify_channel VARCHAR(10) NOT NULL DEFAULT 'none',  -- 通知渠道 none/wechat/email/both
  wechat_sendkey VARCHAR(128) NOT NULL DEFAULT '',     -- Server酱 SendKey
  notify_email VARCHAR(100) NOT NULL DEFAULT '',       -- 收件邮箱
  UNIQUE KEY uk_username (username)
);

CREATE TABLE schedule (
  id INT AUTO_INCREMENT PRIMARY KEY,
  enabled TINYINT(1) DEFAULT 1,
  times VARCHAR(200) NOT NULL
);

CREATE TABLE push_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tip_id VARCHAR(100) NOT NULL,
  tip_title VARCHAR(200) NOT NULL,
  push_date DATE NOT NULL,
  push_slot INT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_date_slot (push_date, push_slot)
);

CREATE TABLE tip_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tip_id VARCHAR(100) NOT NULL,
  tip_title VARCHAR(200) NOT NULL,
  push_date DATE NOT NULL,
  push_slot INT NOT NULL,
  result VARCHAR(10) NOT NULL,
  user_id INT DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE learn_progress (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  learn_date DATE NOT NULL,
  current_index INT DEFAULT 0,
  UNIQUE KEY uk_user_date (user_id, learn_date)
);

CREATE TABLE daily_stats (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  stat_date DATE NOT NULL,
  total_count INT DEFAULT 5,
  passed_count INT DEFAULT 0,
  reviewed_count INT DEFAULT 0,
  UNIQUE KEY uk_user_date (user_id, stat_date)
);

CREATE TABLE push_log (            -- 消息推送日志：回答"到底发出去没有"
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  channel VARCHAR(10) NOT NULL,    -- wechat / email
  status VARCHAR(10) NOT NULL,     -- sent / failed / dead
  error VARCHAR(500) NOT NULL DEFAULT '',
  duration_ms INT NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_time (user_id, created_at)
);
```

## API 接口清单

### 运维（无需登录）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/version | 当前部署版本（sha/启动时间/uptime） |
| GET | /api/health | 健康检查：MySQL/Redis 连通、内存、版本（异常返回 503） |

### 用户系统

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| POST | /api/register | 无 | 注册（username + password）→ 返回 JWT token |
| POST | /api/login | 无 | 登录 → 返回 JWT token |
| GET | /api/me | ✅ | 验证 token，返回当前用户信息 |

### 学习进度

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | /api/progress?date= | ✅ | 查当前用户某天学到第几条 |
| POST | /api/progress | ✅ | 更新进度（date + currentIndex） |

### 语法内容

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | /api/daily?date= | 无 | 当天 5 条语法（按难度排序，逐天递进） |
| GET | /api/tip?date=&slot= | 无 | 按 slot 查单条语法 |
| GET | /api/tip-by-id?id= | 无 | 按 id 查单条语法 |

### 学习反馈

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| POST | /api/review | ✅ | 记录通过/复习（关联 user_id + 自动更新进度 + 更新日历统计） |
| GET | /api/reviews?limit= | ✅ | 当前用户反馈记录（按 tip_id 去重取最新） |
| GET | /api/day-reviews?date= | ✅ | 某天每条卡片的反馈状态 |
| GET | /api/calendar | ✅ | 学习日历数据 + 连续天数 + 待学习提醒 |

### 推送配置

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | /api/schedule | 无 | 返回推送设置（enabled + startTime） |
| PUT | /api/schedule | 无 | 保存推送设置 |

### 消息通知（微信/邮件主动推送）

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | /api/notify | ✅ | 查当前用户通知配置（channel/sendkey/email） |
| PUT | /api/notify | ✅ | 保存通知配置 { channel, sendkey, email } |
| POST | /api/notify/test | ✅ | 立即发一条测试推送 |
| GET | /api/push-log | ✅ | 最近 20 条推送日志（状态/错误/耗时） |

### AI 学习助手（lib/ai.ts，OpenAI 兼容接口）

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| POST | /api/ai/chat | ✅ | 对话 { messages:[{role,content}], tipId? }，服务端拼装系统提示词（仅限英语学习话题）并注入当前卡片上下文，返回 { reply }；AI 未配置返回 503 |
| POST | /api/ai/report | ✅ | 今日学习报告 { date? }，服务端汇总进度/反馈/测验/连续天数后交给 AI 润色；AI 未配置或失败降级为模板报告，返回 { report, source } |

限流：AI 接口单独限流，每 IP 每分钟 20 次（rl:ai）。

## 核心模块说明

### auth.ts — JWT 鉴权

- `hashPassword(plain)` — bcrypt 哈希密码（10 轮）
- `verifyPassword(plain, hash)` — 验证密码
- `signToken(userId, username)` — 签发 JWT（7 天有效期）
- `authRequired` 中间件 — 从 `Authorization: Bearer <token>` 提取验证，注入 `ctx.state.userId`

### tips.ts — 语法内容

- `load()` — 读取 content/tips/*.md，解析 frontmatter，按 level 排序（A1<A2<B1<B2）
- `tipForSlot(date, slot, count)` — 按 `(天数 × count + slot)` 顺序取一条
- `dailyTips(date, count=5)` — 返回某天 5 条（逐天递进，由简到难）
- `tipById(id)` — 按 id 查一条

### cron.ts — 定时推送

- 每分钟检查当前时间是否 = schedule.startTime
- 命中则把当天 5 条语法写入 push_records（INSERT IGNORE 防重复）
- 写库完成后调用 `notifyAll()` 给开启通知的用户发微信/邮件（与写库解耦，失败只记 push_log）
- 由 PM2 守护，服务器重启后自动恢复

### push.ts — 消息推送（微信 + 邮件）

- `sendWechat(sendkey, title, desp)` — POST Server酱 API（code=0 才算成功）
- `sendEmail(to, subject, html)` — nodemailer 走 QQ SMTP（465 SSL，需授权码，未配置则跳过）
- `sendWithRetry()` — 每次发送最多重试 3 次（1s、2s 退避），全失败记 push_log status=dead
- `notifyAll(tips, date)` — cron 入口，串行遍历开启通知的用户
- `notifyTest(userId)` — 设置页"发送测试"按钮
- **设计原则**：推送失败绝不影响写 push_records 主流程；每次发送写 push_log（渠道/状态/错误/耗时）

### monitor.ts — 监控告警（方案 K）

- 每 10 分钟 cron 检查三项：
  1. **内存使用率** ≥ 85% → 告警
  2. **push_log 死信**：最近 10 分钟 dead ≥ 2 → 告警（推送通道可能挂了）
  3. **进程重启检测**：uptime < 5 分钟 → 提示进程刚被拉起（可能崩溃过）
- 告警走 Server酱（`ALERT_SENDKEY` 环境变量，不配则跳过）
- **降噪**：同一告警 30 分钟内只发一次（lastSent Map）
- 监控自身 try/catch 兜底——监控不能比被监控的先崩

### health.ts / version.ts — 健康检查与版本

- `GET /api/health`：SELECT 1 探 MySQL、redis.ping 探 Redis（Redis 挂 = degraded 不算不健康，有降级）、进程内存——Docker/Nginx 探针打这里
- `GET /api/version`：`GIT_SHA` 由 CI 构建镜像时 `--build-arg` 注入，回滚后核对跑的是哪一版

### db.ts — MySQL 连接池

- `createPool`（connectionLimit=5）
- `dateStrings: true` — DATE/DATETIME 读成字符串避免 UTC 偏移
- 配置从 .env 环境变量读取

## 环境变量（.env）

```bash
PORT=4000
CORS_ORIGIN=*
DB_HOST=localhost
DB_PORT=3306
DB_USER=en_ai
DB_PASSWORD=你的密码
DB_NAME=en_grammar
JWT_SECRET=你的密钥

# 邮件推送（QQ 邮箱 SMTP，授权码在 QQ邮箱→设置→账户→开启SMTP 生成）
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=发件邮箱
SMTP_PASS=授权码

# AI 学习助手（OpenAI 兼容接口，三个都填才启用；BASE_URL 需含 /v1）
AI_BASE_URL=https://api.deepseek.com/v1
AI_API_KEY=你的密钥
AI_MODEL=gpt-4o-mini
```

## 前端（简单说明）

- React 18 + Vite + TypeScript + Tailwind CSS
- react-markdown 渲染语法内容
- react-icons 图标库
- 页面：首页（刷卡学习）、我的（统计+日历+反馈记录）、回顾页（日历回溯）、登录/注册、设置
- API 调用通过 src/api.ts 统一管理（自动带 JWT token，401 跳登录）
- 部署为静态文件，由 Nginx 托管

## 日常运维命令

```bash
# SSH 登录
ssh -i ~/.ssh/en-ai-server.pem root@60.205.162.152

# PM2 管理
PM2 是一个常驻在服务器上的"进程管家"程序，它负责让你的 Node.js 后端 7×24 小时不间断运行——启动、守护（崩了自动重启）、记日志、开机自启。
pm2 status
pm2 logs en-ai-backend
pm2 restart en-ai-backend

# MySQL
mysql -u en_ai -p en_grammar

# Nginx
nginx -t
systemctl restart nginx
```
