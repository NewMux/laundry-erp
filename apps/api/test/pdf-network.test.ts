/** The PDF renderer gets no network: customer-entered text in a receipt must not be able to make the server fetch URLs. */
import fs from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { chromiumPath, closePdf, renderPdf } from '../src/pdf/render';

// Runs wherever the renderer finds a Chromium: CHROMIUM_PATH, a system one, or Playwright's own
// (`npx playwright install chromium`, as CI does). Skipped only where there is none.
function playwrightChromium(): string {
  try {
    return chromium.executablePath();
  } catch {
    return '';
  }
}
const hasChromium = !!chromiumPath() || fs.existsSync(playwrightChromium());

afterAll(() => closePdf());

describe.skipIf(!hasChromium)('PDF rendering', () => {
  it('renders, but never fetches anything over the network', async () => {
    let hits = 0;
    const server = http.createServer((_req, res) => {
      hits++;
      res.end('x');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const html = `<html><body><h1>Receipt</h1><img src="http://127.0.0.1:${port}/a.png"><iframe src="http://127.0.0.1:${port}/b"></iframe><link rel="stylesheet" href="http://127.0.0.1:${port}/c.css"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></body></html>`;
    try {
      for (const format of ['80mm', 'A4'] as const) {
        const pdf = await renderPdf(html, { format });
        expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
      }
    } finally {
      server.close();
    }
    expect(hits).toBe(0);
  });
});
