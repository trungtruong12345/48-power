
(() => {
  const root = document.documentElement;
  root.classList.add("checking-saved-key");

  // Màu nền của màn chờ, khớp --bg của từng theme trong app.css.
  let theme = null;
  try { theme = localStorage.getItem("theme"); } catch (error) {}
  window.__bootColor = {dark: "#1a1712", light: "#f2ede0"}[theme] || "#040b19";
  const bootStyle = document.createElement("style");
  bootStyle.textContent = "html.checking-saved-key,html.checking-saved-key body{background:" + window.__bootColor + "}";
  document.head.appendChild(bootStyle);
  window.__pageLockProbe = new Promise(resolve => {
    let finished = false;
    const timer = setTimeout(() => finish(null), 3000);
    function finish(saved) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const lastUsed = saved && saved.lastUsed;
      if (!Number.isSafeInteger(lastUsed) || lastUsed > Date.now() || Date.now() - lastUsed >= 25 * 24 * 60 * 60 * 1000) {
        root.classList.remove("checking-saved-key");
      }
      resolve(saved);
    }
    try {
      if (!window.indexedDB) { finish(null); return; }
      const request = indexedDB.open("48-power-page-lock-v1", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("keys")) request.result.createObjectStore("keys");
      };
      request.onerror = request.onblocked = () => finish(null);
      request.onsuccess = () => {
        const db = request.result;
        if (finished) { db.close(); return; }
        try {
          const transaction = db.transaction("keys", "readonly");
          const read = transaction.objectStore("keys").get("unlock");
          let saved = null;
          read.onsuccess = () => { saved = read.result; };
          transaction.oncomplete = () => { db.close(); finish(saved); };
          transaction.onerror = transaction.onabort = () => { db.close(); finish(null); };
        } catch (error) {
          db.close();
          finish(null);
        }
      };
    } catch (error) {
      finish(null);
    }
  });
})();
