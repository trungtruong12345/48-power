
(() => {
  const form = document.getElementById("unlock-form");
  const password = document.getElementById("password");
  const remember = document.getElementById("remember");
  const submit = document.getElementById("submit");
  const reveal = document.getElementById("reveal");
  const status = document.getElementById("status");
  const sealed = window.__sealedData;
  const salt = sealed.salt;
  const iterations = Number(sealed.iterations);
  const idleLimit = 25 * 24 * 60 * 60 * 1000;
  let busy = false;
  let hasSavedKey = false;
  let activeRecord = null;
  const decode = value => {
    const raw = atob(value);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  };
  function keyStore(action, value) {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("storage-unavailable")); return; }
      const request = indexedDB.open("48-power-page-lock-v1", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("keys")) request.result.createObjectStore("keys");
      };
      request.onerror = () => reject(request.error || new Error("storage-unavailable"));
      request.onblocked = () => reject(new Error("storage-blocked"));
      request.onsuccess = () => {
        const db = request.result;
        try {
          const transaction = db.transaction("keys", action === "get" ? "readonly" : "readwrite");
          const store = transaction.objectStore("keys");
          let result;
          if (action === "touch" || action === "delete-matching") {
            const read = store.get("unlock");
            read.onsuccess = () => {
              const current = read.result;
              if (!current || current.id !== value.id || current.salt !== value.salt || current.iterations !== value.iterations) {
                result = "missing";
              } else if (action === "delete-matching") {
                store.delete("unlock");
                result = "deleted";
              } else if (expired(current)) {
                store.delete("unlock");
                result = "expired";
              } else {
                current.lastUsed = Date.now();
                store.put(current, "unlock");
                result = "updated";
              }
            };
          } else {
            const operation = action === "get" ? store.get("unlock") : action === "put" ? store.put(value, "unlock") : store.delete("unlock");
            operation.onsuccess = () => { result = operation.result; };
          }
          transaction.oncomplete = () => { db.close(); resolve(result); };
          transaction.onabort = transaction.onerror = () => { db.close(); reject(transaction.error || new Error("storage-unavailable")); };
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  }
  function expired(record) {
    return !Number.isSafeInteger(record.lastUsed) || record.lastUsed > Date.now() || Date.now() - record.lastUsed >= idleLimit;
  }
  const savedKeyReady = window.__pageLockProbe.then(saved => {
    hasSavedKey = !!saved;
    return saved;
  }).catch(() => null);
  function setBusy(value, message) {
    busy = value;
    submit.disabled = value;
    form.setAttribute("aria-busy", String(value));
    status.style.color = value ? "#d9c39d" : "";
    status.textContent = message;
  }
  function showLogin() {
    document.documentElement.classList.remove("checking-saved-key");
  }
  function installLockButton() {
    const row = document.querySelector(".sidebar-head .search-row");
    if (!row) return;
    const button = document.createElement("button");
    button.id = "forget-lock";
    button.type = "button";
    button.className = "icon-btn";
    button.setAttribute("aria-label", "Khóa trang và quên thiết bị");
    button.title = "Khóa trang và quên thiết bị";
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4.5" y="10" width="15" height="11" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"></path></svg>';
    row.appendChild(button);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        if (hasSavedKey) await keyStore("delete");
        location.reload();
      } catch (error) {
        button.disabled = false;
        alert("Không thể xóa khóa đã ghi nhớ. Hãy kiểm tra quyền lưu trữ của trình duyệt.");
      }
    });
  }
  function trackActivity() {
    let timer = null;
    let updating = false;
    let lastUpdate = Date.now();
    async function refresh() {
      timer = null;
      if (!hasSavedKey || !activeRecord || updating) return;
      updating = true;
      try {
        const result = await keyStore("touch", activeRecord);
        if (result === "updated") lastUpdate = Date.now();
        else {
          hasSavedKey = false;
          if (result === "expired") location.reload();
        }
      } catch (error) {
        // Lần hoạt động tiếp theo sẽ thử cập nhật lại.
      } finally {
        updating = false;
      }
    }
    function activity() {
      if (!hasSavedKey || !activeRecord) return;
      const delay = Math.max(0, 1000 - (Date.now() - lastUpdate));
      if (timer === null) timer = setTimeout(refresh, delay);
    }
    document.addEventListener("pointerdown", activity, {passive: true});
    document.addEventListener("keydown", activity, {passive: true});
    document.addEventListener("scroll", activity, {capture: true, passive: true});
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") activity();
      else if (timer !== null) {
        clearTimeout(timer);
        refresh();
      }
    });
  }
  async function openWithKey(key, mode, saved) {
    const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: decode(sealed.iv), tagLength: 128}, key, decode(sealed.data));
    const html = new TextDecoder("utf-8", {fatal: true}).decode(plain);
    if (mode === "remember") {
      try {
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
        activeRecord = {salt, iterations, key, id, lastUsed: Date.now()};
        await keyStore("put", activeRecord);
        hasSavedKey = true;
      } catch (error) {
        throw new Error("remember-failed");
      }
    } else if (mode === "saved") {
      const result = await keyStore("touch", saved);
      if (result !== "updated") throw new Error(result === "expired" ? "saved-expired" : "saved-missing");
      activeRecord = saved;
    } else if (mode === "forget" && hasSavedKey) {
      try {
        await keyStore("delete");
        hasSavedKey = false;
      } catch (error) {
        throw new Error("forget-failed");
      }
    }
    // Giữ màn chỉ có nền cho tới khi app.js gỡ #boot-style; hẹn giờ phòng trường hợp tệp không tải được.
    const boot = '<style id="boot-style">html,body{background:' + window.__bootColor + '!important}body{opacity:0!important}*{transition:none!important}</style>'
      + '<script>setTimeout(function(){var s=document.getElementById("boot-style");if(s)s.remove()},8000)<\/script>';
    document.open();
    document.write(html.replace(/<head[^>]*>/i, head => head + boot));
    document.close();
    installLockButton();
    if (hasSavedKey && activeRecord) trackActivity();
  }
  reveal.addEventListener("click", () => {
    const show = password.type === "password";
    password.type = show ? "text" : "password";
    reveal.textContent = show ? "Ẩn" : "Hiện";
    reveal.setAttribute("aria-pressed", String(show));
    password.focus();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!password.value || busy) return;
    if (!window.crypto || !window.crypto.subtle) {
      status.textContent = "Trình duyệt không hỗ trợ giải mã trong ngữ cảnh này. Hãy mở trang qua HTTPS hoặc dùng trình duyệt khác.";
      return;
    }
    setBusy(true, "Đang mở trang…");
    try {
      const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.value), "PBKDF2", false, ["deriveKey"]);
      password.value = "";
      const key = await crypto.subtle.deriveKey(
        {name: "PBKDF2", salt: decode(salt), iterations, hash: "SHA-256"},
        material, {name: "AES-GCM", length: 256}, false, ["decrypt"]
      );
      await savedKeyReady;
      await openWithKey(key, remember.checked ? "remember" : "forget");
    } catch (error) {
      const message = error.message === "remember-failed"
        ? "Không thể ghi nhớ trên trình duyệt này. Hãy bỏ chọn và thử lại."
        : error.message === "forget-failed"
          ? "Không thể xóa khóa đã lưu. Hãy kiểm tra quyền lưu trữ."
          : "Mật khẩu không đúng hoặc tệp đã bị thay đổi.";
      setBusy(false, message);
      password.focus();
    }
  });
  (async () => {
    try {
      const saved = await savedKeyReady;
      if (!saved || busy || password.value) { showLogin(); return; }
      if (saved.salt !== salt || saved.iterations !== iterations) {
        await keyStore("delete-matching", saved);
        hasSavedKey = false;
        status.textContent = "Trang đã được cập nhật. Vui lòng nhập lại mật khẩu.";
        showLogin();
        return;
      }
      if (!Number.isSafeInteger(saved.lastUsed)) {
        await keyStore("delete-matching", saved);
        hasSavedKey = false;
        status.textContent = "Vui lòng nhập lại mật khẩu để kích hoạt thời hạn ghi nhớ.";
        showLogin();
        return;
      }
      if (saved.lastUsed > Date.now()) {
        await keyStore("delete-matching", saved);
        hasSavedKey = false;
        status.textContent = "Đồng hồ thiết bị đã thay đổi. Vui lòng nhập lại mật khẩu.";
        showLogin();
        return;
      }
      if (expired(saved)) {
        await keyStore("delete-matching", saved);
        hasSavedKey = false;
        status.textContent = "Đã tự quên sau 25 ngày không truy cập. Vui lòng nhập lại mật khẩu.";
        showLogin();
        return;
      }
      if (!window.crypto || !window.crypto.subtle) { showLogin(); return; }
      setBusy(true, "Đang mở bằng khóa đã ghi nhớ…");
      try {
        await openWithKey(saved.key, "saved", saved);
      } catch (error) {
        try { await keyStore("delete-matching", saved); hasSavedKey = false; } catch (ignored) {}
        setBusy(false, error.message === "saved-expired"
          ? "Đã tự quên sau 25 ngày không truy cập. Vui lòng nhập lại mật khẩu."
          : "Không thể dùng khóa đã lưu. Vui lòng nhập lại mật khẩu.");
        showLogin();
      }
    } catch (error) {
      showLogin();
    }
  })();
})();
