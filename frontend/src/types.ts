// 与后端一致的类型定义
export type Tip = { id: string; title: string; content: string; level: string };
export type Schedule = { enabled: boolean; startTime: string };
export type PushEvent = { date: string; slot: number; key: string };
