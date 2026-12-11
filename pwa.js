(() => {
  const button = document.getElementById("installAppButton");
  const status = document.getElementById("installAppStatus");
  if (!button || !status) return;
  let installPrompt = null;
  const installed = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (installed()) {
    button.hidden = true;
    status.textContent = "Sentinel AI is installed on this device.";
  } else {
    status.textContent = "Install Sentinel AI from your browser menu, or use Install App when available.";
  }
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
    status.textContent = "Sentinel AI can be installed on this device.";
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    button.hidden = true;
    status.textContent = "Sentinel AI was installed successfully.";
  });
  button.addEventListener("click", async () => {
    if (!installPrompt) {
      status.textContent = "Open your browser menu and choose Install app or Add to Home screen.";
      return;
    }
    const prompt = installPrompt;
    installPrompt = null;
    button.hidden = true;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    status.textContent = choice?.outcome === "accepted"
      ? "Sentinel AI installation accepted."
      : "Installation was not completed. Try again from your browser menu.";
  });
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        status.dataset.offlineReady = "false";
      });
    }, { once: true });
  }
})();
