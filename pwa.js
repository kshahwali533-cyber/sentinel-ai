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

    const style = document.createElement("style");
    style.textContent = `
      .sentinel-install-promo {
        position: fixed; z-index: 2147483000; left: 16px; right: 16px; bottom: 18px;
        max-width: 520px; margin: 0 auto; padding: 16px; border-radius: 18px;
        color: #f8fafc; background: #101d30; border: 1px solid #39516f;
        box-shadow: 0 16px 48px rgba(0,0,0,.38); font: inherit;
        animation: sentinel-install-in .22s ease-out;
      }
      .sentinel-install-copy { display:flex; align-items:center; gap:12px; }
      .sentinel-install-icon { display:grid; place-items:center; flex:0 0 44px; height:44px;
        border-radius:13px; background:#203753; font-size:23px; }
      .sentinel-install-copy strong { display:block; font-size:16px; }
      .sentinel-install-copy p { margin:5px 0 0; color:#cbd5e1; font-size:13px; line-height:1.5; }
      .sentinel-install-actions { display:flex; justify-content:flex-end; align-items:center; gap:10px; margin-top:14px; }
      .sentinel-install-actions button { min-height:40px; padding:9px 14px; border:0; border-radius:10px;
        font:inherit; font-size:14px; cursor:pointer; }
      .sentinel-install-later { color:#dbe5f1; background:transparent; }
      .sentinel-install-now { color:#fff; background:#1769d2; font-weight:700; }
      .sentinel-install-actions button:focus-visible { outline:3px solid #93c5fd; outline-offset:3px; }
      @keyframes sentinel-install-in { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
      @media (prefers-reduced-motion: reduce) { .sentinel-install-promo { animation:none; } }
    `;

    document.head.appendChild(style);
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
