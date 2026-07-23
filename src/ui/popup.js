(function initPopup(globalScope) {
  const { safeSendMessage, clampNumber } = globalScope.PromptVaultUtils;
  const { renderSessionList, ICONS, escapeHtml } = globalScope.PromptVaultUI;
  const SUPPORTED_HOSTS = ["chatgpt.com", "chat.openai.com", "claude.ai"];

  const viewState = {
    view: "list",
    tab: "recent",
    query: ""
  };

  let snackbarTimer = null;

  function showSnackbar(message, action) {
    const snackbar = document.getElementById("snackbar");
    const messageNode = snackbar.querySelector(".pv-snackbar-message");
    const actionButton = snackbar.querySelector(".pv-snackbar-action");

    messageNode.textContent = message;
    actionButton.hidden = !action;
    actionButton.onclick = null;
    if (action) {
      actionButton.textContent = action.label;
      actionButton.onclick = async () => {
        hideSnackbar();
        await action.run();
      };
    }

    snackbar.classList.add("is-visible");
    clearTimeout(snackbarTimer);
    snackbarTimer = setTimeout(hideSnackbar, 4000);
  }

  function hideSnackbar() {
    clearTimeout(snackbarTimer);
    document.getElementById("snackbar").classList.remove("is-visible");
  }

  async function copyToClipboard(text) {
    await navigator.clipboard.writeText(text || "");
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  function isSupportedTab(tab) {
    if (!tab || !tab.url) {
      return false;
    }
    try {
      return SUPPORTED_HOSTS.includes(new URL(tab.url).hostname);
    } catch (error) {
      return false;
    }
  }

  async function getActiveTab() {
    const tabs = await new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (result) => resolve(result || []));
    });
    return tabs[0] || null;
  }

  async function fetchData() {
    return safeSendMessage({ type: "popup.getData" });
  }

  async function fetchPageState() {
    const tab = await getActiveTab();
    if (!isSupportedTab(tab)) {
      return { supported: false, tabId: null };
    }
    try {
      const response = await sendTabMessage(tab.id, { type: "content.getState" });
      return { ...response, supported: true, tabId: tab.id };
    } catch (error) {
      return {
        supported: false,
        stale: true,
        tabId: tab.id
      };
    }
  }

  function applyTheme(theme) {
    const rootElement = document.querySelector(".pv-root");
    if (theme === "light" || theme === "dark") {
      rootElement.setAttribute("data-theme", theme);
    } else {
      rootElement.removeAttribute("data-theme");
    }
  }

  function updateHeaderSwitch(pageState) {
    const trackSwitch = document.getElementById("trackSwitch");
    if (!pageState || !pageState.supported) {
      trackSwitch.hidden = true;
      return;
    }
    const tracking = Boolean(pageState.trackingEnabled);
    const chatTitle =
      pageState.title && pageState.title !== "Unknown Chat" ? pageState.title : "this chat";
    const label = tracking
      ? `Saving drafts in “${chatTitle}”. Click to pause.`
      : `Paused in “${chatTitle}”. Click to resume.`;
    trackSwitch.hidden = false;
    trackSwitch.setAttribute("aria-checked", tracking ? "true" : "false");
    trackSwitch.setAttribute("aria-label", label);
    trackSwitch.title = label;
  }

  function createTabs(onChange) {
    const tabs = [
      ["recent", "Recent"],
      ["favourites", "Starred"]
    ];
    const tabsRow = document.createElement("div");
    tabsRow.className = "pv-tabs";
    tabsRow.setAttribute("role", "tablist");
    tabs.forEach(([id, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", viewState.tab === id ? "true" : "false");
      button.className = `pv-tab${viewState.tab === id ? " is-active" : ""}`;
      button.textContent = label;
      button.addEventListener("click", () => onChange(id));
      tabsRow.appendChild(button);
    });
    return tabsRow;
  }

  function createSearch(onInput) {
    const wrapper = document.createElement("div");
    wrapper.className = "pv-search";
    wrapper.innerHTML = `${ICONS.search}<input type="search" placeholder="Search prompts" aria-label="Search prompts" />`;
    const input = wrapper.querySelector("input");
    input.value = viewState.query;
    input.addEventListener("input", () => onInput(input.value));
    return wrapper;
  }

  function buildHandlers(refresh) {
    return {
      async copy(session) {
        await copyToClipboard(session.latestText);
        showSnackbar("Prompt copied");
      },
      async favourite(session) {
        await safeSendMessage({ type: "session.toggleFavourite", sessionId: session.id });
        await refresh();
      },
      async delete(session) {
        await safeSendMessage({ type: "session.delete", sessionId: session.id });
        await refresh();
        showSnackbar("Prompt deleted", {
          label: "Undo",
          async run() {
            await safeSendMessage({ type: "session.restore", sessionId: session.id });
            await refresh();
          }
        });
      }
    };
  }

  function createSettingRow({ title, description, control }) {
    const row = document.createElement("section");
    row.className = "pv-setting-card";
    const copy = document.createElement("div");
    copy.className = "pv-setting-copy";
    copy.innerHTML = `
      <span class="pv-setting-title">${escapeHtml(title)}</span>
      <span class="pv-setting-desc">${escapeHtml(description)}</span>
    `;
    row.append(copy, control);
    return row;
  }

  function createNumberInput(value, { min, max, label, onCommit }) {
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.className = "pv-number-input";
    input.value = value;
    input.setAttribute("aria-label", label);

    input.addEventListener("input", () => {
      input.value = input.value.replace(/[^\d]/g, "");
    });

    const commit = async () => {
      const next = clampNumber(input.value, min, max, value);
      input.value = next;
      if (next !== value) {
        await onCommit(next);
      }
    };

    input.addEventListener("change", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        input.blur();
      }
    });

    return input;
  }

  function renderSettingsView(root, settings, saveSettings) {
    const header = document.createElement("div");
    header.className = "pv-view-header";

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "pv-icon-button";
    backButton.setAttribute("aria-label", "Back");
    backButton.title = "Back";
    backButton.innerHTML = ICONS.back;
    backButton.addEventListener("click", () => {
      viewState.view = "list";
      render();
    });

    const heading = document.createElement("h2");
    heading.textContent = "Settings";
    header.append(backButton, heading);

    const list = document.createElement("div");
    list.className = "pv-settings";

    const themeControl = document.createElement("div");
    themeControl.className = "pv-seg";
    themeControl.setAttribute("role", "radiogroup");
    themeControl.setAttribute("aria-label", "Appearance");
    [
      ["system", "System"],
      ["light", "Light"],
      ["dark", "Dark"]
    ].forEach(([value, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", settings.theme === value ? "true" : "false");
      if (settings.theme === value) {
        button.className = "is-active";
      }
      button.addEventListener("click", async () => {
        if (settings.theme !== value) {
          await saveSettings({ ...settings, theme: value });
        }
      });
      themeControl.appendChild(button);
    });

    const autoTrackSwitch = document.createElement("button");
    autoTrackSwitch.type = "button";
    autoTrackSwitch.className = "pv-switch";
    autoTrackSwitch.setAttribute("role", "switch");
    autoTrackSwitch.setAttribute("aria-checked", settings.autoTrack ? "true" : "false");
    autoTrackSwitch.setAttribute("aria-label", "Save drafts automatically");
    autoTrackSwitch.addEventListener("click", async () => {
      await saveSettings({ ...settings, autoTrack: !settings.autoTrack });
    });

    list.append(
      createSettingRow({
        title: "Appearance",
        description: "Match your system, or pick a theme.",
        control: themeControl
      }),
      createSettingRow({
        title: "Save drafts automatically",
        description: "Track every ChatGPT and Claude chat without asking. Pause individual chats any time.",
        control: autoTrackSwitch
      }),
      createSettingRow({
        title: "Recent prompts to keep",
        description: "Older prompts move to trash for 24 hours, then are removed. Starred prompts are always kept.",
        control: createNumberInput(settings.recentLimit, {
          min: 5,
          max: 500,
          label: "Number of recent prompts to keep",
          onCommit: (next) => saveSettings({ ...settings, recentLimit: next })
        })
      })
    );

    root.append(header, list);
  }

  let currentPageState = null;

  async function render() {
    const root = document.getElementById("popupApp");
    const settingsButton = document.getElementById("settingsButton");
    settingsButton.innerHTML = ICONS.settings;

    const [data, pageState] = await Promise.all([fetchData(), fetchPageState()]);
    currentPageState = pageState;
    applyTheme(data.settings.theme);
    updateHeaderSwitch(pageState);

    root.innerHTML = "";
    settingsButton.hidden = viewState.view === "settings";

    if (viewState.view === "settings") {
      renderSettingsView(root, data.settings, async (nextSettings) => {
        await safeSendMessage({ type: "settings.save", settings: nextSettings });
        await render();
        showSnackbar("Settings saved");
      });
      return;
    }

    if (pageState.stale) {
      const note = document.createElement("div");
      note.className = "pv-stale-note";
      note.textContent = "Refresh the chat tab to reconnect Prompt Vault.";
      root.appendChild(note);
    }

    const toolbar = document.createElement("div");
    toolbar.className = "pv-toolbar";
    toolbar.appendChild(
      createSearch((query) => {
        viewState.query = query;
        renderList();
      })
    );
    toolbar.appendChild(
      createTabs(async (tab) => {
        viewState.tab = tab;
        await render();
      })
    );
    root.appendChild(toolbar);

    const scroller = document.createElement("div");
    scroller.className = "pv-list-scroll";
    root.appendChild(scroller);

    const handlers = buildHandlers(render);

    function renderList() {
      const sessions = viewState.tab === "favourites" ? data.favourites : data.recent;
      renderSessionList(scroller, sessions, handlers, {
        query: viewState.query,
        emptyTitle: viewState.tab === "favourites" ? "No starred prompts" : "Nothing saved yet",
        emptyBody:
          viewState.tab === "favourites"
            ? "Star a prompt to keep it out of the recent-limit cleanup and find it fast."
            : "Start typing in ChatGPT or Claude and your drafts will appear here — even if the page crashes."
      });
    }

    renderList();
  }

  function mount() {
    document.addEventListener("pv-copy-version", async (event) => {
      await copyToClipboard(event.detail.text);
      showSnackbar("Version copied");
    });
    document.getElementById("trackSwitch").addEventListener("click", async () => {
      if (!currentPageState || !currentPageState.supported) {
        return;
      }
      await sendTabMessage(currentPageState.tabId, { type: "content.toggleTracking" });
      await render();
    });
    document.getElementById("settingsButton").addEventListener("click", async () => {
      viewState.view = viewState.view === "settings" ? "list" : "settings";
      await render();
    });
    render().catch((error) => {
      console.error("Prompt Recovery Vault popup failed to render", error);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})(typeof self !== "undefined" ? self : window);
