// Packs the PNGs rendered by gen-icon.ps1 into resources/icons/icon.ico.
// ICO entries are PNG-compressed (supported since Windows Vista).
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'resources', 'icons');
const sizes = [16, 32, 48, 64, 128, 256];
const images = sizes.map((s) => ({
  s,
  buf: fs.readFileSync(path.join(dir, `icon-${s}.png`)),
}));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);

let offset = 6 + 16 * images.length;
const entries = [];
for (const { s, buf } of images) {
  const e = Buffer.alloc(16);
  e.writeUInt8(s === 256 ? 0 : s, 0); // width (0 = 256)
  e.writeUInt8(s === 256 ? 0 : s, 1); // height
  e.writeUInt8(0, 2); // palette
  e.writeUInt8(0, 3); // reserved
  e.writeUInt16LE(1, 4); // planes
  e.writeUInt16LE(32, 6); // bpp
  e.writeUInt32LE(buf.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += buf.length;
  entries.push(e);
}

const ico = Buffer.concat([header, ...entries, ...images.map((i) => i.buf)]);
fs.writeFileSync(path.join(dir, 'icon.ico'), ico);
console.log(`icon.ico written (${ico.length} bytes, ${images.length} sizes)`);
