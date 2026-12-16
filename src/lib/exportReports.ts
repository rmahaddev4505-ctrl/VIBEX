import { jsPDF } from 'jspdf';
import type { ChatMessage, ChatSession, VerifiedArtifact } from '../types';
import {
  formatComplex,
  type QuantumGateOp,
  type QuantumSimulationResult,
} from './quantumEngine';

export interface QuantumCircuitReportInput {
  title?: string;
  numQubits: number;
  gates: QuantumGateOp[];
  result: QuantumSimulationResult;
  exportedAt?: number;
}

export interface ChatHistoryExportPayload {
  app: 'Vibex';
  creator: 'Mahaddev';
  schemaVersion: 1;
  exportedAt: string;
  totalSessions: number;
  totalMessages: number;
  sessions: Array<{
    id: string;
    title: string;
    pinned: boolean;
    createdAt: string;
    updatedAt: string;
    messages: Array<{
      id: string;
      role: 'user' | 'assistant';
      content: string;
      timestamp: string;
      modelLabel?: string;
      engineUsed?: string;
      reasoningLevel?: string;
      imageFileName?: string;
      sources?: Array<{ title: string; uri?: string; kind: string }>;
      verifiedArtifacts?: Array<{ kind: string; title: string }>;
    }>;
  }>;
}

const PDF_CHAR_MAP: Record<string, string> = {
  '⟨': '<',
  '⟩': '>',
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '⇒': '=>',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~=',
  '±': '+/-',
  '×': 'x',
  '÷': '/',
  '·': ' - ',
  '•': '-',
  '—': ' -- ',
  '–': '-',
  '…': '...',
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
  'π': 'pi',
  'Π': 'Pi',
  'ρ': 'rho',
  'ψ': 'psi',
  'Ψ': 'Psi',
  'φ': 'phi',
  'Φ': 'Phi',
  'α': 'alpha',
  'β': 'beta',
  'γ': 'gamma',
  'δ': 'delta',
  'θ': 'theta',
  'λ': 'lambda',
  'μ': 'mu',
  'σ': 'sigma',
  'Σ': 'Sum',
  'Ω': 'Omega',
  '∞': 'inf',
  '√': 'sqrt',
  '∑': 'Sum',
  '∫': 'Int',
  '∂': 'd',
  '²': '^2',
  '³': '^3',
  '⁰': '^0',
  '¹': '^1',
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  'ᵢ': '_i',
  '†': '+',
};

/**
 * Converts Unicode math & typographic punctuation into clean WinAnsi-safe text
 * so built-in PDF Helvetica / Courier fonts never emit garbled glyphs.
 */
export function sanitizePdfText(raw: string): string {
  let out = String(raw ?? '');
  for (const [unicodeChar, ascii] of Object.entries(PDF_CHAR_MAP)) {
    if (out.includes(unicodeChar)) {
      out = out.split(unicodeChar).join(ascii);
    }
  }
  // Replace any remaining non-ASCII characters cleanly
  return out
    .replace(/\r\n/g, '\n')
    .replace(/[^\x09\x0A\x20-\x7E]/g, ' ')
    .replace(/[ \t]+\n/g, '\n');
}

export interface ChatPdfExportOptions {
  includeReasoning?: boolean;
  includeArtifacts?: boolean;
  includeQiskitCode?: boolean;
}

export type PdfMarkdownBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'list'; items: string[] }
  | { kind: 'blockquote'; text: string }
  | { kind: 'divider' }
  | { kind: 'paragraph'; text: string };

/**
 * Replaces balanced-brace LaTeX commands like \frac{a}{b}, \sqrt{x}, \ket{00}, \bra{00}, \boxed{...}.
 */
function replaceBalancedLatexCommand(
  input: string,
  command: string,
  argCount: 1 | 2,
  formatter: (...args: string[]) => string
): string {
  const token = `\\${command}`;
  let out = input;
  let searchFrom = 0;

  while (true) {
    const idx = out.indexOf(token, searchFrom);
    if (idx === -1) break;

    const afterCmd = idx + token.length;
    if (afterCmd < out.length && /[a-zA-Z]/.test(out[afterCmd])) {
      searchFrom = afterCmd;
      continue;
    }

    let cursor = afterCmd;
    const args: string[] = [];
    let matchedAll = true;

    for (let a = 0; a < argCount; a += 1) {
      while (cursor < out.length && /\s/.test(out[cursor])) {
        cursor += 1;
      }
      if (out[cursor] !== '{') {
        matchedAll = false;
        break;
      }
      let depth = 0;
      const startContent = cursor + 1;
      let endContent = -1;
      while (cursor < out.length) {
        if (out[cursor] === '{') depth += 1;
        else if (out[cursor] === '}') {
          depth -= 1;
          if (depth === 0) {
            endContent = cursor;
            cursor += 1;
            break;
          }
        }
        cursor += 1;
      }
      if (endContent === -1) {
        matchedAll = false;
        break;
      }
      args.push(out.slice(startContent, endContent));
    }

    if (!matchedAll) {
      searchFrom = afterCmd;
      continue;
    }

    const replacement = formatter(...args);
    out = out.slice(0, idx) + replacement + out.slice(cursor);
    searchFrom = idx + replacement.length;
  }

  return out;
}

/**
 * Converts common LaTeX commands into clean readable notation for PDF reports.
 */
function cleanLatexForPdf(input: string): string {
  let out = String(input ?? '')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, eq: string) => `\n${eq.trim()}\n`)
    .replace(/\\\(([^\n]*?)\\\)/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, eq: string) => `\n${eq.trim()}\n`)
    .replace(/\$([^$\n]+)\$/g, '$1');

  for (let pass = 0; pass < 3; pass += 1) {
    out = replaceBalancedLatexCommand(out, 'frac', 2, (a, b) => {
      const ca = a.trim();
      const cb = b.trim();
      const wrapA = /[+\-\s]/.test(ca) && !/^\(.*\)$/.test(ca) ? `(${ca})` : ca;
      const wrapB = /[+\-\s]/.test(cb) && !/^\(.*\)$/.test(cb) ? `(${cb})` : cb;
      return `${wrapA}/${wrapB}`;
    });
    out = replaceBalancedLatexCommand(out, 'dfrac', 2, (a, b) => `(${a.trim()})/(${b.trim()})`);
    out = replaceBalancedLatexCommand(out, 'tfrac', 2, (a, b) => `${a.trim()}/${b.trim()}`);
    out = replaceBalancedLatexCommand(out, 'sqrt', 1, (a) => `sqrt(${a.trim()})`);
    out = replaceBalancedLatexCommand(out, 'ket', 1, (a) => `|${a.trim()}>`);
    out = replaceBalancedLatexCommand(out, 'bra', 1, (a) => `<${a.trim()}|`);
    out = replaceBalancedLatexCommand(out, 'braket', 1, (a) => `<${a.trim()}>`);
    out = replaceBalancedLatexCommand(out, 'boxed', 1, (a) => `[${a.trim()}]`);
    out = replaceBalancedLatexCommand(out, 'text', 1, (a) => a);
    out = replaceBalancedLatexCommand(out, 'textbf', 1, (a) => a);
    out = replaceBalancedLatexCommand(out, 'mathbf', 1, (a) => a);
    out = replaceBalancedLatexCommand(out, 'mathrm', 1, (a) => a);
    out = replaceBalancedLatexCommand(out, 'operatorname', 1, (a) => a);
    out = replaceBalancedLatexCommand(out, 'hat', 1, (a) => a.trim());
    out = replaceBalancedLatexCommand(out, 'bar', 1, (a) => a.trim());
    out = replaceBalancedLatexCommand(out, 'pmod', 1, (a) => `(mod ${a.trim()})`);
  }

  return out
    .replace(/\\left\s*/g, '')
    .replace(/\\right\s*/g, '')
    .replace(/\\displaystyle\s*/g, '')
    .replace(/\\lvert\s*/g, '|')
    .replace(/\s*\\rvert/g, '|')
    .replace(/\\langle\s*/g, '<')
    .replace(/\s*\\rangle/g, '>')
    .replace(/\\otimes\b/g, '(x)')
    .replace(/\\oplus\b/g, '(+)')
    .replace(/\\dagger\b/g, '+')
    .replace(/\\equiv\b/g, '==')
    .replace(/\\times\b/g, 'x')
    .replace(/\\cdot\b/g, '*')
    .replace(/\\pm\b/g, '+/-')
    .replace(/\\in\b/g, 'in')
    .replace(/\\notin\b/g, 'not in')
    .replace(/\\le\b|\\leq\b/g, '<=')
    .replace(/\\ge\b|\\geq\b/g, '>=')
    .replace(/\\ne\b|\\neq\b/g, '!=')
    .replace(/\\approx\b/g, '~=')
    .replace(/\\to\b|\\rightarrow\b/g, '->')
    .replace(/\\leftarrow\b/g, '<-')
    .replace(/\\leftrightarrow\b/g, '<->')
    .replace(/\\Rightarrow\b/g, '=>')
    .replace(/\\sum\b/g, 'Sum')
    .replace(/\\prod\b/g, 'Prod')
    .replace(/\\int\b/g, 'Int')
    .replace(/\\partial\b/g, 'd')
    .replace(/\\infty\b/g, 'inf')
    .replace(/\\hbar\b/g, 'hbar')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\Phi(?![a-zA-Z])/g, 'Phi')
    .replace(/\\Psi(?![a-zA-Z])/g, 'Psi')
    .replace(/\\Delta(?![a-zA-Z])/g, 'Delta')
    .replace(/\\Sigma(?![a-zA-Z])/g, 'Sum')
    .replace(/\\Omega(?![a-zA-Z])/g, 'Omega')
    .replace(/\\alpha(?![a-zA-Z])/g, 'alpha')
    .replace(/\\beta(?![a-zA-Z])/g, 'beta')
    .replace(/\\gamma(?![a-zA-Z])/g, 'gamma')
    .replace(/\\delta(?![a-zA-Z])/g, 'delta')
    .replace(/\\theta(?![a-zA-Z])/g, 'theta')
    .replace(/\\lambda(?![a-zA-Z])/g, 'lambda')
    .replace(/\\sigma(?![a-zA-Z])/g, 'sigma')
    .replace(/\\phi(?![a-zA-Z])/g, 'phi')
    .replace(/\\psi(?![a-zA-Z])/g, 'psi')
    .replace(/\\pi(?![a-zA-Z])/g, 'pi')
    .replace(/\\rho(?![a-zA-Z])/g, 'rho');
}

