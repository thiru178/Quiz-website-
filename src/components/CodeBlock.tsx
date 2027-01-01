import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  compact?: boolean;
}

export function CodeBlock({ code, compact = false }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  if (!code.trim()) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  return (
    <div className="relative rounded-xl bg-slate-900 text-slate-100 border border-slate-800 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/80 text-xs text-slate-400">
        <span>Code snippet</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code snippet"
          className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre
        className={`overflow-x-auto font-mono leading-relaxed text-slate-100 ${
          compact ? 'px-4 py-3 text-xs' : 'p-4 text-[13px]'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
