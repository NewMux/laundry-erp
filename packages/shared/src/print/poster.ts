import { qrSvg } from '../barcode';
import { esc } from '../html';

/** An A4 poster for the shop window: the laundry's name and a QR that opens its page. Arabic and English together. */
export function renderPosterHtml(p: { name: string; nameAr?: string | null; url: string; code: string; scan: string; scanAr: string }): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.name)}</title><style>
@page{size:A4;margin:18mm}*{box-sizing:border-box}
body{margin:0;font-family:system-ui,"Segoe UI",Roboto,"Noto Sans Arabic",sans-serif;color:#111;text-align:center}
h1{font-size:40pt;line-height:1.15;margin:12mm 0 2mm}h2{font-size:32pt;line-height:1.3;margin:0}
.qr{margin:14mm auto 10mm;width:110mm}.qr svg{width:100%;height:auto;display:block}
.scan{font-size:22pt;margin:0 0 3mm}.url{font-size:13pt;color:#444;margin-top:8mm}</style></head><body>
<h1 dir="auto">${esc(p.name)}</h1>${p.nameAr ? `<h2 dir="rtl">${esc(p.nameAr)}</h2>` : ''}
<div class="qr">${qrSvg(p.url)}</div>
<p class="scan" dir="rtl">${esc(p.scanAr)}</p><p class="scan">${esc(p.scan)}</p>
<p class="url">${esc(p.url.replace(/^https?:\/\//, ''))} · Ghassla ${esc(p.code)}</p></body></html>`;
}
