/**
 * Does a text contain at least one Steam purchase-history transaction?
 *
 * Mirrors the block parser in pipeline/wrapped/steam/build.py `parse()`:
 * a standalone date line ("14 Mar 2026" / "Mar 14, 2026", EN + TR month
 * abbreviations) opens a block; the block needs an item line, then a kind
 * line (Purchase / Gift Purchase / Refund, TR: Satın Alım / Hediye Satın
 * Alımı / İade), then an amount ($, €, £, TL/TRY). Only a text the Python
 * builder would actually read a record from counts as Steam.
 */

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  "Oca", "Şub", "Nis", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
].join("|");
const DMY_RE = new RegExp(`^(\\d{1,2}) (${MONTHS}) (\\d{4})\\s*$`, "u");
const MDY_RE = new RegExp(`^(${MONTHS}) (\\d{1,2}), (\\d{4})\\s*$`, "u");
const KINDS = new Set(["Purchase", "Gift Purchase", "Refund", "Satın Alım", "Hediye Satın Alımı", "İade"]);
const GIFT_NOTE_RE = /^(?:Gift sent to .+|Hediye .* gönderildi)$/u;
const AMOUNT_RE = /\$[\d.,]+|€[\d.,]+|[\d.,]+\s*€|£[\d.,]+|[\d.,]+\s*(?:TL|TRY)/u;

function isDateLine(line: string): boolean {
  return DMY_RE.test(line) || MDY_RE.test(line);
}

export function hasSteamTransaction(text: string): boolean {
  let block: string[] | null = null;
  const blockHasRecord = (lines: string[]): boolean => {
    const kindAt = lines.findIndex((l) => KINDS.has(l));
    if (kindAt < 0) return false;
    if (!lines.slice(0, kindAt).some((l) => !GIFT_NOTE_RE.test(l))) return false;
    return lines.slice(kindAt + 1).some((l) => AMOUNT_RE.test(l));
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (isDateLine(line)) {
      if (block && blockHasRecord(block)) return true;
      block = [];
    } else if (block) {
      block.push(line);
    }
  }
  return block !== null && blockHasRecord(block);
}
