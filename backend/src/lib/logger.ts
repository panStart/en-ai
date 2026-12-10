import type { Context, Next } from "koa";

/**
 * 请求耗时统计中间件（演示洋葱模型"进/出共享变量"）
 *
 * 洋葱位置：限流之后、路由之前（只统计真正进入业务逻辑的请求）
 *
 * 共享变量演示：
 *   进（await next() 之前）：const start = Date.now()  ← 记开始时间
 *   出（await next() 之后）：Date.now() - start         ← 算耗时
 *   start 在同一个函数作用域里，await next() 前后都能访问——
 *   这就是"进和出共享变量"，axios 拦截器（两段独立函数）做不到这一点。
 */
export async function requestLogger(ctx: Context, next: Next) {
  // ===== 进（洋葱切进来）=====
  const start = Date.now();            // 共享变量①：开始时间
  const method = ctx.method;           // 共享变量②：请求方法
  const path = ctx.path;               // 共享变量③：请求路径

  await next(); // 交给内层（限流→路由→业务），会一直等到响应生成

  // ===== 出（洋葱穿回去）=====
  // 上面的 start/method/path 还能用——同一个作用域，这就是共享
  const duration = Date.now() - start;
  const status = ctx.status;

  // 设置响应头：让前端/接口测试工具也能看到耗时
  ctx.set("X-Response-Time", `${duration}ms`);

  // 日志：只有错误和慢请求才打（避免正常流量刷屏）
  if (status >= 400) {
    console.log(`[http] ✗ ${method} ${path} → ${status} (${duration}ms)`);
  } else if (duration > 500) {
    console.warn(`[http] ⚠ 慢请求 ${method} ${path} → ${status} (${duration}ms)`);
  } else {
    console.log(`[http] ✓ ${method} ${path} → ${status} (${duration}ms)`);
  }
}
