// Builds the app that GitHub Pages serves (the folder above this one) from the files here.
// Run "npm install" once, then "npm run build".
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), out = f => path.join(here, '..', f), require = createRequire(import.meta.url);
const src = f => fs.readFileSync(path.join(here, f), 'utf8'), pkg = (p, f) => path.join(here, 'node_modules', p, f), sharp = require('sharp');
const font = w => fs.readFileSync(pkg('@fontsource/barlow-condensed', `files/barlow-condensed-latin-${w}-normal.woff2`)).toString('base64');
const fonts = [500, 600].map(w => `@font-face{font-family:"Barlow Condensed";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${font(w)}) format("woff2")}`).join('\n');

// An iPhone gets no manifest: without one, the Home Screen app starts at the exact address it was added from, connection code included.
const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self' https://script.google.com https://script.googleusercontent.com; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const headTags = `<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<link rel="apple-touch-icon" href="icon-180.png">
<link rel="icon" href="icon-192.png">
<script>if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' }));</script>`;

const page = src('app.html').replace('/*FONTS*/', () => fonts).replace('<!--SITE-HEAD-->', () => headTags).replace('<!--SEED-->\n', '')
  .replace('<!--GS-->', () => '<script type="text/plain" id="gs">\n' + src('google-link.gs') + '</script>')
  .replace(/<meta name="claude:search"[^>]*>\n/, '');
fs.writeFileSync(out('index.html'), page);
fs.writeFileSync(out('sw.js'), src('sw.js').replace('__BUILD__', process.env.BUILD || String(Date.now())));
fs.writeFileSync(out('manifest.webmanifest'), JSON.stringify({
  name: 'Henever', short_name: 'Henever', start_url: './', scope: './', display: 'standalone', orientation: 'any', background_color: '#ffffff', theme_color: '#1f4e9e',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }]
}, null, 1));
fs.copyFileSync(pkg('qrcode-generator', 'dist/qrcode.js'), out('qr.js'));
for (const n of [180, 192, 512]) await sharp(Buffer.from(src('icon.svg'))).resize(n, n).png().toFile(out(`icon-${n}.png`));
