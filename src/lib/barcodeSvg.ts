import { BarcodeFormat, QRCodeWriter } from '@zxing/library';

/**
 * Genera un SVG de código QR 100% offline (escaneable por cualquier cámara) usando @zxing/library.
 */
export function generateOfflineQrSvg(text: string, sizePx = 96): string {
  const safeText = (text || 'https://puntualpos.com').trim();
  try {
    const writer = new QRCodeWriter();
    const matrix = writer.encode(safeText, BarcodeFormat.QR_CODE, 0, 0, new Map());
    const width = matrix.getWidth();
    const height = matrix.getHeight();
    const paths: string[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (matrix.get(x, y)) {
          paths.push(`M${x},${y}h1v1h-1z`);
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${sizePx}" height="${sizePx}" style="width:${sizePx}px;height:${sizePx}px;margin:6px auto 4px;display:block;shape-rendering:crispEdges;"><rect width="100%" height="100%" fill="#ffffff"/><path d="${paths.join('')}" fill="#09090b"/></svg>`;
  } catch {
    return `<div style="width:${sizePx}px;height:${sizePx}px;margin:6px auto 4px;border:1px dashed #999;display:flex;align-items:center;justify-content:center;font-size:9px;color:#555;">QR</div>`;
  }
}

/**
 * Generador puro de códigos de barras Code 128B en SVG (sin dependencias externas).
 * Produce barras 100% escaneables por lectores láser, USB HID y cámara (ZXing).
 */

const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

export function renderCode128Svg(rawText: string, options?: { height?: number; barWidth?: number }): string {
  const clean = (rawText || '000000')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 32) || '000000';
  const height = options?.height ?? 36;
  const barWidth = options?.barWidth ?? 1.4;

  // Start Code B = 104
  const codes: number[] = [104];
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    const safeVal = val >= 0 && val <= 94 ? val : 0;
    codes.push(safeVal);
    checksum += safeVal * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop code

  const quietZone = 8;
  let x = quietZone;
  const rects: string[] = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]) * barWidth;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="#111"/>`);
      }
      x += w;
    }
  }

  const totalWidth = Math.ceil(x + quietZone);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height}" width="100%" height="${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Código de barras ${clean}" style="display:block;margin:0 auto;max-width:100%;">${rects.join('')}</svg>`;
}

/**
 * Parser RFC-4180 ligero para líneas CSV (respeta comas dentro de comillas y comillas escapadas).
 */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}
