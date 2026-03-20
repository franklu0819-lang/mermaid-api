/// <reference types="@cloudflare/workers-types" />
import { Hono } from 'hono';
import { cors } from 'hono/cors';

type Bindings = {
	BROWSER: Fetcher;
};

const THEMES = ['default', 'dark', 'forest', 'neutral', 'night'] as const;
type Theme = (typeof THEMES)[number];
const FORMATS = ['svg', 'png'] as const;
type Format = (typeof FORMATS)[number];

const app = new Hono<{ Bindings: Bindings }>();

app.use('*', cors());

// Health check
app.get('/', (c) => {
	return c.json({ status: 'ok', service: 'mermaid-api', version: '1.0.0' });
});

// POST /render
app.post('/render', async (c) => {
	const body = await c.req.json<{ code?: string; format?: string; theme?: string }>();

	if (!body.code || typeof body.code !== 'string') {
		return c.json({ error: 'Missing or invalid "code" field.' }, 400);
	}

	const format = (body.format || 'svg') as Format;
	const theme = (body.theme || 'default') as Theme;

	if (!FORMATS.includes(format)) {
		return c.json({ error: `Invalid format. Must be one of: ${FORMATS.join(', ')}` }, 400);
	}
	if (!THEMES.includes(theme)) {
		return c.json({ error: `Invalid theme. Must be one of: ${THEMES.join(', ')}` }, 400);
	}

	return renderDiagram(c, body.code, format, theme);
});

// GET /render/:format/:encodedCode
app.get('/render/:format/:encodedCode', async (c) => {
	const format = c.req.param('format') as Format;
	const theme = (c.req.query('theme') || 'default') as Theme;
	const encodedCode = c.req.param('encodedCode');

	if (!FORMATS.includes(format)) {
		return c.json({ error: `Invalid format. Must be one of: ${FORMATS.join(', ')}` }, 400);
	}
	if (!THEMES.includes(theme)) {
		return c.json({ error: `Invalid theme. Must be one of: ${THEMES.join(', ')}` }, 400);
	}

	let code: string;
	try {
		code = decodeURIComponent(encodedCode);
	} catch {
		return c.json({ error: 'Failed to decode diagram code.' }, 400);
	}

	return renderDiagram(c, code, format, theme);
});

async function renderDiagram(c: any, code: string, format: Format, theme: Theme): Promise<Response> {
	const browser = c.env.BROWSER;

	const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"><\/script>
</head>
<body>
  <div class="mermaid" id="diagram">${escapeHtml(code)}</div>
  <script>
    mermaid.initialize({ startOnLoad: true, theme: '${theme}', securityLevel: 'loose' });
    mermaid.run({ nodes: document.querySelectorAll('.mermaid') }).then(() => {
      const svg = document.querySelector('#diagram svg');
      if (svg) {
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        window.renderResult = svg.outerHTML;
      } else {
        window.renderError = 'No SVG generated';
      }
    }).catch(err => {
      window.renderError = err.message || String(err);
    });
  <\/script>
</body>
</html>`;

	try {
		// Launch browser and render
		const response = await browser.fetch('http://localhost/', {
			method: 'POST',
			headers: { 'Content-Type': 'text/html' },
			body: html,
		});

		if (!response.ok) {
			return c.json({ error: `Browser error: ${response.status}` }, 500);
		}

		const { value: page } = await response.text();
		const pageJson = JSON.parse(page);

		// Extract the rendered SVG from the page
		const evaluateUrl = pageJson.evaluatedUrl || pageJson.url || 'http://localhost/';

		// Use the browser's JavaScript execution to get the SVG
		const jsResponse = await browser.fetch('http://localhost', {
			headers: {
				'Playwright-Method': 'evaluate',
				'Playwright-URL': evaluateUrl,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				expression: `JSON.stringify({ svg: window.renderResult || null, error: window.renderError || null })`,
			}),
		});

		const jsText = await jsResponse.text();
		const jsResult = JSON.parse(jsText);
		const result = JSON.parse(jsResult.value);

		if (result.error) {
			return c.json({ error: `Render error: ${result.error}` }, 422);
		}
		if (!result.svg) {
			return c.json({ error: 'Failed to generate SVG from diagram.' }, 422);
		}

		if (format === 'svg') {
			return new Response(result.svg, {
				headers: {
					'Content-Type': 'image/svg+xml',
					'Cache-Control': 'public, max-age=86400',
				},
			});
		}

		// For PNG: take a screenshot of the rendered SVG
		const screenshotResponse = await browser.fetch('http://localhost', {
			headers: {
				'Playwright-Method': 'screenshot',
				'Playwright-URL': evaluateUrl,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				type: 'png',
				fullPage: true,
			}),
		});

		if (!screenshotResponse.ok) {
			// Fallback: return SVG if screenshot fails
			return new Response(result.svg, {
				headers: {
					'Content-Type': 'image/svg+xml',
					'Cache-Control': 'public, max-age=86400',
					'X-WARNING': 'PNG generation failed, returned SVG instead',
				},
			});
		}

		const screenshotData = await screenshotResponse.arrayBuffer();
		return new Response(screenshotData, {
			headers: {
				'Content-Type': 'image/png',
				'Cache-Control': 'public, max-age=86400',
			},
		});
	} catch (err: any) {
		return c.json(
			{ error: `Rendering failed: ${err?.message || String(err)}` },
			500
		);
	}
}

function escapeHtml(str: string): string {
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

app.notFound((c) => {
	return c.json(
		{
			error: 'Not Found',
			hint: 'POST /render or GET /render/:format/:encodedCode',
			examples: {
				post: 'POST /render { "code": "graph TD; A-->B; B-->C", "format": "svg" }',
				get_svg: 'GET /render/svg/graph%20TD%3B%20A--%3EB',
				get_png: 'GET /render/png/graph%20TD%3B%20A--%3EB?theme=dark',
			},
		},
		404
	);
});

export default app;
