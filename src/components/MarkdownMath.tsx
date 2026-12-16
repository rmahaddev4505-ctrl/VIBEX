import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';

interface MarkdownMathProps {
  content: string;
  isStreaming?: boolean;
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
    <div className="my-3 overflow-hidden rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--vb-border-subtle)] bg-[var(--vb-elevated)] px-3 py-1.5 text-xs text-[var(--vb-muted)]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-surface)]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
              <span className="text-[var(--vb-accent-text)]">Copied</span>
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
        <code className="font-mono text-[13px] leading-relaxed text-[var(--vb-text)]">{rawCode}</code>
      </pre>
    </div>
  );
}

const PrePassThrough: React.FC<{ children?: React.ReactNode }> = ({ children }) => <>{children}</>;

const MARKDOWN_COMPONENTS = {
  code: CodeBlock,
  pre: PrePassThrough,
};

function normalizeLatexDelimiters(md: string): string {
  // Preserve fenced code blocks and inline code while converting \( ... \) and \[ ... \]
  const segments = md.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
        .replace(/\\\(([^\n]*?)\\\)/g, (_m, inner: string) => `$${inner}$`)
        .replace(/(\*\*[^\n]+\*\*|(?<!\$)\$)\n([ \t]+(?:\$|Both\b|Here\b|Setting\b|Since\b|Therefore\b|Thus\b))/g, '$1  \n$2');
    })
    .join('');
}

export const MarkdownMath: React.FC<MarkdownMathProps> = ({ content, isStreaming = false }) => {
  const normalized = normalizeLatexDelimiters(content);
  return (
    <div
      className={`vibex-markdown break-words${isStreaming ? ' vibex-markdown-streaming' : ''}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={MARKDOWN_COMPONENTS}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};
