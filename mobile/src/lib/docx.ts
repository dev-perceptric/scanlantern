// Writes a Word file: a zip with a few small XML files inside. Ours holds only text, so nothing needs squeezing.
import type { Paragraph } from "./paragraphs";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

const crc32 = (bytes: Uint8Array): number => (bytes.reduce((crc, byte) => CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** Numbers in a zip are written with the small end first. Each is a value and its size in bytes. */
const pack = (...numbers: readonly (readonly [number, 2 | 4])[]): readonly number[] => numbers.flatMap(([value, size]) => Array.from({ length: size }, (_, index) => (value >>> (index * 8)) & 0xff));

const VERSION = 20;
const UTF8_NAMES = 0x0800;
/** 1 January 1980, the first day a zip can hold. The real time isn't worth telling anyone. */
const NO_DATE = 0x21;
const HEADER_SIZE = 30;

function zip(files: Readonly<Record<string, string>>): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  for (const [path, text] of Object.entries(files)) {
    const [name, data] = [encoder.encode(path), encoder.encode(text)];
    const about = pack([VERSION, 2], [UTF8_NAMES, 2], [0, 2], [0, 2], [NO_DATE, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]);
    parts.push(Uint8Array.from([...pack([0x04034b50, 4]), ...about]), name, data);
    index.push(Uint8Array.from([...pack([0x02014b50, 4], [VERSION, 2]), ...about, ...pack([0, 2], [0, 2], [0, 2], [0, 4], [at, 4])]), name);
    at += HEADER_SIZE + name.length + data.length;
  }
  const size = index.reduce((sum, { length }) => sum + length, 0);
  const count = Object.keys(files).length;
  const all = [...parts, ...index, Uint8Array.from(pack([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [at, 4], [0, 2]))];
  const result = new Uint8Array(all.reduce((sum, { length }) => sum + length, 0));
  all.reduce((offset, part) => {
    result.set(part, offset);
    return offset + part.length;
  }, 0);
  return result;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OFFICE = "http://schemas.openxmlformats.org";
const ENTITY: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
/** Word refuses a file with control characters in it. */
const clean = (text: string): string => text.replace(/[^\t\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "").replace(/[&<>]/g, (char) => ENTITY[char]);

const paragraph = ({ text, heading }: Paragraph): string => `<w:p>${heading ? '<w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>' : ""}<w:r>${heading ? '<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>' : ""}<w:t xml:space="preserve">${clean(text)}</w:t></w:r></w:p>`;
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/** One Word page for each scanned page, unless its text runs longer. */
export function docx(pages: readonly (readonly Paragraph[])[]): Uint8Array {
  const body = pages.map((page) => page.map(paragraph).join("")).join(PAGE_BREAK);
  return zip({
    "[Content_Types].xml": `${XML}<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${OFFICE}/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `${XML}<w:document xmlns:w="${OFFICE}/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  });
}
