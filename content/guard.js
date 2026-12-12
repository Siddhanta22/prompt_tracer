/**
 * Catches a send before the site sees it. If the message box holds a sure
 * finding, the send is stopped and the stop panel opens; otherwise the
 * site's send goes ahead untouched. Listens in the capture phase on window,
 * so it runs before the site's own handlers (which clear the box as they
 * send). Nothing is stored or sent anywhere.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (PT.guardInstalled) return;
  PT.guardInstalled = true;

  // Text the user chose to "Send anyway". In memory only, and only for that
  // exact text: any edit means it is checked again. One send can reach us as
  // several events (a submit button's click, then the form's submit), so the
  // approval lasts a moment after its first use instead of ending at once.
  let approved = null; // { text, until }

  // Values a stopped send held back, Map(key -> kind), for this tab. In
  // memory only. Each counts as saved if it is gone from the message when
  // a send finally goes through.
  const stopped = new Map();
  let settling = false;

  // A send is going ahead. What was stopped earlier, or just redacted, and
  // is not in the message now counts as saved, once the send goes through:
  // sites clear the box when they send. If the box still holds the same
  // text a moment later, the site didn't send (it was busy, or the Enter
  // picked a suggestion), so nothing is counted yet.
  function settle(composer, findings, redacted = new Map()) {
    for (const [k, v] of redacted) stopped.set(k, v);
    if (!stopped.size || settling) return;
    const text = PT.editor.read(composer).text;
    const going = new Set(findings.map((f) => PT.redaction.keyOf(f)));
    settling = true;
    setTimeout(() => {
      settling = false;
      const now = PT.editor.find();
      if (now && PT.editor.read(now).text === text) return;
      // Sent. What went out is no longer held back; the rest was saved.
      const saved = new Map();
      for (const [k, v] of stopped) if (!going.has(k)) saved.set(k, v);
      stopped.clear();
      PT.saves.record(saved);
    }, 1000);
  }

  function check(composer) {
    const model = PT.editor.read(composer);
    const findings = PT.scan(model.text);
    return { model, findings, sure: findings.filter((f) => f.tier === 'sure') };
  }

  // A trigger is how the user tried to send, so it can be repeated: an Enter
  // key in the box, a send button, or a form submit.
  function shouldStop(composer, trigger) {
    const { model, findings, sure } = check(composer);
    if (!sure.length) {
      settle(composer, findings);
      return false;
    }
    if (approved && model.text === approved.text && (approved.until === null || Date.now() < approved.until)) {
      if (approved.until === null) approved.until = Date.now() + 1000;
      settle(composer, findings);
      return false;
    }
    approved = null;
    stop(composer, trigger, model.text, sure);
    return true;
  }

  // tags: from an earlier, partly applied redaction, so new values keep
  // counting up instead of reusing a tag already in the text.
  function stop(composer, trigger, text, sure, error, tags = new Map()) {
    PT.redaction.extendTags(tags, sure);
    for (const [k, v] of PT.saves.keysOf(sure)) stopped.set(k, v);
    const n = sure.length;
    const uniqueTags = [...new Set(sure.map((f) => tags.get(PT.redaction.keyOf(f))))];
    const edit = () => {
      PT.panel.hide();
      const { model, sure: now } = check(composer);
      if (now.length) PT.editor.select(composer, model, now[0].start, now[0].end);
      else composer.focus();
    };
    // The panel is about this text. If the message changes, however the
    // site's editor changes it (some edits fire no input event), the panel
    // no longer applies and a "Send anyway" approval ends.
    const watch = setInterval(() => {
      if (!composer.isConnected || PT.editor.read(composer).text !== text) {
        approved = null;
        PT.panel.hide('send');
      }
    }, 250);
    PT.panel.show({
      owner: 'send',
      anchor: composer,
      onClose: () => clearInterval(watch),
      title: `Send stopped: ${n === 1 ? '1 thing' : `${n} things`} here shouldn't leave your browser`,
      items: sure.map((f) => ({ name: PT.describe.name(f.label), preview: PT.describe.preview(f), where: `line ${PT.describe.lineOf(text, f.start)}` })),
      note: ['Redact & send sends ', ...PT.panel.tagList(uniqueTags), ' in their place. The AI can still follow your message.'],
      error,
      actions: [
        { label: 'Redact & send', key: 'Enter', style: 'primary', run: () => redactAndSend(composer, trigger, tags) },
        { label: 'Edit', key: 'Esc', style: 'secondary', run: edit },
        {
          label: 'Send anyway',
          style: 'quiet',
          run: () => {
            PT.panel.hide();
            approved = { text: PT.editor.read(composer).text, until: null };
            resend(composer, trigger);
          },
        },
      ],
      onEscape: edit,
    });
  }

  async function redactAndSend(composer, trigger, tags) {
    PT.panel.hide();
    const redacted = new Map(); // key -> kind
    // Replace the last sure finding, re-read, repeat: the editor may re-render
    // after each change, so offsets are never reused across edits.
    for (let i = 0; i < 100; i++) {
      const { model, sure } = check(composer);
      if (!sure.length) break;
      const f = sure[sure.length - 1];
      PT.redaction.extendTags(tags, [f]);
      redacted.set(PT.redaction.keyOf(f), f.kind);
      const tag = tags.get(PT.redaction.keyOf(f));
      if (!PT.editor.replace(composer, f.start, f.end, tag)) break;
      if (PT.editor.read(composer).text === model.text) break; // the editor refused the change
    }
    await frames(2); // let the site's editor and state catch up
    const after = check(composer);
    if (after.sure.length) {
      stop(composer, trigger, after.model.text, after.sure, "Couldn't redact automatically in this box. Edit the message, or send it anyway.", tags);
      return;
    }
    settle(composer, after.findings, redacted);
    resend(composer, trigger);
  }

  async function resend(composer, trigger) {
    await frames(2);
    if (trigger.type === 'click' && trigger.button.isConnected) {
      trigger.button.click();
    } else if (trigger.type === 'submit' && trigger.form.isConnected) {
      trigger.form.requestSubmit();
    } else {
      composer.focus();
      composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
  }

  const frames = (n) => new Promise((resolve) => {
    const step = () => (--n <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });

  function block(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function composerFor(target) {
    const composer = PT.editor.find();
    if (!composer) return null;
    return composer === target || composer.contains(target) ? composer : null;
  }

  // Enter sends on every supported site; Shift+Enter and Alt+Enter add a
  // line. Enter that confirms an IME composition (Japanese, Chinese, Korean
  // input) is not a send.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    if (PT.panel.isOpen() && e.composedPath().some((n) => n.tagName === 'PROMPT-TRACER-PANEL')) return;
    const composer = composerFor(e.target);
    if (composer && shouldStop(composer, { type: 'enter' })) block(e);
  }, true);

  const SEND_LABEL = /\bsend\b|send-button|\bsubmit\b/i;

  // A send button sits next to its message box: in the same form, or within
  // a few levels of it. Buttons elsewhere ("Send feedback") are not sends.
  function isNear(button, composer) {
    if (button.form && button.form.contains(composer)) return true;
    let node = composer.parentElement;
    for (let i = 0; node && node !== document.body && i < 6; i++, node = node.parentElement) {
      if (node.contains(button)) return true;
    }
    return false;
  }

  function sendButton(target, composer) {
    const button = target.closest && target.closest('button, [role="button"], input[type="submit"]');
    if (!button || button.closest(PT.editor.OWN_UI) || !isNear(button, composer)) return null;
    const label = [button.getAttribute('aria-label'), button.getAttribute('data-testid'), button.getAttribute('title'), button.id, button.textContent].join(' ');
    return SEND_LABEL.test(label) || button.type === 'submit' ? button : null;
  }

  window.addEventListener('click', (e) => {
    const composer = PT.editor.find();
    const button = composer && sendButton(e.target, composer);
    if (button && shouldStop(composer, { type: 'click', button })) block(e);
  }, true);

  window.addEventListener('submit', (e) => {
    const composer = PT.editor.find();
    if (!composer || !e.target.contains(composer)) return;
    if (shouldStop(composer, { type: 'submit', form: e.target })) block(e);
  }, true);

  // Typing in the box is editing: the panel no longer applies, and a
  // "Send anyway" approval is for the old text, so it ends.
  window.addEventListener('input', (e) => {
    if (!e.isTrusted) return;
    const composer = PT.editor.find();
    if (!composer || !(composer === e.target || composer.contains(e.target))) return;
    approved = null;
    PT.panel.hide('send');
  }, true);

  // Marks that the extension is attached, and holds the underline styles.
  const style = document.createElement('style');
  style.setAttribute('data-prompt-tracer', '');
  style.textContent = '';
  (document.head || document.documentElement).append(style);
  PT.styleElement = style;
})(globalThis);
