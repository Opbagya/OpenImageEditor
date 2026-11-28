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
      try {
        localStorage.setItem('oie-theme', next);
      } catch (e) {}
    });
  }

  // Demo Stage Tabs (no zoom modal)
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

  // Watch Video modal (lazy-loads Google Drive preview iframe only when opened)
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
          filmFrame.innerHTML = '<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#c8c8cf;padding:24px;text-align:center;gap:10px;"><strong style="font-size:15px;">Demo video link pending</strong><span style="font-size:13px;color:#a3a3ad;max-width:42ch;">Upload OpenImageEditor.mp4 to Google Drive and paste the share link to stream it directly here.</span></div>';
        }
        if (filmModal.showModal) filmModal.showModal();
      });
    });
    var closeFilm = function () {
      filmFrame.innerHTML = '';
      filmModal.close();
    };
    if (closeFilmBtn) closeFilmBtn.addEventListener('click', closeFilm);
    filmModal.addEventListener('click', function (e) {
      if (e.target === filmModal) closeFilm();
    });
  }

  // Interactive Before / After Vertical Slider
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
    box.addEventListener('pointermove', function (e) {
      if (dragging) updatePos(e.clientX);
    });
    box.addEventListener('pointerup', function () { dragging = false; });
    box.addEventListener('pointercancel', function () { dragging = false; });
  });

  // Contact modal (LinkedIn only rendered/shown when user opens Contact)
  var contactModal = document.querySelector('[data-contact-modal]');
  var closeContactBtn = document.querySelector('[data-close-contact]');
  var linkedinLink = document.querySelector('[data-linkedin-link]');
  var linkedinLabel = document.querySelector('[data-linkedin-label]');
  var linkedinScriptLoaded = false;
  if (contactModal) {
    var liUrl = cfg.linkedinUrl || 'https://www.linkedin.com/in/onkar-bagimani';
    if (linkedinLink) linkedinLink.setAttribute('href', liUrl);
    if (linkedinLabel) {
      linkedinLabel.textContent = liUrl.replace(/^https?:\/\/(www\.)?/, '');
    }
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
          s.async = true;
          s.defer = true;
          document.body.appendChild(s);
        }
        if (contactModal.showModal) contactModal.showModal();
      });
    });
    if (closeContactBtn) closeContactBtn.addEventListener('click', function () { contactModal.close(); });
    contactModal.addEventListener('click', function (e) {
      if (e.target === contactModal) contactModal.close();
    });
  }
})();
