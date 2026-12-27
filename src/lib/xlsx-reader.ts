import JSZip from "jszip";

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) =>
      String.fromCodePoint(parseInt(dec, 10))
    );
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, ""));
}

function colLettersToIndex(cellRef: string): number {
  const letters = cellRef.replace(/\d+/g, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    const tParts: string[] = [];
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      tParts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(tParts.join(""));
  }
  return strings;
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowXml = rowMatch[1];
    const rowValues: string[] = [];
    const cellRegex = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowXml)) !== null) {
      const attrs = cellMatch[1] || "";
      const body = cellMatch[2] || "";
      const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const typeMatch = attrs.match(/\bt="([^"]+)"/i);
      const colIdx = refMatch
        ? colLettersToIndex(refMatch[1])
        : rowValues.length;
      const cellType = typeMatch ? typeMatch[1] : "";

      let value = "";
      if (cellType === "inlineStr") {
        const isMatch = body.match(/<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/);
        value = isMatch ? stripXmlTags(isMatch[1]) : stripXmlTags(body);
      } else {
        const vMatch = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        if (vMatch) {
          const rawVal = decodeXmlEntities(vMatch[1]);
          if (cellType === "s") {
            const idx = parseInt(rawVal, 10);
            value = sharedStrings[idx] ?? "";
          } else if (cellType === "b") {
            value = rawVal === "1" ? "oui" : "non";
          } else {
            value = rawVal;
          }
        }
      }

      while (rowValues.length <= colIdx) {
        rowValues.push("");
      }
      rowValues[colIdx] = value.replace(/\s+/g, " ").trim();
    }

    if (rowValues.some((v) => v !== "")) {
      rows.push(rowValues);
    }
  }

  return rows;
}

/**
 * Extracts semicolon-delimited rows across all sheets of an .xlsx workbook.
 * Works identically in browsers and Node test environments.
 */
export async function extractTextFromXlsxBuffer(
  buffer: ArrayBuffer | Uint8Array
): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const sharedFile = zip.file("xl/sharedStrings.xml");
  const sharedStrings = sharedFile
    ? parseSharedStringsXml(await sharedFile.async("string"))
    : [];

  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const nA = parseInt(a.replace(/\D/g, ""), 10);
      const nB = parseInt(b.replace(/\D/g, ""), 10);
      return nA - nB;
    });

  if (sheetPaths.length === 0) {
    throw new Error("Aucune feuille de calcul trouvée dans ce fichier .xlsx.");
  }

  const outputLines: string[] = [];
  for (const sheetPath of sheetPaths) {
    const xml = await zip.file(sheetPath)!.async("string");
    const rows = parseWorksheetRows(xml, sharedStrings);
    for (const row of rows) {
      outputLines.push(row.map((cell) => cell.replace(/;/g, ",")).join(";"));
    }
  }

  return outputLines.join("\n");
}
