(function initPromptVaultContent(globalScope) {
  const { safeSendMessage, debounce, normalizeText } = globalScope.PromptVaultUtils;

  const provider = globalScope.PromptVaultAdapters.detectProvider(window.location.hostname);
  const adapter = provider ? globalScope.PromptVaultAdapters.get(provider) : null;

  if (!provider || !adapter) {
    return;
  }

  const state = {
    input: null,
    trackingEnabled: false,
    settings: null,
    chatId: null,
    chatKey: null,
    threadKey: null,
    title: "Unknown Chat",
    lastText: "",
    pendingSubmit: false,
    awaitingNewSession: false,
    clearedSessionText: "",
    cleanupSubmitListeners: null,
    host: null,
    feedbackTimer: null,
    uiRefs: null,
    currentUrl: window.location.href,
    currentSessionId: null,
    awaitingThreadMigration: false,
    checkpointTimerId: null,
    lastCheckpointText: "",
    draftChatKey: null,
    lastSubmittedSessionId: null
  };

  function isGenericChatId(chatId) {
    return !chatId || chatId === "/" || chatId === "unknown" || chatId === "new";
  }

  // Unsaved chats share one URL, so each gets its own ephemeral key —
  // otherwise every new chat would collapse into a single group.
  function getDraftChatKey() {
    if (!state.draftChatKey) {
      state.draftChatKey = `${provider}::new_${Math.random().toString(36).slice(2, 10)}`;
    }
    return state.draftChatKey;
  }

  function buildChatKey(chatId) {
    return isGenericChatId(chatId) ? getDraftChatKey() : `${provider}::${chatId}`;
  }

  function isMeaningfulDraft(text) {
    const normalized = normalizeText(text);
    if (!normalized) {
      return false;
    }
    return normalized.length >= 3 || /[\s\n]/.test(normalized);
  }

  function getPageContext(carryThreadKey = true) {
    const chatId = adapter.getChatId();
    const title = adapter.getTitle() || "Unknown Chat";
    const url = window.location.href;
    const chatKey = buildChatKey(chatId);
    const shouldCarryThreadKey =
      carryThreadKey &&
      Boolean(state.threadKey) &&
      (state.awaitingThreadMigration || state.chatKey === chatKey);

    return {
      provider,
      chatId,
      title,
      url,
      chatKey,
      threadKey: shouldCarryThreadKey ? state.threadKey : chatKey
    };
  }

  // After submitting from an unsaved chat the site navigates to the real chat
  // URL; move the finished session onto the real chat id so future prompts in
  // this chat group with it while brand-new chats stay separate.
  async function maybeMigrateSubmittedSession() {
    if (!state.awaitingThreadMigration || !state.lastSubmittedSessionId) {
      return;
    }
    const chatId = adapter.getChatId();
    if (isGenericChatId(chatId)) {
      return;
    }
    const chatKey = buildChatKey(chatId);
    try {
      await safeSendMessage({
        type: "session.migrate",
        sessionId: state.lastSubmittedSessionId,
        provider,
        chatId,
        chatKey,
        threadKey: chatKey,
        url: window.location.href,
        title: adapter.getTitle() || ""
      });
    } catch (error) {
      console.error("Prompt Recovery Vault session migration failed", error);
    }
    state.threadKey = chatKey;
    state.draftChatKey = null;
    state.lastSubmittedSessionId = null;
    state.awaitingThreadMigration = false;
  }

  async function refreshPageState() {
    state.currentUrl = window.location.href;
    await maybeMigrateSubmittedSession();
    const context = getPageContext(state.awaitingThreadMigration);
    state.chatId = context.chatId;
    state.chatKey = context.chatKey;
    state.title = context.title;

    const response = await safeSendMessage({
      type: "page.getState",
      ...context
    });

    state.settings = response.settings;
    state.trackingEnabled = Boolean(response.trackingEnabled);
    state.threadKey = response.threadKey || context.threadKey || state.chatKey;
    if (!state.trackingEnabled && !state.awaitingThreadMigration) {
      state.currentSessionId = null;
    }
    state.awaitingThreadMigration = false;
    scheduleCheckpoints();
    updateIndicatorState();
  }

  async function captureCheckpoint() {
    if (!state.trackingEnabled) {
      return;
    }
    const text = getCurrentText();
    if (!text || !isMeaningfulDraft(text) || text === state.lastCheckpointText) {
      return;
    }
    await safeSendMessage({
      type: "checkpoint.add",
      checkpointType: "auto",
      sessionId: state.currentSessionId,
      ...getPageContext(),
      text,
      attachments: getCurrentAttachments()
    });
    state.lastCheckpointText = text;
  }

  function scheduleCheckpoints() {
    if (state.checkpointTimerId) {
      clearInterval(state.checkpointTimerId);
      state.checkpointTimerId = null;
    }
    const seconds =
      (state.settings && Number(state.settings.checkpointIntervalSeconds)) || 60;
    state.checkpointTimerId = setInterval(() => {
      captureCheckpoint().catch((error) => {
        console.error("Prompt Recovery Vault checkpoint failed", error);
      });
    }, Math.max(15, seconds) * 1000);
  }

  function getCurrentText() {
    if (!state.input) {
      return state.lastText;
    }
    return normalizeText(adapter.getText(state.input));
  }

  function resolveTrackedInput(target) {
    if (adapter.resolveInput) {
      return adapter.resolveInput(target);
    }
    return adapter.findInput();
  }

  function getCurrentAttachments() {
    return state.input ? adapter.getAttachmentNames(state.input) : [];
  }

  function updateIndicatorState() {
    if (!state.uiRefs) {
      return;
    }

    const { indicator } = state.uiRefs;
    indicator.classList.toggle("is-tracking", state.trackingEnabled);
    const label = state.trackingEnabled
      ? "Prompt Vault is saving drafts in this chat. Click to pause."
      : "Prompt Vault is paused in this chat. Click to resume.";
    indicator.setAttribute("aria-label", label);
    indicator.setAttribute("title", label);
    indicator.setAttribute("aria-pressed", state.trackingEnabled ? "true" : "false");
  }

  async function toggleTracking(forceEnabled) {
    const nextEnabled = typeof forceEnabled === "boolean" ? forceEnabled : !state.trackingEnabled;

    await safeSendMessage({
      type: "tracking.set",
      ...getPageContext(),
      threadKey: state.threadKey || state.chatKey || window.location.href,
      enabled: nextEnabled
    });

    state.trackingEnabled = nextEnabled;

    if (nextEnabled) {
      state.threadKey = state.threadKey || state.chatKey;
      const text = getCurrentText();
      if (text) {
        await syncDraft(text);
      }
    } else {
      state.currentSessionId = null;
      state.awaitingNewSession = false;
      state.awaitingThreadMigration = false;
      state.clearedSessionText = "";
    }

    updateIndicatorState();
    return getPublicState();
  }

  async function syncDraft(textOverride) {
    if (!state.trackingEnabled) {
      return null;
    }

    const text = normalizeText(textOverride != null ? textOverride : getCurrentText());
    if (!text) {
      return null;
    }

    if (!state.currentSessionId && !isMeaningfulDraft(text)) {
      return null;
    }

    const response = await safeSendMessage({
      type: "draft.sync",
      sessionId: state.currentSessionId,
      ...getPageContext(),
      text,
      attachments: getCurrentAttachments()
    });

    if (response && response.session && response.session.id) {
      state.currentSessionId = response.session.id;
      state.threadKey = response.session.threadKey || state.threadKey || state.chatKey;
    }

    return response;
  }

  const debouncedSyncDraft = debounce((text) => {
    syncDraft(text).catch((error) => {
      console.error("Prompt Recovery Vault draft sync failed", error);
    });
  }, 160);

  async function finalizeSession(reason, textOverride) {
    if (!state.trackingEnabled) {
      return null;
    }

    const text = normalizeText(textOverride != null ? textOverride : state.lastText);
    if (!text) {
      return null;
    }

    const response = await safeSendMessage({
      type: reason === "submitted" ? "session.submit" : "session.cleared",
      sessionId: state.currentSessionId,
      ...getPageContext(),
      text,
      attachments: getCurrentAttachments()
    });

    if (response && response.session && response.session.id) {
      state.threadKey = response.session.threadKey || state.threadKey || state.chatKey;
      if (reason === "submitted") {
        state.lastSubmittedSessionId = response.session.id;
      }
    }

    state.currentSessionId = null;
    state.awaitingThreadMigration = reason === "submitted" && isGenericChatId(state.chatId);
    return response && response.session ? response.session : null;
  }

  async function handleInputChange() {
    const nextText = getCurrentText();
    const previousText = state.lastText;

    if (state.pendingSubmit && !nextText) {
      state.pendingSubmit = false;
      state.awaitingNewSession = false;
      state.clearedSessionText = "";
      state.lastText = "";
      return;
    }

    if (!previousText && nextText && state.awaitingNewSession && state.clearedSessionText) {
      await finalizeSession("cleared", state.clearedSessionText);
      state.awaitingNewSession = false;
      state.clearedSessionText = "";
    }

    if (nextText) {
      if (!previousText) {
        await syncDraft(nextText);
      } else {
        debouncedSyncDraft(nextText);
      }
    }

    if (previousText && !nextText && !state.pendingSubmit) {
      state.awaitingNewSession = true;
      state.clearedSessionText = previousText;
    }

    state.awaitingThreadMigration = false;
    state.lastText = nextText;
  }

  async function handleSubmitIntent() {
    if (!state.trackingEnabled) {
      return;
    }

    const text = getCurrentText();
    if (!text) {
      return;
    }

    state.pendingSubmit = true;
    state.awaitingNewSession = false;
    state.clearedSessionText = "";
    state.lastText = text;

    await syncDraft(text);
    await safeSendMessage({
      type: "checkpoint.add",
      checkpointType: "submit",
      sessionId: state.currentSessionId,
      ...getPageContext(),
      text,
      attachments: getCurrentAttachments()
    }).catch(() => {});
    state.lastCheckpointText = text;
    await finalizeSession("submitted", text);

    setTimeout(() => {
      state.pendingSubmit = false;
    }, 1200);
  }

  function bindToInput(input) {
    if (state.input === input) {
      return;
    }

    if (state.input) {
      state.input.removeEventListener("input", handleInputChange, true);
      if (state.cleanupSubmitListeners) {
        state.cleanupSubmitListeners();
      }
      state.cleanupSubmitListeners = null;
    }

    if (!input) {
      state.input = null;
      return;
    }

    state.input = input;
    const nextText = normalizeText(adapter.getText(input));
    if (nextText) {
      state.lastText = nextText;
    } else if (!state.pendingSubmit && !state.awaitingThreadMigration) {
      state.currentSessionId = null;
    }

    input.addEventListener("input", handleInputChange, true);
    state.cleanupSubmitListeners = adapter.installSubmitListeners(input, handleSubmitIntent);
  }

  function findAndBindInput() {
    bindToInput(adapter.findInput());
  }

  function bindFromEventTarget(target) {
    const input = resolveTrackedInput(target);
    if (input) {
      bindToInput(input);
    }
  }

  function injectIndicator() {
    if (state.host) {
      return;
    }

    const host = document.createElement("div");
    host.id = "prompt-vault-root";
    document.documentElement.appendChild(host);

    const shadowRoot = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
      }

      .pv-status-shell {
        inset: 18px 18px auto auto;
        position: fixed;
        z-index: 2147483647;
      }

      .pv-status-indicator {
        align-items: center;
        backdrop-filter: blur(14px);
        background: rgba(20, 22, 34, 0.62);
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 999px;
        box-shadow: 0 8px 22px rgba(10, 12, 30, 0.24);
        cursor: pointer;
        display: inline-flex;
        height: 18px;
        justify-content: center;
        opacity: 0.72;
        padding: 4px;
        transition: opacity 160ms ease, transform 160ms ease;
        width: 18px;
      }

      .pv-status-indicator:hover {
        opacity: 1;
        transform: scale(1.12);
      }

      .pv-status-indicator::before {
        background: #8b90a5;
        border-radius: 999px;
        box-shadow: 0 0 0 3px rgba(139, 144, 165, 0.2);
        content: "";
        display: block;
        height: 8px;
        transition: background 180ms ease, box-shadow 180ms ease;
        width: 8px;
      }

      .pv-status-indicator.is-tracking::before {
        background: #4d5bff;
        box-shadow: 0 0 0 3px rgba(77, 91, 255, 0.28);
      }
    `;

    const wrapper = document.createElement("div");
    wrapper.className = "pv-status-shell";

    const indicator = document.createElement("button");
    indicator.type = "button";
    indicator.className = "pv-status-indicator";
    indicator.addEventListener("click", () => {
      toggleTracking().catch((error) => {
        console.error("Prompt Recovery Vault tracking toggle failed", error);
      });
    });

    wrapper.appendChild(indicator);
    shadowRoot.append(style, wrapper);

    state.host = host;
    state.uiRefs = { indicator };
    updateIndicatorState();
  }

  async function refreshForLocationChange() {
    if (state.currentUrl === window.location.href) {
      return;
    }

    state.currentUrl = window.location.href;
    if (!state.awaitingThreadMigration) {
      state.threadKey = null;
      state.currentSessionId = null;
      state.awaitingNewSession = false;
      state.clearedSessionText = "";
      state.lastText = "";
      state.lastCheckpointText = "";
      state.pendingSubmit = false;
      state.draftChatKey = null;
      state.lastSubmittedSessionId = null;
    }

    await refreshPageState();
    findAndBindInput();
  }

  function getPublicState() {
    return {
      supported: true,
      provider,
      title: state.title || "Unknown Chat",
      trackingEnabled: state.trackingEnabled,
      chatId: state.chatId,
      chatKey: state.chatKey,
      threadKey: state.threadKey,
      url: window.location.href
    };
  }

  async function handlePopupMessage(message) {
    switch (message.type) {
      case "content.getState":
        if (state.currentUrl !== window.location.href) {
          await refreshForLocationChange();
        } else {
          await refreshPageState();
        }
        return getPublicState();
      case "content.toggleTracking":
        if (state.currentUrl !== window.location.href) {
          await refreshForLocationChange();
        } else {
          await refreshPageState();
        }
        return toggleTracking(message.enabled);
      default:
        return { error: "Unknown message type" };
    }
  }

  async function bootstrap() {
    injectIndicator();
    await refreshPageState();
    findAndBindInput();

    document.addEventListener(
      "focusin",
      (event) => {
        bindFromEventTarget(event.target);
      },
      true
    );

    document.addEventListener(
      "input",
      (event) => {
        bindFromEventTarget(event.target);
      },
      true
    );

    const debouncedDomRefresh = debounce(() => {
      refreshForLocationChange().catch((error) => {
        console.error("Prompt Recovery Vault location refresh failed", error);
      });
      findAndBindInput();
    }, 120);

    // Chat pages mutate constantly while responses stream; only react when
    // the URL changed or our tracked input was removed from the DOM.
    const observer = new MutationObserver(() => {
      if (
        window.location.href === state.currentUrl &&
        state.input &&
        state.input.isConnected
      ) {
        return;
      }
      debouncedDomRefresh();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    window.addEventListener("popstate", async () => {
      if (!state.awaitingThreadMigration) {
        state.threadKey = null;
        state.currentSessionId = null;
        state.lastText = "";
        state.draftChatKey = null;
      }
      await refreshPageState();
      findAndBindInput();
    });

    chrome.storage.onChanged.addListener(async (changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      if (changes["promptVault.settings"] || changes["promptVault.trackedChats"]) {
        await refreshPageState();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        findAndBindInput();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    handlePopupMessage(message)
      .then((response) => sendResponse(response))
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  });

  bootstrap().catch((error) => {
    console.error("Prompt Recovery Vault failed to start", error);
  });
})(typeof self !== "undefined" ? self : window);
