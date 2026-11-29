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
        if (state.picture) {
          avatar.innerHTML = '<img src="' + state.picture + '" alt="' + state.name + '" width="22" height="22" style="border-radius:50%;object-fit:cover;">';
        } else {
          avatar.textContent = (state.email[0] || '?').toUpperCase();
        }
      }
      if (email) email.textContent = state.name || state.email;
    } else {
      signInBtn.style.display = '';
      userChip.style.display = 'none';
    }
  }

  // Login modal
  var loginModal = document.querySelector('[data-login-modal]');
  var loginNextUrl = '/studio/';

  function openLoginModal(next) {
    loginNextUrl = next || '/studio/';
    if (loginModal && loginModal.showModal) loginModal.showModal();
  }

  function closeLoginModal() {
    if (loginModal) loginModal.close();
  }

  if (loginModal) {
    var closeLoginBtn = loginModal.querySelector('[data-close-login]');
    var googleLoginBtn = loginModal.querySelector('[data-google-login]');

    if (closeLoginBtn) closeLoginBtn.addEventListener('click', closeLoginModal);
    loginModal.addEventListener('click', function (e) { if (e.target === loginModal) closeLoginModal(); });

    if (googleLoginBtn) {
      googleLoginBtn.addEventListener('click', function () {
        var next = encodeURIComponent(loginNextUrl);
        window.location.href = '/api/auth/google?next=' + next;
      });
    }
  }

  // Gate: "Open Web App" buttons → require login
  document.querySelectorAll('[data-open-webapp]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      checkSession(function (state) {
        if (state.loggedIn) {
          window.location.href = './studio/';
        } else {
          openLoginModal('/studio/');
        }
      });
    });
  });

  // Gate: download buttons → require login
  document.querySelectorAll('[data-gated-download]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var href = el.getAttribute('data-download-href') || el.getAttribute('href') || '#';
      checkSession(function (state) {
        if (state.loggedIn) {
          window.location.href = href;
        } else {
          openLoginModal(href);
        }
      });
    });
  });

  // Gate: copy install command → require login
  document.querySelectorAll('[data-gated-copy]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var val = btn.getAttribute('data-copy-value') || '';
      checkSession(function (state) {
        if (state.loggedIn) {
          if (navigator.clipboard && val) navigator.clipboard.writeText(val).catch(function () {});
          var orig = btn.textContent;
          btn.textContent = 'Copied';
          btn.style.color = 'var(--safe)';
          setTimeout(function () { btn.textContent = orig; btn.style.color = ''; }, 1400);
        } else {
          openLoginModal(window.location.pathname + '#downloads');
        }
      });
    });
  });

  // Logout button
  document.querySelectorAll('[data-logout]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      window.location.href = '/api/auth/logout';
    });
  });

  // On load: check session, update nav, handle ?auth=failed
  checkSession(function (state) {
    updateNavUser(state);
    // Show error if OAuth failed
    if (window.location.search.includes('auth=failed')) {
      var msg = document.querySelector('[data-auth-error]');
      if (msg) msg.style.display = 'block';
    }
  });

})();
