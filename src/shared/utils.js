(function initPromptVaultUtils(globalScope) {
  const { DEFAULT_SETTINGS, STORAGE_KEYS } = globalScope.PromptVaultConstants;

  function nowIso() {
    return new Date().toISOString();
  }

  function createId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function debounce(fn, delayMs) {
    let timerId = null;
    return function debounced(...args) {
      clearTimeout(timerId);
      timerId = setTimeout(() => fn.apply(this, args), delayMs);
    };
  }

  function clampNumber(value, min, max, fallback) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, numericValue));
  }

  function normalizeText(value) {
    return String(value || "")
      .replace(/\r\n/g, "\n")
      .replace(/\u00a0/g, " ")
      .trim();
  }

  function getPreview(text) {
    const collapsed = String(text || "")
      .replace(/\s+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return collapsed.length > 240 ? `${collapsed.slice(0, 237)}...` : collapsed;
  }

  function formatTimestamp(value) {
    if (!value) {
      return "Unknown time";
    }
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(value));
    } catch (error) {
      return value;
    }
  }

  function formatRelativeTime(value) {
    if (!value) {
      return "";
    }
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) {
      return "";
    }
    const deltaSeconds = Math.max(0, Math.round((Date.now() - time) / 1000));
    if (deltaSeconds < 45) {
      return "Just now";
    }
    if (deltaSeconds < 60 * 60) {
      const minutes = Math.max(1, Math.round(deltaSeconds / 60));
      return `${minutes} min ago`;
    }
    if (deltaSeconds < 24 * 60 * 60) {
      const hours = Math.round(deltaSeconds / 3600);
      return `${hours} hr ago`;
    }
    if (deltaSeconds < 7 * 24 * 60 * 60) {
      const days = Math.round(deltaSeconds / 86400);
      return days === 1 ? "Yesterday" : `${days} days ago`;
    }
    try {
      return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(value));
    } catch (error) {
      return formatTimestamp(value);
    }
  }

  function getProviderLabel(provider) {
    const map = {
      chatgpt: "ChatGPT",
      claude: "Claude"
    };
    return map[provider] || "Unknown";
  }

  function getSessionStatus(session) {
    if (session.state === "active") {
      return { label: "Draft", tone: "draft" };
    }
    if (session.state === "submitted") {
      return { label: "Sent", tone: "sent" };
    }
    return { label: "Cleared", tone: "cleared" };
  }

  function readChromeStorage(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, (result) => resolve(result || {}));
    });
  }

  function writeChromeStorage(values) {
    return new Promise((resolve) => {
      chrome.storage.local.set(values, () => resolve());
    });
  }

  async function getSettings() {
    const stored = await readChromeStorage([STORAGE_KEYS.settings]);
    return {
      ...DEFAULT_SETTINGS,
      ...(stored[STORAGE_KEYS.settings] || {})
    };
  }

  async function saveSettings(nextSettings) {
    nextSettings = nextSettings || {};
    const normalized = {
      autoTrack: nextSettings.autoTrack !== undefined
        ? Boolean(nextSettings.autoTrack)
        : DEFAULT_SETTINGS.autoTrack,
      checkpointIntervalSeconds: clampNumber(
        nextSettings.checkpointIntervalSeconds,
        15,
        1800,
        DEFAULT_SETTINGS.checkpointIntervalSeconds
      ),
      recentLimit: clampNumber(
        nextSettings.recentLimit,
        5,
        500,
        DEFAULT_SETTINGS.recentLimit
      ),
      theme: ["system", "light", "dark"].includes(nextSettings.theme)
        ? nextSettings.theme
        : DEFAULT_SETTINGS.theme
    };
    await writeChromeStorage({
      [STORAGE_KEYS.settings]: normalized
    });
    return normalized;
  }

  function safeSendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  globalScope.PromptVaultUtils = {
    nowIso,
    createId,
    debounce,
    normalizeText,
    getPreview,
    formatTimestamp,
    formatRelativeTime,
    getProviderLabel,
    getSessionStatus,
    clampNumber,
    readChromeStorage,
    writeChromeStorage,
    getSettings,
    saveSettings,
    safeSendMessage
  };
})(typeof self !== "undefined" ? self : window);
