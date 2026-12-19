(() => {
  const installed = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (installed()) return;

  let deferredPrompt = null;
  let promo = null;

  const dismissedRecently = () => {
    try {
      const until = Number(localStorage.getItem("sentinel-install-dismissed-until") || 0);
      return Number.isFinite(until) && until > Date.now();
    } catch {
      return false;
    }
  };

  const rememberDismissal = () => {
    try {
      localStorage.setItem(
        "sentinel-install-dismissed-until",
        String(Date.now() + 7 * 24 * 60 * 60 * 1000)
      );
    } catch {
      // Storage can be unavailable in private browsing; the prompt still works.
    }
  };

  const hidePromo = () => {
    if (promo) promo.remove();
    promo = null;
  };

  const showPromo = () => {
    if (promo || !deferredPrompt || dismissedRecently()) return;

    promo = document.createElement("aside");
    promo.className = "sentinel-install-promo";
    promo.setAttribute("role", "dialog");
    promo.setAttribute("aria-label", "Install Sentinel AI");
    promo.innerHTML = `
      <div class="sentinel-install-copy">
        <div class="sentinel-install-icon" aria-hidden="true">🛡️</div>
        <div>
          <strong>Install Sentinel AI</strong>
          <p>Install Sentinel AI on your phone or computer for quick access from your home screen or apps.</p>
        </div>
      </div>
      <div class="sentinel-install-actions">
        <button type="button" class="sentinel-install-later">Not now</button>
        <button type="button" class="sentinel-install-now">📲 Install App</button>
      </div>
    `;

    document.body.appendChild(promo);

    promo.querySelector(".sentinel-install-later").addEventListener("click", () => {
      rememberDismissal();
      hidePromo();
    });

    promo.querySelector(".sentinel-install-now").addEventListener("click", async () => {
      const promptEvent = deferredPrompt;
      if (!promptEvent) {
        hidePromo();
        return;
      }
      deferredPrompt = null;
      const installButton = promo.querySelector(".sentinel-install-now");
      installButton.disabled = true;
      installButton.textContent = "Opening install…";
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome !== "accepted") rememberDismissal();
      } catch {
        rememberDismissal();
      } finally {
        hidePromo();
      }
    });
  };

  window.addEventListener("beforeinstallprompt", event => {
    // Intercept the browser's deferred install offer so Sentinel can show
    // a compact, branded install card at the moment the browser says it is eligible.
    event.preventDefault();
    deferredPrompt = event;
    showPromo();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    hidePromo();
  });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }, { once: true });
  }
})();
