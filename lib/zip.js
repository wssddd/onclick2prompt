// Minimal zip writer (STORE mode, no compression).
// Produces a standard .zip archive readable by macOS Archive Utility,
// unzip, rar/unrar, Keka, 7-Zip, etc.
//
// API:
//   const z = new Zip();
//   z.addText("index.md", "# …");
//   await z.addBlob("thumbs/foo.png", blob);
//   const archive = z.build();                 // returns a Blob
//
// Implementation notes:
//   - Spec: PKZIP APPNOTE v6.3.9, sections 4.3.7 (local file), 4.3.12 (central dir),
//     4.3.16 (end of central dir).
//   - Only STORE (method 0). CRC32 computed per entry.
//   - UTF-8 filenames (bit 11 of general purpose flag set).

const te = new TextEncoder();

// ---- CRC32 (IEEE, poly 0xEDB88320) --------------------------------------

let _crcTable = null;
function crcTable() {
  if (_crcTable) return _crcTable;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  _crcTable = t;
  return t;
}

function crc32(bytes) {
  const t = crcTable();
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- DOS date/time for a given JS Date ---------------------------------

function dosTime(d = new Date()) {
  const time =
    (d.getHours() << 11) |
    (d.getMinutes() << 5) |
    (d.getSeconds() >> 1);
  const date =
    ((d.getFullYear() - 1980) << 9) |
    ((d.getMonth() + 1) << 5) |
    d.getDate();
  return { time, date };
}

// ---- Byte writer --------------------------------------------------------

function u16(n) {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff]);
}
function u32(n) {
  return new Uint8Array([
    n & 0xff,
    (n >>> 8) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 24) & 0xff,
  ]);
}
function concat(parts) {
  let total = 0;
  for (const p of parts) total += p.byteLength ?? p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    const src = p instanceof Uint8Array ? p : new Uint8Array(p);
    out.set(src, off);
    off += src.byteLength;
  }
  return out;
}

// ---- Zip class ----------------------------------------------------------

export class Zip {
  constructor() {
    this.entries = [];  // { nameBytes, data:Uint8Array, crc, size, dos }
  }

  addText(name, text) {
    const data = te.encode(text ?? "");
    return this._add(name, data);
  }

  async addBlob(name, blob) {
    if (!(blob instanceof Blob)) throw new TypeError("addBlob: not a Blob");
    const buf = new Uint8Array(await blob.arrayBuffer());
    return this._add(name, buf);
  }

  addBytes(name, bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    return this._add(name, data);
  }

  _add(name, data) {
    const nameBytes = te.encode(name);
    const crc = crc32(data);
    const dos = dosTime(new Date());
    this.entries.push({ nameBytes, data, crc, size: data.byteLength, dos });
  }

  build() {
    const chunks = [];
    const central = [];
    let offset = 0;

    for (const e of this.entries) {
      // Local file header
      const lfh = concat([
        u32(0x04034b50),          // signature
        u16(20),                  // version needed (2.0)
        u16(0x0800),              // flags: bit 11 = UTF-8
        u16(0),                   // method = store
        u16(e.dos.time),
        u16(e.dos.date),
        u32(e.crc),
        u32(e.size),              // compressed size = size
        u32(e.size),              // uncompressed size
        u16(e.nameBytes.length),
        u16(0),                   // extra length
        e.nameBytes,
      ]);
      chunks.push(lfh, e.data);

      // External attrs: high 16 bits = UNIX mode (regular file 0644).
      // (0o100644 << 16) >>> 0 = 0x81A40000 — valid because "version made by"
      // upper byte is 3 (UNIX).
      const extAttrs = (0o100644 << 16) >>> 0;

      // Central directory file header
      const cen = concat([
        u32(0x02014b50),          // signature
        u16(0x031e),              // version made by (UNIX, 3.0)
        u16(20),                  // version needed
        u16(0x0800),              // flags
        u16(0),                   // method
        u16(e.dos.time),
        u16(e.dos.date),
        u32(e.crc),
        u32(e.size),
        u32(e.size),
        u16(e.nameBytes.length),
        u16(0),                   // extra len
        u16(0),                   // comment len
        u16(0),                   // disk number start
        u16(0),                   // internal attrs
        u32(extAttrs),            // external attrs (UNIX 0644)
        u32(offset),              // local header offset
        e.nameBytes,
      ]);
      central.push(cen);

      offset += lfh.byteLength + e.data.byteLength;
    }

    const cdStart = offset;
    const cdBytes = concat(central);
    const cdSize = cdBytes.byteLength;

    const eocd = concat([
      u32(0x06054b50),
      u16(0),                     // disk number
      u16(0),                     // disk with CD start
      u16(this.entries.length),
      u16(this.entries.length),
      u32(cdSize),
      u32(cdStart),
      u16(0),                     // comment length
    ]);

    const all = concat([...chunks, cdBytes, eocd]);
    return new Blob([all], { type: "application/zip" });
  }
}
