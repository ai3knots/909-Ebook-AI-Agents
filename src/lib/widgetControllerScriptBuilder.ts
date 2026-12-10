import {
  normalizeWidgetControllerConfig,
  type WidgetControllerConfig,
} from '@/lib/widgetControllerConfig';

/**
 * Safely serializes JSON for inline embedding inside a JavaScript file
 * without allowing </script> or Unicode line-separator breakouts.
 */
function serializeConfigForJs(config: WidgetControllerConfig): string {
  return JSON.stringify(config)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates the standalone executable vanilla ES5 controller script served at
 * /widget-controller.js with the active mode baked directly into the payload
 * (zero extra browser fetch round-trip, auto-retry backoff, and mutual exclusion).
 */
export function buildWidgetControllerJs(rawConfig: WidgetControllerConfig): string {
  const config = normalizeWidgetControllerConfig(rawConfig);
  const serializedConfig = serializeConfigForJs(config);

  return `/* Studio Conditional Widget Controller (mode=${config.activeWidget}) */
(function () {
  'use strict';

  if (window.__MPH_WIDGET_CONTROLLER_ACTIVE__) return;
  window.__MPH_WIDGET_CONTROLLER_ACTIVE__ = true;

  var CONFIG = ${serializedConfig};
  var controllerScript = document.currentScript || null;

  function safeRemoveById(id) {
    try {
      var el = document.getElementById(id);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    } catch (e) {}
  }

  function appendRetryParam(url, attempt) {
    if (!attempt) return url;
    var sep = url.indexOf('?') === -1 ? '?' : '&';
    return url + sep + '_wcr=' + attempt + '_' + Date.now();
  }

  function getScriptParent() {
    return document.head || document.body || document.documentElement;
  }

  function loadScriptWithRetry(opts) {
    var maxRetries = typeof opts.maxRetries === 'number' ? opts.maxRetries : 3;
    var attempt = 0;

    function inject() {
      var s = document.createElement('script');
      s.src = appendRetryParam(opts.src, attempt);
      s.async = Boolean(opts.async);
      if (opts.charset) s.charset = opts.charset;

      if (opts.attrs) {
        var keys = Object.keys(opts.attrs);
        for (var i = 0; i < keys.length; i++) {
          var key = keys[i];
          var val = opts.attrs[key];
          if (val !== undefined && val !== null && val !== '') {
            s.setAttribute(key, String(val));
          }
        }
      }

      s.onload = function () {
        if (typeof opts.onDone === 'function') opts.onDone(true);
      };

      s.onerror = function () {
        try {
          if (s.parentNode) s.parentNode.removeChild(s);
        } catch (e) {}
        if (attempt < maxRetries) {
          attempt += 1;
          setTimeout(inject, 350 * attempt);
        } else if (typeof opts.onDone === 'function') {
          opts.onDone(false);
        }
      };

      getScriptParent().appendChild(s);
    }

    inject();
  }

  function mountAiWidget() {
    // Preemptively block Human widget so two widgets can never collide
    window.__LC_WIDGET_LOADER = true;
    window.__LC_WIDGET_APP = true;
    safeRemoveById('lc-widget-root');

    if (window.__mphChatWidgetInjected) return;

    var forwardAttrs = {};
    try {
      if (controllerScript) {
        var autoOpen = controllerScript.getAttribute('data-auto-open');
        var delay = controllerScript.getAttribute('data-delay');
        if (autoOpen !== null) forwardAttrs['data-auto-open'] = autoOpen;
        if (delay !== null) forwardAttrs['data-delay'] = delay;
      }
    } catch (e) {}

    window.__MPH_WIDGET_CONTROLLER_STATUS__ = {
      mode: 'ai',
      forcedAiOnlyDomain: isAiOnlyDomain,
      hostName: hostName,
      targetUrl: CONFIG.aiScriptUrl,
      updatedAt: CONFIG.updatedAt,
      bootedAt: new Date().toISOString()
    };

    loadScriptWithRetry({
      src: CONFIG.aiScriptUrl,
      async: true,
      attrs: forwardAttrs,
      maxRetries: 3
    });
  }

  function mountHumanWidget() {
    // Preemptively block AI widget so two widgets can never collide
    window.__mphChatWidgetInjected = true;
    safeRemoveById('mph-live-chat-root');

    if (window.__LC_WIDGET_LOADER) return;

    var embedStarted = false;
    function startHumanEmbed() {
      if (embedStarted) return;
      embedStarted = true;
      loadScriptWithRetry({
        src: CONFIG.humanEmbedScriptUrl,
        async: false,
        charset: 'utf-8',
        attrs: {
          'data-site': CONFIG.humanDataSite,
          'data-brand': CONFIG.humanDataBrand
        },
        maxRetries: 3
      });
    }

    window.__MPH_WIDGET_CONTROLLER_STATUS__ = {
      mode: 'human',
      timeScriptUrl: CONFIG.humanTimeScriptUrl,
      targetUrl: CONFIG.humanEmbedScriptUrl,
      brand: CONFIG.humanDataBrand,
      updatedAt: CONFIG.updatedAt,
      bootedAt: new Date().toISOString()
    };

    // Safety timer: even if lc-time.js is slow, embed.js still boots within 2.5s
    var fallbackTimer = setTimeout(startHumanEmbed, 2500);

    loadScriptWithRetry({
      src: CONFIG.humanTimeScriptUrl,
      async: false,
      maxRetries: 3,
      onDone: function () {
        clearTimeout(fallbackTimer);
        startHumanEmbed();
      }
    });
  }

  var hostName = '';
  try {
    hostName = String(window.location.hostname || '').toLowerCase();
  } catch (e) {}

  // ai.marketingandpublishingstudiollc.com always stays AI-only (including preview pages)
  var isAiOnlyDomain =
    hostName === 'ai.marketingandpublishingstudiollc.com' ||
    hostName === 'www.ai.marketingandpublishingstudiollc.com';

  var loadedMode = !isAiOnlyDomain && CONFIG.activeWidget === 'human' ? 'human' : 'ai';

  // Lets the sign-up form report which widget was live (Human PPC vs Bot PPC lead).
  window.__MPH_WIDGET_MODE__ = loadedMode;
  try {
    document.documentElement.setAttribute('data-mph-widget-mode', loadedMode);
  } catch (e) {}

  function tagSignupForms() {
    try {
      var forms = document.querySelectorAll('form[action*="/api/leads/signup"]');
      for (var i = 0; i < forms.length; i++) {
        if (forms[i].querySelector('input[name="widgetMode"]')) continue;
        var input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'widgetMode';
        input.value = loadedMode;
        forms[i].appendChild(input);
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tagSignupForms);
  } else {
    tagSignupForms();
  }

  if (loadedMode === 'human') {
    mountHumanWidget();
  } else {
    mountAiWidget();
  }
})();
`;
}
