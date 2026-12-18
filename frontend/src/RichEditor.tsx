import { useEffect, useRef } from "react";

// 判断编辑区内容是否"视觉为空"（清空后浏览器常残留 <br>/空块，:empty 选择器不认）
function isVisuallyEmpty(html: string): boolean {
  return html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}

// 自定义富文本编辑器：contenteditable + execCommand，样式完全自控
// 输出 HTML（与旧 Quill 数据兼容）
export default function RichEditor({
  value,
  onChange,
  placeholder = "写点什么吧…",
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // 外部加载内容（切换日记时）同步到编辑区（非聚焦时，避免打断输入）
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    // 残留 <br>/空块归一化为真正空，确保 :empty 占位暗纹生效
    const normalized = value && !isVisuallyEmpty(value) ? value : "";
    if (el.innerHTML !== normalized) el.innerHTML = normalized;
  }, [value]);

  const exec = (cmd: string, val?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, val);
    if (ref.current) onChange(ref.current.innerHTML);
  };

  // 工具栏按钮：onMouseDown 阻止默认（保持编辑区焦点/选区）
  const ToolBtn = ({
    cmd,
    val,
    title,
    children,
    cls = "",
  }: {
    cmd: string;
    val?: string;
    title: string;
    children: React.ReactNode;
    cls?: string;
  }) => (
    <button
      title={title}
      onMouseDown={(e) => {
        e.preventDefault();
        exec(cmd, val);
      }}
      className={`re-btn ${cls}`}
    >
      {children}
    </button>
  );

  return (
    <div className="rounded-2xl bg-white shadow-sm overflow-hidden">
      {/* 工具栏 */}
      <div className="re-toolbar">
        <select
          title="标题"
          className="re-select"
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            exec("formatBlock", e.target.value);
            e.target.selectedIndex = 0; // 回到默认
          }}
          defaultValue=""
        >
          <option value="" disabled>H</option>
          <option value="h2">大标题</option>
          <option value="h3">小标题</option>
          <option value="p">正文</option>
        </select>
        <span className="re-sep" />
        <ToolBtn cmd="bold" title="加粗" cls="font-bold">B</ToolBtn>
        <ToolBtn cmd="strikethrough" title="删除线" cls="line-through">S</ToolBtn>
        <span className="re-sep" />
        {/* 色板圆点：内联 style 固定颜色（文字颜色示例，夜间不被全局覆盖改变） */}
        <ToolBtn cmd="foreColor" val="#e11d48" title="重点红"><span className="w-3.5 h-3.5 rounded-full inline-block" style={{ background: "#e11d48" }} /></ToolBtn>
        <ToolBtn cmd="foreColor" val="#d97706" title="高亮黄"><span className="w-3.5 h-3.5 rounded-full inline-block" style={{ background: "#d97706" }} /></ToolBtn>
        <ToolBtn cmd="foreColor" val="#2563eb" title="标记蓝"><span className="w-3.5 h-3.5 rounded-full inline-block" style={{ background: "#2563eb" }} /></ToolBtn>
        <ToolBtn cmd="foreColor" val="#1e293b" title="正文黑"><span className="w-3.5 h-3.5 rounded-full inline-block" style={{ background: "#1e293b" }} /></ToolBtn>
        <span className="re-sep" />
        <ToolBtn cmd="insertUnorderedList" title="无序列表">•≡</ToolBtn>
        <ToolBtn cmd="insertOrderedList" title="有序列表">1≡</ToolBtn>
        <ToolBtn cmd="removeFormat" title="清除格式">⌫</ToolBtn>
      </div>
      {/* 编辑区 */}
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onFocus={() => {
          document.body.classList.add("writing");
          document.documentElement.setAttribute("data-motion", "focus");
        }}
        onBlur={() => {
          document.body.classList.remove("writing");
          // 恢复动效（尊重 reduced-motion）
          const rm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          document.documentElement.setAttribute("data-motion", rm ? "static" : "playing");
        }}
        onInput={() => {
          const el = ref.current;
          if (!el) return;
          // 清空后浏览器常残留 <br>，归一化为真正空以触发 :empty 占位暗纹
          if (isVisuallyEmpty(el.innerHTML)) el.innerHTML = "";
          onChange(el.innerHTML);
        }}
        data-placeholder={placeholder}
        className="re-editor"
      />
    </div>
  );
}
