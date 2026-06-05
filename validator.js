/**
 * MRAID Validator — checks IAB MRAID 2.0 / 3.0 compliance.
 * Returns an array of result objects: { id, category, severity, title, description, snippet }
 * severity: 'error' | 'warning' | 'pass'
 */

function validateMRAID(htmlSource) {
  const results = [];
  const src = htmlSource;

  // Helper to add a result
  function add(severity, id, category, title, description, snippet) {
    results.push({ severity, id, category, title, description, snippet: snippet || null });
  }

  // ── Parse DOM ──────────────────────────────────────────────────────────────
  const parser = new DOMParser();
  const doc = parser.parseFromString(src, 'text/html');

  // ── 1. MRAID script tag ────────────────────────────────────────────────────
  const scripts = Array.from(doc.querySelectorAll('script[src]'));
  const mraidScript = scripts.find(s => /mraid\.js/i.test(s.getAttribute('src') || ''));
  if (mraidScript) {
    const srcVal = mraidScript.getAttribute('src');
    if (srcVal.trim() !== 'mraid.js') {
      add('warning', 'mraid-script-path', 'MRAID Script',
        'MRAID script src should be exactly "mraid.js"',
        'The MRAID spec requires the script tag to reference exactly "mraid.js" without a path prefix. Some networks may reject other values.',
        `<script src="${srcVal}">`);
    } else {
      add('pass', 'mraid-script-path', 'MRAID Script',
        'MRAID script tag is correctly declared',
        'Found <script src="mraid.js"> as the first script in <head>, matching spec requirements.');
    }

    // Must be in <head>
    const inHead = doc.head && doc.head.contains(mraidScript);
    if (!inHead) {
      add('error', 'mraid-script-in-head', 'MRAID Script',
        'mraid.js must be loaded in <head>',
        'IAB MRAID spec requires mraid.js to be the first script in the <head> element so the MRAID object is available before any creative code runs.',
        `<script src="${mraidScript.getAttribute('src')}">`);
    } else {
      add('pass', 'mraid-script-in-head', 'MRAID Script',
        'mraid.js is loaded inside <head>',
        'The MRAID script is correctly placed within the <head> element.');
    }

    // Should be first script
    const headScripts = Array.from(doc.head ? doc.head.querySelectorAll('script[src]') : []);
    if (headScripts.length > 0 && headScripts[0] !== mraidScript) {
      add('warning', 'mraid-script-first', 'MRAID Script',
        'mraid.js should be the first <script> in <head>',
        'Loading other scripts before mraid.js can cause race conditions where creative code calls mraid APIs before they are available.',
        null);
    } else if (inHead) {
      add('pass', 'mraid-script-first', 'MRAID Script',
        'mraid.js is the first script in <head>',
        'No other scripts are loaded before mraid.js.');
    }

  } else {
    add('error', 'mraid-script-missing', 'MRAID Script',
      'Missing <script src="mraid.js">',
      'Every MRAID creative must include <script src="mraid.js"> inside the <head> element. Without it, the ad cannot communicate with the host application.',
      null);
  }

  // ── 2. mraid.isViewable() / getState() usage ───────────────────────────────
  const inlineSrc = extractInlineJS(src);
  const hasIsViewable = /mraid\.isViewable\s*\(/.test(inlineSrc);
  const hasGetState = /mraid\.getState\s*\(/.test(inlineSrc);
  const hasReadyListener = /mraid\.addEventListener\s*\(\s*['"]ready['"]/.test(inlineSrc);
  const hasViewableListener = /mraid\.addEventListener\s*\(\s*['"]viewableChange['"]/.test(inlineSrc);

  if (hasReadyListener) {
    add('pass', 'mraid-ready-event', 'Lifecycle',
      'Listens for the "ready" event',
      'The creative correctly registers for the MRAID "ready" event before calling other MRAID methods.');
  } else {
    // Check for mraid.getState check pattern as alternative
    const hasStateCheck = /mraid\.getState\s*\(\s*\)/.test(inlineSrc);
    if (hasStateCheck) {
      add('warning', 'mraid-ready-event', 'Lifecycle',
        'Uses getState() but no "ready" event listener found',
        'Prefer adding an event listener for "ready" via mraid.addEventListener("ready", ...) in addition to checking getState(), to handle cases where the SDK initialises asynchronously.',
        null);
    } else {
      add('error', 'mraid-ready-event', 'Lifecycle',
        'No "ready" event listener detected',
        'Creatives must listen for mraid.addEventListener("ready", handler) before calling MRAID APIs, otherwise calls may execute before the SDK is initialised.',
        null);
    }
  }

  if (hasIsViewable || hasViewableListener) {
    add('pass', 'mraid-viewable', 'Lifecycle',
      'Handles viewability (isViewable / viewableChange)',
      'The creative checks or listens for viewability state, which is required to pause/resume animations and media when the ad is off-screen.');
  } else {
    add('warning', 'mraid-viewable', 'Lifecycle',
      'No viewability handling detected',
      'IAB recommends creatives pause animations and media when isViewable() returns false and resume when the viewableChange event fires. This reduces battery and CPU usage.',
      null);
  }

  // ── 3. Viewport meta tag ───────────────────────────────────────────────────
  const viewport = doc.querySelector('meta[name="viewport"]');
  if (viewport) {
    const content = viewport.getAttribute('content') || '';
    add('pass', 'viewport-meta', 'HTML Structure',
      'Viewport meta tag is present',
      `Found: <meta name="viewport" content="${content}">`);
    if (!/width=device-width/i.test(content)) {
      add('warning', 'viewport-device-width', 'HTML Structure',
        'Viewport meta should include width=device-width',
        'Setting width=device-width prevents mobile browsers from scaling the ad, ensuring it renders at the expected size.',
        `content="${content}"`);
    } else {
      add('pass', 'viewport-device-width', 'HTML Structure',
        'Viewport uses width=device-width',
        'The viewport is correctly configured for mobile rendering.');
    }
  } else {
    add('warning', 'viewport-meta', 'HTML Structure',
      'Missing <meta name="viewport">',
      'Without a viewport meta tag, mobile browsers may scale the creative unexpectedly. Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
      null);
  }

  // ── 4. DOCTYPE ─────────────────────────────────────────────────────────────
  const hasDoctype = /^\s*<!DOCTYPE\s+html/i.test(src);
  if (hasDoctype) {
    add('pass', 'doctype', 'HTML Structure',
      'HTML5 DOCTYPE is declared',
      'The file starts with <!DOCTYPE html>, ensuring standards-mode rendering.');
  } else {
    add('warning', 'doctype', 'HTML Structure',
      'Missing <!DOCTYPE html>',
      'Without a DOCTYPE, browsers render in quirks mode which can cause layout and sizing issues in ads.',
      null);
  }

  // ── 5. charset ────────────────────────────────────────────────────────────
  const charset = doc.querySelector('meta[charset]') || doc.querySelector('meta[http-equiv="Content-Type"]');
  if (charset) {
    add('pass', 'charset', 'HTML Structure',
      'Character encoding is declared',
      'Found charset declaration, preventing encoding-related rendering issues.');
  } else {
    add('warning', 'charset', 'HTML Structure',
      'Missing charset meta tag',
      'Declare <meta charset="UTF-8"> to prevent character encoding issues across different devices and locales.',
      null);
  }

  // ── 6. Body overflow / scroll ─────────────────────────────────────────────
  const bodyStyle = (doc.body && doc.body.getAttribute('style')) || '';
  const cssText = extractCSS(src);
  const bodyOverflowHidden = /body\s*\{[^}]*overflow\s*:\s*hidden/i.test(cssText) ||
                             /overflow\s*:\s*hidden/i.test(bodyStyle);
  if (bodyOverflowHidden) {
    add('pass', 'body-overflow', 'Layout',
      'body overflow is set to hidden',
      'Setting overflow:hidden on the body prevents unwanted scrollbars and content bleed outside the ad container.');
  } else {
    add('warning', 'body-overflow', 'Layout',
      'body overflow:hidden not detected',
      'Ad creatives should set body { overflow: hidden; margin: 0; padding: 0; } to prevent scroll bars and ensure the ad fits its container.',
      null);
  }

  // ── 7. External resource check (HTTP vs HTTPS) ────────────────────────────
  const httpUrls = [];
  const httpPattern = /http:\/\/(?!localhost|127\.0\.0\.1)[^\s"'><)]+/g;
  let m;
  while ((m = httpPattern.exec(src)) !== null) {
    httpUrls.push(m[0]);
  }
  if (httpUrls.length === 0) {
    add('pass', 'https-resources', 'Security',
      'No insecure HTTP resource URLs detected',
      'All external resource references appear to use HTTPS or are relative paths, which is required for ads served in secure (HTTPS) environments.');
  } else {
    add('error', 'https-resources', 'Security',
      `${httpUrls.length} insecure HTTP URL(s) found`,
      'All resources must be loaded over HTTPS. HTTP assets will be blocked by modern browsers and ad networks when the page is served over HTTPS (mixed-content policy).',
      httpUrls.slice(0, 3).join('\n'));
  }

  // ── 8. mraid.open() usage ─────────────────────────────────────────────────
  const hasMraidOpen = /mraid\.open\s*\(/.test(inlineSrc);
  const hasWindowOpen = /window\.open\s*\(/.test(inlineSrc);
  const hasAnchorTarget = Array.from(doc.querySelectorAll('a[href]')).some(a => {
    const href = a.getAttribute('href') || '';
    return href.startsWith('http') && (!a.getAttribute('target') || a.getAttribute('target') === '_blank');
  });

  if (hasMraidOpen) {
    add('pass', 'mraid-open', 'Click Handling',
      'Uses mraid.open() for click-through',
      'The creative correctly uses mraid.open() to open URLs, which allows the host app to handle click-throughs appropriately.');
    if (hasWindowOpen) {
      add('warning', 'window-open', 'Click Handling',
        'window.open() detected alongside mraid.open()',
        'window.open() does not work reliably in MRAID environments. Use mraid.open() for all URL navigation.',
        null);
    }
  } else if (hasWindowOpen) {
    add('error', 'mraid-open', 'Click Handling',
      'window.open() used instead of mraid.open()',
      'window.open() is not supported in MRAID environments. Replace with mraid.open(url) to ensure click-throughs work correctly across all supported networks.',
      null);
  } else if (hasAnchorTarget) {
    add('warning', 'mraid-open', 'Click Handling',
      'Anchor tags with external links found — consider mraid.open()',
      'External links in anchor tags may not behave correctly in all MRAID environments. Prefer using mraid.open() for click-through URLs.',
      null);
  } else {
    add('warning', 'mraid-open', 'Click Handling',
      'No click-through handler detected',
      'Most ads require a click-through action. Implement mraid.open(clickUrl) to handle taps/clicks.',
      null);
  }

  // ── 9. Size / close button for interstitials ──────────────────────────────
  const hasClose = /mraid\.useCustomClose\s*\(|\.close\s*\(|closeButton|close-button|data-close/i.test(inlineSrc) ||
                   !!doc.querySelector('[id*="close" i], [class*="close" i], [data-close]');
  if (hasClose) {
    add('pass', 'close-button', 'UX / Expandable',
      'Close/dismiss mechanism detected',
      'A close button or mraid.useCustomClose() call was found, which is required for expandable and interstitial ad formats.');
  } else {
    add('warning', 'close-button', 'UX / Expandable',
      'No close button or useCustomClose() detected',
      'Expandable and interstitial creatives must provide a close/dismiss mechanism. Call mraid.useCustomClose(true) if providing a custom button, or ensure a standard close button is visible.',
      null);
  }

  // ── 10. expand() / resize() usage ────────────────────────────────────────
  const hasExpand = /mraid\.expand\s*\(/.test(inlineSrc);
  const hasResize = /mraid\.resize\s*\(/.test(inlineSrc);
  const hasSetResizeProps = /mraid\.setResizeProperties\s*\(/.test(inlineSrc);

  if (hasExpand) {
    add('pass', 'mraid-expand', 'Expandable',
      'mraid.expand() is called',
      'The creative uses mraid.expand() to expand the ad unit, which is the correct MRAID method for expandable ads.');
  }

  if (hasResize) {
    if (hasSetResizeProps) {
      add('pass', 'mraid-resize', 'Expandable',
        'mraid.resize() is used with setResizeProperties()',
        'setResizeProperties() is called before resize(), which is required to define width, height, and offset.');
    } else {
      add('error', 'mraid-resize', 'Expandable',
        'mraid.resize() called without mraid.setResizeProperties()',
        'The MRAID spec requires setResizeProperties() to be called before resize() to specify the target dimensions and positioning.',
        null);
    }
  }

  // ── 11. Error event listener ──────────────────────────────────────────────
  const hasErrorListener = /mraid\.addEventListener\s*\(\s*['"]error['"]/.test(inlineSrc);
  if (hasErrorListener) {
    add('pass', 'mraid-error-listener', 'Error Handling',
      'Listens for MRAID "error" events',
      'The creative registers for MRAID error events, enabling graceful error handling and diagnostics.');
  } else {
    add('warning', 'mraid-error-listener', 'Error Handling',
      'No MRAID "error" event listener detected',
      'Best practice is to register mraid.addEventListener("error", handler) to handle SDK errors gracefully and avoid silent failures.',
      null);
  }

  // ── 12. No alert/confirm/prompt ───────────────────────────────────────────
  const hasDialogs = /\b(alert|confirm|prompt)\s*\(/.test(inlineSrc);
  if (hasDialogs) {
    add('error', 'no-dialogs', 'Compatibility',
      'alert(), confirm(), or prompt() detected',
      'Native browser dialogs (alert/confirm/prompt) are blocked in most MRAID host applications and webviews. Remove these calls.',
      null);
  } else {
    add('pass', 'no-dialogs', 'Compatibility',
      'No native dialog calls (alert/confirm/prompt)',
      'The creative does not use native browser dialogs, which are unsupported in MRAID environments.');
  }

  // ── 13. Inline JS check: document.write ───────────────────────────────────
  const hasDocWrite = /document\.write\s*\(/.test(inlineSrc);
  if (hasDocWrite) {
    add('error', 'no-document-write', 'Compatibility',
      'document.write() detected',
      'document.write() is unreliable in MRAID WebView environments and is blocked after the document has loaded. Use DOM APIs instead.',
      null);
  } else {
    add('pass', 'no-document-write', 'Compatibility',
      'No document.write() calls',
      'The creative does not use document.write(), which is unsupported in many MRAID environments.');
  }

  // ── 14. Auto-play media without user gesture ──────────────────────────────
  const videoAutoplay = Array.from(doc.querySelectorAll('video[autoplay]'));
  const audioAutoplay = Array.from(doc.querySelectorAll('audio[autoplay]'));
  if (videoAutoplay.length > 0 || audioAutoplay.length > 0) {
    const hasMuted = [...videoAutoplay, ...audioAutoplay].every(el => el.hasAttribute('muted'));
    if (!hasMuted) {
      add('warning', 'media-autoplay', 'Media',
        'Auto-playing media without muted attribute',
        'Unmuted auto-playing media is blocked on most mobile platforms. Add the muted attribute and let users unmute via interaction. Audio auto-play is typically disallowed entirely.',
        null);
    } else {
      add('pass', 'media-autoplay', 'Media',
        'Auto-playing media uses muted attribute',
        'Muted auto-play is generally permitted on mobile platforms.');
    }
  } else {
    add('pass', 'media-autoplay', 'Media',
      'No auto-playing media detected',
      'No <video autoplay> or <audio autoplay> elements found.');
  }

  // ── 15. File size heuristic (rough estimate from source length) ───────────
  const sizeKB = Math.round(src.length / 1024);
  if (sizeKB > 200) {
    add('error', 'file-size', 'Performance',
      `HTML source is large (~${sizeKB} KB)`,
      'Most MRAID networks enforce a 200 KB limit on the initial HTML file (excluding remotely loaded assets). Reduce inline assets, base64 images, and inline scripts.',
      null);
  } else if (sizeKB > 100) {
    add('warning', 'file-size', 'Performance',
      `HTML source is moderate (~${sizeKB} KB)`,
      `The file is ~${sizeKB} KB. While under the typical 200 KB limit, consider optimising to improve load times on slower mobile connections.`,
      null);
  } else {
    add('pass', 'file-size', 'Performance',
      `HTML source size is acceptable (~${sizeKB} KB)`,
      `The file is ~${sizeKB} KB, well within typical MRAID network limits.`);
  }

  return results;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function extractInlineJS(src) {
  const parts = [];
  const re = /<script(?:[^>]*(?:(?!src\s*=)[a-zA-Z-]+\s*=\s*(?:"[^"]*"|'[^']*'))\s*)*[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    // Only include scripts without a src attribute
    if (!/\bsrc\s*=/i.test(m[0].split('>')[0])) {
      parts.push(m[1]);
    }
  }
  return parts.join('\n');
}

function extractCSS(src) {
  const parts = [];
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    parts.push(m[1]);
  }
  return parts.join('\n');
}
