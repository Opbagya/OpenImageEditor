(function () {
  var cfg = window.OIE_CONFIG || {};
  var repo = cfg.githubRepo || 'Opbagya/OpenImageEditor';

  // GitHub links
  var repoUrl = 'https://github.com/' + repo;
  document.querySelectorAll('[data-gh-repo]').forEach(function (el) {
    el.setAttribute('href', repoUrl);
  });

  // Highlight visitor's detected OS box (Mac or Windows)
  var detectedOs = document.documentElement.dataset.os || 'mac';
  var osBox = document.querySelector('[data-os-card="' + detectedOs + '"]');
  if (osBox) osBox.classList.add('highlighted');

  // Theme toggle
  var themeBtn = document.querySelector('[data-theme-toggle]');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var root = document.documentElement;
      var current = root.dataset.theme;
      if (!current) {
        current = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      var next = current === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('oie-theme', next); } catch (e) {}
    });
  }

  // Demo Stage Tabs
  var tabs = document.querySelectorAll('[data-reel-src]');
  var reelImg = document.querySelector('[data-reel-img]');
  var reelCap = document.querySelector('[data-reel-caption]');
  if (tabs.length && reelImg) {
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) { t.setAttribute('aria-selected', 'false'); });
        tab.setAttribute('aria-selected', 'true');
        var src = tab.getAttribute('data-reel-src');
        var cap = tab.getAttribute('data-reel-cap') || '';
        reelImg.style.opacity = '0.45';
        setTimeout(function () {
          reelImg.src = src;
          reelImg.style.opacity = '1';
        }, 80);
        if (reelCap) reelCap.textContent = cap;
      });
    });
  }

  // Copy command buttons
  document.querySelectorAll('[data-copy-value]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-copy-value') || '';
      if (navigator.clipboard && val) {
        navigator.clipboard.writeText(val).catch(function () {});
      }
      var orig = btn.textContent;
      btn.textContent = 'Copied';
      btn.style.color = 'var(--safe)';
      btn.style.borderColor = 'var(--safe)';
      setTimeout(function () {
        btn.textContent = orig;
        btn.style.color = '';
        btn.style.borderColor = '';
      }, 1400);
    });
  });

  // ─── Watch Video modal ────────────────────────────────────────────────────
  var filmModal = document.querySelector('[data-film-modal]');
  var filmFrame = document.querySelector('[data-film-frame]');
  var closeFilmBtn = document.querySelector('[data-close-film]');
  if (filmModal && filmFrame) {
    var drivePreviewUrl = cfg.driveVideoPreviewUrl || '';
    document.querySelectorAll('[data-open-film]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (drivePreviewUrl) {
          filmFrame.innerHTML = '<iframe src="' + drivePreviewUrl + '" allow="autoplay; fullscreen" allowfullscreen title="OpenImageEditor Demo Video"></iframe>';
        } else {
          filmFrame.innerHTML = '<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#c8c8cf;padding:24px;text-align:center;gap:10px;"><strong style="font-size:15px;">Demo video link pending</strong></div>';
        }
        if (filmModal.showModal) filmModal.showModal();
      });
    });
    var closeFilm = function () { filmFrame.innerHTML = ''; filmModal.close(); };
    if (closeFilmBtn) closeFilmBtn.addEventListener('click', closeFilm);
    filmModal.addEventListener('click', function (e) { if (e.target === filmModal) closeFilm(); });
  }

  // ─── Before / After Slider ────────────────────────────────────────────────
  document.querySelectorAll('[data-compare]').forEach(function (box) {
    var dragging = false;
    var updatePos = function (clientX) {
      var rect = box.getBoundingClientRect();
      if (!rect.width) return;
      var pct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
      box.style.setProperty('--pos', pct.toFixed(1) + '%');
    };
    box.addEventListener('pointerdown', function (e) {
      dragging = true;
      if (box.setPointerCapture) box.setPointerCapture(e.pointerId);
      updatePos(e.clientX);
    });
    box.addEventListener('pointermove', function (e) { if (dragging) updatePos(e.clientX); });
    box.addEventListener('pointerup', function () { dragging = false; });
    box.addEventListener('pointercancel', function () { dragging = false; });
  });

  // ─── Contact modal ────────────────────────────────────────────────────────
  var contactModal = document.querySelector('[data-contact-modal]');
  var closeContactBtn = document.querySelector('[data-close-contact]');
  var linkedinLink = document.querySelector('[data-linkedin-link]');
  var linkedinLabel = document.querySelector('[data-linkedin-label]');
  var linkedinScriptLoaded = false;
  if (contactModal) {
    var liUrl = cfg.linkedinUrl || 'https://www.linkedin.com/in/onkar-bagimani';
    if (linkedinLink) linkedinLink.setAttribute('href', liUrl);
    if (linkedinLabel) linkedinLabel.textContent = liUrl.replace(/^https?:\/\/(www\.)?/, '');
    document.querySelectorAll('[data-open-contact]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var badge = contactModal.querySelector('.LI-profile-badge');
        if (badge) {
          var isDark = document.documentElement.dataset.theme === 'dark' ||
            (!document.documentElement.dataset.theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
          badge.setAttribute('data-theme', isDark ? 'dark' : 'light');
        }
        if (!linkedinScriptLoaded) {
          linkedinScriptLoaded = true;
          var s = document.createElement('script');
          s.src = 'https://platform.linkedin.com/badges/js/profile.js';
          s.async = true; s.defer = true;
          document.body.appendChild(s);
        }
        if (contactModal.showModal) contactModal.showModal();
      });
    });
    if (closeContactBtn) closeContactBtn.addEventListener('click', function () { contactModal.close(); });
    contactModal.addEventListener('click', function (e) { if (e.target === contactModal) contactModal.close(); });
  }

  // ─── Google Auth Gate ─────────────────────────────────────────────────────
  var authState = { loggedIn: false, email: '', name: '', picture: '', checked: false };

  function checkSession(cb) {
    if (authState.checked) { cb(authState); return; }
    fetch('/api/auth/session')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        authState = { loggedIn: d.loggedIn, email: d.email || '', name: d.name || '', picture: d.picture || '', checked: true };
        cb(authState);
      })
      .catch(function () {
        authState = { loggedIn: false, email: '', name: '', picture: '', checked: true };
        cb(authState);
      });
  }

  function updateNavUser(state) {
    var userChip = document.querySelector('[data-user-chip]');
    var signInBtn = document.querySelector('[data-signin-nav]');
    if (!userChip || !signInBtn) return;
    if (state.loggedIn) {
      signInBtn.style.display = 'none';
      userChip.style.display = 'flex';
      var avatar = userChip.querySelector('[data-user-avatar]');
      var email = userChip.querySelector('[data-user-email]');
      if (avatar) {
        avatar.textContent = '';
        if (state.picture && /^https:\/\//i.test(state.picture)) {
          avatar.style.background = 'transparent';
          var avatarImg = document.createElement('img');
          avatarImg.src = state.picture;
          avatarImg.alt = state.name || 'User';
          avatarImg.width = 26;
          avatarImg.height = 26;
          avatarImg.referrerPolicy = 'no-referrer';
          avatarImg.style.cssText = 'width:26px;height:26px;border-radius:50%;object-fit:cover;display:block;';
          avatar.appendChild(avatarImg);
        } else {
          avatar.style.background = 'var(--accent)';
          avatar.textContent = (state.email[0] || '?').toUpperCase();
        }
      }
      if (email) email.textContent = state.name || state.email;
    } else {
      signInBtn.style.display = '';
      userChip.style.display = 'none';
    }
  }

  // ─── Sign-in page + Google OAuth (secretless redirect flow) ───────────────
  var loginModal = document.querySelector('[data-login-modal]');
  var loginNextUrl = '/studio/';
  var authPopup = null;
  var authPopupTimer = null;

  function loginErrorEl() {
    return document.querySelector('[data-login-error]');
  }

  function showLoginError(message) {
    var el = loginErrorEl();
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }

  function clearLoginError() {
    var el = loginErrorEl();
    if (!el) return;
    el.textContent = '';
    el.hidden = true;
  }

  function setLoginLoading(loading) {
    var el = document.querySelector('[data-login-loading]');
    if (el) el.hidden = !loading;
  }

  function safeNext(value) {
    var next = String(value || '/studio/');
    if (next.indexOf('./') === 0) next = '/' + next.slice(2);
    if (next === '/studio' || next === '/studio/' || next === '/studio/index.html') return '/studio/';
    if (next === '/#downloads' || next === '/index.html#downloads') return next;
    if (/^\/downloads\/[A-Za-z0-9][A-Za-z0-9._-]*\.(zip|dmg)$/i.test(next)) return next;
    return '/studio/';
  }

  function stopPopupWatch() {
    if (authPopupTimer) {
      window.clearInterval(authPopupTimer);
      authPopupTimer = null;
    }
    authPopup = null;
  }

  function startGoogleLogin() {
    var next = safeNext(loginNextUrl);
    var url = '/api/auth/google-implicit?next=' + encodeURIComponent(next);

    clearLoginError();
    setLoginLoading(true);

    var popup = window.open(url, 'oie-google-login', 'popup=yes,width=520,height=680');
    if (!popup) {
      // Popup blocked: use the same flow as a full-page redirect.
      window.location.href = url;
      return;
    }

    authPopup = popup;
    try { popup.focus(); } catch (e) {}

    if (authPopupTimer) window.clearInterval(authPopupTimer);
    authPopupTimer = window.setInterval(function () {
      if (!authPopup || authPopup.closed) {
        stopPopupWatch();
        setLoginLoading(false);
        return;
      }

      // Some browsers sever window.opener across Google's domain. Polling the
      // session makes the popup flow work even when postMessage cannot.
      fetch('/api/auth/session', { cache: 'no-store' })
        .then(function (response) { return response.json(); })
        .then(function (data) {
          if (data && data.loggedIn) {
            var next = safeNext(loginNextUrl);
            try { authPopup.close(); } catch (e) {}
            stopPopupWatch();
            window.location.href = next;
          }
        })
        .catch(function () {});
    }, 1200);
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    if (!event.data) return;

    if (event.data.type === 'oie-auth-failed') {
      stopPopupWatch();
      setLoginLoading(false);
      showLoginError(event.data.message || 'Google sign-in did not finish. Please try again.');
      return;
    }

    if (event.data.type !== 'oie-auth-success') return;

    var next = safeNext(event.data.next || loginNextUrl);
    if (authPopup) {
      try { authPopup.close(); } catch (e) {}
    }
    stopPopupWatch();
    window.location.href = next;
  });

  function applyLoginContext(next) {
    var title = document.querySelector('[data-login-title]');
    var sub = document.querySelector('[data-login-sub]');
    if (!title || !sub) return;

    var value = String(next || '');
    if (value.indexOf('/downloads/') !== -1) {
      title.textContent = 'Download OpenImageEditor.';
      sub.textContent = 'Sign in with Google to save your spot — or skip straight to the download.';
    } else {
      title.textContent = 'Open your studio.';
      sub.textContent = 'Sign in with Google to save your spot — or skip and keep editing.';
    }
  }

  function openLoginModal(next) {
    loginNextUrl = next || '/studio/';
    applyLoginContext(loginNextUrl);
    clearLoginError();
    setLoginLoading(false);

    var slot = document.querySelector('[data-google-btn]');
    var fallback = document.querySelector('[data-google-login]');
    if (slot) slot.hidden = true;
    if (fallback) fallback.hidden = false;

    if (loginModal && loginModal.showModal) loginModal.showModal();
  }

  function closeLoginModal() {
    setLoginLoading(false);
    stopPopupWatch();
    if (loginModal) loginModal.close();
  }

  // Absolute same-origin path for the post-login destination.
  function destination(href) {
    try { return new URL(href, window.location.href).pathname; }
    catch (e) { return '/studio/'; }
  }

  function goTo(next) {
    window.location.href = safeNext(next);
  }

  if (loginModal) {
    var closeLoginBtn = loginModal.querySelector('[data-close-login]');
    var googleFallbackBtn = loginModal.querySelector('[data-google-login]');
    var skipLoginBtn = loginModal.querySelector('[data-skip-login]');

    if (closeLoginBtn) closeLoginBtn.addEventListener('click', closeLoginModal);
    loginModal.addEventListener('click', function (e) { if (e.target === loginModal) closeLoginModal(); });
    loginModal.addEventListener('close', function () { setLoginLoading(false); stopPopupWatch(); });

    if (googleFallbackBtn) {
      googleFallbackBtn.addEventListener('click', startGoogleLogin);
    }

    // Skipping is a first-class path, not an escape hatch.
    if (skipLoginBtn) {
      skipLoginBtn.addEventListener('click', function () {
        var next = loginNextUrl;
        closeLoginModal();
        goTo(next);
      });
    }
  }

  // "Open Web App": signed-in visitors go straight in; everyone else gets the
  // optional sign-in box and can skip it.
  document.querySelectorAll('[data-open-webapp]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      checkSession(function (state) {
        if (state.loggedIn) goTo('/studio/');
        else openLoginModal('/studio/');
      });
    });
  });

  // Downloads: same optional box, and skipping downloads immediately.
  document.querySelectorAll('[data-gated-download]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var href = el.getAttribute('data-download-href') || el.getAttribute('href') || '#';
      var target = destination(href);
      checkSession(function (state) {
        if (state.loggedIn) goTo(target);
        else openLoginModal(target);
      });
    });
  });

  // Copying an install command never requires an account.
  document.querySelectorAll('[data-gated-copy]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var val = btn.getAttribute('data-copy-value') || '';
      if (navigator.clipboard && val) navigator.clipboard.writeText(val).catch(function () {});
      var orig = btn.textContent;
      btn.textContent = 'Copied';
      btn.style.color = 'var(--safe)';
      setTimeout(function () { btn.textContent = orig; btn.style.color = ''; }, 1400);
    });
  });

  // Logout button
  document.querySelectorAll('[data-logout]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      window.location.href = '/api/auth/logout';
    });
  });

  // On load: check session, update nav, handle OAuth return errors
  checkSession(function (state) {
    updateNavUser(state);

    var params = new URLSearchParams(window.location.search);
    var auth = params.get('auth');
    var nextParam = params.get('next') || '/studio/';

    var cleanAuthUrl = function () {
      try {
        var clean = new URL(window.location.href);
        clean.searchParams.delete('auth');
        clean.searchParams.delete('next');
        window.history.replaceState({}, '', clean);
      } catch (e) {}
    };

    if (auth === 'required') {
      openLoginModal(nextParam);
      cleanAuthUrl();
      return;
    }

    if (auth === 'failed' || auth === 'unconfigured') {
      var message = auth === 'unconfigured'
        ? 'Google sign-in is not configured on the server yet.'
        : 'Google sign-in did not finish. Please try again.';

      var banner = document.querySelector('[data-auth-error]');
      if (banner) {
        banner.textContent = message;
        banner.style.display = 'block';
      }

      openLoginModal(nextParam);
      showLoginError(message);
      cleanAuthUrl();
    }
  });

})();
