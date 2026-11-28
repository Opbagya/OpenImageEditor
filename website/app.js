(function () {
  var cfg = window.OIE_CONFIG || {};
  var repo = cfg.githubRepo || 'Opbagya/OpenImageEditor';

  // Wire GitHub links
  var repoUrl = 'https://github.com/' + repo;
  document.querySelectorAll('[data-gh-repo]').forEach(function (el) {
    el.setAttribute('href', repoUrl);
  });

  // Populate SHA-256 checksums
  if (cfg.sha256) {
    document.querySelectorAll('[data-hash]').forEach(function (el) {
      var key = el.getAttribute('data-hash');
      if (cfg.sha256[key]) {
        el.textContent = 'SHA-256: ' + cfg.sha256[key];
      }
    });
  }

  // Highlight visitor's detected OS card
  var detectedOs = document.documentElement.dataset.os || 'mac';
  var osCard = document.querySelector('[data-os-card="' + detectedOs + '"]');
  if (osCard) osCard.classList.add('highlighted');

  // Light / Dark theme toggle
  var themeBtn = document.querySelector('[data-theme-toggle]');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var root = document.documentElement;
      var current = root.dataset.theme || 'dark';
      var next = current === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try {
        localStorage.setItem('oie-theme', next);
      } catch (e) {}
    });
  }

  // Interactive Demo Reel switcher
  var reelTabs = document.querySelectorAll('[data-reel-src]');
  var reelImg = document.querySelector('[data-reel-img]');
  var reelCap = document.querySelector('[data-reel-caption]');
  var reelFrame = document.querySelector('.reel-frame');
  if (reelTabs.length && reelImg) {
    reelTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        reelTabs.forEach(function (t) { t.classList.remove('active'); });
        tab.classList.add('active');
        var src = tab.getAttribute('data-reel-src');
        var cap = tab.getAttribute('data-reel-cap') || '';
        reelImg.style.opacity = '0.35';
        setTimeout(function () {
          reelImg.src = src;
          reelImg.style.opacity = '1';
        }, 90);
        if (reelCap) reelCap.textContent = cap;
        if (reelFrame) {
          reelFrame.setAttribute('data-zoom-src', src);
          reelFrame.setAttribute('data-zoom-title', cap);
        }
      });
    });
  }

  // Lightbox preview for feature screenshots
  var dialog = document.querySelector('[data-lightbox]');
  if (dialog) {
    var lbTitle = dialog.querySelector('[data-lb-title]');
    var lbImg = dialog.querySelector('[data-lb-img]');
    var lbClose = dialog.querySelector('[data-lb-close]');

    document.querySelectorAll('[data-zoom-src]').forEach(function (el) {
      el.addEventListener('click', function () {
        lbImg.src = el.getAttribute('data-zoom-src');
        lbTitle.textContent = el.getAttribute('data-zoom-title') || 'Feature preview';
        if (dialog.showModal) dialog.showModal();
      });
    });

    if (lbClose) lbClose.addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });
  }

  // Copy buttons for OS install commands
  document.querySelectorAll('[data-copy-value]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-copy-value') || '';
      if (navigator.clipboard && val) {
        navigator.clipboard.writeText(val).catch(function () {});
      }
      var orig = btn.textContent;
      btn.textContent = 'Copied!';
      btn.style.color = 'var(--safe)';
      btn.style.borderColor = 'var(--safe)';
      setTimeout(function () {
        btn.textContent = orig;
        btn.style.color = '';
        btn.style.borderColor = '';
      }, 1500);
    });
  });

  // Mobile PWA / Home Screen Shortcut Installer (iOS & Android)
  var deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  var installModal = document.querySelector('[data-install-modal]');
  if (installModal) {
    var imTitle = installModal.querySelector('[data-im-title]');
    var imDesc = installModal.querySelector('[data-im-desc]');
    var imSteps = installModal.querySelector('[data-im-steps]');
    var imClose = installModal.querySelector('[data-im-close]');
    var imDone = installModal.querySelector('[data-im-done]');

    var showInstallGuide = function (platform) {
      if (platform === 'ios') {
        imTitle.textContent = 'Install on iPhone & iPad';
        imDesc.textContent = 'Add OpenImageEditor directly to your Home Screen as a standalone offline app:';
        imSteps.innerHTML =
          '<li>Tap <strong>Open Web Studio</strong> below in Safari.</li>' +
          '<li>Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom/top bar.</li>' +
          '<li>Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>';
      } else {
        imTitle.textContent = 'Install on Android';
        imDesc.textContent = 'Install OpenImageEditor to your home screen for instant offline access:';
        imSteps.innerHTML =
          '<li>Tap <strong>Open Web Studio</strong> below in Chrome.</li>' +
          '<li>Tap the <strong>⋮ Menu</strong> button in the top-right corner.</li>' +
          '<li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>';
      }
      if (installModal.showModal) installModal.showModal();
    };

    document.querySelectorAll('[data-mobile-install]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var platform = btn.getAttribute('data-mobile-install');
        if (platform === 'android' && deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          deferredInstallPrompt.userChoice.then(function () {
            deferredInstallPrompt = null;
          }).catch(function () {});
          return;
        }
        showInstallGuide(platform);
      });
    });

    if (imClose) imClose.addEventListener('click', function () { installModal.close(); });
    if (imDone) imDone.addEventListener('click', function () { installModal.close(); });
    installModal.addEventListener('click', function (e) {
      if (e.target === installModal) installModal.close();
    });
  }
})();
