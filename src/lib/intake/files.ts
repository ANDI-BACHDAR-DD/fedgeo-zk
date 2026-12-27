import { unzip } from "fflate";
import { CsvReader, delimiterOf, type Row } from "./table";

/** Something in the files that a person can put right. The message is shown as it is. */
export class IntakeError extends Error {}

/** One table, wherever it came from. It can be read more than once. */
export type Source = { name: string; bytes: number; head: () => Promise<Row[]>; each: (take: (row: Row) => void, progress: (bytes: number) => void) => Promise<void> };
export type ReadXlsx = (file: Blob) => Promise<{ sheet: string; data: Row[] }[]>;

const MB = 1_000_000;
/** All of an archive or a workbook has to fit into memory. Plain text streams through. */
const MOST_PACKED = 300 * MB;
const HEAD = 200_000;
const HEAD_ROWS = 201;
const base = (path: string) => path.split("/").at(-1)!;
const isJunk = (path: string) => path.endsWith("/") || path.startsWith("__MACOSX/") || base(path).startsWith(".");

/** Opens archives and tells workbooks from text. Archives inside archives stay closed. */
export async function sourcesOf(files: readonly File[], readXlsx: ReadXlsx, deep = true): Promise<Source[]> {
  const out: Source[] = [];
  for (const file of files) {
    if (!file.size || isJunk(file.name)) continue;
    const start = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const packed = start[0] === 0x50 && start[1] === 0x4b;
    if (packed && file.size > MOST_PACKED) throw new IntakeError(`${file.name} is larger than ${MOST_PACKED / MB} MB. Unpack it and choose the files inside.`);
    if (start[0] === 0xd0 && start[1] === 0xcf) throw new IntakeError(`${file.name} is in the old Excel format. Save it as .xlsx or .csv and choose it again.`);
    if (packed) {
      const names = await listOf(file);
      if (names.some((n) => n.startsWith("xl/"))) { out.push(...(await workbook(file, readXlsx))); continue; }
      if (!deep) continue;
      const inside = await unpack(file);
      out.push(...(await sourcesOf(inside, readXlsx, false)));
      continue;
    }
    if (start[0] === 0x1f && start[1] === 0x8b) { out.push(text(file.name.replace(/\.gz$/i, ""), file, true)); continue; }
    if (start[0] === 0x50 && start[1] === 0x41 && start[2] === 0x52) throw new IntakeError(`${file.name} is a Parquet file. Save it as .csv first.`);
    out.push(text(file.name, file, false));
  }
  return out;
}

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());
/** The names in an archive, without unpacking anything. */
const listOf = async (file: File) => {
  const names: string[] = [];
  const bytes = await bytesOf(file);
  await new Promise<void>((done, fail) => unzip(bytes, { filter: (f) => { names.push(f.name); return false; } }, (error) => (error ? fail(new IntakeError(`${file.name} could not be unpacked. It may be damaged.`)) : done())));
  return names;
};
async function unpack(file: File): Promise<File[]> {
  const bytes = await bytesOf(file);
  let size = 0;
  const all = await new Promise<Record<string, Uint8Array>>((done, fail) => unzip(bytes, { filter: (f) => {
    if (isJunk(f.name)) return false;
    size += f.originalSize;
    return size <= 4 * MOST_PACKED;
  } }, (error, data) => (error ? fail(new IntakeError(`${file.name} could not be unpacked. It may be damaged or locked with a password.`)) : done(data))));
  if (size > 4 * MOST_PACKED) throw new IntakeError(`What is inside ${file.name} is too large to unpack here. Choose the files one by one.`);
  return Object.entries(all).map(([name, data]) => new File([data as Uint8Array<ArrayBuffer>], base(name)));
}

async function workbook(file: File, readXlsx: ReadXlsx): Promise<Source[]> {
  const sheets = await readXlsx(file).catch(() => { throw new IntakeError(`${file.name} could not be read. Save it again as .xlsx or .csv.`); });
  return sheets.filter((s) => s.data.length > 1).map((s) => ({
    name: sheets.length > 1 ? `${file.name}, ${s.sheet}` : file.name, bytes: file.size / sheets.length,
    head: async () => s.data.slice(0, HEAD_ROWS), each: async (take, progress) => { for (const row of s.data) take(row); progress(file.size / sheets.length); },
  }));
}

function text(name: string, file: Blob, zipped: boolean): Source {
  let delimiter: string | undefined;
  const stream = () => (zipped ? file.stream().pipeThrough(new DecompressionStream("gzip")) : file.stream());
  const head = async () => {
    const reader = stream().getReader();
    const decoder = new TextDecoder();
    let sample = "";
    while (sample.length < HEAD) { const { done, value } = await reader.read(); if (done) break; sample += decoder.decode(value, { stream: true }); }
    await reader.cancel().catch(() => {});
    if (sample.includes("\0")) throw new IntakeError(`${name} holds no text. CSV, TSV, XLSX, ZIP and GZ can be read.`);
    delimiter = delimiterOf(sample);
    const rows: Row[] = [];
    // The last line of a sample may be cut off.
    const whole = sample.length < HEAD ? sample : sample.slice(0, sample.lastIndexOf("\n") + 1);
    new CsvReader(delimiter, (r) => { if (rows.length < HEAD_ROWS) rows.push(r); }).push(whole, true);
    return rows;
  };
  return {
    name, bytes: file.size, head,
    each: async (take, progress) => {
      if (delimiter === undefined) await head();
      const reader = stream().getReader();
      const decoder = new TextDecoder();
      const csv = new CsvReader(delimiter!, take);
      let read = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        csv.push(decoder.decode(value, { stream: true }));
        read += value.length;
        progress(Math.min(file.size, read));
      }
      csv.push(decoder.decode(), true);
    },
  };
}
