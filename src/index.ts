import { Hono } from 'hono';
import { cors } from 'hono/cors';
import puppeteer from '@cloudflare/puppeteer';

type Bindings = {
	BROWSER: any;
};

const app = new Hono<{ Bindings: Bindings }>();
app.use('*', cors());

app.get('/', (c) => c.json({ status: 'ok', service: 'mermaid-api', version: '2.1.0' }));

app.post('/render', async (c) => {
	const { code, format = 'svg', theme = 'default' } = await c.req.json();
	if (!code) return c.json({ error: 'Missing code' }, 400);
	return await render(c, code, format, theme);
});

app.get('/render/:format/:encodedCode', async (c) => {
	const { format, encodedCode } = c.req.param();
	const theme = c.req.query('theme') || 'default';
	return await render(c, decodeURIComponent(encodedCode), format, theme);
});

async function render(c: any, code: string, format: string, theme: string): Promise<Response> {
	const browser = await puppeteer.launch(c.env.BROWSER);
	try {
		const page = await browser.newPage();
		const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"><\/script>
          <style>
            body { margin: 0; background: transparent; }
            #container { display: inline-block; padding: 10px; }
          </style>
        </head>
        <body>
          <div id="container">
            <div class="mermaid">${escapeHtml(code)}</div>
          </div>
          <script>
            mermaid.initialize({ startOnLoad: true, theme: '${theme}' });
            mermaid.run().then(() => {
              window.rendered = true;
            }).catch(e => {
              window.renderError = e.message;
            });
          <\/script>
        </body>
      </html>
    `;

		await page.setContent(html, { waitUntil: 'networkidle0' });
		await page.waitForFunction(() => window.rendered || window.renderError, { timeout: 10000 });

		const error = await page.evaluate(() => window.renderError);
		if (error) throw new Error(error);

		const container = await page.$('#container');
		if (!container) throw new Error('Container not found');

		if (format === 'png') {
			const img = await container.screenshot();
			await browser.close();
			return new Response(img, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
		}

		const svg = await page.evaluate(() => {
			const el = document.querySelector('.mermaid svg');
			return el ? el.outerHTML : null;
		});
		await browser.close();
		if (!svg) throw new Error('SVG not found');
		return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } });
	} catch (e: any) {
		await browser.close();
		return c.json({ error: e.message }, 500);
	}
}

function escapeHtml(s: string) {
	return s.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]!));
}

declare global { interface Window { rendered: boolean; renderError: string; } }

export default app;
