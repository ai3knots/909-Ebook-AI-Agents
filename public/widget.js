(function () {
  'use strict';

  // Check if widget is already injected
  if (window.__mphChatWidgetInjected) return;
  window.__mphChatWidgetInjected = true;

  // Fallback Live Chat advisor defaults (kept in sync with src/lib/liveChatAdvisorConfig.ts)
  var DEFAULT_ADVISOR_NAME = 'Alex';
  var DEFAULT_ADVISOR_PERSONA = 'alex';

  // Resolve host script origin
  var currentScript =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName('script');
      return scripts[scripts.length - 1];
    })();

  var scriptSrc = currentScript ? currentScript.src : '';
  // Brand hint (e.g. data-brand="mps"). The server trusts the page domain first; this is a fallback.
  var brandHint = ((currentScript && currentScript.getAttribute('data-brand')) || '').trim().toLowerCase();
  var defaultOrigin = 'https://ai.marketingandpublishingstudiollc.com';

  var hostOrigin = defaultOrigin;
  try {
    if (scriptSrc && scriptSrc.startsWith('http')) {
      var parsedUrl = new URL(scriptSrc);
      hostOrigin = parsedUrl.origin;
    }
  } catch (e) {
    hostOrigin = defaultOrigin;
  }

  var hostPageUrl = '';
  var hostPageTitle = '';
  var hostReferrer = '';
  var visitorTimeZone = '';
  var utmParams = {
    utm_source: '',
    utm_medium: '',
    utm_campaign: '',
    utm_term: '',
    utm_content: '',
    gclid: '',
    fbclid: '',
    msclkid: '',
  };

  try {
    hostPageUrl = window.location.href;
    hostPageTitle = document.title || '';
    hostReferrer = document.referrer || '';
    try {
      visitorTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (tzErr) {}

    var searchParams = new URLSearchParams(window.location.search || '');
    utmParams.utm_source = searchParams.get('utm_source') || '';
    utmParams.utm_medium = searchParams.get('utm_medium') || '';
    utmParams.utm_campaign = searchParams.get('utm_campaign') || '';
    utmParams.utm_term = searchParams.get('utm_term') || '';
    utmParams.utm_content = searchParams.get('utm_content') || '';
    utmParams.gclid = searchParams.get('gclid') || '';
    utmParams.fbclid = searchParams.get('fbclid') || '';
    utmParams.msclkid = searchParams.get('msclkid') || '';
  } catch (e) {}

  // Detect preview mode on the host page (e.g. preview.html testing)
  var isPreviewHost =
    (hostPageUrl && hostPageUrl.indexOf('preview.html') !== -1) ||
    (window.location.pathname && window.location.pathname.indexOf('/preview/') === 0) ||
    (window.location.pathname && window.location.pathname.indexOf('preview.html') !== -1) ||
    (window.location.search && window.location.search.indexOf('preview=true') !== -1);

  // Monotonic elapsed-time helper (immune to client PC clock jumps)
  function getMonotonicMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  // Use US Eastern Time (America/New_York) YYYY-MM-DD key so daily visitor separation matches the CRM dashboard
  var todayDateKey = '';
  try {
    todayDateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch (e) {
    todayDateKey = new Date().toISOString().slice(0, 10);
  }

  var hostSessionId = '';
  var permanentVisitorId = '';
  var shouldIncrementVisit = true;
  var baseStaySecondsToday = 0;

  try {
    permanentVisitorId = localStorage.getItem('mph_permanent_vid') || '';
    if (!permanentVisitorId) {
      permanentVisitorId =
        'vid_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
      localStorage.setItem('mph_permanent_vid', permanentVisitorId);
    }

    hostSessionId = localStorage.getItem('mph_visitor_sid') || '';
    var storedDateKey = localStorage.getItem('mph_visitor_date') || '';
    var storedGclid = localStorage.getItem('mph_visitor_gclid') || '';
    var lastPingTs = parseInt(localStorage.getItem('mph_last_ping_ts') || '0', 10) || 0;
    var isEngagedInTab = sessionStorage.getItem('mph_chat_engaged') === '1';

    // Start a fresh daily visitor session if:
    // 1) No session exists yet, OR
    // 2) It is a new calendar day (so yesterday vs today counts as a separate daily visitor), OR
    // 3) Visitor clicked a new Google Ads ad (new gclid)
    var isNewDayVisit = Boolean(
      storedDateKey && storedDateKey !== todayDateKey && !isEngagedInTab
    );
    var isNewGoogleAdClick = Boolean(
      utmParams.gclid && utmParams.gclid !== storedGclid && !isEngagedInTab
    );

    if (!hostSessionId || isNewDayVisit || isNewGoogleAdClick) {
      hostSessionId =
        'web_user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      localStorage.setItem('mph_visitor_sid', hostSessionId);
      localStorage.setItem('mph_visitor_stay_secs', '0');
      baseStaySecondsToday = 0;
      shouldIncrementVisit = true;
    } else {
      baseStaySecondsToday =
        parseInt(localStorage.getItem('mph_visitor_stay_secs') || '0', 10) || 0;
      // Guard against duplicate script execution within 3 seconds on the same page load
      if (lastPingTs && Date.now() - lastPingTs < 3000) {
        shouldIncrementVisit = false;
      } else {
        shouldIncrementVisit = true;
      }
    }

    localStorage.setItem('mph_visitor_date', todayDateKey);
    localStorage.setItem('mph_last_ping_ts', String(Date.now()));
    if (utmParams.gclid) {
      localStorage.setItem('mph_visitor_gclid', utmParams.gclid);
    }
  } catch (e) {
    hostSessionId =
      'web_user_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  }

  // Active Visibility Stay-Time Tracker (counts only active visible tab time via monotonic clock)
  var tabId = 'tab_' + Math.random().toString(36).substring(2, 8);
  var activeSliceStartMs = document.hidden ? 0 : getMonotonicMs();
  var accumulatedTabActiveMs = 0;
  var currentVisitActiveMs = 0;
  var exitBeaconSent = false;
  var hasInteracted = false;
  var manualWidgetOpened = false;
  var interactionPingSent = false;

  function getActiveStayDurationSeconds() {
    var liveSliceMs = activeSliceStartMs ? Math.max(0, getMonotonicMs() - activeSliceStartMs) : 0;
    var tabActiveSecs = Math.round((accumulatedTabActiveMs + liveSliceMs) / 1000);
    var totalSecs = Math.max(1, baseStaySecondsToday + tabActiveSecs);
    try {
      localStorage.setItem('mph_visitor_stay_secs', String(totalSecs));
    } catch (e) {}
    return totalSecs;
  }

  function getCurrentVisitStaySeconds() {
    var liveSliceMs = activeSliceStartMs ? Math.max(0, getMonotonicMs() - activeSliceStartMs) : 0;
    return Math.max(1, Math.round((currentVisitActiveMs + liveSliceMs) / 1000));
  }

  // Instant 0ms Page-Load Visitor Beacon (records every site visitor even if they bounce after 1 second)
  function sendVisitorPing(eventName) {
    if (!hostSessionId) return;
    try {
      var ua = navigator.userAgent || '';
      var isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
      var isGoogleAds = Boolean(
        utmParams.gclid ||
          /google|cpc|ppc|adwords/i.test(utmParams.utm_source) ||
          /cpc|ppc|paid/i.test(utmParams.utm_medium) ||
          /google\./i.test(hostReferrer) ||
          /\/lp\//i.test(hostPageUrl)
      );

      var currentStaySecs = getActiveStayDurationSeconds();

      var pingPayload = JSON.stringify({
        type: 'visitor_ping',
        event: eventName || 'page_load',
        sessionId: hostSessionId,
        brand: brandHint,
        pageUrl: hostPageUrl,
        pageTitle: hostPageTitle,
        referrer: hostReferrer,
        timeZone: visitorTimeZone,
        visitor: {
          permanentVisitorId: permanentVisitorId,
          tabId: tabId,
          incrementVisit: eventName === 'page_load' ? shouldIncrementVisit : false,
          stayDurationSeconds: currentStaySecs,
          currentVisitStaySeconds: getCurrentVisitStaySeconds(),
          hasInteracted: hasInteracted,
          pageUrl: hostPageUrl,
          pageTitle: hostPageTitle,
          referrer: hostReferrer,
          timeZone: visitorTimeZone,
          userAgent: ua,
          language: navigator.language || '',
          deviceType: isMobile ? 'Mobile' : 'Desktop',
          screenWidth: window.screen ? window.screen.width : 0,
          screenHeight: window.screen ? window.screen.height : 0,
          utmSource: utmParams.utm_source,
          utmMedium: utmParams.utm_medium,
          utmCampaign: utmParams.utm_campaign,
          utmTerm: utmParams.utm_term,
          utmContent: utmParams.utm_content,
          gclid: utmParams.gclid,
          fbclid: utmParams.fbclid,
          msclkid: utmParams.msclkid,
          isGoogleAds: isGoogleAds,
          widgetOpened: eventName === 'widget_opened' && manualWidgetOpened,
          autoOpened: eventName === 'widget_opened' && !manualWidgetOpened,
          widgetIsOpen: eventName === 'widget_opened',
          widgetState: eventName === 'widget_opened' ? 'open' : eventName === 'widget_closed' ? 'minimized' : undefined,
        },
      });

      var pingUrl = hostOrigin + '/api/new-live-chat';
      if (typeof fetch === 'function') {
        fetch(pingUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: pingPayload,
          keepalive: true,
          mode: 'cors',
        })
          .then(function (res) {
            return res && res.ok ? res.json() : null;
          })
          .then(function (data) {
            if (data && data.serverDateKeyEst) {
              try {
                localStorage.setItem('mph_visitor_date', data.serverDateKeyEst);
              } catch (e) {}
            }
          })
          .catch(function () {});
      } else if (navigator && typeof navigator.sendBeacon === 'function') {
        var blob = new Blob([pingPayload], { type: 'application/json' });
        navigator.sendBeacon(pingUrl, blob);
      }
    } catch (err) {}
  }

  // Lightweight Stay-Time Update & Guaranteed Exit Beacon (routed to Server RAM Buffer)
  function sendStayDurationPing(isExitEvent, isHiddenEvent, triggerReason, eventOverride) {
    if (!hostSessionId) return;
    try {
      var totalStaySecs = getActiveStayDurationSeconds();
      var visitStaySecs = getCurrentVisitStaySeconds();
      var isCurrentlyOnline = !isExitEvent && !isHiddenEvent && !document.hidden;
      var resolvedEvent =
        eventOverride ||
        (isExitEvent
          ? 'page_exit'
          : isHiddenEvent
            ? 'tab_hidden'
            : 'activity_checkpoint');
      var stayPayload = JSON.stringify({
        type: 'stay_ping',
        event: resolvedEvent,
        exitReason: triggerReason || (isExitEvent ? 'pagehide' : isHiddenEvent ? 'tab_hidden' : 'active'),
        isExit: Boolean(isExitEvent),
        isHidden: Boolean(isHiddenEvent),
        isOnline: isCurrentlyOnline,
        tabId: tabId,
        hasInteracted: hasInteracted,
        manualWidgetOpened: manualWidgetOpened,
        sessionId: hostSessionId,
        brand: brandHint,
        pageUrl: hostPageUrl,
        pageTitle: hostPageTitle,
        stayDurationSeconds: totalStaySecs,
        currentVisitStaySeconds: visitStaySecs,
      });

      var pingUrl = hostOrigin + '/api/new-live-chat';
      if (isExitEvent || isHiddenEvent) {
        if (typeof fetch === 'function') {
          fetch(pingUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: stayPayload,
            keepalive: true,
            credentials: 'omit',
            mode: 'cors',
          }).catch(function () {});
        } else if (navigator && typeof navigator.sendBeacon === 'function') {
          var blob = new Blob([stayPayload], { type: 'text/plain;charset=UTF-8' });
          navigator.sendBeacon(pingUrl, blob);
        }
        return;
      }

      if (typeof fetch === 'function') {
        fetch(pingUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: stayPayload,
          keepalive: true,
          credentials: 'omit',
          mode: 'cors',
        }).catch(function () {});
      } else if (navigator && typeof navigator.sendBeacon === 'function') {
        var fallbackBlob = new Blob([stayPayload], { type: 'text/plain;charset=UTF-8' });
        navigator.sendBeacon(pingUrl, fallbackBlob);
      }
    } catch (err) {}
  }

  // Fire immediately at 0ms on script execution (captures even 1-second visits)
  sendVisitorPing('page_load');

  function markVisitorInteracted() {
    hasInteracted = true;
    if (!interactionPingSent) {
      interactionPingSent = true;
      sendStayDurationPing(false, false, 'active', 'first_interaction');
    }
  }
  window.addEventListener('pointerdown', markVisitorInteracted, { once: true, passive: true });
  window.addEventListener('scroll', markVisitorInteracted, { once: true, passive: true });
  window.addEventListener('keydown', markVisitorInteracted, { once: true, passive: true });
  window.addEventListener('touchstart', markVisitorInteracted, { once: true, passive: true });

  var lastHidePingTs = 0;

  // Sparse 25s Active-Reader Checkpoint (keeps 35s online indicator accurate & protects against crash/network loss)
  // Hits only the 0.16ms Server RAM Buffer (zero direct MongoDB queries)
  setInterval(function () {
    if (!document.hidden && activeSliceStartMs) {
      sendStayDurationPing(false, false, 'active');
    }
  }, 25000);

  // Event-Driven Page Visibility API:
  // Pauses active timer & marks visitor offline/paused when tab is hidden; resumes when visible
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (exitBeaconSent) return;
      if (activeSliceStartMs) {
        var deltaMs = Math.max(0, getMonotonicMs() - activeSliceStartMs);
        accumulatedTabActiveMs += deltaMs;
        currentVisitActiveMs += deltaMs;
        activeSliceStartMs = 0;
      }
      var nowTs = getMonotonicMs();
      if (nowTs - lastHidePingTs >= 1000) {
        lastHidePingTs = nowTs;
        sendStayDurationPing(false, true, 'tab_hidden', 'tab_hidden');
      }
    } else {
      exitBeaconSent = false;
      activeSliceStartMs = getMonotonicMs();
      sendStayDurationPing(false, false, 'active', 'tab_visible');
    }
  });

  // Guaranteed Exit Beacon on tab close / navigation (captures exact duration even for 1s bounce)
  function handlePageExit(ev) {
    if (exitBeaconSent) return;
    exitBeaconSent = true;
    if (activeSliceStartMs) {
      var exitDeltaMs = Math.max(0, getMonotonicMs() - activeSliceStartMs);
      accumulatedTabActiveMs += exitDeltaMs;
      currentVisitActiveMs += exitDeltaMs;
      activeSliceStartMs = 0;
    }
    var reason = (ev && ev.type) ? ev.type : 'pagehide';
    sendStayDurationPing(true, true, reason, 'page_exit');
  }

  window.addEventListener('pagehide', function () { handlePageExit({ type: 'pagehide' }); });
  window.addEventListener('beforeunload', function () { handlePageExit({ type: 'beforeunload' }); });
  window.addEventListener('unload', function () { handlePageExit({ type: 'unload' }); });

  var queryParams = [];
  if (hostSessionId) queryParams.push('sessionId=' + encodeURIComponent(hostSessionId));
  if (hostPageUrl) queryParams.push('pageUrl=' + encodeURIComponent(hostPageUrl));
  if (hostPageTitle) queryParams.push('pageTitle=' + encodeURIComponent(hostPageTitle));
  if (hostReferrer) queryParams.push('ref=' + encodeURIComponent(hostReferrer));
  if (visitorTimeZone) queryParams.push('tz=' + encodeURIComponent(visitorTimeZone));
  if (brandHint) queryParams.push('brand=' + encodeURIComponent(brandHint));
  queryParams.push('trackVisitor=1');

  if (isPreviewHost) {
    queryParams.push('preview=1');
  }

  var queryString = queryParams.length > 0 ? '?' + queryParams.join('&') : '';
  var embedUrl = hostOrigin + '/embed/chat' + queryString;

  // Create isolated container
  var container = document.createElement('div');
  container.id = 'mph-live-chat-root';
  container.style.position = 'fixed';
  container.style.bottom = '24px';
  container.style.right = '24px';
  container.style.zIndex = '2147483647';
  container.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  // Determine initial persona immediately (default to Alex or read cached persona from localStorage)
  var currentPersona = 'alex';
  var currentName = 'Alex';
  try {
    var storedPersona = localStorage.getItem('mph_advisor_persona');
    var storedName = localStorage.getItem('mph_advisor_name');
    if (storedPersona) currentPersona = storedPersona;
    if (storedName) currentName = storedName;
  } catch (e) {}

  var isAlex = currentPersona === 'alex' || currentName === 'Alex';
  var initials = isAlex ? 'AL' : 'EM';
  var bgGradient = isAlex ? 'linear-gradient(135deg,#2563eb,#1d4ed8)' : 'linear-gradient(135deg,#f59e0b,#ea580c)';
  var badgeColor = isAlex ? '#60a5fa' : '#fbbf24';
  var badgeBg = isAlex ? 'rgba(37,99,235,0.2)' : 'rgba(245,158,11,0.18)';
  var badgeBorder = isAlex ? '1px solid rgba(96,165,250,0.3)' : '1px solid rgba(251,191,36,0.3)';
  var buttonBorder = isAlex ? '1px solid rgba(37, 99, 235, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)';
  var avatarGlow = isAlex ? '0 0 12px rgba(37,99,235,0.5)' : '0 0 12px rgba(245,158,11,0.5)';
  var alexImgUrl = hostOrigin ? (hostOrigin + '/Alex-Image.jpg') : '/Alex-Image.jpg';
  var initialAvatarContent = isAlex
    ? '<img src="' + alexImgUrl + '" alt="Alex" style="width:100%; height:100%; border-radius:9999px; object-fit:cover; display:block;" onerror="this.style.display=\'none\'" />'
    : '<span>' + initials + '</span>';

  // Launcher glow colour; replaced by the brand theme (see applyBrandTheme below).
  var launcherGlowRgb = '245, 158, 11';
  // A brand's own advisor (e.g. Studio: Michael), from /api/widget-theme. When set it always wins
  // over the shared advisor name the chat config reports (and over the name cached for this site).
  var brandAdvisor = null;

  function escapeAttr(value) {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function renderLauncherAdvisor(name, imgUrl) {
    button.setAttribute('aria-label', 'Open ' + name + ' Live Chat');
    var avatarEl = button.querySelector('[data-mph-avatar]');
    var nameEl = button.querySelector('[data-mph-name]');
    if (avatarEl) {
      avatarEl.innerHTML = '<img src="' + escapeAttr(imgUrl) + '" alt="' + escapeAttr(name) + '" style="width:100%; height:100%; border-radius:9999px; object-fit:cover; display:block;" onerror="this.style.display=\'none\'" />';
    }
    if (nameEl) nameEl.innerText = name;
  }

  // 1. Floating Launcher Button
  var button = document.createElement('button');
  button.id = 'mph-chat-launcher-btn';
  button.type = 'button';
  button.setAttribute('aria-label', 'Open ' + currentName + ' Live Chat');
  button.style.cssText = [
    'background: linear-gradient(135deg, #090D14 0%, #171E2C 100%) !important',
    'color: #ffffff !important',
    'border: ' + buttonBorder + ' !important',
    'border-radius: 9999px !important',
    'padding: 10px 18px 10px 12px !important',
    'box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35), 0 0 20px rgba(' + launcherGlowRgb + ', 0.25) !important',
    'cursor: pointer !important',
    'display: flex !important',
    'align-items: center !important',
    'gap: 12px !important',
    'transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important',
    'outline: none !important',
    '-webkit-appearance: none !important',
    'appearance: none !important',
    'user-select: none !important',
    'box-sizing: border-box !important',
  ].join(';');

  button.innerHTML = [
    '<div style="position:relative; width:40px; height:40px; flex-shrink:0;">',
    '  <div data-mph-avatar style="width:40px; height:40px; border-radius:9999px; background:' + bgGradient + '; display:flex; align-items:center; justify-content:center; color:#fff; font-weight:900; font-size:14px; box-shadow:' + avatarGlow + '; overflow:hidden;">',
    '    ' + initialAvatarContent,
    '  </div>',
    '  <span data-mph-dot style="position:absolute; bottom:-1px; right:-1px; width:11px; height:11px; background:#10b981; border:2px solid #090D14; border-radius:9999px; z-index:5; box-sizing:border-box;"></span>',
    '</div>',
    '<div style="display:flex; flex-direction:column; text-align:left;">',
    '  <div style="font-size:13px; font-weight:800; color:#ffffff; display:flex; align-items:center; gap:6px;">',
    '    <span data-mph-name>' + currentName + '</span> <span data-mph-badge style="font-size:10px; font-weight:700; color:' + badgeColor + '; background:' + badgeBg + '; padding:1px 6px; border-radius:9999px; border:' + badgeBorder + ';">Advisor</span>',
    '  </div>',
    '  <span data-mph-subtitle style="font-size:11px; color:#cbd5e1; opacity:0.9; font-weight:500;">Author Consultant • Online</span>',
    '</div>',
  ].join('');

  button.onmouseenter = function () {
    button.style.transform = 'scale(1.04)';
    button.style.boxShadow = '0 14px 40px rgba(0, 0, 0, 0.45), 0 0 25px rgba(' + launcherGlowRgb + ', 0.4)';
  };
  button.onmouseleave = function () {
    button.style.transform = 'scale(1)';
    button.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.35), 0 0 20px rgba(' + launcherGlowRgb + ', 0.25)';
  };

  // 2. Chat Window iFrame Container
  var chatFrameWrapper = document.createElement('div');
  chatFrameWrapper.id = 'mph-chat-frame-wrapper';
  chatFrameWrapper.style.cssText = [
    'display: none',
    'position: fixed',
    'bottom: 24px',
    'right: 24px',
    'width: 440px',
    'max-width: calc(100vw - 32px)',
    'height: 720px',
    'max-height: calc(100vh - 48px)',
    'border-radius: 24px !important',
    '-webkit-border-radius: 24px !important',
    'overflow: hidden !important',
    'background: #090D14 !important',
    'border: none !important',
    'outline: none !important',
    'box-shadow: 0 25px 60px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.08) !important',
    '-webkit-mask-image: -webkit-radial-gradient(white, black)',
    'mask-image: radial-gradient(white, black)',
    'isolation: isolate',
    'z-index: 2147483647',
    'transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
    'transform: translateY(20px) scale(0.96)',
    'opacity: 0',
    'box-sizing: border-box !important',
  ].join(';');

  // Close Float Button inside frame header
  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close chat window');
  closeBtn.style.cssText = [
    'position: absolute',
    'top: 14px',
    'right: 14px',
    'width: 32px',
    'height: 32px',
    'border-radius: 9999px !important',
    'background: rgba(15, 23, 42, 0.75) !important',
    'color: #ffffff !important',
    'border: 1px solid rgba(255, 255, 255, 0.2) !important',
    'cursor: pointer !important',
    'display: flex !important',
    'align-items: center !important',
    'justify-content: center !important',
    'font-size: 16px !important',
    'font-weight: 700 !important',
    'z-index: 10',
    'box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25) !important',
    'transition: background 0.2s',
    'outline: none !important',
    '-webkit-appearance: none !important',
    'appearance: none !important',
    'box-sizing: border-box !important',
  ].join(';');
  closeBtn.innerHTML = '✕';
  closeBtn.onmouseenter = function () {
    closeBtn.style.background = 'rgba(239, 68, 68, 0.9)';
  };
  closeBtn.onmouseleave = function () {
    closeBtn.style.background = 'rgba(15, 23, 42, 0.75)';
  };

  var iframe = document.createElement('iframe');
  iframe.src = embedUrl;
  iframe.style.cssText = [
    'width: 100% !important',
    'height: 100% !important',
    'border: none !important',
    'outline: none !important',
    'display: block !important',
    'background: #090D14 !important',
    'border-radius: 24px !important',
    '-webkit-border-radius: 24px !important',
    'overflow: hidden !important',
    'box-sizing: border-box !important',
  ].join(';');
  iframe.allow = 'microphone';

  // Listen for iframe readiness or status requests
  window.addEventListener('message', function (event) {
    if (!event || !event.data) return;
    if (event.data.type === 'MPH_CONFIG_LOADED') {
      if (brandAdvisor) {
        renderLauncherAdvisor(brandAdvisor.name, brandAdvisor.imgUrl);
        return;
      }
      var rawName = event.data.advisorName;
      var name = rawName && !/^(emma|jassica|jessica)$/i.test(String(rawName).trim()) ? rawName : DEFAULT_ADVISOR_NAME;
      var persona = DEFAULT_ADVISOR_PERSONA;
      try {
        localStorage.setItem('mph_advisor_persona', persona);
        localStorage.setItem('mph_advisor_name', name);
      } catch (e) {}

      var initialsNow = String(name).slice(0, 2).toUpperCase();
      var isAlexNow = persona === 'alex' || /^alex$/i.test(String(name).trim());
      var bgGradientNow = 'linear-gradient(135deg,#2563eb,#1d4ed8)';
      var badgeColorNow = '#60a5fa';
      var badgeBgNow = 'rgba(37,99,235,0.2)';
      var badgeBorderNow = '1px solid rgba(96,165,250,0.3)';
      var buttonBorderNow = '1px solid rgba(37, 99, 235, 0.4)';
      var avatarGlowNow = '0 0 12px rgba(37,99,235,0.5)';

      button.setAttribute('aria-label', 'Open ' + name + ' Live Chat');
      button.style.setProperty('border', buttonBorderNow, 'important');

      var avatarEl = button.querySelector('[data-mph-avatar]');
      var nameEl = button.querySelector('[data-mph-name]');
      var badgeEl = button.querySelector('[data-mph-badge]');

      if (avatarEl) {
        avatarEl.style.background = bgGradientNow;
        avatarEl.style.boxShadow = avatarGlowNow;
        if (isAlexNow) {
          avatarEl.innerHTML = '<img src="' + alexImgUrl + '" alt="Alex" style="width:100%; height:100%; border-radius:9999px; object-fit:cover; display:block;" onerror="this.style.display=\'none\'" />';
        } else {
          avatarEl.innerHTML = '<span>' + initialsNow + '</span>';
        }
      }
      if (nameEl) {
        nameEl.innerText = name;
      }
      if (badgeEl) {
        badgeEl.style.color = badgeColorNow;
        badgeEl.style.background = badgeBgNow;
        badgeEl.style.border = badgeBorderNow;
      }
    }

    if (event.data.type === 'MPH_CHAT_READY' || event.data.type === 'MPH_REQUEST_STATUS') {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage(
          { type: chatFrameWrapper.style.display === 'block' ? 'MPH_WIDGET_OPENED' : 'MPH_WIDGET_MINIMIZED' },
          '*'
        );
      }
    }

    // Auto-open modal/wrapper whenever an incoming message or inactivity check arrives from Alex
    if (event.data.type === 'MPH_OPEN_POPUP' || event.data.type === 'MPH_INCOMING_MESSAGE') {
      if (chatFrameWrapper.style.display !== 'block') {
        openChat();
      }
    }

    if (event.data.type === 'MPH_CLEAR_SESSION') {
      try {
        localStorage.removeItem('mph_visitor_sid');
      } catch (e) {}
    }
  });

  iframe.onload = function () {
    try {
      if (chatFrameWrapper.style.display === 'block' && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'MPH_WIDGET_OPENED' }, '*');
      }
    } catch (e) {}
  };

  chatFrameWrapper.appendChild(closeBtn);
  chatFrameWrapper.appendChild(iframe);

  function openChat(isManualClick) {
    if (isManualClick) {
      manualWidgetOpened = true;
      hasInteracted = true;
    }
    try {
      sessionStorage.removeItem('mph_chat_minimized');
    } catch (e) {}
    button.style.display = 'none';
    chatFrameWrapper.style.display = 'block';
    sendVisitorPing('widget_opened');
    // Smooth fade in
    setTimeout(function () {
      chatFrameWrapper.style.opacity = '1';
      chatFrameWrapper.style.transform = 'translateY(0) scale(1)';
    }, 20);

    // Notify iframe that chat window has visibly opened
    try {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'MPH_WIDGET_OPENED' }, '*');
        setTimeout(function () {
          try {
            iframe.contentWindow.postMessage({ type: 'MPH_WIDGET_OPENED' }, '*');
          } catch (e) {}
        }, 120);
      }
    } catch (e) {}
  }

  function closeChat() {
    chatFrameWrapper.style.opacity = '0';
    chatFrameWrapper.style.transform = 'translateY(20px) scale(0.96)';
    try {
      sessionStorage.setItem('mph_chat_minimized', 'true');
    } catch (e) {}
    sendVisitorPing('widget_closed');
    try {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'MPH_WIDGET_MINIMIZED' }, '*');
      }
    } catch (e) {}
    setTimeout(function () {
      chatFrameWrapper.style.display = 'none';
      button.style.display = 'flex';
    }, 250);
  }

  button.onclick = function () {
    openChat(true);
  };
  closeBtn.onclick = closeChat;

  // Brand theme: the launcher and frame take the colours of the site's brand (from the brand
  // registry via /api/widget-theme). MPH sites show the launcher at once in the default colours;
  // other brands keep it hidden until their colours arrive (max 1.5 s, then the defaults show).
  function applyBrandTheme(data) {
    var theme = data && data.theme;
    if (!theme) return;
    launcherGlowRgb = theme.glowRgb || launcherGlowRgb;
    button.style.setProperty('background', 'linear-gradient(135deg, ' + theme.launcherFrom + ' 0%, ' + theme.launcherTo + ' 100%)', 'important');
    button.style.setProperty('box-shadow', '0 10px 30px rgba(0, 0, 0, 0.35), 0 0 20px rgba(' + launcherGlowRgb + ', 0.25)', 'important');
    var dotEl = button.querySelector('[data-mph-dot]');
    if (dotEl) dotEl.style.borderColor = theme.launcherFrom;
    var subtitleEl = button.querySelector('[data-mph-subtitle]');
    if (subtitleEl && data.subtitle) subtitleEl.innerText = data.subtitle;
    chatFrameWrapper.style.setProperty('background', theme.shellBg, 'important');
    iframe.style.setProperty('background', theme.shellBg, 'important');
    if (data.advisor && data.advisor.name && data.advisor.avatarSrc) {
      brandAdvisor = {
        name: String(data.advisor.name),
        imgUrl: hostOrigin ? hostOrigin + data.advisor.avatarSrc : data.advisor.avatarSrc,
      };
      renderLauncherAdvisor(brandAdvisor.name, brandAdvisor.imgUrl);
    }
  }

  var waitForTheme = Boolean(brandHint) && brandHint !== 'mph';
  if (waitForTheme) button.style.visibility = 'hidden';
  function revealLauncher() {
    button.style.visibility = '';
  }
  var themeFallbackTimer = waitForTheme ? setTimeout(revealLauncher, 1500) : null;

  try {
    var themeParams = [];
    if (brandHint) themeParams.push('brand=' + encodeURIComponent(brandHint));
    if (hostPageUrl) themeParams.push('pageUrl=' + encodeURIComponent(hostPageUrl));
    fetch(hostOrigin + '/api/widget-theme' + (themeParams.length ? '?' + themeParams.join('&') : ''))
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        applyBrandTheme(data);
      })
      .catch(function () {})
      .then(function () {
        if (themeFallbackTimer) clearTimeout(themeFallbackTimer);
        revealLauncher();
      });
  } catch (e) {
    revealLauncher();
  }

  container.appendChild(button);
  container.appendChild(chatFrameWrapper);

  // Auto-pop up: open chat window automatically after a short, natural delay
  var autoOpenDisabled = currentScript && currentScript.getAttribute('data-auto-open') === 'false';
  var autoOpenDelay = parseInt((currentScript && currentScript.getAttribute('data-delay')) || '1800', 10);

  function triggerAutoOpen() {
    if (!autoOpenDisabled) {
      setTimeout(function () {
        openChat(false);
      }, autoOpenDelay);
    }
  }

  triggerAutoOpen();

  // Attach to DOM
  if (document.body) {
    document.body.appendChild(container);
  } else {
    window.addEventListener('DOMContentLoaded', function () {
      document.body.appendChild(container);
    });
  }
})();

