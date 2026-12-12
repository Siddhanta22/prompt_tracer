/**
 * Underlines findings in the message box while the user types: red wavy for
 * sure findings (they will stop the send), amber dotted for unsure ones.
 *
 * Rich-text boxes use the CSS Custom Highlight API, which paints over text
 * ranges without changing the site's DOM. A <textarea> can't show
 * highlights, so it gets a mirror overlay: same box, same font, transparent
 * text, with underlined marks, and pointer-events: none so clicks pass
 * through.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  // The light-theme reds and ambers read on light and dark sites alike.
  const RED = PT.colors.light.red;
  const AMBER = PT.colors.light.amber;
  const HIGHLIGHT_CSS = `
::highlight(prompt-tracer-sure) { text-decoration: underline wavy ${RED}; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
::highlight(prompt-tracer-unsure) { text-decoration: underline dotted ${AMBER}; text-decoration-thickness: 2px; text-underline-offset: 3px; }`;

  const MIRROR_PROPS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'lineHeight', 'letterSpacing', 'wordSpacing',
    'textIndent', 'textTransform', 'textAlign', 'direction', 'tabSize', 'whiteSpace', 'wordBreak', 'overflowWrap'];

  let overlay = null; // { host, mirror, textarea, observer }
  let showUnsure = true; // the "Underline unsure findings" setting
  let lastText = null;
  let pollTimer = null;

  function installStyles() {
    if (PT.styleElement && !PT.styleElement.textContent) PT.styleElement.textContent = HIGHLIGHT_CSS;
  }

  function update(composer) {
    installStyles();
    const model = composer ? PT.editor.read(composer) : { text: '' };
    lastText = model.text;
    const findings = model.text ? PT.memory.filter(PT.scan(model.text)).filter((f) => f.tier === 'sure' || showUnsure) : [];
    const sure = findings.filter((f) => f.tier === 'sure');
    const unsure = findings.filter((f) => f.tier === 'unsure');

    hideTip();
    unsureTargets = [];
    if (composer && composer.tagName === 'TEXTAREA') {
      clearHighlights();
      if (findings.length) drawOverlay(composer, model.text, findings);
      else removeOverlay();
    } else {
      removeOverlay();
      if (!CSS.highlights) return;
      setHighlight('prompt-tracer-sure', sure, model);
      setHighlight('prompt-tracer-unsure', unsure, model);
      unsureTargets = unsure.map((f) => [model.rangeFor(f.start, f.end), f]).filter(([r]) => r);
    }
  }

  // Pointing at an amber underline explains it. Highlights and the overlay
  // take no pointer events, so the pointer is matched against their boxes.
  let unsureTargets = []; // [Range or <mark>, finding]
  let tip = null;
  let tipFor = null;
  let pending = false;
  let lastPoint = null;

  function hit(x, y) {
    // Only over the visible part of the message box: an underline scrolled
    // out of view still has a box, over other parts of the page.
    const box = PT.editor.find()?.getBoundingClientRect();
    if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
    for (const [target, f] of unsureTargets) {
      for (const r of target.getClientRects()) {
        if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 6) return [f, r];
      }
    }
    return null;
  }

  function showTip(f, rect) {
    if (tipFor === PT.redaction.keyOf(f) && tip) return;
    hideTip();
    tipFor = PT.redaction.keyOf(f);
    tip = document.createElement('prompt-tracer-tip');
    tip.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; pointer-events: none;';
    const shadow = tip.attachShadow({ mode: 'open' });
    const theme = PT.colors.siteTheme(PT.editor.find());
    const c = theme === 'dark' ? PT.colors.light : PT.colors.dark; // the opposite of the site, to stand out
    const box = document.createElement('div');
    box.setAttribute('role', 'tooltip');
    box.style.cssText = `box-sizing: border-box; max-width: 300px; padding: 8px 12px; border-radius: 8px; background: ${c.bg}; color: ${c.text};
      font: 13px/1.45 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 6px 20px rgba(0,0,0,.2);`;
    const title = document.createElement('strong');
    title.style.cssText = 'display: block; font-weight: 600;';
    title.textContent = `Possible ${PT.describe.name(f.label).toLowerCase()}`;
    box.append(title, document.createTextNode("It won't stop your send. Check it before you press Enter."));
    shadow.append(box);
    document.documentElement.append(tip);
    const top = rect.top - box.offsetHeight - 8;
    tip.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.offsetWidth - 8))}px`;
    tip.style.top = `${top >= 8 ? top : rect.bottom + 8}px`;
  }

  function hideTip() {
    tip?.remove();
    tip = null;
    tipFor = null;
  }

  window.addEventListener('mousemove', (e) => {
    lastPoint = [e.clientX, e.clientY];
    if (pending || (!unsureTargets.length && !tip)) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const found = lastPoint && hit(...lastPoint);
      if (found) showTip(...found);
      else hideTip();
    });
  }, { passive: true, capture: true });
  window.addEventListener('scroll', hideTip, true);

  function setHighlight(name, findings, model) {
    const ranges = findings.map((f) => model.rangeFor(f.start, f.end)).filter(Boolean);
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }

  function clearHighlights() {
    if (!CSS.highlights) return;
    CSS.highlights.delete('prompt-tracer-sure');
    CSS.highlights.delete('prompt-tracer-unsure');
  }

  function drawOverlay(textarea, text, findings) {
    if (!overlay || overlay.textarea !== textarea) {
      removeOverlay();
      const host = document.createElement('prompt-tracer-overlay');
      host.style.cssText = 'all: initial; position: fixed; pointer-events: none; z-index: 2147483646;';
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `.mirror { position: absolute; left: 0; top: 0; overflow: hidden; color: transparent; border-color: transparent; background: transparent; }
mark { background: none; color: transparent; text-underline-offset: 3px; }
mark.sure { text-decoration: underline wavy ${RED}; text-decoration-thickness: 1.5px; }
mark.unsure { text-decoration: underline dotted ${AMBER}; text-decoration-thickness: 2px; }`;
      const mirror = document.createElement('div');
      mirror.className = 'mirror';
      mirror.setAttribute('aria-hidden', 'true');
      shadow.append(style, mirror);
      document.documentElement.append(host);
      const observer = new ResizeObserver(() => position());
      observer.observe(textarea);
      overlay = { host, mirror, textarea, observer };
      textarea.addEventListener('scroll', position);
      window.addEventListener('scroll', position, true);
      window.addEventListener('resize', position);
      // Sites clear the box by setting .value, which fires no event: check
      // for that while underlines are showing.
      pollTimer = setInterval(() => {
        if (!textarea.isConnected || textarea.value !== lastText) update(PT.editor.isEditor(textarea) ? textarea : null);
      }, 400);
    }
    const { mirror } = overlay;
    mirror.textContent = '';
    let at = 0;
    for (const f of findings) {
      mirror.append(document.createTextNode(text.slice(at, f.start)));
      const mark = document.createElement('mark');
      mark.className = f.tier;
      mark.textContent = text.slice(f.start, f.end);
      mirror.append(mark);
      if (f.tier === 'unsure') unsureTargets.push([mark, f]);
      at = f.end;
    }
    // A trailing newline needs a character after it to take up a line.
    mirror.append(document.createTextNode(text.slice(at) + (text.endsWith('\n') ? ' ' : '')));
    position();
  }

  function position() {
    if (!overlay) return;
    const { host, mirror, textarea } = overlay;
    const r = textarea.getBoundingClientRect();
    const cs = getComputedStyle(textarea);
    for (const p of MIRROR_PROPS) mirror.style[p] = cs[p];
    // Sized from the textarea's outer box, whatever box-sizing the page uses.
    mirror.style.boxSizing = 'border-box';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = cs.overflowWrap === 'normal' ? 'break-word' : cs.overflowWrap;
    host.style.left = `${r.left}px`;
    host.style.top = `${r.top}px`;
    mirror.style.width = `${r.width}px`;
    mirror.style.height = `${r.height}px`;
    mirror.scrollTop = textarea.scrollTop;
    mirror.scrollLeft = textarea.scrollLeft;
  }

  function removeOverlay() {
    if (!overlay) return;
    overlay.observer.disconnect();
    overlay.textarea.removeEventListener('scroll', position);
    window.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', position);
    clearInterval(pollTimer);
    overlay.host.remove();
    overlay = null;
  }

  // Re-check shortly after typing pauses; scanning takes well under a
  // millisecond for a normal message, so this is about not flickering.
  let timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => update(PT.editor.find()), 120);
  }

  window.addEventListener('input', schedule, true);
  window.addEventListener('focusin', schedule, true);

  // The one setting, changed from the popup; applied at once.
  const applySetting = (value) => {
    showUnsure = value !== false;
    update(PT.editor.find());
  };
  // A value let through for this tab loses its underline; "Ask again"
  // brings it back.
  PT.memory.onChange(() => update(PT.editor.find()));

  try {
    chrome.storage.local.get('underlineUnsure').then(({ underlineUnsure }) => applySetting(underlineUnsure), () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && 'underlineUnsure' in changes) applySetting(changes.underlineUnsure.newValue);
    });
  } catch {
    // The extension was reloaded while this page was open.
  }

  PT.underline = { update, schedule };
})(globalThis);
