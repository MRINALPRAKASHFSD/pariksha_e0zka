/**
 * Institutional Unicode PDF generator powered by PDFKit with embedded SIL Open Font License (OFL-1.1)
 * Noto Sans and Noto Sans Devanagari TrueType fonts for full Latin, European diacritics, Hindi/Devanagari,
 * Indian scripts (Devanagari), multi-page footers, and unbroken long-token wrapping.
 */
import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import {
  EOZKA_MONOGRAM_GOLD_PATH,
  EOZKA_MONOGRAM_NAVY_PATH,
  EOZKA_MONOGRAM_VIEWBOX_HEIGHT,
} from "./brandVector.js";

const require = createRequire(import.meta.url);

const FONT_LATIN_REGULAR = require.resolve(
  "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf",
);
const FONT_LATIN_BOLD = require.resolve(
  "@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf",
);
const FONT_DEVANAGARI_REGULAR = require.resolve(
  "@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf",
);
const FONT_DEVANAGARI_BOLD = require.resolve(
  "@expo-google-fonts/noto-sans-devanagari/700Bold/NotoSansDevanagari_700Bold.ttf",
);

const WINANSI_SPECIAL_MAP: Record<string, string> = {
  "\u2014": "-",
  "\u2013": "-",
  "\u2018": "'",
  "\u2019": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u2022": "*",
  "\u2026": "...",
  "\u00A0": " ",
  "\u2265": ">=",
  "\u2264": "<=",
  "\u2260": "!=",
  "\u00D7": "x",
};

/**
 * Normalizes text for legacy plain-ASCII/Latin-1 comparisons and CSV/fallback sanitizers.
 * Retained for compatibility alongside full Unicode TrueType PDF embedding.
 */
export function normalizePdfText(input: string): string {
  let out = "";
  const normalized = input.normalize("NFC");
  for (const ch of normalized) {
    if (WINANSI_SPECIAL_MAP[ch]) {
      out += WINANSI_SPECIAL_MAP[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += ch;
      continue;
    }
    const folded = ch
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
    out += folded || "?";
  }
  return out.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export interface PdfLine {
  text: string;
  size?: number;
  bold?: boolean;
  spacingAfter?: number;
}

interface TextSegment {
  text: string;
  script: "devanagari" | "latin";
}

function isDevanagariCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff) ||
    (cp >= 0x1cd0 && cp <= 0x1cff)
  );
}

/**
 * Splits a normalized Unicode string into script runs so Devanagari syllables shape together
 * with Noto Sans Devanagari while Latin, numeric, and European characters render with Noto Sans.
 */
export function splitScriptRuns(input: string): TextSegment[] {
  const normalized = input.normalize("NFC");
  if (!normalized) return [];

  const segments: TextSegment[] = [];
  let currentScript: "devanagari" | "latin" | null = null;
  let buffer = "";

  for (const ch of normalized) {
    const cp = ch.codePointAt(0) ?? 0;
    const script: "devanagari" | "latin" =
      ch === " " && currentScript !== null
        ? currentScript
        : isDevanagariCodePoint(cp)
          ? "devanagari"
          : "latin";

    if (currentScript !== null && script !== currentScript && buffer.length > 0) {
      segments.push({ text: buffer, script: currentScript });
      buffer = "";
    }
    currentScript = script;
    buffer += ch;
  }

  if (currentScript !== null && buffer.length > 0) {
    segments.push({ text: buffer, script: currentScript });
  }

  return segments;
}

/**
 * Breaks ultra-long unbroken tokens (receipts, SHA/IDs, URLs) across fixed boundaries so PDFKit
 * never overflows the printable page margin horizontally.
 */
function insertSoftBreaksForLongTokens(input: string, maxTokenChars = 72): string {
  return input
    .split(/(\s+)/)
    .map((part) => {
      if (part.trim().length <= maxTokenChars) return part;
      const chunks: string[] = [];
      for (let i = 0; i < part.length; i += maxTokenChars) {
        chunks.push(part.slice(i, i + maxTokenChars));
      }
      return chunks.join(" ");
    })
    .join("");
}

function renderMixedScriptParagraph(
  doc: PDFKit.PDFDocument,
  rawText: string,
  options: { fontSize: number; bold: boolean; width: number },
): void {
  const safeText = insertSoftBreaksForLongTokens(rawText.normalize("NFC"));
  const runs = splitScriptRuns(safeText);
  if (runs.length === 0) {
    doc.moveDown(0.3);
    return;
  }

  const latinFont = options.bold ? "ParikshaSansBold" : "ParikshaSans";
  const devaFont = options.bold ? "ParikshaDevaBold" : "ParikshaDeva";

  if (runs.length === 1) {
    const only = runs[0]!;
    doc.font(only.script === "devanagari" ? devaFont : latinFont).fontSize(options.fontSize);
    doc.text(only.text, { width: options.width, lineGap: 2 });
    return;
  }

  for (let idx = 0; idx < runs.length; idx += 1) {
    const run = runs[idx]!;
    const isLast = idx === runs.length - 1;
    doc.font(run.script === "devanagari" ? devaFont : latinFont).fontSize(options.fontSize);
    doc.text(run.text, {
      width: options.width,
      lineGap: 2,
      continued: !isLast,
    });
  }
}