function cleanInlineMarkdown(text: string): string {
  const cleaned = cleanLatexForPdf(text)
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
  return sanitizePdfText(cleaned).replace(/\s+/g, ' ').trim();
}

/**
 * Strips heavy Markdown & LaTeX formatting markers for clean prose paragraphs in PDF reports
 * while preserving line breaks, bullet points, and readable math notation.
 */
export function formatMarkdownForPdf(markdown: string): string {
  const cleaned = cleanLatexForPdf(markdown)
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '\n')
    .replace(/```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');

  return sanitizePdfText(cleaned).replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Parses Markdown into structured blocks (headings, tables, fenced code blocks,
 * bullet/numbered lists, and prose paragraphs) for formatted PDF rendering.
 */
export function parseMarkdownBlocksForPdf(markdown: string): PdfMarkdownBlock[] {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: PdfMarkdownBlock[] = [];
  let i = 0;

  const isTableRow = (line: string) => /^\s*\|.+\|\s*$/.test(line);
  const isTableSeparator = (line: string) => /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line);
  const isDivider = (line: string) => /^(?:-{3,}|\*{3,}|_{3,})$/.test(line);
  const isBlockquote = (line: string) => /^\s*>\s?/.test(line);
  const splitCells = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cleanInlineMarkdown(cell));

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (isDivider(trimmed)) {
      blocks.push({ kind: 'divider' });
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
    if (fenceMatch) {
      const language = fenceMatch[1] || 'code';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({
        kind: 'code',
        language,
        code: sanitizePdfText(codeLines.join('\n')).trimEnd(),
      });
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        kind: 'heading',
        level: headingMatch[1].length,
        text: cleanInlineMarkdown(headingMatch[2]),
      });
      i++;
      continue;
    }

    // Blockquote
    if (isBlockquote(raw)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquote(lines[i])) {
        quoteLines.push(cleanInlineMarkdown(lines[i].replace(/^\s*>\s?/, '')));
        i++;
      }
      const quoteText = quoteLines.filter(Boolean).join('\n');
      if (quoteText) {
        blocks.push({ kind: 'blockquote', text: quoteText });
      }
      continue;
    }

    // Markdown table
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableSeparator(lines[i + 1].trim())) {
      const headers = splitCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i].trim())) {
        rows.push(splitCells(lines[i]));
        i++;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // Bullet or numbered list (with indented continuation lines preserved)
    if (/^(?:[-*+]\s+|\d+[.)]\s+)/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[i].trim())) {
        const parts = [cleanInlineMarkdown(lines[i].trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, ''))];
        i++;
        while (
          i < lines.length &&
          /^\s{2,}\S/.test(lines[i]) &&
          !/^(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[i].trim()) &&
          !lines[i].trim().startsWith('```')
        ) {
          parts.push(cleanInlineMarkdown(lines[i].trim()));
          i++;
        }
        items.push(parts.filter(Boolean).join('\n'));
      }
      blocks.push({ kind: 'list', items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isDivider(lines[i].trim()) &&
      !isBlockquote(lines[i]) &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !/^(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[i].trim()) &&
      !(isTableRow(lines[i].trim()) && i + 1 < lines.length && isTableSeparator(lines[i + 1].trim()))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const paraText = formatMarkdownForPdf(paraLines.join('\n'));
    if (paraText) {
      blocks.push({ kind: 'paragraph', text: paraText });
    }
  }

  return blocks;
}

/**
 * Produces a clean, safe export filename with YYYY-MM-DD date stamp.
 */
