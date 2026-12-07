import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Markdown 渲染组件：支持 GFM（表格、删除线等）
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
