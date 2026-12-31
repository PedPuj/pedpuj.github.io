// ─────────────────────────────────────────────────────────────
//  Takes the location out of every photograph in src/images.
//
//    npm run strip-gps            removes it
//    npm run strip-gps -- --check only lists what still has it
//
//  The repository is public, so a photograph committed with its
//  coordinates publishes them. Run this before committing new ones.
//
//  Only the GPS block of the EXIF is touched: the bytes are blanked
//  in place, so the picture is not re-compressed and the camera,
//  lens and date all stay.
// ─────────────────────────────────────────────────────────────
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const root = new URL('../src/images/', import.meta.url).pathname;
const checkOnly = process.argv.includes('--check');

// Bytes per value for each EXIF type, indexed by type number.
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const GPS_POINTER = 0x8825;

/** Finds the GPS block in one EXIF segment. Blanks it when `wipe` is set. */
function gpsIn(tiff, wipe) {
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (o) => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));

  const ifd = u32(4);
  const count = u16(ifd);
  for (let i = 0; i < count; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (u16(entry) !== GPS_POINTER) continue;
    if (!wipe) return true;

    const gps = u32(entry + 8);
    const n = u16(gps);
    for (let j = 0; j < n; j += 1) {
      const e = gps + 2 + j * 12;
      const bytes = (SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
      if (bytes > 4) tiff.fill(0, u32(e + 8), u32(e + 8) + bytes);
    }
    tiff.fill(0, gps, gps + 2 + n * 12 + 4);

    // Close the gap in the directory, so nothing points at the blank.
    const end = ifd + 2 + count * 12 + 4;
    tiff.copy(tiff, entry, entry + 12, end);
    tiff.fill(0, end - 12, end);
    if (little) tiff.writeUInt16LE(count - 1, ifd);
    else tiff.writeUInt16BE(count - 1, ifd);
    return true;
  }
  return false;
}

function gpsInJpeg(buf, wipe) {
  let found = false;
  let at = 2;
  while (at + 4 < buf.length && buf[at] === 0xff && buf[at + 1] !== 0xda) {
    const length = buf.readUInt16BE(at + 2);
    const body = buf.subarray(at + 4, at + 2 + length);
    if (buf[at + 1] === 0xe1) {
      if (body.toString('latin1', 0, 6) === 'Exif\0\0') {
        found = gpsIn(body.subarray(6), wipe) || found;
      } else if (body.includes('GPSLatitude')) {
        // Some editors repeat it in XMP, as text.
        found = true;
        if (wipe) {
          const text = body.toString('latin1');
          const blank = (m) => ' '.repeat(m.length);
          body.write(
            text
              .replace(/\s[\w]+:GPS\w+="[^"]*"/g, blank)
              .replace(/<(\w+:GPS\w+)>[^<]*<\/\1>/g, blank),
            'latin1',
          );
        }
      }
    }
    at += 2 + length;
  }
  return found;
}

let hits = 0;
for (const name of readdirSync(root, { recursive: true })) {
  const ext = extname(name).toLowerCase();
  if (!ext || name.endsWith('.gitkeep') || name.endsWith('.DS_Store')) continue;
  if (ext !== '.jpg' && ext !== '.jpeg') {
    console.warn(`not a JPEG, not checked: ${name}`);
    continue;
  }
  const file = join(root, name);
  const buf = readFileSync(file);
  if (!gpsInJpeg(buf, !checkOnly)) continue;
  hits += 1;
  if (!checkOnly) writeFileSync(file, buf);
  console.log(`${checkOnly ? 'has a location' : 'location removed'}: ${name}`);
}
console.log(`${hits} photograph${hits === 1 ? '' : 's'}.`);
if (checkOnly && hits > 0) process.exitCode = 1;
