/* Accessibility panel (the small round button, bottom left) and keyboard focus
 * for pop-ups. Loaded with defer on every page that has the panel.
 *
 * Panel: text size, high contrast, underlined links, grayscale. The choice is
 * kept in this browser only, so it carries over from page to page.
 * Text size changes each text element, because the site sets its text in px and
 * a different size on <html> would have no effect. The fixed top bar and the
 * WhatsApp button keep their size so they never cover the page on a phone.
 *
 * Pop-ups: any [role="dialog"][aria-modal="true"] gets focus when it opens,
 * keeps Tab inside while open, and gives focus back when it closes.
 */
(function () {
  'use strict';
  var KEY = 'ncA11y';
  var MIN = -2, MAX = 5;
  var d = document, root = d.documentElement;
  var btn = d.getElementById('a11y-btn');
  var panel = d.getElementById('a11y-panel');
  var state = { size: 0, contrast: false, links: false, gray: false };

  function box(name) { return d.getElementById('a11y-' + name); }

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      state.size = Math.max(MIN, Math.min(MAX, Math.round(Number(s.size)) || 0));
      ['contrast', 'links', 'gray'].forEach(function (k) { state[k] = s[k] === true; });
    } catch (err) { /* storage blocked: start from the defaults */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { /* works for this page only */ }
  }

  /* ---- text size ---- */
  var scaled = [];
  function hasText(el) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return true;
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && /\S/.test(n.data)) return true;
    }
    return false;
  }
  function applySize() {
    scaled.forEach(function (r) {
      if (r.value) r.el.style.setProperty('font-size', r.value, r.priority);
      else r.el.style.removeProperty('font-size');
    });
    scaled = [];
    /* Larger text must not push the form or the long email address off a phone screen. */
    root.classList.toggle('a11y-big', state.size > 0);
    if (!state.size) return;
    var factor = 1 + state.size / 10;
    var list = [];
    Array.prototype.forEach.call(d.body.querySelectorAll('*'), function (el) {
      if (!el.style || !hasText(el) || el.closest('script,style,noscript,svg,body > nav,#a11y-panel,.wa-wrap,.wa-wrapper')) return;
      list.push({ el: el, px: parseFloat(getComputedStyle(el).fontSize),
        value: el.style.getPropertyValue('font-size'), priority: el.style.getPropertyPriority('font-size') });
    });
    list.forEach(function (r) {
      if (r.px) r.el.style.setProperty('font-size', (r.px * factor).toFixed(2) + 'px', 'important');
    });
    scaled = list;
  }

  function applyLooks() {
    var f = [];
    if (state.contrast) f.push('contrast(1.6)');
    if (state.gray) f.push('grayscale(100%)');
    root.style.filter = f.join(' ');
    var s = d.getElementById('a11y-links-style');
    if (!s) { s = d.createElement('style'); s.id = 'a11y-links-style'; d.head.appendChild(s); }
    s.textContent = state.links ? 'a{text-decoration:underline!important;}' : '';
  }

  /* ---- panel ---- */
  function isOpen() { return panel.classList.contains('open'); }
  function setOpen(open, refocus) {
    panel.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (refocus) btn.focus();
  }

  if (btn && panel) {
    load();
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'a11y-panel');
    ['contrast', 'links', 'gray'].forEach(function (k) { if (box(k)) box(k).checked = state[k]; });
    if (state.contrast || state.gray || state.links) applyLooks();
    if (state.size) {
      applySize();
      /* Carousels are built after this script runs: include their text too. */
      window.addEventListener('load', function () { setTimeout(applySize, 300); });
    }

    var css = d.createElement('style');
    css.textContent = '#a11y-btn:focus-visible,.a11y-size-btn:focus-visible,.a11y-toggle input:focus-visible+.a11y-slider{outline:3px solid #1d4ed8;outline-offset:2px}' +
      '.a11y-big a[data-eml]{overflow-wrap:anywhere}.a11y-big .fg,.a11y-big .fg input,.a11y-big .fg select,.a11y-big .fg textarea,.a11y-big .cdet-txt,.a11y-big .contact-in>*{min-width:0}';
    d.head.appendChild(css);

    window.toggleA11y = function () { setOpen(!isOpen()); };
    window.a11ySize = function (step) {
      state.size = Math.max(MIN, Math.min(MAX, state.size + step));
      applySize(); save();
    };
    window.a11yFilter = function () {
      state.contrast = box('contrast').checked; state.gray = box('gray').checked;
      applyLooks(); save();
    };
    window.a11yLinks = function (el) { state.links = el.checked; applyLooks(); save(); };

    d.addEventListener('click', function (e) {
      if (isOpen() && !panel.contains(e.target) && !btn.contains(e.target)) setOpen(false);
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) setOpen(false, panel.contains(d.activeElement));
    });
  }

  /* ---- pop-ups ---- */
  var dialogs = Array.prototype.slice.call(d.querySelectorAll('[role="dialog"][aria-modal="true"]'));
  function shown(el) { return getComputedStyle(el).display !== 'none'; }
  function stops(dialog) {
    return Array.prototype.filter.call(
      dialog.querySelectorAll('a[href],button:not([disabled]),input:not([type="hidden"]):not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'),
      function (el) { return el.getClientRects().length > 0; });
  }
  dialogs.forEach(function (dialog) {
    var open = shown(dialog), opener = null;
    new MutationObserver(function () {
      var now = shown(dialog);
      if (now === open) return;
      open = now;
      if (now) {
        opener = d.activeElement;
        var first = stops(dialog)[0];
        if (first && !dialog.contains(d.activeElement)) first.focus({ preventScroll: true });
      } else {
        var lost = !d.activeElement || d.activeElement === d.body || dialog.contains(d.activeElement);
        if (lost && opener && opener !== d.body && d.contains(opener)) opener.focus({ preventScroll: true });
        opener = null;
      }
    }).observe(dialog, { attributes: true, attributeFilter: ['class', 'style'] });
  });
  d.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var dialog = dialogs.filter(shown).pop();
    if (!dialog) return;
    var list = stops(dialog);
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0], last = list[list.length - 1], at = d.activeElement;
    if (!dialog.contains(at)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  });
})();