function renderBrandLetterhead(
  doc: PDFKit.PDFDocument,
  marginX: number,
  headerTop: number,
  contentWidth: number,
): void {
  const logoHeight = 30;
  const logoScale = logoHeight / EOZKA_MONOGRAM_VIEWBOX_HEIGHT;

  doc
    .save()
    .translate(marginX, headerTop)
    .scale(logoScale)
    .path(EOZKA_MONOGRAM_NAVY_PATH)
    .fill("#101E44", "even-odd")
    .path(EOZKA_MONOGRAM_GOLD_PATH)
    .fill("#B88E32", "even-odd")
    .restore();

  const textX = marginX + 44;
  const textWidth = contentWidth - 44;
  doc
    .font("ParikshaSansBold")
    .fontSize(10)
    .fillColor("#101E44")
    .text("PARIKSHA BY EOZKA", textX, headerTop + 2, {
      width: textWidth,
      lineBreak: false,
    });
  doc
    .font("ParikshaSans")
    .fontSize(8)
    .fillColor("#475569")
    .text("Institutional Examination & Proctoring Platform · Augmenting Sentient.", textX, headerTop + 16, {
      width: textWidth,
      lineBreak: false,
    });

  const ruleY = headerTop + 37;
  doc
    .moveTo(marginX, ruleY)
    .lineTo(marginX + contentWidth, ruleY)
    .strokeColor("#B88E32")
    .lineWidth(1.1)
    .stroke();

  doc.x = marginX;
  doc.y = ruleY + 12;
}

export async function generateSimplePdf(params: {
  title: string;
  subtitle?: string;
  lines: PdfLine[];
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const marginX = 48;
    const marginTop = 44;
    const marginBottom = 56;
    const pageWidth = 612;
    const contentWidth = pageWidth - marginX * 2;

    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: marginTop, bottom: marginBottom, left: marginX, right: marginX },
      bufferPages: true,
      compress: false,
      pdfVersion: "1.4",
      info: {
        Title: params.title.normalize("NFC"),
        Author: "Pariksha by EOZKA — Institutional Examination Platform",
        Creator: "Pariksha by EOZKA Document Engine",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("ParikshaSans", FONT_LATIN_REGULAR);
    doc.registerFont("ParikshaSansBold", FONT_LATIN_BOLD);
    doc.registerFont("ParikshaDeva", FONT_DEVANAGARI_REGULAR);
    doc.registerFont("ParikshaDevaBold", FONT_DEVANAGARI_BOLD);

    renderBrandLetterhead(doc, marginX, marginTop, contentWidth);

    doc.fillColor("#101E44");
    renderMixedScriptParagraph(doc, params.title, {
      fontSize: 15,
      bold: true,
      width: contentWidth,
    });
    doc.y += 4;

    if (params.subtitle) {
      doc.fillColor("#475569");
      renderMixedScriptParagraph(doc, params.subtitle, {
        fontSize: 10,
        bold: false,
        width: contentWidth,
      });
      doc.y += 4;
    }

    doc
      .moveTo(marginX, doc.y + 2)
      .lineTo(pageWidth - marginX, doc.y + 2)
      .strokeColor("#cbd5e1")
      .lineWidth(0.75)
      .stroke();
    doc.y += 12;

    doc.fillColor("#0f172a");
    for (const line of params.lines) {
      const fontSize = line.size ?? 10;
      const bold = Boolean(line.bold);
      const spacingAfter = line.spacingAfter ?? 5;
      renderMixedScriptParagraph(doc, line.text, {
        fontSize,
        bold,
        width: contentWidth,
      });
      doc.y += spacingAfter;
    }

    // Stamp running footer across every buffered page cleanly without triggering extra page breaks
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let i = 0; i < totalPages; i += 1) {
      doc.switchToPage(range.start + i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .font("ParikshaSans")
        .fontSize(8)
        .fillColor("#64748b")
        .text(
          `Pariksha by EOZKA — Institutional Examination Platform · Page ${i + 1} of ${totalPages}`,
          marginX,
          doc.page.height - 34,
          { width: contentWidth, align: "left" },
        );
      doc.page.margins.bottom = prevBottom;
    }

    doc.end();
  });
}

/**
 * Prevents CSV/Excel formula injection (=, +, -, @, TAB, CR) and escapes RFC-4180 quotes.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(str);
  const safe = needsFormulaGuard ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
