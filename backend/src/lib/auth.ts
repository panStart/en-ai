import type { Context, Next } from "koa";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const JWT_SECRET = process.env.JWT_SECRET || "en-ai-dev-secret-change-me";

// 生成 JWT token（登录成功后调用）
export function signToken(userId: number, username: string): string {
  return jwt.sign({ userId, username }, JWT_SECRET, { expiresIn: "7d" });
}

// 验证密码（登录时用）
export function verifyPassword(plain: string, hash: string): boolean {
  return bcrypt.compareSync(plain, hash);
}

// 哈希密码（注册时用）
export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10);
}

// 鉴权中间件：从请求头 Authorization: Bearer <token> 提取并验证 token
// 验证成功：ctx.state.userId = 用户ID
// 验证失败：返回 401
export async function authRequired(ctx: Context, next: Next) {
  const auth = ctx.header.authorization;
  if (!auth || !auth.startsWith("Bearer ")) {
    ctx.status = 401;
    ctx.body = { error: "未登录" };
    return;
  }
  const token = auth.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { userId: number; username: string };
    ctx.state.userId = payload.userId;
    ctx.state.username = payload.username;
  } catch {
    ctx.status = 401;
    ctx.body = { error: "token 无效或已过期" };
    return;
  }
  // next() 放在 try 外面：只有 token 校验失败才返回 401；
  // 业务 handler 抛错应交给全局错误处理返回 500，而不是误报成"token 无效"把用户踢去登录
  await next();
}
