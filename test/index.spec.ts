import { env, createExecutionContext, waitOnExecutionContext, SELF } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../src';

describe('Mermaid API', () => {
  it('responds with ok on /', async () => {
    const request = new Request('http://example.com/');
    const response = await worker.fetch(request, env, createExecutionContext());
    expect(await response.json()).toEqual({ status: 'ok', service: 'mermaid-api' });
  });

  it('renders SVG via POST /render', async () => {
    const mermaidCode = 'graph TD\n  A --> B';
    const request = new Request('http://example.com/render', {
      method: 'POST',
      body: JSON.stringify({ code: mermaidCode, format: 'svg' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const response = await worker.fetch(request, env, createExecutionContext());
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    const svg = await response.text();
    expect(svg).toContain('<svg');
  });

  it('renders PNG via POST /render', async () => {
    const mermaidCode = 'graph TD\n  A --> B';
    const request = new Request('http://example.com/render', {
      method: 'POST',
      body: JSON.stringify({ code: mermaidCode, format: 'png' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const response = await worker.fetch(request, env, createExecutionContext());
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    const buffer = await response.arrayBuffer();
    expect(buffer.byteLength).toBeGreaterThan(0);
  });

  it('renders SVG via GET /render/svg/:encodedCode', async () => {
    const mermaidCode = 'graph TD\n  A --> B';
    const encoded = encodeURIComponent(mermaidCode);
    const request = new Request(`http://example.com/render/svg/${encoded}`);
    const response = await worker.fetch(request, env, createExecutionContext());
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    const svg = await response.text();
    expect(svg).toContain('<svg');
  });

  it('returns 400 for invalid request', async () => {
    const request = new Request('http://example.com/render', {
      method: 'POST',
      body: JSON.stringify({ format: 'svg' }), // missing code
      headers: { 'Content-Type': 'application/json' },
    });
    const response = await worker.fetch(request, env, createExecutionContext());
    expect(response.status).toBe(400);
  });
});