export function buildExportFilename(
  prefix: string,
  label: string,
  ext: 'pdf' | 'json' | 'md',
  timestamp = Date.now()
): string {
  const dateStr = new Date(timestamp).toISOString().slice(0, 10);
  const slug = sanitizePdfText(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return slug ? `${prefix}-${slug}-${dateStr}.${ext}` : `${prefix}-${dateStr}.${ext}`;
}

function formatReadableDate(ts: number): string {
  try {
    return sanitizePdfText(
      new Date(ts).toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  } catch {
    return new Date(ts).toISOString();
  }
}

function summarizeArtifact(artifact: VerifiedArtifact): string {
  if (artifact.kind === 'quantum_circuit') {
    const gateList =
      artifact.gates.length === 0
        ? 'Identity'
        : artifact.gates
            .map((g) =>
              g.control !== undefined ? `${g.gate}(q${g.control}->q${g.target})` : `${g.gate}(q${g.target})`
            )
            .join(' -> ');
    return sanitizePdfText(
      `[Verified Quantum Circuit] ${artifact.title} (${artifact.numQubits}Q): ${gateList} | State: ${artifact.simulation.diracNotation} | Entanglement S(rho0) = ${artifact.simulation.entanglementEntropy.toFixed(4)} bits`
    );
  }
  if (artifact.kind === 'matrix_algebra') {
    return sanitizePdfText(
      `[Verified Matrix Analysis] ${artifact.title}: det = ${artifact.determinant.toFixed(4)}, trace = ${artifact.trace.toFixed(4)}, eigenvalues = [${artifact.eigenvalues.join(', ')}]`
    );
  }
  const evalSummary =
    artifact.evaluatedAtX !== undefined && artifact.evaluatedValue !== undefined
      ? ` | f(${artifact.evaluatedAtX}) = ${artifact.evaluatedValue.toFixed(4)}`
      : '';
  return sanitizePdfText(`[Verified Math Plot] ${artifact.title}: f(x) = ${artifact.expression}${evalSummary}`);
}

/**
 * Serializes all chat sessions into a portable JSON backup (omitting raw base64 image blobs).
 */
export function serializeChatHistoryJson(
  sessions: ChatSession[],
  exportedAt = Date.now()
): string {
  const ordered = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  const totalMessages = ordered.reduce((sum, s) => sum + s.messages.length, 0);

  const payload: ChatHistoryExportPayload = {
    app: 'Vibex',
    creator: 'Mahaddev',
    schemaVersion: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    totalSessions: ordered.length,
    totalMessages,
    sessions: ordered.map((s) => ({
      id: s.id,
      title: s.title,
      pinned: Boolean(s.pinned),
      createdAt: new Date(s.createdAt).toISOString(),
      updatedAt: new Date(s.updatedAt).toISOString(),
      messages: s.messages
        .filter((m) => !m.isError)
        .map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          timestamp: new Date(m.timestamp).toISOString(),
          ...(m.modelLabel ? { modelLabel: m.modelLabel } : {}),
          ...(m.engineUsed ? { engineUsed: m.engineUsed } : {}),
          ...(m.reasoningLevel ? { reasoningLevel: m.reasoningLevel } : {}),
          ...(m.imageAttachment ? { imageFileName: m.imageAttachment.fileName } : {}),
          ...(m.sources && m.sources.length > 0
            ? {
                sources: m.sources.map((src) => ({
                  title: src.title,
                  ...(src.uri ? { uri: src.uri } : {}),
                  kind: src.kind,
                })),
              }
            : {}),
          ...(m.verifiedArtifacts && m.verifiedArtifacts.length > 0
            ? {
                verifiedArtifacts: m.verifiedArtifacts.map((a) => ({
                  kind: a.kind,
                  title: a.title,
                })),
              }
            : {}),
        })),
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Serializes chat sessions into a clean Markdown document suitable for notes or Git repos.
 */
export function serializeChatHistoryMarkdown(
  sessions: ChatSession[],
  exportedAt = Date.now()
): string {
  const ordered = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  const totalMessages = ordered.reduce(
    (sum, s) => sum + s.messages.filter((m) => !m.isError).length,
    0
  );

  const lines: string[] = [
    '# Vibex Chat History Export',
    '',
    `- **Exported:** ${new Date(exportedAt).toISOString()}`,
    `- **Sessions:** ${ordered.length}`,
    `- **Messages:** ${totalMessages}`,
    '- **Workspace:** Vibex - created by Mahaddev',
    '',
    '---',
    '',
  ];

  for (const session of ordered) {
    const validMsgs = session.messages.filter((m) => !m.isError);
    lines.push(`## ${session.title}${session.pinned ? ' [Pinned]' : ''}`);
    lines.push(
      `*Updated: ${new Date(session.updatedAt).toISOString()} | Messages: ${validMsgs.length}*`
    );
    lines.push('');

    if (validMsgs.length === 0) {
      lines.push('_Empty session._');
      lines.push('');
    } else {
      for (const msg of validMsgs) {
        const speaker = msg.role === 'user' ? 'User' : `Vibex${msg.modelLabel ? ` (${msg.modelLabel})` : ''}`;
        lines.push(`### ${speaker} — ${new Date(msg.timestamp).toISOString()}`);
        if (msg.imageAttachment) {
          lines.push(`> Attached image: \`${msg.imageAttachment.fileName}\``);
        }
        lines.push(msg.content.trim());
        if (msg.verifiedArtifacts && msg.verifiedArtifacts.length > 0) {
          lines.push('');
          for (const art of msg.verifiedArtifacts) {
            lines.push(`- ${summarizeArtifact(art)}`);
          }
        }
        if (msg.sources && msg.sources.length > 0) {
          lines.push('');
          lines.push('**Sources:**');
          for (const src of msg.sources) {
            lines.push(src.uri ? `- [${src.title}](${src.uri})` : `- ${src.title}`);
          }
        }
        lines.push('');
      }
    }

    lines.push('---');
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

/* -------------------------------------------------------------------------- */
/*  Formatted PDF Generation (jsPDF — 100% Client-Side, Works Offline & PWA)  */
/* -------------------------------------------------------------------------- */

const PAGE_MARGIN = 15;

function applyRunningFooters(doc: jsPDF, reportSubtitle: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(215, 215, 220);
    doc.setLineWidth(0.25);
    doc.line(PAGE_MARGIN, pageHeight - 13, pageWidth - PAGE_MARGIN, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 110);
    doc.text(sanitizePdfText(reportSubtitle).slice(0, 72), PAGE_MARGIN, pageHeight - 8);
    doc.text(
      `Page ${p} of ${totalPages}  |  Vibex - created by Mahaddev`,
      pageWidth - PAGE_MARGIN,
      pageHeight - 8,
      { align: 'right' }
    );
  }
}

function drawReportHeader(
  doc: jsPDF,
  eyebrow: string,
  title: string,
  metaLine: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  const titleLines = (doc.splitTextToSize(sanitizePdfText(title || 'Vibex Report'), contentWidth - 10) as string[]).slice(
    0,
    2
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  const metaLines = (doc.splitTextToSize(sanitizePdfText(metaLine), contentWidth - 10) as string[]).slice(0, 2);

  const boxHeight = 14 + titleLines.length * 6 + metaLines.length * 4.2 + 3;

  doc.setFillColor(12, 12, 16);
  doc.roundedRect(PAGE_MARGIN, 12, contentWidth, boxHeight, 3, 3, 'F');

  // Subtle top-to-side cyan/slate accent bar inside banner
  doc.setFillColor(46, 178, 212);
  doc.roundedRect(PAGE_MARGIN, 12, 2.2, boxHeight, 1, 1, 'F');

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(150, 206, 224);
  doc.text(sanitizePdfText(eyebrow).toUpperCase(), PAGE_MARGIN + 6, 18.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(255, 255, 255);
  let ty = 26;
  for (const tl of titleLines) {
    doc.text(tl, PAGE_MARGIN + 6, ty);
    ty += 6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(195, 200, 212);
  let my = ty + 0.8;
  for (const ml of metaLines) {
    doc.text(ml, PAGE_MARGIN + 6, my);
    my += 4.2;
  }

  return 12 + boxHeight + 6;
}

interface FramedBoxOptions {
  x: number;
  width: number;
  label: string;
  lines: string[];
  startY: number;
  maxY: number;
  dark?: boolean;
  fontSize?: number;
  lineHeight?: number;
  fillRgb?: [number, number, number];
  borderRgb?: [number, number, number];
  labelRgb?: [number, number, number];
  textRgb?: [number, number, number];
}

function renderFramedMonospaceBox(doc: jsPDF, opts: FramedBoxOptions): number {
  const {
    x,
    width,
    label,
    lines,
    maxY,
    dark = false,
    fontSize = 8,
    lineHeight = 4,
    fillRgb = dark ? [16, 17, 22] : [245, 246, 250],
    borderRgb = dark ? [44, 48, 60] : [210, 214, 224],
    labelRgb = dark ? [150, 206, 224] : [92, 98, 114],
    textRgb = dark ? [236, 238, 244] : [28, 30, 38],
  } = opts;

  let y = opts.startY;
  const safeLines = lines.length > 0 ? lines : [' '];
  let idx = 0;
  let chunkIndex = 0;

  while (idx < safeLines.length) {
    const headerH = 6.2;
    const minNeeded = headerH + lineHeight + 4;
    if (y + minNeeded > maxY) {
      doc.addPage();
      y = 18;
    }

    const availableH = maxY - y;
    const maxLinesFit = Math.max(1, Math.floor((availableH - headerH - 3.2) / lineHeight));
    const slice = safeLines.slice(idx, idx + maxLinesFit);
    const boxH = headerH + slice.length * lineHeight + 3;

    doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
    doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, width, boxH, 1.8, 1.8, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(labelRgb[0], labelRgb[1], labelRgb[2]);
    const headerLabel = chunkIndex === 0 ? label : `${label} (CONT.)`;
    doc.text(sanitizePdfText(headerLabel).toUpperCase(), x + 3.5, y + 4.1);

    doc.setFont('courier', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
    let ly = y + headerH + 2.2;
    for (const line of slice) {
      doc.text(line, x + 3.5, ly);
      ly += lineHeight;
    }

    idx += slice.length;
    chunkIndex += 1;
    y += boxH + 3;

    if (idx < safeLines.length) {
      doc.addPage();
      y = 18;
    }
  }

  return y;
}

function renderQuantumCircuitSection(
  doc: jsPDF,
  input: {
    title: string;
    numQubits: number;
    gates: QuantumGateOp[];
    result: QuantumSimulationResult;
    sectionPrefix?: string;
    compact?: boolean;
    includeQiskit?: boolean;
  },
  startY: number
): number {
  const {
    title,
    numQubits,
    gates,
    result,
    sectionPrefix = '',
    compact = false,
    includeQiskit = true,
  } = input;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;
  let y = startY;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = 18;
    }
  };

  if (compact) {
    // Card banner for inline verified artifact inside chat reports
    ensureSpace(44);
    doc.setFillColor(16, 18, 24);
    doc.setDrawColor(46, 178, 212);
    doc.setLineWidth(0.35);
    doc.roundedRect(PAGE_MARGIN, y, contentWidth, 9.5, 1.8, 1.8, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(150, 206, 224);
    doc.text('VERIFIED QUANTUM CIRCUIT', PAGE_MARGIN + 3.5, y + 4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(title).slice(0, 56), PAGE_MARGIN + 3.5, y + 7.9);

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(200, 210, 224);
    doc.text(
      `${numQubits}Q  |  ${gates.length} Gate${gates.length === 1 ? '' : 's'}  |  Norm ${result.normalizationSum.toFixed(4)}`,
      pageWidth - PAGE_MARGIN - 3.5,
      y + 6.2,
      { align: 'right' }
    );
    y += 15.5;
  }

  // 1. Vector-Drawn Quantum Wire Topology
  const wireSpacing = compact ? 10 : 12;
  const diagramHeight = Math.max(compact ? 22 : 26, numQubits * wireSpacing + 12);
  ensureSpace(diagramHeight + 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 9.5 : 11);
  doc.setTextColor(15, 15, 20);
  doc.text(
    sectionPrefix
      ? `${sectionPrefix} Quantum Wire Topology`
      : compact
        ? 'Quantum Wire Topology'
        : '1. Quantum Wire Topology',
    PAGE_MARGIN,
    y
  );
  y += 3.8;

  doc.setFillColor(12, 12, 16);
  doc.setDrawColor(44, 48, 58);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, diagramHeight, 2.2, 2.2, 'FD');

  const wireStartX = PAGE_MARGIN + 18;
  const wireEndX = pageWidth - PAGE_MARGIN - 6;
  const wireSpan = wireEndX - wireStartX;

  for (let q = 0; q < numQubits; q += 1) {
    const wy = y + 9 + q * wireSpacing;
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(190, 196, 210);
    doc.text(`|q${q}>`, PAGE_MARGIN + 4, wy + 1);

    doc.setDrawColor(92, 98, 112);
    doc.setLineWidth(0.35);
    doc.line(wireStartX, wy, wireEndX, wy);
  }

  const maxVisibleGates = Math.min(gates.length, 15);
  const stepX =
    maxVisibleGates > 0
      ? Math.min(13.5, (wireSpan - 8) / Math.max(1, maxVisibleGates))
      : 13.5;

  for (let idx = 0; idx < maxVisibleGates; idx += 1) {
    const op = gates[idx];
    const gx = wireStartX + 7 + idx * stepX;
    const yTarget = y + 9 + op.target * wireSpacing;
    const yControl = op.control !== undefined ? y + 9 + op.control * wireSpacing : yTarget;

    if (op.gate === 'CNOT' && op.control !== undefined) {
      doc.setDrawColor(145, 218, 240);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFillColor(145, 218, 240);
      doc.circle(gx, yControl, 1.35, 'F');
      doc.setFillColor(12, 12, 16);
      doc.circle(gx, yTarget, 3, 'FD');
      doc.line(gx - 1.9, yTarget, gx + 1.9, yTarget);
      doc.line(gx, yTarget - 1.9, gx, yTarget + 1.9);
    } else if (op.gate === 'CZ' && op.control !== undefined) {
      doc.setDrawColor(210, 214, 224);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFillColor(255, 255, 255);
      doc.circle(gx, yControl, 1.4, 'F');
      doc.circle(gx, yTarget, 1.4, 'F');
    } else if (op.gate === 'SWAP' && op.control !== undefined) {
      doc.setDrawColor(210, 214, 224);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text('x', gx, yControl + 1, { align: 'center' });
      doc.text('x', gx, yTarget + 1, { align: 'center' });
    } else {
      const shortLabel = op.gate === 'RX_PI2' ? 'RX' : op.gate === 'RY_PI2' ? 'RY' : op.gate;
      doc.setFillColor(28, 32, 42);
      doc.setDrawColor(145, 218, 240);
      doc.setLineWidth(0.38);
      doc.roundedRect(gx - 3.8, yTarget - 3.3, 7.6, 6.6, 1.2, 1.2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(255, 255, 255);
      doc.text(shortLabel, gx, yTarget + 1, { align: 'center' });
    }
  }

  y += diagramHeight + 4.5;

  const gateSummary =
    gates.length === 0
      ? 'Identity circuit (no gates applied)'
      : gates
          .map(
            (g, i) =>
              `${i + 1}. ${g.gate}${g.control !== undefined ? `(q${g.control}->q${g.target})` : `(q${g.target})`}`
          )
          .join('   ');
  const gateLines = doc.splitTextToSize(`Gate Sequence: ${gateSummary}`, contentWidth) as string[];
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(75, 78, 90);
  for (const gl of gateLines) {
    ensureSpace(4.2);
    doc.text(gl, PAGE_MARGIN, y);
    y += 4;
  }

  y += 3;

  // 2. Statevector & Entanglement Metrics Card
  const ketWrapped = doc.splitTextToSize(
    `Dirac Statevector |psi>: ${sanitizePdfText(result.diracNotation)}`,
    contentWidth - 8
  ) as string[];
  const metricHeight = 12 + ketWrapped.length * 4.2;
  ensureSpace(metricHeight + 9);

  if (!compact) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 15, 20);
    doc.text('2. Quantum State & Entanglement Metrics', PAGE_MARGIN, y);
    y += 4.5;
  }

  doc.setFillColor(246, 247, 250);
  doc.setDrawColor(212, 215, 224);
  doc.setLineWidth(0.25);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, metricHeight, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(18, 20, 26);
  doc.text(
    `Entanglement Entropy S(rho0): ${result.entanglementEntropy.toFixed(4)} bits     |     Normalization: ${result.normalizationSum.toFixed(6)}`,
    PAGE_MARGIN + 4,
    y + 6
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(45, 48, 58);
  let ky = y + 11.5;
  for (const kl of ketWrapped) {
    doc.text(kl, PAGE_MARGIN + 4, ky);
    ky += 4.2;
  }
  y += metricHeight + 5.5;

  // 3. Computational Basis Probabilities (in compact mode, show non-zero + up to 8 states cleanly)
  const statesToShow = compact
    ? result.basisStates.filter((s) => s.probability > 0.0005 || result.basisStates.length <= 8).slice(0, 12)
    : result.basisStates;

  ensureSpace(15 + Math.min(statesToShow.length, 4) * 5.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 9.5 : 11);
  doc.setTextColor(15, 15, 20);
  doc.text(
    compact ? 'Computational Basis Probabilities' : '3. Computational Basis Probabilities',
    PAGE_MARGIN,
    y
  );
  y += 4.2;

  doc.setFillColor(238, 240, 245);
  doc.rect(PAGE_MARGIN, y, contentWidth, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(40, 42, 50);
  doc.text('Basis', PAGE_MARGIN + 3, y + 4.1);
  doc.text('Distribution', PAGE_MARGIN + 26, y + 4.1);
  doc.text('Probability', PAGE_MARGIN + 114, y + 4.1, { align: 'right' });
  doc.text('Complex Amplitude', pageWidth - PAGE_MARGIN - 3, y + 4.1, { align: 'right' });
  y += 9.5;

  for (const st of statesToShow) {
    ensureSpace(5.6);
    const pct = st.probability * 100;
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(20, 20, 25);
    doc.text(`|${st.basis}>`, PAGE_MARGIN + 3, y);

    const barMaxW = 68;
    doc.setFillColor(232, 234, 240);
    doc.roundedRect(PAGE_MARGIN + 26, y - 2.5, barMaxW, 2.8, 0.9, 0.9, 'F');
    if (pct > 0.01) {
      doc.setFillColor(22, 26, 36);
      doc.roundedRect(PAGE_MARGIN + 26, y - 2.5, Math.max(1.5, (barMaxW * pct) / 100), 2.8, 0.9, 0.9, 'F');
    }

    doc.setFont('courier', 'normal');
    doc.setTextColor(20, 20, 25);
    doc.text(`${pct.toFixed(1)}%`, PAGE_MARGIN + 114, y, { align: 'right' });
    doc.setTextColor(75, 78, 90);
    doc.text(sanitizePdfText(formatComplex(st.amplitude)), pageWidth - PAGE_MARGIN - 3, y, {
      align: 'right',
    });
    y += 5.2;
  }
  y += 4;

  // 4. Reduced Bloch Vectors & Purity
  ensureSpace(15 + result.blochVectors.length * 5.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 9.5 : 11);
  doc.setTextColor(15, 15, 20);
  doc.text(compact ? 'Reduced Bloch Vectors & Purity' : '4. Reduced Bloch Vectors & Purity', PAGE_MARGIN, y);
  y += 4.2;

  doc.setFillColor(238, 240, 245);
  doc.rect(PAGE_MARGIN, y, contentWidth, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(40, 42, 50);
  doc.text('Qubit', PAGE_MARGIN + 3, y + 4.1);
  doc.text('Bloch Coordinates (x, y, z)', PAGE_MARGIN + 28, y + 4.1);
  doc.text('Purity Tr(rho^2)', PAGE_MARGIN + 132, y + 4.1, { align: 'right' });
  doc.text('P(|1>)', pageWidth - PAGE_MARGIN - 3, y + 4.1, { align: 'right' });
  y += 9.5;

  for (const bv of result.blochVectors) {
    ensureSpace(5.5);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(20, 20, 25);
    doc.text(`q${bv.qubit}`, PAGE_MARGIN + 3, y);
    doc.text(`(x=${bv.x.toFixed(3)}, y=${bv.y.toFixed(3)}, z=${bv.z.toFixed(3)})`, PAGE_MARGIN + 28, y);
    doc.text(bv.purity.toFixed(4), PAGE_MARGIN + 132, y, { align: 'right' });
    doc.text(`${(bv.probOne * 100).toFixed(1)}%`, pageWidth - PAGE_MARGIN - 3, y, { align: 'right' });
    y += 5.2;
  }
  y += 4;

  // 5. Executable Qiskit Python Code
  if (includeQiskit && result.qiskitCode.trim()) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.9);
    const wrappedQiskit: string[] = [];
    for (const rawLine of sanitizePdfText(result.qiskitCode).split('\n')) {
      const split = doc.splitTextToSize(rawLine || ' ', contentWidth - 8) as string[];
      wrappedQiskit.push(...split);
    }

    ensureSpace(18);
    if (!compact) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 15, 20);
      doc.text('5. Executable Qiskit Python Implementation', PAGE_MARGIN, y);
      y += 4.2;
    }

    y = renderFramedMonospaceBox(doc, {
      x: PAGE_MARGIN,
      width: contentWidth,
      label: 'Qiskit Python Circuit Implementation',
      lines: wrappedQiskit,
      startY: y,
      maxY,
      dark: true,
      fontSize: 7.8,
      lineHeight: 4,
    });
  }

  return y;
}

function renderMatrixArtifactSection(
  doc: jsPDF,
  artifact: Extract<VerifiedArtifact, { kind: 'matrix_algebra' }>,
  startY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;
  let y = startY;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = 18;
    }
  };

  const formatMatrixRows = (label: string, m: number[][]): string[] => {
    const formatted = m.map(
      (row) =>
        '[ ' +
        row.map((val) => (Number.isInteger(val) ? String(val) : val.toFixed(3)).padStart(7, ' ')).join('  ') +
        ' ]'
    );
    return [`${label}:`, ...formatted];
  };

  const matrixLines: string[] = [...formatMatrixRows('Matrix A', artifact.matrixA)];
  if (artifact.inverse) {
    matrixLines.push('', ...formatMatrixRows('Inverse A^-1', artifact.inverse));
  }
  if (artifact.product) {
    matrixLines.push('', ...formatMatrixRows('Product A*B', artifact.product));
  }
  if (artifact.commutator) {
    matrixLines.push('', ...formatMatrixRows('Commutator [A, B]', artifact.commutator));
  }

  const metricSummary = sanitizePdfText(
    `det(A) = ${artifact.determinant.toFixed(4)}   |   Tr(A) = ${artifact.trace.toFixed(4)}   |   Symmetric: ${artifact.isSymmetric ? 'Yes' : 'No'}   |   Unitary: ${artifact.isUnitary ? 'Yes' : 'No'}`
  );
  const eigLines = doc.splitTextToSize(
    sanitizePdfText(`Eigenvalues lambda: [${artifact.eigenvalues.join(', ')}]`),
    contentWidth - 8
  ) as string[];

  ensureSpace(26);
  doc.setFillColor(20, 22, 30);
  doc.setDrawColor(95, 115, 150);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, 9, 1.8, 1.8, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(175, 205, 235);
  doc.text('VERIFIED MATRIX ALGEBRA', PAGE_MARGIN + 3.5, y + 3.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  doc.text(sanitizePdfText(artifact.title).slice(0, 66), PAGE_MARGIN + 3.5, y + 7.5);
  y += 11;

  y = renderFramedMonospaceBox(doc, {
    x: PAGE_MARGIN,
    width: contentWidth,
    label: 'Exact Matrix Representation',
    lines: matrixLines,
    startY: y,
    maxY,
    dark: false,
    fontSize: 8.1,
    lineHeight: 4.1,
  });

  const infoH = 9 + eigLines.length * 4.2;
  ensureSpace(infoH + 4);
  doc.setFillColor(246, 247, 250);
  doc.setDrawColor(212, 215, 224);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, infoH, 1.6, 1.6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.setTextColor(22, 24, 30);
  doc.text(metricSummary, PAGE_MARGIN + 4, y + 5.2);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(55, 58, 70);
  let ey = y + 9.8;
  for (const el of eigLines) {
    doc.text(el, PAGE_MARGIN + 4, ey);
    ey += 4.2;
  }

  return y + infoH + 5;
}

function renderMathPlotArtifactSection(
  doc: jsPDF,
  artifact: Extract<VerifiedArtifact, { kind: 'math_plot' }>,
  startY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;
  let y = startY;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = 18;
    }
  };

  ensureSpace(64);
  doc.setFillColor(16, 18, 24);
  doc.setDrawColor(80, 165, 200);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, 9, 1.8, 1.8, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(150, 206, 224);
  doc.text('VERIFIED FUNCTION & CALCULUS PLOT', PAGE_MARGIN + 3.5, y + 3.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  doc.text(sanitizePdfText(`${artifact.title}  |  f(x) = ${artifact.expression}`).slice(0, 68), PAGE_MARGIN + 3.5, y + 7.5);
  y += 11;

  // Vector Plot Box
  const plotH = 44;
  ensureSpace(plotH + 14);
  doc.setFillColor(12, 13, 18);
  doc.setDrawColor(46, 52, 66);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, plotH, 2, 2, 'FD');

  const padX = 12;
  const padY = 6;
  const innerW = contentWidth - padX * 2;
  const innerH = plotH - padY * 2 - 4;
  const x0 = PAGE_MARGIN + padX;
  const yTop = y + padY;

  const pts = artifact.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length >= 2) {
    const ys = pts.map((p) => p.y);
    let yMin = Math.min(...ys);
    let yMax = Math.max(...ys);
    if (Math.abs(yMax - yMin) < 1e-6) {
      yMin -= 1;
      yMax += 1;
    }
    const yPad = (yMax - yMin) * 0.12;
    yMin -= yPad;
    yMax += yPad;

    const mapX = (px: number) =>
      x0 + ((px - artifact.xMin) / (artifact.xMax - artifact.xMin || 1)) * innerW;
    const mapY = (py: number) =>
      yTop + innerH - ((py - yMin) / (yMax - yMin || 1)) * innerH;

    // Axes if 0 lies inside domain/range
    doc.setDrawColor(72, 78, 92);
    doc.setLineWidth(0.25);
    if (yMin <= 0 && yMax >= 0) {
      const zy = mapY(0);
      doc.line(x0, zy, x0 + innerW, zy);
    }
    if (artifact.xMin <= 0 && artifact.xMax >= 0) {
      const zx = mapX(0);
      doc.line(zx, yTop, zx, yTop + innerH);
    }

    // Curve segments
    doc.setDrawColor(86, 204, 242);
    doc.setLineWidth(0.65);
    for (let i = 1; i < pts.length; i += 1) {
      const p1 = pts[i - 1];
      const p2 = pts[i];
      doc.line(mapX(p1.x), mapY(p1.y), mapX(p2.x), mapY(p2.y));
    }

    // Highlight evaluated point if present
    if (
      artifact.evaluatedAtX !== undefined &&
      artifact.evaluatedValue !== undefined &&
      Number.isFinite(artifact.evaluatedValue) &&
      artifact.evaluatedAtX >= artifact.xMin &&
      artifact.evaluatedAtX <= artifact.xMax
    ) {
      const hx = mapX(artifact.evaluatedAtX);
      const hy = mapY(artifact.evaluatedValue);
      doc.setFillColor(255, 255, 255);
      doc.circle(hx, hy, 1.3, 'F');
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(175, 182, 198);
    doc.text(
      `x in [${artifact.xMin.toFixed(1)}, ${artifact.xMax.toFixed(1)}]`,
      x0,
      y + plotH - 2.6
    );
    doc.text(
      `y in [${yMin.toFixed(2)}, ${yMax.toFixed(2)}]`,
      x0 + innerW,
      y + plotH - 2.6,
      { align: 'right' }
    );
  }

  y += plotH + 3.5;

  const evalParts: string[] = [];
  if (artifact.evaluatedValue !== undefined) {
    evalParts.push(`f(${artifact.evaluatedAtX ?? 0}) = ${artifact.evaluatedValue.toFixed(5)}`);
  }
  if (artifact.derivativeAtX !== undefined) {
    evalParts.push(`f'(${artifact.evaluatedAtX ?? 0}) = ${artifact.derivativeAtX.toFixed(5)}`);
  }
  if (artifact.integralValue !== undefined && artifact.integralBounds) {
    evalParts.push(
      `Int[${artifact.integralBounds[0].toFixed(3)}, ${artifact.integralBounds[1].toFixed(3)}] = ${artifact.integralValue.toFixed(6)}`
    );
  }

  if (evalParts.length > 0) {
    ensureSpace(10);
    doc.setFillColor(246, 247, 250);
    doc.setDrawColor(212, 215, 224);
    doc.roundedRect(PAGE_MARGIN, y, contentWidth, 7.5, 1.4, 1.4, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(25, 28, 36);
    doc.text(sanitizePdfText(evalParts.join('   |   ')), PAGE_MARGIN + 4, y + 5);
    y += 10;
  }

  return y + 2;
}

function renderVerifiedArtifactIntoPdf(
  doc: jsPDF,
  artifact: VerifiedArtifact,
  startY: number,
  options: { includeQiskitCode?: boolean; compact?: boolean } = {}
): number {
  if (artifact.kind === 'quantum_circuit') {
    return renderQuantumCircuitSection(
      doc,
      {
        title: artifact.title,
        numQubits: artifact.numQubits,
        gates: artifact.gates,
        result: artifact.simulation,
        compact: options.compact ?? true,
        includeQiskit: options.includeQiskitCode ?? true,
      },
      startY
    );
  }
  if (artifact.kind === 'matrix_algebra') {
    return renderMatrixArtifactSection(doc, artifact, startY);
  }
  return renderMathPlotArtifactSection(doc, artifact, startY);
}

function renderChatMessagesIntoPdf(
  doc: jsPDF,
  messages: ChatMessage[],
  startY: number,
  options: ChatPdfExportOptions = {}
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;
  const includeArtifacts = options.includeArtifacts !== false;
  const includeQiskitCode = options.includeQiskitCode !== false;
  let y = startY;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = 18;
    }
  };

  const validMessages = messages.filter((m) => !m.isError);
  if (validMessages.length === 0) {
    ensureSpace(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(110, 110, 120);
    doc.text('No messages recorded in this session.', PAGE_MARGIN, y);
    return y + 10;
  }

  for (const msg of validMessages) {
    ensureSpace(18);
    const isUser = msg.role === 'user';

    // Role + timestamp bar with subtle left accent indicator
    doc.setFillColor(isUser ? 240 : 247, isUser ? 241 : 249, isUser ? 246 : 252);
    doc.setDrawColor(216, 220, 228);
    doc.setLineWidth(0.2);
    doc.roundedRect(PAGE_MARGIN, y, contentWidth, 7.2, 1.5, 1.5, 'FD');

    doc.setFillColor(isUser ? 32 : 46, isUser ? 34 : 155, isUser ? 42 : 192);
    doc.roundedRect(PAGE_MARGIN, y, 1.8, 7.2, 0.8, 0.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(isUser ? 15 : 22, isUser ? 15 : 24, isUser ? 18 : 30);
    const roleLabel = isUser
      ? 'YOU'
      : `VIBEX${msg.modelLabel ? `  |  ${sanitizePdfText(msg.modelLabel)}` : ''}`;
    doc.text(roleLabel, PAGE_MARGIN + 4.2, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(102, 106, 118);
    doc.text(formatReadableDate(msg.timestamp), pageWidth - PAGE_MARGIN - 3, y + 4.8, {
      align: 'right',
    });

    y += 10.5;

    if (msg.imageAttachment) {
      ensureSpace(7);
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 84, 96);
      doc.text(
        sanitizePdfText(`[Attached image: ${msg.imageAttachment.fileName}]`),
        PAGE_MARGIN + 2,
        y
      );
      y += 5.5;
    }

    // Optional Reasoning Trace box (clean multi-page framing)
    if (options.includeReasoning && !isUser && msg.thinkingTrace && msg.thinkingTrace.trim().length > 0) {
      const traceText = formatMarkdownForPdf(msg.thinkingTrace);
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.7);
      const traceLines = (doc.splitTextToSize(traceText, contentWidth - 8) as string[]).slice(0, 80);
      y = renderFramedMonospaceBox(doc, {
        x: PAGE_MARGIN + 1,
        width: contentWidth - 2,
        label: 'Reasoning Steps',
        lines: traceLines,
        startY: y,
        maxY,
        dark: false,
        fontSize: 7.7,
        lineHeight: 3.9,
        fillRgb: [247, 248, 252],
        borderRgb: [214, 218, 228],
        labelRgb: [88, 94, 112],
        textRgb: [62, 66, 78],
      });
    }

    // Structured Markdown blocks (headings, tables, code blocks, blockquotes, lists, prose)
    const blocks = parseMarkdownBlocksForPdf(msg.content);
    if (blocks.length === 0) {
      ensureSpace(6);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 130);
      doc.text('(empty message)', PAGE_MARGIN + 2, y);
      y += 5.5;
    }

    for (const block of blocks) {
      if (block.kind === 'divider') {
        ensureSpace(5);
        doc.setDrawColor(218, 220, 226);
        doc.setLineWidth(0.25);
        doc.line(PAGE_MARGIN + 2, y + 1, pageWidth - PAGE_MARGIN - 2, y + 1);
        y += 4.5;
      } else if (block.kind === 'heading') {
        ensureSpace(8);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(block.level <= 2 ? 11 : 10);
        doc.setTextColor(15, 16, 22);
        const hLines = doc.splitTextToSize(block.text, contentWidth - 4) as string[];
        y += 1.2;
        for (const hl of hLines) {
          ensureSpace(5.5);
          doc.text(hl, PAGE_MARGIN + 2, y);
          y += 5;
        }
        y += 0.8;
      } else if (block.kind === 'blockquote') {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        const qLines = doc.splitTextToSize(block.text, contentWidth - 10) as string[];
        const qHeight = qLines.length * 4.5 + 3.5;
        ensureSpace(qHeight + 2);
        doc.setFillColor(246, 248, 251);
        doc.rect(PAGE_MARGIN + 2, y - 2, contentWidth - 4, qHeight, 'F');
        doc.setFillColor(46, 155, 192);
        doc.rect(PAGE_MARGIN + 2, y - 2, 1.4, qHeight, 'F');
        doc.setTextColor(58, 62, 74);
        let qy = y + 2;
        for (const ql of qLines) {
          doc.text(ql, PAGE_MARGIN + 6, qy);
          qy += 4.5;
        }
        y += qHeight + 1.5;
      } else if (block.kind === 'code') {
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);
        const wrappedCode: string[] = [];
        for (const cl of (block.code || '').split('\n')) {
          const split = doc.splitTextToSize(cl || ' ', contentWidth - 10) as string[];
          wrappedCode.push(...split);
        }
        y = renderFramedMonospaceBox(doc, {
          x: PAGE_MARGIN + 1,
          width: contentWidth - 2,
          label: block.language || 'CODE',
          lines: wrappedCode,
          startY: y,
          maxY,
          dark: false,
          fontSize: 8,
          lineHeight: 4,
          fillRgb: [244, 245, 249],
          borderRgb: [208, 212, 220],
          labelRgb: [92, 98, 114],
          textRgb: [26, 28, 36],
        });
      } else if (block.kind === 'table') {
        const colCount = Math.max(1, block.headers.length);
        const tableWidth = contentWidth - 2;
        const colWidths = block.headers.map((h, idx) => {
          const isWideCol = idx === colCount - 1 && colCount >= 3 && /verif|check|note|desc|detail/i.test(h);
          return isWideCol ? 2.2 : 1;
        });
        const totalWeight = colWidths.reduce((s, w) => s + w, 0);
        const widthsMm = colWidths.map((w) => (w / totalWeight) * tableWidth);

        const drawRow = (cells: string[], isHeader: boolean) => {
          doc.setFont('helvetica', isHeader ? 'bold' : 'normal');
          doc.setFontSize(isHeader ? 8.3 : 8.2);
          const wrappedPerCol = widthsMm.map((w, ci) =>
            doc.splitTextToSize(cells[ci] ?? '', Math.max(12, w - 4)) as string[]
          );
          const maxLines = Math.max(1, ...wrappedPerCol.map((arr) => arr.length));
          const rowH = maxLines * 4 + 3.4;
          ensureSpace(rowH + 1);

          doc.setFillColor(isHeader ? 236 : 255, isHeader ? 238 : 255, isHeader ? 243 : 255);
          doc.setDrawColor(210, 212, 220);
          doc.setLineWidth(0.2);
          doc.rect(PAGE_MARGIN + 1, y, tableWidth, rowH, 'FD');

          doc.setTextColor(isHeader ? 18 : 28, isHeader ? 20 : 30, isHeader ? 26 : 36);
          let cx = PAGE_MARGIN + 1;
          for (let ci = 0; ci < colCount; ci++) {
            if (ci > 0) {
              doc.line(cx, y, cx, y + rowH);
            }
            let ly = y + 4.2;
            for (const line of wrappedPerCol[ci]) {
              doc.text(line, cx + 2, ly);
              ly += 4;
            }
            cx += widthsMm[ci];
          }
          y += rowH;
        };

        y += 1;
        drawRow(block.headers, true);
        for (const row of block.rows) {
          drawRow(row, false);
        }
        y += 3.5;
      } else if (block.kind === 'list') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.2);
        doc.setTextColor(22, 22, 26);
        for (const item of block.items) {
          const itemLines = doc.splitTextToSize(`- ${item}`, contentWidth - 7) as string[];
          for (let li = 0; li < itemLines.length; li++) {
            ensureSpace(5);
            doc.text(itemLines[li], PAGE_MARGIN + (li === 0 ? 4 : 6.5), y);
            y += 4.5;
          }
        }
        y += 1.5;
      } else {
        const wrappedLines = doc.splitTextToSize(block.text, contentWidth - 4) as string[];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(22, 22, 26);
        for (const line of wrappedLines) {
          ensureSpace(5.2);
          doc.text(line, PAGE_MARGIN + 2, y);
          y += 4.7;
        }
        y += 1.8;
      }
    }

    // Full Visual Verified Quantum / Matrix / Math Plot Artifacts
    if (includeArtifacts && msg.verifiedArtifacts && msg.verifiedArtifacts.length > 0) {
      y += 1.5;
      for (const art of msg.verifiedArtifacts) {
        y = renderVerifiedArtifactIntoPdf(doc, art, y, {
          includeQiskitCode,
          compact: true,
        });
      }
    }

    // Sources list
    if (msg.sources && msg.sources.length > 0) {
      ensureSpace(8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(90, 90, 100);
      doc.text('Sources:', PAGE_MARGIN + 2, y + 1);
      y += 4.8;
      doc.setFont('helvetica', 'normal');
      for (const src of msg.sources.slice(0, 6)) {
        const srcLine = sanitizePdfText(src.uri ? `- ${src.title}: ${src.uri}` : `- ${src.title}`);
        const splitSrc = doc.splitTextToSize(srcLine, contentWidth - 6) as string[];
        for (const sl of splitSrc) {
          ensureSpace(4.2);
          doc.text(sl, PAGE_MARGIN + 3, y);
          y += 4;
        }
      }
    }

    y += 4.5;
  }

  return y;
}

