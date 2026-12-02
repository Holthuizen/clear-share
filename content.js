// Clear Share — strips YouTube's `si` share-tracking parameter.
// Runs in the page's MAIN world at document_start so it can hook the APIs
// YouTube's own share UI uses before any YouTube script runs.
(() => {
  'use strict';

  const TRACKING_PARAMS = ['si'];
  const YT_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i;
  const URL_IN_TEXT = /https?:\/\/[^\s"'<>]+/g;

  /** Clean a single URL string; returns it unchanged if not a YouTube URL. */
  function cleanUrl(raw) {
    let u;
    try { u = new URL(raw); } catch { return raw; }
    if (!YT_HOST.test(u.hostname)) return raw;
    let changed = false;
    for (const p of TRACKING_PARAMS) {
      if (u.searchParams.has(p)) { u.searchParams.delete(p); changed = true; }
    }
    // Also clean YouTube URLs nested in other params (e.g. social share intents).
    for (const [k, v] of [...u.searchParams]) {
      const c = cleanText(v);
      if (c !== v) { u.searchParams.set(k, c); changed = true; }
    }
    return changed ? u.href : raw;
  }

  /** Clean every YouTube URL found inside arbitrary text (link, embed code...). */
  function cleanText(text) {
    if (typeof text !== 'string' || !text.includes('si=')) return text;
    return text.replace(URL_IN_TEXT, cleanUrl);
  }

  // 1) Share dialog's URL box / embed code: hook the `value` setter.
  for (const proto of [HTMLInputElement.prototype, HTMLTextAreaElement.prototype]) {
    const d = Object.getOwnPropertyDescriptor(proto, 'value');
    Object.defineProperty(proto, 'value', {
      ...d,
      set(v) { d.set.call(this, cleanText(v)); },
    });
  }

  // 2) Async Clipboard API (Copy button).
  const clip = navigator.clipboard;
  if (clip?.writeText) {
    const orig = clip.writeText.bind(clip);
    clip.writeText = (t) => orig(cleanText(t));
  }

  // 3) execCommand('copy') / right-click "Copy video URL" / manual Ctrl+C.
  document.addEventListener('copy', (e) => {
    const sel = String(document.getSelection() ?? '');
    const active = document.activeElement;
    const src =
      sel ||
      ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
        ? active.value.slice(active.selectionStart ?? 0, active.selectionEnd ?? 0)
        : '');
    const cleaned = cleanText(src);
    if (src && cleaned !== src && e.clipboardData) {
      e.clipboardData.setData('text/plain', cleaned);
      e.preventDefault();
    }
  }, true);

  // 4) Web Share API (native share sheet).
  if (navigator.share) {
    const orig = navigator.share.bind(navigator);
    navigator.share = (data = {}) =>
      orig({ ...data, url: cleanText(data.url), text: cleanText(data.text) });
  }

  // 5) Social share buttons (X, Reddit, ...) open via window.open.
  const origOpen = window.open;
  window.open = function (url, ...rest) {
    return origOpen.call(this, typeof url === 'string' ? cleanUrl(url) : url, ...rest);
  };
})();
