/**
 * Prompt Tracer's colours, in one place for the popup, the panel and the
 * underlines. Each colour has one job:
 *   red    a value that will leak (wavy underline, shield)
 *   amber  a value that might leak (dotted underline, possible-password rows)
 *   green  a value made safe (redacted rows, ticks)
 *   accent Prompt Tracer's own controls (main button, switch, links); never
 *          danger or safety
 * Every text colour is at least 4.5:1 on its background, in both themes.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const light = {
    bg: '#ffffff', surface: '#fafafa', muted: '#f4f4f5', border: '#e4e4e7', borderStrong: '#d4d4d8',
    text: '#18181b', text2: '#52525b', text3: '#71717a',
    accent: '#5b5bd6', accentHover: '#4c4cc4', accentText: '#4640c4', onAccent: '#ffffff',
    red: '#d13c3c', redText: '#af2f2f',
    amber: '#c17a10', amberText: '#96600d', amberBg: '#fef8ee', amberBorder: '#f0d9ae',
    green: '#15803d', greenBg: '#f0fdf4', greenBorder: '#bbf7d0',
    shadow: '0 12px 32px rgba(24,24,27,.14), 0 2px 6px rgba(24,24,27,.06)',
  };

  const dark = {
    bg: '#19191c', surface: '#202023', muted: '#28282c', border: '#313135', borderStrong: '#3f3f45',
    text: '#f4f4f5', text2: '#a8a8ad', text3: '#8b8b92',
    // The button keeps the light-theme indigo: white text on it is 5.4:1.
    accent: '#5b5bd6', accentHover: '#4c4cc4', accentText: '#b3b3f8', onAccent: '#ffffff',
    red: '#e97575', redText: '#f29a9a',
    amber: '#e0a530', amberText: '#f0bd57', amberBg: '#2c2109', amberBorder: '#5c4513',
    green: '#4ade80', greenBg: '#10261b', greenBorder: '#1f5134',
    shadow: '0 12px 32px rgba(0,0,0,.5)',
  };

  // CSS custom properties for a theme: --pt-bg, --pt-text2, ...
  function vars(theme) {
    const t = theme === 'dark' ? dark : light;
    return Object.entries(t).map(([k, v]) => `--pt-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${v};`).join(' ');
  }

  // Any CSS colour as [r, g, b, alpha 0-1]. Computed styles keep modern
  // colours (oklch(), lab(), color()) as written, so those are painted on a
  // 1x1 canvas and read back.
  let probe = null;
  function rgba(css) {
    const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(css || '');
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    if (!css || css === 'transparent') return null;
    probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  }

  // Relative luminance of a CSS colour, or null if (nearly) transparent.
  function luminance(css) {
    const c = rgba(css);
    if (!c || c[3] < 0.5) return null;
    const lin = c.slice(0, 3).map((channel) => {
      const x = channel / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  // The chat site's own theme, from the first solid background behind the
  // element (the message box): a dark site gets a dark panel, whatever the
  // computer's setting.
  function siteTheme(el) {
    for (let n = el && el.isConnected ? el : document.body; n; n = n.parentElement) {
      const l = luminance(getComputedStyle(n).backgroundColor);
      if (l !== null) return l < 0.2 ? 'dark' : 'light';
    }
    // No background anywhere: the browser's canvas, which follows the
    // computer's setting only on pages that allow a dark color-scheme.
    const scheme = getComputedStyle(document.documentElement).colorScheme || '';
    if (!scheme.includes('dark')) return 'light';
    return root.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  PT.colors = { light, dark, vars, siteTheme };
})(globalThis);
