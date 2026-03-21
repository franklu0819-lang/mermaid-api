import { parseHTML } from 'linkedom';

export async function renderMermaid(code: string, theme: string = 'default'): Promise<string> {
  const dom = parseHTML(`<!doctype html><html><body><div id="container"></div></body></html>`);
  const { window, document, Node, Element, HTMLElement, SVGElement, navigator } = dom;

  function measureText(text: string) {
    return {
      x: 0,
      y: 0,
      width: text.length * 9 + 20,
      height: 30,
      top: 0,
      left: 0,
      bottom: 30,
      right: text.length * 9 + 20,
    };
  }

  // Polyfill SVG functions
  if (SVGElement && !SVGElement.prototype.getBBox) {
    SVGElement.prototype.getBBox = function() {
      return measureText(this.textContent || '');
    };
    SVGElement.prototype.getComputedTextLength = function() {
      return (this.textContent || '').length * 9;
    };
  }

  if (HTMLElement && !Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')) {
    HTMLElement.prototype.getBoundingClientRect = function() {
      return measureText(this.textContent || '');
    };
    Object.defineProperties(HTMLElement.prototype, {
        offsetWidth: { get() { return 100; } },
        offsetHeight: { get() { return 30; } },
        clientWidth: { get() { return 100; } },
        clientHeight: { get() { return 30; } },
    });
  }

  // Polyfill globals for mermaid
  Object.assign(globalThis, {
    window,
    document,
    Node,
    Element,
    HTMLElement,
    SVGElement,
    navigator,
    requestAnimationFrame: (cb: any) => setTimeout(cb, 0),
    cancelAnimationFrame: (id: any) => clearTimeout(id),
  });

  // Dynamic import mermaid (v10)
  const mermaid = (await import('mermaid')).default;

  mermaid.initialize({
    startOnLoad: false,
    theme,
    securityLevel: 'loose',
    suppressErrorAlerts: true,
    flowchart: { htmlLabels: false, useMaxWidth: false },
  });

  try {
    const id = `mermaid-${Math.random().toString(36).slice(2, 11)}`;
    let { svg } = await mermaid.render(id, code);

    // Robustly fix crazy dimensions that often happen in headless environments
    svg = svg.replace(/viewBox="([^"]+)"/, (match, vb) => {
        const parts = vb.split(' ').map(parseFloat);
        if (parts.length === 4 && (parts[2] > 5000 || parts[3] > 5000)) {
            return `viewBox="-10 -10 1200 1000"`;
        }
        return match;
    });

    svg = svg.replace(/width="([^"]+)"/, (match, w) => {
        if (w === '100%' || parseFloat(w) > 5000) return 'width="1200"';
        return match;
    });

    svg = svg.replace(/height="([^"]+)"/, (match, h) => {
        if (parseFloat(h) > 5000) return 'height="1000"';
        return match;
    });

    svg = svg.replace(/style="max-width: [0-9.]+px;"/, 'style="max-width: 1200px;"');

    // Ensure xmlns is present
    if (!svg.includes('xmlns=')) {
        svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    return svg;
  } catch (error) {
    console.error('Mermaid rendering failed:', error);
    throw error;
  }
}
