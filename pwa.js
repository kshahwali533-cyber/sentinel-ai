(() => {
  const button = document.getElementById("installAppButton");
  const status = document.getElementById("installAppStatus");
  if (!button || !status) return;

  let installPrompt = null;
  const installed = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  button.hidden = installed();
  status.textContent = installed()
    ? "Sentinel AI is installed on this device."
    : "Tap Install Sentinel AI. If your browser does not support the install prompt, use its menu and choose Install app or Add to Home screen.";

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
    status.textContent = "Sentinel AI is ready to install. Tap the button.";
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    button.hidden = true;
    status.textContent = "Sentinel AI was installed successfully.";
  });

  button.addEventListener("click", async () => {
    if (!installPrompt) {
      status.textContent = "Your current browser has not provided an install prompt. Open this page in Chrome, then use ⋮ > Install app or Add to Home screen.";
      return;
    }

    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    status.textContent = choice?.outcome === "accepted"
      ? "Sentinel AI installation accepted."
      : "Installation was not completed. You can tap Install Sentinel AI to try again if the browser offers the prompt.";
  });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        status.dataset.offlineReady = "false";
      });
    }, { once: true });
  }
})();
