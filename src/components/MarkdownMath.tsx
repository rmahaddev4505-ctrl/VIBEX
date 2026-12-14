import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';

interface MarkdownMathProps {
  content: string;
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children ?? '').replace(/\n$/, '');
  const langMatch = /language-([\w-]+)/.exec(className || '');
  const language = langMatch ? langMatch[1] : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  if (!language && !rawCode.includes('\n')) {
    return <code>{children}</code>;
  }

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-[#2a171e] bg-[#08080c]">
      <div className="flex items-center justify-between border-b border-[#1d141a] bg-[#0d0d13] px-3 py-1.5 text-xs text-[#98a0b0]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-[#d4dae6] transition-colors hover:bg-[#1a1318] hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#60a5fa]" />
              <span className="text-[#60a5fa]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="!my-0 !border-0 !bg-transparent !p-3.5 overflow-x-auto">
        <code className="font-mono text-[13px] leading-relaxed text-[#e8ecf4]">{rawCode}</code>
      </pre>
    </div>
  );
}

function normalizeLatexDelimiters(md: string): string {
  // Preserve fenced code blocks and inline code while converting \( ... \) and \[ ... \]
  const segments = md.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
        .replace(/\\\(([^\n]*?)\\\)/g, (_m, inner: string) => `$${inner}$`);
    })
    .join('');
}

export const MarkdownMath: React.FC<MarkdownMathProps> = ({ content }) => {
  const normalized = normalizeLatexDelimiters(content);
  return (
    <div className="vibex-markdown break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          code({ className, children }) {
            return <CodeBlock className={className}>{children}</CodeBlock>;
          },
          pre({ children }) {
            return <>{children}</>;
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};
