import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const svg = (size, pad) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${Math.round(size * 0.18)}" fill="#121916"/>
  <g transform="translate(${pad} ${pad})">
    <svg width="${size - pad * 2}" height="${size - pad * 2}" viewBox="0 0 64 64">
      <path d="M8 44h48" fill="none" stroke="#e7a23a" stroke-width="3" stroke-linecap="round"/>
      <path d="M10 44c6-14 12-20 22-20s16 6 22 20" fill="#e7a23a"/>
      <path d="M44 16a9 9 0 1 0 0 14 7 7 0 1 1 0-14z" fill="#f4f0e6"/>
    </svg>
  </g>
</svg>`;

await mkdir("public/icons", { recursive: true });

async function png(filename, size, pad) {
  const buffer = await sharp(Buffer.from(svg(size, pad))).png().toBuffer();
  await writeFile(filename, buffer);
}

await png("public/icons/icon-192.png", 192, 18);
await png("public/icons/icon-512.png", 512, 48);
await png("public/icons/icon-maskable.png", 512, 96);
await png("public/icons/apple-touch-icon.png", 180, 16);
await png("app/icon.png", 512, 48);
await png("app/apple-icon.png", 180, 16);
console.log("icons written");
