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
  function settle(composer) {
    if (!stopped.size || settling) return;
    const text = PT.editor.read(composer).text;
    // Everything in the text is going out, values this tab lets through too.
    const going = new Set(PT.scan(text).map((f) => PT.redaction.keyOf(f)));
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

  // Findings in the box, minus values this tab was told to let through.
  function check(composer) {
    const model = PT.editor.read(composer);
    const findings = PT.memory.filter(PT.scan(model.text));
    return { model, findings, sure: findings.filter((f) => f.tier === 'sure') };
  }

  // A trigger is how the user tried to send, so it can be repeated: an Enter
  // key in the box, a send button, or a form submit.
  function shouldStop(composer, trigger) {
    const { sure } = check(composer);
    if (!sure.length) {
      settle(composer);
      return false;
    }
    stop(composer, trigger);
    return true;
  }

  // True while the panel itself is changing the message, so its own edits
  // don't count as the user editing.
  let editing = false;
  function selfEdit(fn) {
    editing = true;
    try {
      return fn();
    } finally {
      editing = false;
    }
  }

  // Replaces every place a value with one of `keys` appears with its tag.
  // Last first, re-reading after each change, since the editor may
  // re-render: offsets are never reused across edits.
  function redactKeys(composer, keys, tags) {
    const wanted = (f) => keys.has(PT.redaction.keyOf(f));
    let left = PT.scan(PT.editor.read(composer).text).filter(wanted).length;
    for (let guard = left + 10; left && guard > 0; guard--) {
      const model = PT.editor.read(composer);
      const found = PT.scan(model.text).filter(wanted);
      if (!found.length) break;
      const f = found[found.length - 1];
      PT.redaction.extendTags(tags, [f]);
      if (!PT.editor.replace(composer, f.start, f.end, tags.get(PT.redaction.keyOf(f)))) break;
      if (PT.editor.read(composer).text === model.text) break; // the editor refused the change
      left = found.length - 1;
    }
  }

  // Puts each value back where its tag is (Undo).
  function restoreKeys(composer, keys, tags, values) {
    for (const key of keys) {
      const tag = tags.get(key);
      let text = PT.editor.read(composer).text;
      for (let at = text.lastIndexOf(tag), guard = 1000; at >= 0 && guard > 0; guard--) {
        if (!PT.editor.replace(composer, at, at + tag.length, values.get(key))) return;
        text = PT.editor.read(composer).text;
        at = at > 0 ? text.lastIndexOf(tag, at - 1) : -1;
      }
    }
  }

  /**
   * Opens the stop panel for the message in `composer`. It lists every value
   * found, possible passwords too. Each row can be redacted (and undone) in
   * the message at once; the main button redacts the rest and sends.
   * tags: from an earlier, partly applied redaction, so new values keep
   * counting up instead of reusing a tag already in the text.
   */
  function stop(composer, trigger, error, tags = new Map()) {
    const { model, findings, sure } = check(composer);
    PT.redaction.extendTags(tags, findings);
    for (const [k, v] of PT.saves.keysOf(sure)) stopped.set(k, v);
    const values = new Map(findings.map((f) => [PT.redaction.keyOf(f), f.value]));
    const rows = PT.describe.rows(findings.map((f) => ({ finding: f, line: PT.describe.lineOf(model.text, f.start) })), tags);
    const done = new Set();
    let expected = model.text;
    let catchingUp = false; // the editor may still be tidying the panel's own edit
    let shown = false;

    const allKeys = () => new Set(rows.flatMap((r) => r.keys));
    const leftKeys = () => rows.filter((r) => !done.has(r.id)).flatMap((r) => r.keys);

    const edit = () => {
      PT.panel.hide();
      const { model: now, sure: left } = check(composer);
      if (left.length) PT.editor.select(composer, now, left[0].start, left[0].end);
      else composer.focus();
    };

    const toggle = (row) => {
      const before = PT.editor.read(composer).text;
      selfEdit(() => {
        if (done.has(row.id)) restoreKeys(composer, row.keys, tags, values);
        else redactKeys(composer, new Set(row.keys), tags);
      });
      expected = PT.editor.read(composer).text;
      // Some editors re-render or tidy text a moment after an edit: take
      // the text again once they have, so that isn't mistaken for the user.
      catchingUp = true;
      frames(2).then(() => {
        if (composer.isConnected) expected = PT.editor.read(composer).text;
        catchingUp = false;
      });
      if (expected === before) {
        render("Couldn't change the message in this box. Edit it yourself, or use the buttons below.", row.id);
        return;
      }
      if (done.has(row.id)) done.delete(row.id);
      else done.add(row.id);
      render(undefined, row.id);
    };

    const sendAnyway = () => {
      const keys = leftKeys();
      PT.panel.hide();
      // These go out: they are no longer held back, and this tab won't ask
      // about them again.
      for (const k of keys) stopped.delete(k);
      PT.memory.remember(keys);
      resend(composer, trigger);
      PT.panel.toast({
        anchor: composer,
        text: `Sent as written. Won't ask about ${keys.length === 1 ? 'it' : `these ${keys.length}`} again in this tab.`,
        action: { label: 'Ask again', run: () => PT.memory.forget(keys) },
      });
    };

    function render(problem, focus) {
      const summary = PT.describe.sendSummary(rows, done);
      const opts = {
        owner: 'send',
        anchor: composer,
        onClose: () => clearInterval(watch),
        title: summary.title,
        items: rows.map((r) => ({ ...r, done: done.has(r.id), action: { label: done.has(r.id) ? 'Undo' : 'Redact', run: () => toggle(r) } })),
        error: problem ?? (shown ? undefined : error),
        actions: [
          summary.primary === 'Send'
            ? { label: 'Send', key: 'Enter', style: 'primary', run: () => { PT.panel.hide(); resend(composer, trigger); } }
            : { label: summary.primary, key: 'Enter', style: 'primary', run: () => redactAndSend(composer, trigger, tags, allKeys()) },
          { label: 'Edit', key: 'Esc', style: 'secondary', run: edit },
          ...(summary.anyway ? [{ label: 'Send anyway', style: 'quiet', run: sendAnyway }] : []),
        ],
        onEscape: edit,
      };
      if (shown) PT.panel.update(opts, focus);
      else PT.panel.show(opts);
      shown = true;
    }

    // The panel is about this text. If the message changes, however the
    // site's editor changes it (some edits fire no input event), and not by
    // the panel's own buttons, the panel no longer applies.
    const watch = setInterval(() => {
      if (catchingUp) return;
      if (!composer.isConnected || PT.editor.read(composer).text !== expected) {
        PT.panel.hide('send');
      }
    }, 250);
    render();
  }

  async function redactAndSend(composer, trigger, tags, keys) {
    PT.panel.hide();
    selfEdit(() => redactKeys(composer, keys, tags));
    await frames(2); // let the site's editor and state catch up
    const after = check(composer);
    if (after.sure.length) {
      stop(composer, trigger, "Couldn't redact automatically in this box. Edit the message, or send it anyway.", tags);
      return;
    }
    settle(composer);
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

  // Typing in the box is editing: the panel no longer applies.
  window.addEventListener('input', (e) => {
    if (!e.isTrusted || editing) return;
    const composer = PT.editor.find();
    if (!composer || !(composer === e.target || composer.contains(e.target))) return;
    PT.panel.hide('send');
  }, true);

  // Tells the background this tab is checked, for the toolbar icon. Again
  // when the page comes back from the back/forward cache.
  const reportIn = () => {
    try {
      chrome.runtime.sendMessage({ type: 'attached' }).catch(() => {});
    } catch {
      // The extension was reloaded while this page was open.
    }
  };
  // The welcome page runs this same check as a demo; it is not a chat tab.
  const demo = location.protocol === 'chrome-extension:';
  if (!demo) {
    reportIn();
    window.addEventListener('pageshow', (e) => e.persisted && reportIn());
  }

  // The popup asks whether this tab is checked; the answer is the site's
  // name, shown in the popup. Only for this extension's own pages.
  if (!demo) try {
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (sender.id !== chrome.runtime.id || message?.type !== 'status') return false;
      reply({ site: location.hostname.replace(/^www\./, '') });
      return false;
    });
  } catch {
    // The extension was reloaded while this page was open.
  }

  // Marks that the extension is attached, and holds the underline styles.
  const style = document.createElement('style');
  style.setAttribute('data-prompt-tracer', '');
  style.textContent = '';
  (document.head || document.documentElement).append(style);
  PT.styleElement = style;
})(globalThis);
