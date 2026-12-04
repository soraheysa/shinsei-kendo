// Regenerates the home-screen app icons in public/icons from the logo mark.
// Usage: node scripts/gen-icons.mjs "$PWD"
import sharp from 'sharp';
import fs from 'fs';
const root = process.argv[2];
const svg = fs.readFileSync(root + '/public/brand/logo-mark.svg');
async function make(size, scale, out, bg = '#0d0d0d') {
  const inner = Math.round(size * scale);
  const mark = await sharp(svg, { density: 600 }).resize(inner, inner, { fit: 'contain', background: { r:0,g:0,b:0,alpha:0 } }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: mark, gravity: 'center' }]).png({ compressionLevel: 9 }).toFile(root + '/public/icons/' + out);
}
await make(192, 0.72, 'icon-192.png');
await make(512, 0.72, 'icon-512.png');
await make(512, 0.56, 'maskable-512.png');
await make(192, 0.56, 'maskable-192.png');
await make(180, 0.68, 'apple-touch-icon.png');
await make(32, 0.8, 'favicon-32.png');
