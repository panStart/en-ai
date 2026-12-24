import "dotenv/config"; // 读 .env 文件到环境变量（DB 密码等不入代码）
import Koa from "koa";
import cors from "@koa/cors";
import bodyParser from "koa-bodyparser";
import { router } from "./routes.js";
import { startCron } from "./lib/cron.js";
import { startMonitor } from "./lib/monitor.js";
import { rateLimit } from "./lib/rateLimit.js";
import { requestLogger } from "./lib/logger.js";

const app = new Koa();

// 信任 Nginx 反向代理传的 X-Real-IP（限流按真实客户端 IP 计数）
app.proxy = true;

// 中间件 ①：全局错误处理（洋葱最外圈，兜住所有异常）
app.use(async (ctx, next) => {
  try {
    await next();
  } catch (err: any) {
    ctx.status = err.status || 500;
    ctx.body = { error: err.message };
    console.error("[error]", err);
  }
});

// 中间件 ②：CORS 跨域
// 开发期：前端:5173 调后端:4000，浏览器需要放行
// 生产期：前端在 Vercel(其他域名)调后端，必须显式允许前端域名
// 用环境变量 CORS_ORIGIN 配置；不设则允许所有（开发用）
const corsOrigin = process.env.CORS_ORIGIN || "*";
app.use(cors({ origin: corsOrigin }));

// 中间件 ③：请求体解析（PUT/POST 的 JSON body）
app.use(bodyParser({ jsonLimit: "8mb" })); // 8mb：圣诞树分享照片 base64 上传

// 中间件 ④：API 限流（全局，防恶意刷接口）
// 每个 IP 每 60 秒最多 120 次请求；超限返回 429
// 登录/注册接口在 routes.ts 里有更严格的单独限流
app.use(
  rateLimit({
    prefix: "rl:api",
    windowSeconds: 60,
    max: Number(process.env.RATE_LIMIT_MAX) || 120,
  })
);

// 中间件 ⑤：请求耗时统计（限流之后、路由之前——只统计真正进入业务的请求）
// 演示洋葱模型：进时记 start，出时算 duration，同一作用域共享变量
app.use(requestLogger);

// 中间件 ⑥：路由
app.use(router.routes());
app.use(router.allowedMethods());

// 启动 HTTP 服务器，监听端口
// 云平台（Render/Railway）通过 PORT 环境变量指定端口，本地默认 4000
const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => {
  console.log(`✅ 后端服务已启动: http://localhost:${PORT}`);
  console.log(`   试试: curl http://localhost:${PORT}/api/tip`);
  startCron(); // 启动定时任务（每分钟检查推送）
  startMonitor(); // 启动监控告警（每10分钟检查内存/死信/重启）
});
