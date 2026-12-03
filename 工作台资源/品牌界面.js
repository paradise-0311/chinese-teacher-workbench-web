/* Bank wordmarks return to the exam system using native link navigation.
   Visual wordmarks live in CSS. Preserve React children and other controls. */
(function () {
  'use strict';

  const LINK_SELECTOR =
    '.home-tools-header a.home-brand, ' +
    '.search-tools:not(.home-tools-header) a.workspace-home-link, ' +
    '.m-global a.m-brand';
  const EXAM_URL = new URL('../考情查询/打开考情查询.html', document.currentScript.src).href;
  const LINK_TITLE = '返回考情分析系统';
  const LINK_LABEL = '领世文学 · ' + LINK_TITLE;
  const OBSERVER_KEY = Symbol.for('lingshi.brand-interface.observer');

  function labelSubtree(element) {
    if (element.matches(LINK_SELECTOR)) labelLink(element);
    element.querySelectorAll(LINK_SELECTOR).forEach(labelLink);
  }

  function labelLink(link) {
    if (link.getAttribute('href') !== EXAM_URL) {
      link.setAttribute('href', EXAM_URL);
    }
    if (link.getAttribute('target') !== '_top') {
      link.setAttribute('target', '_top');
    }
    if (link.getAttribute('title') !== LINK_TITLE) {
      link.setAttribute('title', LINK_TITLE);
    }
    if (link.getAttribute('aria-label') !== LINK_LABEL) {
      link.setAttribute('aria-label', LINK_LABEL);
    }
  }

  function init() {
    // The mobile wordmark is outside #app; watch both toolbars in the body.
    const root = document.body;
    if (!root || !document.getElementById('app') || root[OBSERVER_KEY]) return;

    root.addEventListener('click', function (event) {
      const link = event.target.closest?.(LINK_SELECTOR);
      if (!link) return;
      labelLink(link);
      // Bypass React's internal #/home handler without cancelling the native
      // link: keyboard, modified clicks and opening a new tab still work.
      event.stopPropagation();
    }, true);

    const observer = new MutationObserver(function (records) {
      const added = new Set();
      for (const record of records) {
        // A route change may reuse an anchor and only replace its text child.
        const owner = record.target.nodeType === 1
          ? record.target.closest(LINK_SELECTOR)
          : record.target.parentElement?.closest(LINK_SELECTOR);
        if (owner && root.contains(owner)) labelLink(owner);
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.isConnected && root.contains(node)) {
            added.add(node);
          }
        }
      }

      // Scan each newly mounted subtree once, never the entire app per mutation.
      for (const element of added) {
        let ancestor = element.parentElement;
        while (ancestor && ancestor !== root && !added.has(ancestor)) {
          ancestor = ancestor.parentElement;
        }
        if (!ancestor || ancestor === root) labelSubtree(element);
      }
    });

    root[OBSERVER_KEY] = observer;
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'target', 'title', 'aria-label', 'class']
    });
    labelSubtree(root);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
