(function () {
  var cfg = window.OIE_CONFIG || {};
  var repo = cfg.githubRepo || 'Opbagya/OpenImageEditor';

  // Wire GitHub links centrally from config.js
  var repoUrl = 'https://github.com/' + repo;
  var releaseUrl = repoUrl + '/releases/latest';
  document.querySelectorAll('[data-gh-repo]').forEach(function (el) {
    el.setAttribute('href', repoUrl);
  });
  document.querySelectorAll('[data-gh-releases]').forEach(function (el) {
    el.setAttribute('href', releaseUrl);
  });

  // Populate full SHA-256 strings when available
  if (cfg.sha256) {
    document.querySelectorAll('[data-hash]').forEach(function (el) {
      var key = el.getAttribute('data-hash');
      if (cfg.sha256[key]) {
        el.textContent = 'SHA-256: ' + cfg.sha256[key];
      }
    });
  }

  // Highlight visitor's detected OS card & update hero Download button
  var detectedOs = document.documentElement.dataset.os || 'mac';
  var osCard = document.querySelector('[data-os-card="' + detectedOs + '"]');
  if (osCard) osCard.classList.add('highlighted');

  var dlBtn = document.querySelector('[data-primary-dl]');
  var dlLabel = document.querySelector('[data-primary-dl-label]');
  if (dlBtn && dlLabel) {
    dlLabel.textContent = 'Download';
    dlBtn.setAttribute('href', '#downloads');
    dlBtn.removeAttribute('download');
  }

  // Light / Dark theme toggle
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

  // Hero command switcher + copy button
  var cmdBar = document.querySelector('[data-cmd-bar]');
  if (cmdBar) {
    var pick = cmdBar.querySelector('.cmd-pick');
    var labelEl = cmdBar.querySelector('[data-cmd-label]');
    var codeEl = cmdBar.querySelector('[data-cmd-text]');
    var copyBtn = cmdBar.querySelector('[data-copy-btn]');

    pick.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = cmdBar.classList.toggle('open');
      pick.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    cmdBar.querySelectorAll('.cmd-menu button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        labelEl.textContent = btn.getAttribute('data-label') || 'Run';
        codeEl.textContent = btn.getAttribute('data-cmd') || '';
        cmdBar.classList.remove('open');
        pick.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('click', function () {
      cmdBar.classList.remove('open');
      pick.setAttribute('aria-expanded', 'false');
    });

    copyBtn.addEventListener('click', function () {
      var text = codeEl.textContent || '';
      if (navigator.clipboard && text) {
        navigator.clipboard.writeText(text).catch(function () {});
      }
      copyBtn.style.color = 'var(--safe)';
      setTimeout(function () {
        copyBtn.style.color = '';
      }, 1200);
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

    lbClose.addEventListener('click', function () {
      dialog.close();
    });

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
