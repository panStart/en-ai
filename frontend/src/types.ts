// 与后端一致的类型定义
export type Quiz = {
  q: string;
  options: string[];
  answer: number;
  explain: string;
};
export type Tip = {
  id: string;
  title: string;
  content: string;
  level: string;
  quiz?: Quiz;
};

// CEFR 级别中文对照
export const LEVEL_CN: Record<string, { cn: string; stars: string }> = {
  A1: { cn: "入门", stars: "★" },
  A2: { cn: "初级", stars: "★★" },
  B1: { cn: "中级", stars: "★★★" },
  B2: { cn: "中高级", stars: "★★★★" },
  C1: { cn: "高级", stars: "★★★★★" },
  C2: { cn: "精通", stars: "★★★★★★" },
};
export type Schedule = { enabled: boolean; startTime: string };
export type PushEvent = { date: string; slot: number; key: string };
