import { describe, expect, it } from "vitest";
import { generateSimplePdf } from "../src/lib/pdfGenerator.js";
import {
  EOZKA_MONOGRAM_GOLD_PATH,
  EOZKA_MONOGRAM_NAVY_PATH,
} from "../src/lib/brandVector.js";

describe("Pariksha by EOZKA PDF letterhead & marksheet branding", () => {
  it("renders valid vector EOZKA monogram letterhead alongside Unicode Devanagari & English content", async () => {
    expect(EOZKA_MONOGRAM_NAVY_PATH.startsWith("M ")).toBe(true);
    expect(EOZKA_MONOGRAM_GOLD_PATH.startsWith("M ")).toBe(true);

    const pdfBuf = await generateSimplePdf({
      title: "Pariksha Official Marksheet: Distributed Systems (अंतिम परीक्षा)",
      subtitle: "Published At: 2026-11-29T12:00:00Z | Official Receipt: PRK-2026-0001",
      lines: [
        {
          text: "Candidate: Aarav Sharma / आरव शर्मा (aarav@institution.edu)",
          bold: true,
          size: 11,
          spacingAfter: 4,
        },
        {
          text: "Score: 95 / 100 (95%) | Passing Marks: 40 | Outcome: PASSED",
          bold: true,
          size: 11,
          spacingAfter: 6,
        },
        ...Array.from({ length: 55 }, (_, i) => ({
          text: `Q${i + 1} [MCQ] (1/1 marks): Institutional question item #${i + 1} verification`,
          size: 9,
          spacingAfter: 4,
        })),
      ],
    });

    const pdfStr = pdfBuf.toString("latin1");
    expect(pdfBuf.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(pdfStr.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdfStr).toContain("Pariksha by EOZKA");
    expect(pdfStr).toContain("Pariksha by EOZKA Document Engine");
    expect(pdfStr).toContain("/FontDescriptor");
    expect(pdfStr).toContain("/FontFile2");
    expect(pdfStr).toContain("/ToUnicode");
    // Uncompressed PDF streams embed vector Bezier curve commands (" c") and EOZKA navy/gold vector colors
    expect(pdfStr).toContain(" c\n");
    expect(pdfStr).toContain("rg");
    expect(pdfStr).toContain("/Count 2");
  });
});
