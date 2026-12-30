// Draws every copy of Dash's icon: four outlined tiles that make a D, white on blue.
// Run after changing the glyph: `bun scripts/generate-app-icon.mjs`
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const FROM = "#3b69f2", TO = "#1f46c4";
// On a 24 grid, 3 to 21, stroke 2. The right-hand tiles' outer corners round the D.
const TILES = [
  "M4,3h5a1,1 0 0 1 1,1v7a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z",
  "M15,3h2a4,4 0 0 1 4,4a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z",
  "M15,12h5a1,1 0 0 1 1,1v3a5,5 0 0 1 -5,5h-1a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z",
  "M4,16h5a1,1 0 0 1 1,1v3a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z",
];

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="blue" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="${FROM}"/>
      <stop offset="1" stop-color="${TO}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#blue)"/>
  <path transform="translate(83.2 83.2) scale(14.4)" fill="none" stroke="#fff" stroke-width="2.3" stroke-linejoin="round" d="${TILES.join(" ")}"/>
</svg>
`;
const png = (size) => sharp(Buffer.from(SVG), { density: Math.max(72, (size / 512) * 144) }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

writeFileSync("public/icon.svg", SVG);
writeFileSync("src/app/icon.svg", SVG);
for (const size of [192, 512]) writeFileSync(`public/icon-${size}x${size}.png`, await png(size));

// An .ico is a short table, then the PNGs.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(size)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = size;
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...images]));
