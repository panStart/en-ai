// 版本信息：GIT_SHA 由 CI/CD 构建镜像时通过 --build-arg 注入
export const VERSION = {
  sha: process.env.GIT_SHA || "dev",
  startedAt: new Date().toISOString(),
};

export function uptimeSeconds(): number {
  return Math.floor(process.uptime());
}
