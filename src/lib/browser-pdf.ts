"use client";

import { extractTextFromXlsxBuffer } from "./xlsx-reader";

export async function extractTextFromBrowserFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
    const buffer = await file.arrayBuffer();
    return await extractTextFromXlsxBuffer(buffer);
  }

  if (lower.endsWith(".xls")) {
    throw new Error(
      "Le format .xls (Excel 97-2003) n'est pas pris en charge directement. Enregistrez le fichier au format .xlsx, .csv ou .pdf dans Excel."
    );
  }

  if (!lower.endsWith(".pdf")) {
    return await file.text();
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
  });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    // Reconstruct lines by grouping items sharing close Y coordinates
    const linesMap = new Map<number, Array<{ x: number; text: string }>>();
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const str = item.str;
      if (!str) continue;
      const transform = item.transform as number[];
      const y = Math.round((transform?.[5] || 0) / 3) * 3;
      const x = transform?.[4] || 0;
      const bucket = linesMap.get(y) || [];
      bucket.push({ x, text: str });
      linesMap.set(y, bucket);
    }

    const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const tokens = linesMap.get(y)!.sort((a, b) => a.x - b.x);
      pageTexts.push(tokens.map((t) => t.text).join(" ").replace(/\s+/g, " ").trim());
    }
  }

  return pageTexts.filter(Boolean).join("\n");
}