/**
 * Generates a formatted multi-page PDF report for a single chat session
 * including an executive summary card and full visual verified quantum/math/matrix artifacts.
 */
export function buildChatSessionPdfBlob(
  session: ChatSession,
  exportedAt = Date.now(),
  options: ChatPdfExportOptions = {}
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const validMessages = session.messages.filter((m) => !m.isError);
  const msgCount = validMessages.length;
  const modelsUsed = Array.from(
    new Set(
      validMessages
        .filter((m) => m.role === 'assistant' && m.modelLabel)
        .map((m) => m.modelLabel as string)
    )
  ).slice(0, 3);
  const allArtifacts = validMessages.flatMap((m) => m.verifiedArtifacts ?? []);
  const artifactCount = allArtifacts.length;
  const totalSources = validMessages.reduce((sum, m) => sum + (m.sources?.length ?? 0), 0);

  const metaParts = [
    `Exported ${formatReadableDate(exportedAt)}`,
    `${msgCount} message${msgCount === 1 ? '' : 's'}`,
  ];
  if (modelsUsed.length > 0) {
    metaParts.push(`Model: ${modelsUsed.join(', ')}`);
  }
  if (artifactCount > 0) {
    metaParts.push(`${artifactCount} verified artifact${artifactCount === 1 ? '' : 's'}`);
  }

  let y = drawReportHeader(
    doc,
    'Vibex Chat & Quantum Lab Report',
    session.title || 'Untitled Chat Session',
    metaParts.join('  |  ')
  );

  // Executive Summary & Verified Artifacts Digest Strip
  const includeArtifacts = options.includeArtifacts !== false;
  const showArtifactDigest = includeArtifacts && artifactCount > 0;
  const digestLines = showArtifactDigest
    ? allArtifacts.slice(0, 6).map((art, idx) => `${idx + 1}. ${summarizeArtifact(art)}`)
    : [];
  const wrappedDigest: string[] = [];
  if (showArtifactDigest) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.6);
    for (const dl of digestLines) {
      wrappedDigest.push(...(doc.splitTextToSize(dl, contentWidth - 8) as string[]));
    }
  }

  const summaryBoxH = 14 + (showArtifactDigest ? 7 + wrappedDigest.length * 3.8 : 0);
  doc.setFillColor(248, 249, 252);
  doc.setDrawColor(214, 218, 226);
  doc.setLineWidth(0.25);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, summaryBoxH, 2, 2, 'FD');

  const colW = contentWidth / 4;
  const statCells: Array<[string, string]> = [
    ['MESSAGES', String(msgCount)],
    ['VERIFIED ARTIFACTS', String(artifactCount)],
    ['CITATIONS / SOURCES', String(totalSources)],
    ['REASONING STEPS', options.includeReasoning ? 'Included' : 'Hidden'],
  ];
  statCells.forEach(([label, value], idx) => {
    const cx = PAGE_MARGIN + idx * colW + 4;
    if (idx > 0) {
      doc.setDrawColor(225, 228, 236);
      doc.line(PAGE_MARGIN + idx * colW, y + 2.5, PAGE_MARGIN + idx * colW, y + 11.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(105, 110, 125);
    doc.text(label, cx, y + 5.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(18, 20, 28);
    doc.text(value, cx, y + 10.2);
  });

  if (showArtifactDigest) {
    doc.setDrawColor(222, 226, 234);
    doc.line(PAGE_MARGIN + 3, y + 13.5, pageWidth - PAGE_MARGIN - 3, y + 13.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(65, 72, 88);
    doc.text('VERIFIED QUANTUM & SCIENTIFIC ARTIFACTS INCLUDED IN THIS REPORT:', PAGE_MARGIN + 4, y + 18);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(35, 38, 48);
    let dy = y + 22;
    for (const wl of wrappedDigest) {
      doc.text(wl, PAGE_MARGIN + 4, dy);
      dy += 3.8;
    }
  }

  y += summaryBoxH + 6;

  renderChatMessagesIntoPdf(doc, session.messages, y, options);
  applyRunningFooters(doc, `Chat Report: ${session.title || 'Vibex Session'}`);

  return doc.output('blob');
}

/**
 * Generates a dedicated Lab Dossier PDF containing all verified Quantum, Matrix,
 * and Calculus Plot artifacts generated within the given chat session.
 */
export function buildVerifiedArtifactsPdfBlob(
  session: ChatSession,
  exportedAt = Date.now(),
  includeQiskitCode = true
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const validMessages = session.messages.filter((m) => !m.isError);
  const artifacts = validMessages.flatMap((m) => m.verifiedArtifacts ?? []);

  let y = drawReportHeader(
    doc,
    'Vibex Verified Quantum & Scientific Artifacts',
    session.title || 'Verified Artifacts Dossier',
    `Exported ${formatReadableDate(exportedAt)}  |  ${artifacts.length} Verified Artifact${artifacts.length === 1 ? '' : 's'}`
  );

  if (artifacts.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(110, 114, 125);
    doc.text('No verified quantum, matrix, or math artifacts recorded in this chat session yet.', PAGE_MARGIN, y);
  } else {
    for (let i = 0; i < artifacts.length; i += 1) {
      if (i > 0) {
        const pageHeight = doc.internal.pageSize.getHeight();
        if (y > pageHeight - 60) {
          doc.addPage();
          y = 18;
        } else {
          y += 3;
        }
      }
      y = renderVerifiedArtifactIntoPdf(doc, artifacts[i], y, {
        includeQiskitCode,
        compact: true,
      });
    }
  }

  applyRunningFooters(doc, `Verified Artifacts: ${session.title || 'Vibex Session'}`);
  return doc.output('blob');
}

/**
 * Generates a standalone formatted PDF report for a Matrix Algebra artifact.
 */
export function buildMatrixArtifactPdfBlob(
  artifact: Extract<VerifiedArtifact, { kind: 'matrix_algebra' }>,
  exportedAt = Date.now()
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const y = drawReportHeader(
    doc,
    'Vibex Verified Matrix Algebra Report',
    artifact.title || 'Matrix Analysis',
    `Exported ${formatReadableDate(exportedAt)}  |  det = ${artifact.determinant.toFixed(4)}  |  Tr = ${artifact.trace.toFixed(4)}`
  );
  renderMatrixArtifactSection(doc, artifact, y);
  applyRunningFooters(doc, `Matrix Report: ${artifact.title || 'Vibex'}`);
  return doc.output('blob');
}

/**
 * Generates a standalone formatted PDF report for a Math Plot artifact.
 */
export function buildMathPlotArtifactPdfBlob(
  artifact: Extract<VerifiedArtifact, { kind: 'math_plot' }>,
  exportedAt = Date.now()
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const y = drawReportHeader(
    doc,
    'Vibex Verified Function & Calculus Report',
    artifact.title || `Plot of ${artifact.expression}`,
    `Exported ${formatReadableDate(exportedAt)}  |  f(x) = ${artifact.expression}  |  x in [${artifact.xMin}, ${artifact.xMax}]`
  );
  renderMathPlotArtifactSection(doc, artifact, y);
  applyRunningFooters(doc, `Math Plot Report: ${artifact.expression}`);
  return doc.output('blob');
}

/**
 * Generates a formatted multi-page PDF archive of the entire chat history.
 */
export function buildChatHistoryPdfBlob(
  sessions: ChatSession[],
  exportedAt = Date.now()
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;

  const ordered = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  const totalMessages = ordered.reduce(
    (sum, s) => sum + s.messages.filter((m) => !m.isError).length,
    0
  );

  let y = drawReportHeader(
    doc,
    'Vibex Complete Chat History Archive',
    'Workspace Conversation History',
    `Exported ${formatReadableDate(exportedAt)}  |  ${ordered.length} session${ordered.length === 1 ? '' : 's'}  |  ${totalMessages} message${totalMessages === 1 ? '' : 's'}`
  );

  // Table of Contents box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(18, 18, 22);
  doc.text('Included Sessions', PAGE_MARGIN, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(55, 55, 65);
  for (let i = 0; i < ordered.length; i += 1) {
    const s = ordered[i];
    if (y > maxY - 6) {
      doc.addPage();
      y = 18;
    }
    const validCount = s.messages.filter((m) => !m.isError).length;
    const row = sanitizePdfText(
      `${i + 1}. ${s.title}${s.pinned ? ' [Pinned]' : ''}  (${validCount} msg${validCount === 1 ? '' : 's'} - ${formatReadableDate(s.updatedAt)})`
    );
    const wrapped = doc.splitTextToSize(row, contentWidth - 4) as string[];
    for (const line of wrapped) {
      doc.text(line, PAGE_MARGIN + 2, y);
      y += 4.5;
    }
  }

  y += 6;

  // Render each session
  for (let i = 0; i < ordered.length; i += 1) {
    const s = ordered[i];
    if (y > maxY - 26) {
      doc.addPage();
      y = 18;
    } else {
      doc.setDrawColor(190, 190, 200);
      doc.setLineWidth(0.35);
      doc.line(PAGE_MARGIN, y, pageWidth - PAGE_MARGIN, y);
      y += 7;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(14, 14, 18);
    const heading = sanitizePdfText(`Session ${i + 1}: ${s.title || 'Untitled Chat'}`);
    doc.text(heading.slice(0, 74), PAGE_MARGIN, y);
    y += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 120);
    doc.text(`Last updated ${formatReadableDate(s.updatedAt)}`, PAGE_MARGIN, y);
    y += 6.5;

    y = renderChatMessagesIntoPdf(doc, s.messages, y);
  }

  applyRunningFooters(doc, `Vibex Chat History (${ordered.length} sessions)`);
  return doc.output('blob');
}

/**
 * Generates a formatted PDF report for a Quantum Lab circuit, complete with
 * vector-drawn wire topology diagram, metrics, basis probabilities, Bloch vectors,
 * and Qiskit code.
 */
export function buildQuantumCircuitPdfBlob(input: QuantumCircuitReportInput): Blob {
  const { numQubits, gates, result, exportedAt = Date.now() } = input;
  const title = input.title || `${numQubits}-Qubit Quantum Circuit Report`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const y = drawReportHeader(
    doc,
    'Vibex Quantum Circuit Lab Report',
    title,
    `Exported ${formatReadableDate(exportedAt)}  |  ${numQubits} Qubits  |  ${gates.length} Gate${gates.length === 1 ? '' : 's'}  |  Sum |a_i|^2 = ${result.normalizationSum.toFixed(6)}`
  );

  renderQuantumCircuitSection(
    doc,
    {
      title,
      numQubits,
      gates,
      result,
      compact: false,
      includeQiskit: true,
    },
    y
  );

  applyRunningFooters(doc, `Quantum Circuit Report (${numQubits}Q, ${gates.length} gates)`);
  return doc.output('blob');
}

/**
 * Triggers a clean browser file download for any Blob without popups or window.open.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
