// node scripts/iconos.mjs  ->  genera los iconos PNG de la app en public/icons/.
// Sin dependencias: dibuja píxel a píxel (con antialiasing) y codifica el PNG con zlib.
// Dibujo: calendario blanco con un "check" sobre el degradado violeta -> rosa de la app.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const salida = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/icons');
fs.mkdirSync(salida, { recursive: true });

const VIOLETA = [124, 58, 237], ROSA = [236, 72, 153], BLANCO = [255, 255, 255];
const mezcla = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ¿Está (x,y) dentro de un rectángulo redondeado? Coordenadas normalizadas 0..1.
function rectRed(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r)), cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
// Distancia de un punto a un segmento (para el trazo del check).
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Devuelve [r,g,b,a] (0..255) del píxel. escala < 1 encoge el dibujo (zona segura de los iconos "maskable").
function pintar(x, y, { fondoRedondeado, escala, soloSilueta }) {
  const fondo = soloSilueta ? false : fondoRedondeado ? rectRed(x, y, 0, 0, 1, 1, 0.22) : true;
  // Coordenadas del dibujo, centradas y escaladas.
  const u = (x - 0.5) / escala + 0.5, v = (y - 0.5) / escala + 0.5;
  const cuerpo = rectRed(u, v, 0.2, 0.26, 0.8, 0.8, 0.07);
  const anillo = rectRed(u, v, 0.33, 0.17, 0.39, 0.33, 0.03) || rectRed(u, v, 0.61, 0.17, 0.67, 0.33, 0.03);
  const banda = v >= 0.26 && v <= 0.38; // franja superior del calendario (se ve del color del fondo, translúcida)
  const check = Math.min(distSeg(u, v, 0.36, 0.58, 0.46, 0.68), distSeg(u, v, 0.46, 0.68, 0.65, 0.48)) <= 0.045;

  if (soloSilueta) { // badge de Android: solo importa la forma (blanco sobre transparente)
    return (cuerpo && !check && !(banda && rectRed(u, v, 0.26, 0.3, 0.74, 0.35, 0.02))) || anillo ? [...BLANCO, 255] : [0, 0, 0, 0];
  }
  const colorFondo = mezcla(VIOLETA, ROSA, (x + y) / 2);
  if (anillo) return [...BLANCO, 255];
  if (cuerpo) {
    if (check) return [...colorFondo, 255];
    if (banda) return [...mezcla(BLANCO, colorFondo, 0.25), 255];
    return [...BLANCO, 255];
  }
  return fondo ? [...colorFondo, 255] : [0, 0, 0, 0];
}

function png(tam, opciones) {
  const SS = 4; // 4x4 muestras por píxel = bordes suaves
  const filas = [];
  for (let py = 0; py < tam; py++) {
    const fila = Buffer.alloc(1 + tam * 4); // byte 0 = filtro "none"
    for (let px = 0; px < tam; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = pintar((px + (sx + 0.5) / SS) / tam, (py + (sy + 0.5) / SS) / tam, opciones);
        r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
      }
      const o = 1 + px * 4;
      if (a) { fila[o] = Math.round(r / a); fila[o + 1] = Math.round(g / a); fila[o + 2] = Math.round(b / a); }
      fila[o + 3] = Math.round(a / (SS * SS));
    }
    filas.push(fila);
  }
  const crcTabla = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const byte of buf) c = crcTabla[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (tipo, datos) => {
    const t = Buffer.concat([Buffer.from(tipo), datos]);
    const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tam, 0); ihdr.writeUInt32BE(tam, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(filas), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const iconos = [
  ['icon-192.png', 192, { fondoRedondeado: true, escala: 1 }],
  ['icon-512.png', 512, { fondoRedondeado: true, escala: 1 }],
  // "maskable": Android recorta el icono en círculo/gota; el dibujo debe caber en el 80 % central.
  ['icon-maskable-512.png', 512, { fondoRedondeado: false, escala: 0.8 }],
  // iOS redondea las esquinas él solo: fondo cuadrado completo.
  ['apple-touch-icon.png', 180, { fondoRedondeado: false, escala: 0.9 }],
  // Icono pequeño monocromo de la barra de estado de Android.
  ['badge-96.png', 96, { soloSilueta: true, escala: 1.1 }],
];
for (const [nombre, tam, op] of iconos) {
  fs.writeFileSync(path.join(salida, nombre), png(tam, op));
  console.log(`✅ public/icons/${nombre}`);
}
