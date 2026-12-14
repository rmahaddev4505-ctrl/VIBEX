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
}

export type PdfMarkdownBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'list'; items: string[] }
  | { kind: 'paragraph'; text: string };

/**
 * Converts common LaTeX commands into clean readable notation for PDF reports.
 */
function cleanLatexForPdf(input: string): string {
  return input
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, eq: string) => `\n${eq.trim()}\n`)
    .replace(/\\\(([^\n]*?)\\\)/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, eq: string) => `\n${eq.trim()}\n`)
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathbf\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\pmod\{([^}]*)\}/g, '(mod $1)')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]*)\}/g, 'sqrt($1)')
    .replace(/\\lvert\s*/g, '|')
    .replace(/\s*\\rvert/g, '|')
    .replace(/\\langle/g, '<')
    .replace(/\\rangle/g, '>')
    .replace(/\\equiv/g, '==')
    .replace(/\\times/g, 'x')
    .replace(/\\cdot/g, '*')
    .replace(/\\pm/g, '+/-')
    .replace(/\\in\b/g, 'in')
    .replace(/\\le\b|\\leq\b/g, '<=')
    .replace(/\\ge\b|\\geq\b/g, '>=')
    .replace(/\\ne\b|\\neq\b/g, '!=')
    .replace(/\\approx\b/g, '~=')
    .replace(/\\to\b|\\rightarrow\b/g, '->')
    .replace(/\\Rightarrow\b/g, '=>')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\Phi\b/g, 'Phi')
    .replace(/\\Psi\b/g, 'Psi')
    .replace(/\\Delta\b/g, 'Delta')
    .replace(/\\theta\b/g, 'theta')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\rho\b/g, 'rho');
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

    // Bullet or numbered list
    if (/^(?:[-*+]\s+|\d+[.)]\s+)/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-*+]\s+|\d+[.)]\s+)/.test(lines[i].trim())) {
        const lineText = lines[i].trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, '');
        items.push(cleanInlineMarkdown(lineText));
        i++;
      }
      blocks.push({ kind: 'list', items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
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
    doc.text(sanitizePdfText(reportSubtitle), PAGE_MARGIN, pageHeight - 8);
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

  doc.setFillColor(12, 12, 15);
  doc.roundedRect(PAGE_MARGIN, 12, contentWidth, 28, 3, 3, 'F');

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 180, 190);
  doc.text(sanitizePdfText(eyebrow).toUpperCase(), PAGE_MARGIN + 5, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  const titleText = sanitizePdfText(title).slice(0, 68);
  doc.text(titleText, PAGE_MARGIN + 5, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(195, 195, 205);
  doc.text(sanitizePdfText(metaLine), PAGE_MARGIN + 5, 35.5);

  return 47;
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

    // Role + timestamp bar
    doc.setFillColor(isUser ? 240 : 248, isUser ? 240 : 248, isUser ? 244 : 250);
    doc.setDrawColor(220, 220, 226);
    doc.setLineWidth(0.2);
    doc.roundedRect(PAGE_MARGIN, y, contentWidth, 7, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(isUser ? 15 : 25, isUser ? 15 : 25, isUser ? 18 : 30);
    const roleLabel = isUser
      ? 'YOU'
      : `VIBEX${msg.modelLabel ? `  |  ${sanitizePdfText(msg.modelLabel)}` : ''}`;
    doc.text(roleLabel, PAGE_MARGIN + 3, y + 4.7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(105, 105, 115);
    doc.text(formatReadableDate(msg.timestamp), pageWidth - PAGE_MARGIN - 3, y + 4.7, {
      align: 'right',
    });

    y += 10.5;

    if (msg.imageAttachment) {
      ensureSpace(7);
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 90);
      doc.text(
        sanitizePdfText(`[Attached image: ${msg.imageAttachment.fileName}]`),
        PAGE_MARGIN + 2,
        y
      );
      y += 5.5;
    }

    // Optional Reasoning Trace box
    if (options.includeReasoning && !isUser && msg.thinkingTrace && msg.thinkingTrace.trim().length > 0) {
      const traceText = formatMarkdownForPdf(msg.thinkingTrace);
      const traceLines = doc.splitTextToSize(traceText, contentWidth - 10) as string[];
      const cappedLines = traceLines.slice(0, 36);
      const boxHeight = cappedLines.length * 4 + 8;
      ensureSpace(Math.min(boxHeight + 4, 48));
      doc.setFillColor(247, 248, 251);
      doc.setDrawColor(215, 218, 228);
      doc.setLineWidth(0.2);
      doc.roundedRect(PAGE_MARGIN + 1, y - 1, contentWidth - 2, boxHeight, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(95, 100, 115);
      doc.text('REASONING STEPS', PAGE_MARGIN + 4, y + 3);
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(65, 70, 82);
      let ty = y + 7.2;
      for (const tl of cappedLines) {
        if (ty > maxY) {
          doc.addPage();
          ty = 18;
        }
        doc.text(tl, PAGE_MARGIN + 4, ty);
        ty += 4;
      }
      y = ty + 3;
    }

    // Structured Markdown blocks (headings, tables, code blocks, lists, prose)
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
      if (block.kind === 'heading') {
        ensureSpace(8);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(block.level <= 2 ? 11 : 10);
        doc.setTextColor(15, 15, 20);
        const hLines = doc.splitTextToSize(block.text, contentWidth - 4) as string[];
        y += 1.2;
        for (const hl of hLines) {
          ensureSpace(5.5);
          doc.text(hl, PAGE_MARGIN + 2, y);
          y += 5;
        }
        y += 0.8;
      } else if (block.kind === 'code') {
        const codeLines = (block.code || '').split('\n');
        const wrappedCode: string[] = [];
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);
        for (const cl of codeLines) {
          const split = doc.splitTextToSize(cl || ' ', contentWidth - 10) as string[];
          wrappedCode.push(...split);
        }
        const blockHeight = wrappedCode.length * 4 + 8;
        ensureSpace(Math.min(blockHeight + 4, 34));
        doc.setFillColor(244, 245, 248);
        doc.setDrawColor(208, 210, 218);
        doc.setLineWidth(0.2);
        doc.roundedRect(PAGE_MARGIN + 1, y - 1, contentWidth - 2, Math.min(blockHeight, maxY - y + 4), 1.5, 1.5, 'FD');
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(100, 105, 118);
        doc.text(sanitizePdfText(block.language).toUpperCase(), PAGE_MARGIN + 4, y + 2.8);
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(28, 30, 38);
        let cy = y + 6.8;
        for (const wc of wrappedCode) {
          if (cy > maxY) {
            doc.addPage();
            cy = 18;
          }
          doc.text(wc, PAGE_MARGIN + 4, cy);
          cy += 4;
        }
        y = cy + 3;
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

    // Verified artifacts summary box
    if (msg.verifiedArtifacts && msg.verifiedArtifacts.length > 0) {
      for (const art of msg.verifiedArtifacts) {
        const artText = summarizeArtifact(art);
        const artLines = doc.splitTextToSize(artText, contentWidth - 8) as string[];
        const boxHeight = artLines.length * 4.3 + 5;
        ensureSpace(boxHeight + 3);
        doc.setFillColor(244, 244, 247);
        doc.setDrawColor(195, 195, 204);
        doc.roundedRect(PAGE_MARGIN + 1, y + 1, contentWidth - 2, boxHeight, 1.5, 1.5, 'FD');
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(35, 35, 42);
        let ay = y + 5;
        for (const al of artLines) {
          doc.text(al, PAGE_MARGIN + 4, ay);
          ay += 4.3;
        }
        y += boxHeight + 3;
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
 * Generates a formatted multi-page PDF report for a single chat session.
 */
export function buildChatSessionPdfBlob(
  session: ChatSession,
  exportedAt = Date.now(),
  options: ChatPdfExportOptions = {}
): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const validMessages = session.messages.filter((m) => !m.isError);
  const msgCount = validMessages.length;
  const modelsUsed = Array.from(
    new Set(
      validMessages
        .filter((m) => m.role === 'assistant' && m.modelLabel)
        .map((m) => m.modelLabel as string)
    )
  ).slice(0, 3);
  const artifactCount = validMessages.reduce(
    (sum, m) => sum + (m.verifiedArtifacts?.length ?? 0),
    0
  );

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

  const startY = drawReportHeader(
    doc,
    'Vibex Chat Session Report',
    session.title || 'Untitled Chat Session',
    metaParts.join('  |  ')
  );

  renderChatMessagesIntoPdf(doc, session.messages, startY, options);
  applyRunningFooters(doc, `Chat Report: ${session.title || 'Vibex Session'}`);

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
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const maxY = pageHeight - 19;

  let y = drawReportHeader(
    doc,
    'Vibex Quantum Circuit Lab Report',
    title,
    `Exported ${formatReadableDate(exportedAt)}  |  ${numQubits} Qubits  |  ${gates.length} Gate${gates.length === 1 ? '' : 's'}  |  Sum |a_i|^2 = ${result.normalizationSum.toFixed(6)}`
  );

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      y = 18;
    }
  };

  // 1. Vector-Drawn Quantum Wire Topology
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 15, 20);
  doc.text('1. Quantum Wire Topology', PAGE_MARGIN, y);
  y += 4;

  const wireSpacing = 12;
  const diagramHeight = Math.max(26, numQubits * wireSpacing + 14);
  ensureSpace(diagramHeight + 8);

  doc.setFillColor(12, 12, 15);
  doc.setDrawColor(40, 40, 48);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, diagramHeight, 2.5, 2.5, 'FD');

  const wireStartX = PAGE_MARGIN + 18;
  const wireEndX = pageWidth - PAGE_MARGIN - 6;
  const wireSpan = wireEndX - wireStartX;

  for (let q = 0; q < numQubits; q += 1) {
    const wy = y + 10 + q * wireSpacing;
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(190, 190, 200);
    doc.text(`|q${q}>`, PAGE_MARGIN + 4, wy + 1);

    doc.setDrawColor(90, 90, 102);
    doc.setLineWidth(0.35);
    doc.line(wireStartX, wy, wireEndX, wy);
  }

  const maxVisibleGates = Math.min(gates.length, 12);
  const stepX =
    maxVisibleGates > 0
      ? Math.min(14, (wireSpan - 10) / Math.max(1, maxVisibleGates))
      : 14;

  for (let idx = 0; idx < maxVisibleGates; idx += 1) {
    const op = gates[idx];
    const gx = wireStartX + 8 + idx * stepX;
    const yTarget = y + 10 + op.target * wireSpacing;
    const yControl = op.control !== undefined ? y + 10 + op.control * wireSpacing : yTarget;

    if (op.gate === 'CNOT' && op.control !== undefined) {
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFillColor(255, 255, 255);
      doc.circle(gx, yControl, 1.4, 'F');
      doc.setFillColor(12, 12, 15);
      doc.circle(gx, yTarget, 3.2, 'FD');
      doc.line(gx - 2, yTarget, gx + 2, yTarget);
      doc.line(gx, yTarget - 2, gx, yTarget + 2);
    } else if (op.gate === 'CZ' && op.control !== undefined) {
      doc.setDrawColor(210, 210, 220);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFillColor(255, 255, 255);
      doc.circle(gx, yControl, 1.5, 'F');
      doc.circle(gx, yTarget, 1.5, 'F');
    } else if (op.gate === 'SWAP' && op.control !== undefined) {
      doc.setDrawColor(210, 210, 220);
      doc.setLineWidth(0.5);
      doc.line(gx, yControl, gx, yTarget);
      doc.setFont('courier', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(255, 255, 255);
      doc.text('x', gx, yControl + 1, { align: 'center' });
      doc.text('x', gx, yTarget + 1, { align: 'center' });
    } else {
      const shortLabel = op.gate === 'RX_PI2' ? 'RX' : op.gate === 'RY_PI2' ? 'RY' : op.gate;
      doc.setFillColor(30, 30, 36);
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.4);
      doc.roundedRect(gx - 4, yTarget - 3.6, 8, 7.2, 1.4, 1.4, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text(shortLabel, gx, yTarget + 1, { align: 'center' });
    }
  }

  y += diagramHeight + 5;

  // Gate sequence caption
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
  doc.setFontSize(8);
  doc.setTextColor(75, 75, 85);
  for (const gl of gateLines) {
    ensureSpace(4.5);
    doc.text(gl, PAGE_MARGIN, y);
    y += 4.2;
  }

  y += 4;

  // 2. Key Statevector & Entanglement Metrics
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 15, 20);
  doc.text('2. Quantum State & Entanglement Metrics', PAGE_MARGIN, y);
  y += 4.5;

  doc.setFillColor(246, 246, 249);
  doc.setDrawColor(215, 215, 222);
  const ketWrapped = doc.splitTextToSize(
    `Dirac Statevector |psi>: ${sanitizePdfText(result.diracNotation)}`,
    contentWidth - 8
  ) as string[];
  const metricHeight = 13 + ketWrapped.length * 4.5;
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, metricHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(18, 18, 22);
  doc.text(
    `Entanglement Entropy S(rho0): ${result.entanglementEntropy.toFixed(4)} bits     |     Normalization: ${result.normalizationSum.toFixed(6)}`,
    PAGE_MARGIN + 4,
    y + 6.5
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(45, 45, 55);
  let ky = y + 12.5;
  for (const kl of ketWrapped) {
    doc.text(kl, PAGE_MARGIN + 4, ky);
    ky += 4.5;
  }

  y += metricHeight + 7;

  // 3. Computational Basis Probabilities
  ensureSpace(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 15, 20);
  doc.text('3. Computational Basis Probabilities', PAGE_MARGIN, y);
  y += 5;

  doc.setFillColor(238, 238, 242);
  doc.rect(PAGE_MARGIN, y, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(40, 40, 48);
  doc.text('Basis', PAGE_MARGIN + 3, y + 4.4);
  doc.text('Distribution', PAGE_MARGIN + 26, y + 4.4);
  doc.text('Probability', PAGE_MARGIN + 114, y + 4.4, { align: 'right' });
  doc.text('Complex Amplitude', pageWidth - PAGE_MARGIN - 3, y + 4.4, { align: 'right' });
  y += 8.5;

  for (const st of result.basisStates) {
    ensureSpace(6);
    const pct = st.probability * 100;
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(20, 20, 25);
    doc.text(`|${st.basis}>`, PAGE_MARGIN + 3, y);

    // Probability bar
    const barMaxW = 68;
    doc.setFillColor(232, 232, 238);
    doc.roundedRect(PAGE_MARGIN + 26, y - 2.6, barMaxW, 3, 1, 1, 'F');
    if (pct > 0.01) {
      doc.setFillColor(20, 20, 24);
      doc.roundedRect(PAGE_MARGIN + 26, y - 2.6, Math.max(1.5, (barMaxW * pct) / 100), 3, 1, 1, 'F');
    }

    doc.setFont('courier', 'normal');
    doc.setTextColor(20, 20, 25);
    doc.text(`${pct.toFixed(1)}%`, PAGE_MARGIN + 114, y, { align: 'right' });
    doc.setTextColor(75, 75, 85);
    doc.text(sanitizePdfText(formatComplex(st.amplitude)), pageWidth - PAGE_MARGIN - 3, y, {
      align: 'right',
    });

    y += 5.5;
  }

  y += 5;

  // 4. Reduced Bloch Vectors & Purity
  ensureSpace(16 + result.blochVectors.length * 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 15, 20);
  doc.text('4. Reduced Bloch Vectors & Purity', PAGE_MARGIN, y);
  y += 5;

  doc.setFillColor(238, 238, 242);
  doc.rect(PAGE_MARGIN, y, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(40, 40, 48);
  doc.text('Qubit', PAGE_MARGIN + 3, y + 4.4);
  doc.text('Bloch Coordinates (x, y, z)', PAGE_MARGIN + 28, y + 4.4);
  doc.text('Purity Tr(rho^2)', PAGE_MARGIN + 132, y + 4.4, { align: 'right' });
  doc.text('P(|1>)', pageWidth - PAGE_MARGIN - 3, y + 4.4, { align: 'right' });
  y += 8.5;

  for (const bv of result.blochVectors) {
    ensureSpace(6);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(20, 20, 25);
    doc.text(`q${bv.qubit}`, PAGE_MARGIN + 3, y);
    doc.text(
      `(x=${bv.x.toFixed(3)}, y=${bv.y.toFixed(3)}, z=${bv.z.toFixed(3)})`,
      PAGE_MARGIN + 28,
      y
    );
    doc.text(bv.purity.toFixed(4), PAGE_MARGIN + 132, y, { align: 'right' });
    doc.text(`${(bv.probOne * 100).toFixed(1)}%`, pageWidth - PAGE_MARGIN - 3, y, {
      align: 'right',
    });
    y += 5.5;
  }

  y += 5;

  // 5. Executable Qiskit Python Code
  const qiskitLines = doc.splitTextToSize(
    sanitizePdfText(result.qiskitCode),
    contentWidth - 8
  ) as string[];
  const codeBoxHeight = qiskitLines.length * 4.2 + 8;
  ensureSpace(Math.min(codeBoxHeight + 12, 60));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 15, 20);
  doc.text('5. Executable Qiskit Python Implementation', PAGE_MARGIN, y);
  y += 4.5;

  doc.setFillColor(16, 16, 20);
  doc.roundedRect(PAGE_MARGIN, y, contentWidth, Math.min(codeBoxHeight, maxY - y), 2, 2, 'F');

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(236, 236, 242);
  let cy = y + 5.5;
  for (const line of qiskitLines) {
    if (cy > maxY - 4) {
      doc.addPage();
      y = 18;
      doc.setFillColor(16, 16, 20);
      doc.roundedRect(PAGE_MARGIN, y, contentWidth, 40, 2, 2, 'F');
      cy = y + 5.5;
    }
    doc.text(line, PAGE_MARGIN + 4, cy);
    cy += 4.2;
  }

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
