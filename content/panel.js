/**
 * The stop panel: shown when a send is stopped. Lives in its own shadow root
 * so the site's CSS can't restyle it. All text goes in through textContent,
 * never as HTML. Only real user input (isTrusted) can press its buttons, so
 * a page script can't click "Send anyway" for the user.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const CSS = `
:host { all: initial; }
.panel { position: fixed; z-index: 2147483647; box-sizing: border-box; font: 14px/1.4 Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #18181b; background: #fff; border: 1px solid #d4d4d8; border-radius: 12px;
  box-shadow: 0 12px 32px rgba(24,24,27,.14), 0 2px 6px rgba(24,24,27,.06); overflow: hidden; }
.head { display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; }
h2 { margin: 0; font-size: 15px; font-weight: 600; }
.brand { margin-left: auto; font-size: 12px; color: #71717a; white-space: nowrap; }
ul { list-style: none; margin: 0; padding: 0 16px; display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow: auto; }
li { display: flex; align-items: center; gap: 12px; background: #fef2f2; border-radius: 8px; padding: 9px 12px; }
.name { font-weight: 500; min-width: 120px; }
code { font: 13px ui-monospace, "JetBrains Mono", Menlo, monospace; color: #52525b; }
.line { margin-left: auto; font-size: 12px; color: #71717a; white-space: nowrap; }
.note { margin: 12px 16px 0; font-size: 13px; color: #52525b; }
.note code { font-size: 12px; background: #f4f4f5; border-radius: 4px; padding: 1px 5px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; }
button { all: unset; box-sizing: border-box; height: 40px; display: inline-flex; align-items: center; gap: 8px; border-radius: 8px;
  font: 500 14px Inter, system-ui, sans-serif; cursor: pointer; }
button:focus-visible { outline: 2px solid #5b5bd6; outline-offset: 2px; }
.primary { padding: 0 16px; background: #5b5bd6; color: #fff; font-weight: 600; }
.primary:hover { background: #4c4cc4; }
.secondary { padding: 0 14px; border: 1px solid #d4d4d8; background: #fff; color: #18181b; }
.secondary:hover { background: #fafafa; }
.quiet { padding: 0 12px; color: #52525b; text-decoration: underline; text-underline-offset: 3px; }
kbd { font: 500 11px Inter, system-ui, sans-serif; border-radius: 4px; padding: 2px 6px; background: rgba(255,255,255,.2); }
.secondary kbd { background: #f4f4f5; color: #52525b; }
.foot { margin-left: auto; font-size: 12px; color: #71717a; }
.error { margin: 10px 16px 0; color: #af2f2f; font-size: 13px; }
@media (prefers-color-scheme: dark) {
  .panel { color: #f4f4f5; background: #19191c; border-color: #3f3f45; box-shadow: 0 12px 32px rgba(0,0,0,.5); }
  li { background: #3a1d1f; }
  code, .note, .quiet { color: #a8a8ad; }
  .brand, .line, .foot { color: #8b8b92; }
  .note code { background: #28282c; }
  .primary { background: #6e6ee8; } .primary:hover { background: #8b8bf0; }
  .secondary { background: #202023; border-color: #3f3f45; color: #f4f4f5; } .secondary:hover { background: #28282c; }
  .secondary kbd { background: #28282c; color: #a8a8ad; }
  .error { color: #f18b8b; }
}
@media (prefers-reduced-motion: no-preference) {
  .panel { animation: in .14s ease-out; }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } }
}`;

  const SHIELD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d13c3c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>';

  let host = null;
  let cleanup = null;

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(cls, label, key) {
    const b = el('button', { type: 'button', class: cls });
    b.append(document.createTextNode(label));
    if (key) b.append(el('kbd', {}, key));
    return b;
  }

  /**
   * show({ composer, text, findings, tags, error?, onRedact, onEdit, onSendAnyway })
   * findings: the sure findings; tags: Map keyOf -> tag.
   */
  function show(opts) {
    hide();
    host = document.createElement('prompt-tracer-panel');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const panel = el('section', { class: 'panel', role: 'dialog', 'aria-labelledby': 'pt-title', 'aria-describedby': 'pt-note' });

    const n = opts.findings.length;
    const head = el('div', { class: 'head' });
    head.insertAdjacentHTML('afterbegin', SHIELD); // static markup, no user data
    head.append(
      el('h2', { id: 'pt-title' }, `Send stopped: ${n === 1 ? '1 thing' : `${n} things`} here shouldn't leave your browser`),
      el('span', { class: 'brand' }, 'Prompt Tracer'),
    );

    const list = el('ul');
    for (const f of opts.findings) {
      const li = el('li');
      li.append(
        el('span', { class: 'name' }, PT.describe.name(f.label)),
        el('code', {}, PT.describe.preview(f)),
        el('span', { class: 'line' }, `line ${PT.describe.lineOf(opts.text, f.start)}`),
      );
      list.append(li);
    }

    const note = el('p', { class: 'note', id: 'pt-note' });
    const uniqueTags = [...new Set(opts.findings.map((f) => opts.tags.get(PT.redaction.keyOf(f))))];
    note.append(document.createTextNode('Redact & send sends '));
    uniqueTags.forEach((t, i) => {
      if (i) note.append(document.createTextNode(i === uniqueTags.length - 1 ? ' and ' : ', '));
      note.append(el('code', {}, t));
    });
    note.append(document.createTextNode(' in their place. The AI can still follow your message.'));

    const redact = button('primary', 'Redact & send', 'Enter');
    const edit = button('secondary', 'Edit', 'Esc');
    const anyway = button('quiet', 'Send anyway');
    const actions = el('div', { class: 'actions' });
    actions.append(redact, edit, anyway, el('span', { class: 'foot' }, 'Checked on this device. Nothing sent or stored.'));

    panel.append(head, list, note);
    if (opts.error) panel.append(el('p', { class: 'error', role: 'alert' }, opts.error));
    panel.append(actions);
    shadow.append(style, panel);
    document.documentElement.append(host);
    place(panel, opts.composer);

    // The Enter that stopped the send may still be held (or repeating):
    // focus Redact & send only once that key is released, so one press can't
    // also trigger it.
    let armed = false;
    const arm = () => {
      armed = true;
      redact.focus();
    };
    const armTimer = setTimeout(arm, 600);
    const onKeyUp = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        clearTimeout(armTimer);
        window.removeEventListener('keyup', onKeyUp, true);
        if (!armed) arm();
      }
    };
    window.addEventListener('keyup', onKeyUp, true);

    // A mouse click (detail >= 1) is always deliberate; keyboard activation
    // (detail 0) waits until the stopping key is released.
    const act = (fn) => (e) => {
      if (!e.isTrusted || (e.detail === 0 && !armed)) return;
      e.preventDefault();
      e.stopPropagation();
      fn();
    };
    redact.addEventListener('click', act(opts.onRedact));
    edit.addEventListener('click', act(opts.onEdit));
    anyway.addEventListener('click', act(opts.onSendAnyway));
    panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && e.isTrusted) {
        e.preventDefault();
        e.stopPropagation();
        opts.onEdit();
      }
    });

    const reposition = () => host && place(panel, opts.composer);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    cleanup = () => {
      clearTimeout(armTimer);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }

  // Above the message box, as wide as it (360-760 px, never wider than the
  // window); below it if there's no room above.
  function place(panel, composer) {
    const r = composer.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 16, Math.max(360, Math.min(760, r.width)));
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    panel.style.width = `${width}px`;
    panel.style.left = `${left}px`;
    const h = panel.offsetHeight;
    if (r.top - h - 12 >= 8) {
      panel.style.top = `${r.top - h - 12}px`;
    } else {
      panel.style.top = `${Math.min(r.bottom + 12, window.innerHeight - h - 8)}px`;
    }
  }

  function hide() {
    cleanup?.();
    cleanup = null;
    host?.remove();
    host = null;
  }

  const isOpen = () => !!host;

  PT.panel = { show, hide, isOpen };
})(globalThis);
