// A small streaming ZIP writer: deflated files, UTF-8 names, sizes after each file (data descriptors).
// Files are read and compressed in pieces, so big CSVs never sit in memory. No ZIP64: the pack size cap keeps us under 4 GB.
import { createReadStream } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { constants, crc32, createDeflateRaw } from "node:zlib";

const LOCAL_SIGNATURE = 0x04034b50;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const VERSION = 20;
/** Bit 3: sizes come after the data. Bit 11: names are UTF-8. */
const FLAGS = 0x0808;
const DEFLATE = 8;
/** Field widths in bytes. */
const U16 = 2;
const U32 = 4;
const MAX_U32 = 0xffffffff;
const DOS_EPOCH_YEAR = 1980;
const YEAR_SHIFT = 9;
const MONTH_SHIFT = 5;
const HOUR_SHIFT = 11;
const MINUTE_SHIFT = 5;
const TWO = 2;
const REGULAR_FILE_MODE = 0o100644;
const HIGH_HALF = 0x10000;
const UNIX_HOST = 0x0300;
const FILE_PERMISSIONS = 0o644;
/** Unix file mode 0644 for a regular file, in the high half of the external attributes. */
const FILE_ATTRIBUTES = (REGULAR_FILE_MODE * HIGH_HALF) >>> 0;
const MADE_BY_UNIX = UNIX_HOST | VERSION;

type Field = readonly [typeof U16 | typeof U32, number];

/** Little-endian fields laid end to end, the way every ZIP record is built. */
function record(fields: readonly Field[]): Buffer {
  return Buffer.concat(
    fields.map(([width, value]) => {
      const bytes = Buffer.alloc(width);
      bytes.writeUIntLE(value, 0, width);
      return bytes;
    }),
  );
}

interface Entry {
  readonly name: Buffer;
  readonly offset: number;
  readonly crc: number;
  readonly compressed: number;
  readonly size: number;
}

/** DOS date and time, the format ZIP stores. */
function dosTime(date: Date): { readonly time: number; readonly day: number } {
  const year = Math.max(date.getUTCFullYear(), DOS_EPOCH_YEAR) - DOS_EPOCH_YEAR;
  return {
    time: (date.getUTCHours() << HOUR_SHIFT) | (date.getUTCMinutes() << MINUTE_SHIFT) | Math.floor(date.getUTCSeconds() / TWO),
    day: (year << YEAR_SHIFT) | ((date.getUTCMonth() + 1) << MONTH_SHIFT) | date.getUTCDate(),
  };
}

export class ZipTooBig extends Error {}

export class ZipWriter {
  private readonly entries: Entry[] = [];
  private position = 0;
  private readonly stamp: { readonly time: number; readonly day: number };

  private constructor(
    private readonly handle: FileHandle,
    private readonly maxBytes: number,
    when: Date,
  ) {
    this.stamp = dosTime(when);
  }

  static async create(path: string, maxBytes: number, when: Date = new Date()): Promise<ZipWriter> {
    return new ZipWriter(await open(path, "wx", FILE_PERMISSIONS), maxBytes, when);
  }

  private async write(bytes: Buffer): Promise<void> {
    if (this.position + bytes.length > this.maxBytes) throw new ZipTooBig("The pack came out too big.");
    await this.handle.write(bytes, 0, bytes.length, this.position);
    this.position += bytes.length;
  }

  /** Adds a file from disk, compressing it as it's read. */
  async addFile(name: string, sourcePath: string): Promise<void> {
    const nameBytes = Buffer.from(name, "utf8");
    const offset = this.position;
    // crc and sizes are zero here; the descriptor after the data carries them.
    const header = record([[U32, LOCAL_SIGNATURE], [U16, VERSION], [U16, FLAGS], [U16, DEFLATE], [U16, this.stamp.time], [U16, this.stamp.day], [U32, 0], [U32, 0], [U32, 0], [U16, nameBytes.length], [U16, 0]]);
    await this.write(Buffer.concat([header, nameBytes]));

    const totals = { crc: 0, size: 0 };
    const tap = new Transform({
      transform(chunk: Buffer, _encoding, done): void {
        totals.crc = crc32(chunk, totals.crc);
        totals.size += chunk.length;
        done(null, chunk);
      },
    });
    const start = this.position;
    const sink = new Writable({
      write: (chunk: Buffer, _encoding, done): void => {
        void (async (): Promise<void> => {
          try {
            await this.write(chunk);
            done();
          } catch (error) {
            done(error instanceof Error ? error : new Error(String(error)));
          }
        })();
      },
    });
    await pipeline(createReadStream(sourcePath), tap, createDeflateRaw({ level: constants.Z_BEST_COMPRESSION }), sink);
    const compressed = this.position - start;
    if (totals.size > MAX_U32 || compressed > MAX_U32) throw new ZipTooBig("A file in the pack is too big.");

    await this.write(record([[U32, DESCRIPTOR_SIGNATURE], [U32, totals.crc], [U32, compressed], [U32, totals.size]]));
    this.entries.push({ name: nameBytes, offset, crc: totals.crc, compressed, size: totals.size });
  }

  /** Writes the central directory and closes the file. Returns the archive's size in bytes. */
  async finish(): Promise<number> {
    const directoryStart = this.position;
    const entries = this.entries.map((entry) =>
      Buffer.concat([
        record([
          [U32, CENTRAL_SIGNATURE], [U16, MADE_BY_UNIX], [U16, VERSION], [U16, FLAGS], [U16, DEFLATE], [U16, this.stamp.time], [U16, this.stamp.day],
          [U32, entry.crc], [U32, entry.compressed], [U32, entry.size], [U16, entry.name.length],
          // extra field, comment, disk number, internal attributes
          [U16, 0], [U16, 0], [U16, 0], [U16, 0],
          [U32, FILE_ATTRIBUTES], [U32, entry.offset],
        ]),
        entry.name,
      ]),
    );
    await this.write(Buffer.concat(entries));
    const count = this.entries.length;
    // disk numbers are zero, and there's no archive comment
    const end = record([[U32, END_SIGNATURE], [U16, 0], [U16, 0], [U16, count], [U16, count], [U32, this.position - directoryStart], [U32, directoryStart], [U16, 0]]);
    await this.write(end);
    await this.handle.close();
    return this.position;
  }

  /** Closes the file without finishing it, after an error. */
  async abandon(): Promise<void> {
    await this.handle.close().catch(() => undefined);
  }
}
