/** One cell as it came: text from a CSV file, or what a spreadsheet stores. */
export type Cell = string | number | boolean | Date | null;
export type Row = readonly Cell[];

const DELIMITERS = [",", ";", "\t", "|"] as const;
/** The character that cuts the first lines into the most columns, and into equally many in each. */
export function delimiterOf(sample: string): string {
  const lines = sample.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = { d: ",", score: 0 };
  for (const d of DELIMITERS) {
    const widths = lines.map((l) => l.replace(/"[^"]*"/g, "").split(d).length);
    const same = widths.filter((w) => w === widths[0]).length / Math.max(1, widths.length);
    const score = widths[0]! > 1 ? widths[0]! * same : 0;
    if (score > best.score) best = { d, score };
  }
  return best.d;
}

/** Cuts text into rows while it streams in, with quoted fields as in RFC 4180. Keeps no more than one unfinished row. */
export class CsvReader {
  private rest = "";
  constructor(private readonly delimiter: string, private readonly emit: (row: string[]) => void) {}
  push(text: string, last = false) {
    let buffer = this.rest + text;
    if (last && buffer && !buffer.endsWith("\n")) buffer += "\n";
    let from = 0;
    // Looked up again only once it is passed: to search the whole text for every line would take forever.
    let quote = buffer.indexOf('"');
    for (;;) {
      if (quote !== -1 && quote < from) quote = buffer.indexOf('"', from);
      let end = buffer.indexOf("\n", from);
      if (end < 0) break;
      // A quote that is still open means that this line break belongs to a field.
      const quoted = quote !== -1 && quote < end;
      if (quoted) {
        let quotes = 0;
        let k = from;
        for (; k < buffer.length; k++) {
          const c = buffer.charCodeAt(k);
          if (c === 34) quotes++;
          else if (c === 10 && quotes % 2 === 0) break;
        }
        if (k >= buffer.length) { if (!last) break; k = buffer.length - 1; }
        end = k;
      }
      const line = buffer.charCodeAt(end - 1) === 13 && end > from ? buffer.slice(from, end - 1) : buffer.slice(from, end);
      if (line.trim()) this.emit(quoted ? this.quoted(line) : line.split(this.delimiter));
      from = end + 1;
    }
    this.rest = buffer.slice(from);
  }
  private quoted(line: string): string[] {
    const out: string[] = [];
    let field = "";
    let open = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (open) { if (c !== '"') field += c; else if (line[i + 1] === '"') { field += '"'; i++; } else open = false; }
      else if (c === '"') open = true;
      else if (c === this.delimiter) { out.push(field); field = ""; }
      else field += c;
    }
    out.push(field);
    return out;
  }
}

/** Also "7,6937" with a decimal comma. NaN for everything that is no number. */
export function numberOf(cell: Cell | undefined): number {
  if (typeof cell === "number") return cell;
  if (typeof cell !== "string") return NaN;
  const text = cell.trim();
  if (!text) return NaN;
  const n = Number(text);
  if (!Number.isNaN(n)) return n;
  if (/^[+-]?\d+,\d+$/.test(text)) return Number(text.replace(",", "."));
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replaceAll(",", ""));
  return NaN;
}
