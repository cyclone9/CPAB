// SPDX-License-Identifier: GPL-3.0-or-later
// The element picker. The popup injects it into the tab's top frame only when the person asks, right after
// setting cpabPickerOptions (strings, theme, brand tokens and fonts, which a content script can't import).
// Its interface sits in a closed shadow root, and while it runs the page gets no clicks or hover events.
{
  globalThis.cpabPicker?.close();
  const options = globalThis.cpabPickerOptions;
  delete globalThis.cpabPickerOptions;

  const { strings, language } = options;
  const numbers = new Intl.NumberFormat(language === 'fa' ? 'fa-IR' : 'en');

  // Ids and classes that look made by a build tool or a framework change between visits.
  const looksGenerated = (name) => name.length > 40 || /\d.*\d.*\d|^\d|^(?:css|sc|jsx|emotion|svelte)-|[a-z0-9]{20,}/i.test(name);
  const ownedBy = (element) => document.querySelectorAll(`#${CSS.escape(element.id)}`).length === 1;

  function segment(element, numbered) {
    if (element.id && !looksGenerated(element.id) && ownedBy(element)) return `#${CSS.escape(element.id)}`;
    const classes = [...element.classList].filter((name) => !looksGenerated(name)).slice(0, 2);
    let text = CSS.escape(element.localName) + classes.map((name) => `.${CSS.escape(name)}`).join('');
    if (numbered || !classes.length) {
      let index = 1;
      for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.localName === element.localName) index += 1;
      }
      text += `:nth-of-type(${index})`;
    }
    return text;
  }

  // The shortest path up from the element that matches it alone, stopping at a stable id or at body.
  function pathFor(element, numbered) {
    const parts = [];
    for (let node = element; node && node !== document.documentElement && parts.length < 6; node = node.parentElement) {
      const part = node === document.body ? 'body' : segment(node, numbered);
      parts.unshift(part);
      if (part === 'body' || part.startsWith('#') || document.querySelectorAll(parts.join(' > ')).length === 1) break;
    }
    return parts.join(' > ');
  }

  // Classes first, as they read best; numbered steps when the classes match more than the element.
  function selectorFor(element) {
    const matches = (selector) => [...document.querySelectorAll(selector)];
    const plain = pathFor(element, false);
    if (matches(plain).length === 1 && matches(plain)[0] === element) return plain;
    const numbered = pathFor(element, true);
    if (matches(numbered).includes(element)) return numbered;
    return matches(plain).includes(element) ? plain : null;
  }

  const host = document.createElement('cpab-picker');
  host.setAttribute('style', 'all:initial!important;position:fixed!important;inset:0!important;display:block!important;'
    + 'z-index:2147483647!important;pointer-events:none!important');
  const root = host.attachShadow({ mode: 'closed' });

  const fonts = options.fonts.map(({ weight, data }) => {
    const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
    return new FontFace('CPAB Vazirmatn', bytes, { weight });
  });
  for (const font of fonts) document.fonts.add(font);

  const sheet = new CSSStyleSheet();
  // tokens.css sets the dark theme on :root, which means nothing inside a shadow root.
  sheet.replaceSync(`${options.tokens.replaceAll(':root', ':host')}
    .box { position: fixed; display: none; outline: 2px solid var(--cpab-color-accent); outline-offset: -1px;
      background: color-mix(in srgb, var(--cpab-color-accent) 22%, transparent); }
    .panel { position: fixed; inset-block-end: 16px; inset-inline-end: 16px; box-sizing: border-box;
      inline-size: min(360px, calc(100vw - 32px)); display: grid; gap: 8px; padding: 14px 16px;
      border: 1px solid var(--cpab-color-border); border-radius: 12px;
      background: var(--cpab-color-bg); color: var(--cpab-color-text); pointer-events: auto;
      font: 14px/1.55 "CPAB Vazirmatn", system-ui, sans-serif; text-align: start; }
    .panel:lang(fa) { line-height: 1.7; }
    p { margin: 0; }
    [hidden] { display: none !important; }
    .title { font-weight: 500; }
    .muted { color: var(--cpab-color-muted); font-size: 13px; }
    .selector { display: block; margin: 0; padding: 6px 8px; border-radius: 8px; background: var(--cpab-color-surface);
      font: 12px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; max-block-size: 4.5em; overflow-y: auto;
      direction: ltr; text-align: left; unicode-bidi: isolate; }
    .status { color: var(--cpab-color-danger); font-size: 13px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
      min-block-size: 36px; padding: 0 14px; border: 1px solid var(--cpab-color-border); border-radius: 8px;
      font: 500 14px/1 "CPAB Vazirmatn", system-ui, sans-serif; color: var(--cpab-color-text); cursor: pointer; }
    button:hover { background: color-mix(in srgb, var(--cpab-color-text) 6%, transparent); }
    button:focus-visible { outline: 2px solid var(--cpab-color-accent); outline-offset: 2px; }
    button:disabled { opacity: 0.45; cursor: default; background: none; }
    .primary { border-color: var(--cpab-color-accent); background: var(--cpab-color-accent); color: var(--cpab-color-on-accent); }
    .primary:hover:not(:disabled) { background: color-mix(in srgb, var(--cpab-color-accent) 86%, var(--cpab-color-text)); }
    .primary:disabled { background: var(--cpab-color-accent); }`);
  root.adoptedStyleSheets = [sheet];

  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
  const box = make('div', 'box');
  const panel = make('div', `panel${options.theme === 'light' ? ' cpab-light' : ''}`);
  panel.lang = language;
  panel.dir = language === 'fa' ? 'rtl' : 'ltr';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', strings.pickerTitle);
  const title = make('p', 'title', strings.pickerTitle);
  const hint = make('p', 'muted', strings.pickerHint);
  const selectorLine = make('code', 'selector');
  selectorLine.hidden = true;
  const count = make('p', 'muted');
  count.hidden = true;
  const status = make('p', 'status');
  status.setAttribute('role', 'status');
  const hideButton = make('button', 'primary', strings.pickerHide);
  const biggerButton = make('button', '', strings.pickerBigger);
  const cancelButton = make('button', '', strings.pickerCancel);
  for (const button of [hideButton, biggerButton, cancelButton]) button.type = 'button';
  const actions = make('div', 'actions');
  actions.append(hideButton, biggerButton, cancelButton);
  panel.append(title, hint, selectorLine, count, status, actions);
  root.append(box, panel);
  document.documentElement.append(host);

  let hovered = null;
  let picked = null;
  let selector = null;

  function drawBox() {
    const target = picked ?? hovered;
    if (!target?.isConnected) {
      box.style.display = 'none';
      return;
    }
    const rect = target.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  }

  function render() {
    hideButton.disabled = !selector;
    biggerButton.disabled = !picked || picked.parentElement === document.body || !picked.parentElement;
    selectorLine.hidden = !selector;
    count.hidden = !selector;
    hint.hidden = Boolean(selector);
    if (selector) {
      selectorLine.textContent = selector;
      count.textContent = strings.pickerCount.replace('{count}', numbers.format(document.querySelectorAll(selector).length));
    }
    drawBox();
  }

  function pick(element, focusHide = true) {
    if (!element || element === document.body || element === document.documentElement) return;
    picked = element;
    selector = selectorFor(element);
    status.textContent = selector ? '' : strings.pickerNoSelector;
    render();
    if (selector && focusHide) hideButton.focus();
  }

  const pickable = (target) => target instanceof Element && target !== host && target !== document.body && target !== document.documentElement;

  // Every pointer event on the page stops here, in the capture phase, before the page's own listeners
  // further down. Events on the panel reach its buttons.
  const BLOCKED = ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave',
    'mousemove', 'pointermove', 'touchstart', 'touchend'];
  function onPointer(event) {
    if (event.target === host) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'mouseover' && !picked && pickable(event.target)) {
      hovered = event.target;
      drawBox();
    } else if (event.type === 'click' && pickable(event.target)) {
      pick(event.target);
    }
  }

  function onKey(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }

  function close() {
    for (const type of BLOCKED) window.removeEventListener(type, onPointer, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', drawBox, true);
    window.removeEventListener('resize', drawBox);
    host.remove();
    for (const font of fonts) document.fonts.delete(font);
    delete globalThis.cpabPicker;
  }

  async function hide() {
    hideButton.disabled = true;
    const answer = await chrome.runtime.sendMessage({ type: 'hideElement', selector }).catch(() => null);
    if (answer?.status === 'added' || answer?.status === 'duplicate') {
      // Hidden now, without a reload. From the next page load on, hide.js applies it.
      const own = new CSSStyleSheet();
      own.replaceSync(`${selector}{display:none!important}`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, own];
      close();
      return;
    }
    status.textContent = answer?.status === 'full' ? strings.pickerFull : strings.pickerSaveError;
    render();
  }

  hideButton.addEventListener('click', hide);
  // Focus stays on Bigger, so it can be pressed again from the keyboard.
  biggerButton.addEventListener('click', () => pick(picked?.parentElement, false));
  cancelButton.addEventListener('click', close);

  for (const type of BLOCKED) window.addEventListener(type, onPointer, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', drawBox, { capture: true, passive: true });
  window.addEventListener('resize', drawBox, { passive: true });
  globalThis.cpabPicker = { close };
  render();
  cancelButton.focus();
}
