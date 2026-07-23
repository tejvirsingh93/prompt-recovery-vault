(function initPromptVaultUi(globalScope) {
  const {
    formatTimestamp,
    formatRelativeTime,
    getPreview,
    getSessionStatus,
    getProviderLabel
  } = globalScope.PromptVaultUtils;

  const ICONS = {
    copy: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/></svg>',
    starFilled: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z"/></svg>',
    chevron: '<svg class="pv-chevron" viewBox="0 0 24 24" fill="currentColor"><path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>',
    attachment: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg>'
  };

  // Expansion state survives re-renders so actions never collapse the list.
  const uiState = {
    expandedGroups: new Set(),
    expandedSessions: new Set(),
    expandedHistories: new Set()
  };

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createEmptyState(title, body) {
    const container = document.createElement("div");
    container.className = "pv-empty-state";
    container.innerHTML = `
      <div class="pv-empty-art">${ICONS.shield}</div>
      <div class="pv-empty-title">${escapeHtml(title)}</div>
      <div class="pv-empty-body">${escapeHtml(body)}</div>
    `;
    return container;
  }

  function normalizeGroupText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function isUsefulTitle(value) {
    const normalized = normalizeGroupText(value);
    return normalized.length >= 3 && normalized !== "unknown chat";
  }

  function getSessionGroupKey(session) {
    if (session.threadKey) {
      return `${session.provider}:${session.threadKey}`;
    }
    if (session.chatId) {
      return `${session.provider}:${session.chatId}`;
    }
    if (session.chatKey) {
      return `${session.provider}:${session.chatKey}`;
    }
    return `${session.provider}:${session.id}`;
  }

  function getGroupTitle(group) {
    const titledSession = group.sessions.find((session) => isUsefulTitle(session.title));
    if (titledSession) {
      return titledSession.title;
    }
    return getPreview((group.sessions[0] && group.sessions[0].latestText) || "") || "Untitled prompt";
  }

  function getProviderIconUrl(provider) {
    const fileName = provider === "claude" ? "claude_logo.png" : "openai_logo.svg";
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL(`src/ui/${fileName}`);
    }
    return fileName;
  }

  function groupSessionsByChat(sessions) {
    const groups = new Map();

    sessions.forEach((session) => {
      const groupKey = getSessionGroupKey(session);
      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          key: groupKey,
          provider: session.provider,
          updatedAt: session.updatedAt,
          sessions: []
        });
      }

      const group = groups.get(groupKey);
      group.sessions.push(session);
      if (new Date(session.updatedAt) > new Date(group.updatedAt)) {
        group.updatedAt = session.updatedAt;
      }
    });

    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        title: getGroupTitle(group),
        sessions: group.sessions.sort(
          (left, right) => new Date(right.updatedAt) - new Date(left.updatedAt)
        )
      }))
      .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt));
  }

  function matchesQuery(session, groupTitle, query) {
    if (!query) {
      return true;
    }
    const haystack = `${groupTitle}\n${session.title || ""}\n${session.latestText || ""}`.toLowerCase();
    return haystack.includes(query);
  }

  function createIconButton({ icon, label, className = "", pressed = null }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `pv-icon-button ${className}`.trim();
    button.setAttribute("aria-label", label);
    button.title = label;
    if (pressed !== null) {
      button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }
    button.innerHTML = icon;
    return button;
  }

  function createHistorySection(session) {
    const checkpoints = session.checkpoints || [];
    if (!checkpoints.length) {
      return null;
    }

    const fragment = document.createDocumentFragment();
    const isOpen = uiState.expandedHistories.has(session.id);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "pv-history-toggle";
    toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
    toggle.innerHTML = `${ICONS.history}<span>${checkpoints.length} saved ${checkpoints.length === 1 ? "version" : "versions"}</span>`;

    const list = document.createElement("ol");
    list.className = "pv-history";
    list.hidden = !isOpen;

    checkpoints.forEach((checkpoint) => {
      const item = document.createElement("li");
      item.className = "pv-history-item";

      const meta = document.createElement("div");
      meta.className = "pv-history-meta";
      meta.innerHTML = `<span>${escapeHtml(formatRelativeTime(checkpoint.timestamp))}</span>`;
      meta.title = formatTimestamp(checkpoint.timestamp);

      const copyButton = createIconButton({ icon: ICONS.copy, label: "Copy this version" });
      copyButton.addEventListener("click", () => {
        toggle.dispatchEvent(
          new CustomEvent("pv-copy-version", { bubbles: true, detail: { text: checkpoint.text } })
        );
      });
      meta.appendChild(copyButton);

      const text = document.createElement("p");
      text.className = "pv-history-text";
      text.textContent = checkpoint.text;

      item.append(meta, text);
      list.appendChild(item);
    });

    toggle.addEventListener("click", () => {
      const shouldOpen = list.hidden;
      list.hidden = !shouldOpen;
      toggle.setAttribute("aria-expanded", shouldOpen ? "true" : "false");
      if (shouldOpen) {
        uiState.expandedHistories.add(session.id);
      } else {
        uiState.expandedHistories.delete(session.id);
      }
    });

    fragment.append(toggle, list);
    return fragment;
  }

  function createSessionItem(session, handlers) {
    const status = getSessionStatus(session);
    const isOpen = uiState.expandedSessions.has(session.id);

    const item = document.createElement("article");
    item.className = "pv-item";
    item.dataset.sessionId = session.id;

    const metaRow = document.createElement("div");
    metaRow.className = "pv-item-meta-row";

    const chip = document.createElement("span");
    chip.className = `pv-chip tone-${status.tone}`;
    chip.textContent = status.label;

    const time = document.createElement("span");
    time.className = "pv-item-time";
    time.textContent = formatRelativeTime(session.updatedAt);
    time.title = formatTimestamp(session.updatedAt);

    const actions = document.createElement("div");
    actions.className = "pv-item-actions";

    const copyButton = createIconButton({ icon: ICONS.copy, label: "Copy prompt" });
    copyButton.addEventListener("click", () => handlers.copy(session));

    const starButton = createIconButton({
      icon: session.favourite ? ICONS.starFilled : ICONS.star,
      label: session.favourite ? "Remove star" : "Star prompt",
      className: session.favourite ? "is-starred" : "",
      pressed: session.favourite
    });
    starButton.addEventListener("click", () => handlers.favourite(session));

    const deleteButton = createIconButton({
      icon: ICONS.trash,
      label: "Delete prompt",
      className: "pv-danger-hover"
    });
    deleteButton.addEventListener("click", () => handlers.delete(session));

    actions.append(copyButton, starButton, deleteButton);
    metaRow.append(chip, time, actions);

    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = `pv-item-preview${isOpen ? " is-open" : ""}`;
    preview.setAttribute("aria-expanded", isOpen ? "true" : "false");
    preview.title = isOpen ? "Hide full prompt" : "Show full prompt";
    preview.textContent = isOpen ? session.latestText || "" : getPreview(session.latestText || "");

    const detail = document.createElement("div");
    detail.className = "pv-item-detail";
    detail.hidden = !isOpen;

    const attachments = session.attachments || [];
    if (attachments.length) {
      const attachmentsRow = document.createElement("div");
      attachmentsRow.className = "pv-attachments";
      attachments.forEach((name) => {
        const badge = document.createElement("span");
        badge.className = "pv-attachment";
        badge.innerHTML = ICONS.attachment;
        badge.appendChild(document.createTextNode(name));
        attachmentsRow.appendChild(badge);
      });
      detail.appendChild(attachmentsRow);
    }

    const historySection = createHistorySection(session);
    if (historySection) {
      detail.appendChild(historySection);
    }

    preview.addEventListener("click", () => {
      const shouldOpen = detail.hidden;
      detail.hidden = !shouldOpen;
      preview.classList.toggle("is-open", shouldOpen);
      preview.textContent = shouldOpen
        ? session.latestText || ""
        : getPreview(session.latestText || "");
      preview.setAttribute("aria-expanded", shouldOpen ? "true" : "false");
      preview.title = shouldOpen ? "Hide full prompt" : "Show full prompt";
      if (shouldOpen) {
        uiState.expandedSessions.add(session.id);
      } else {
        uiState.expandedSessions.delete(session.id);
      }
    });

    item.append(metaRow, preview, detail);
    return item;
  }

  function createGroupSection(group, handlers, hasLiveDraft) {
    const isOpen = uiState.expandedGroups.has(group.key);

    const section = document.createElement("section");
    section.className = `pv-group${isOpen ? " is-open" : ""}`;

    const head = document.createElement("button");
    head.type = "button";
    head.className = "pv-group-head";
    head.setAttribute("aria-expanded", isOpen ? "true" : "false");

    const providerLabel = getProviderLabel(group.provider);
    const avatar = document.createElement("span");
    avatar.className = "pv-avatar";
    const icon = document.createElement("img");
    icon.alt = providerLabel;
    icon.src = getProviderIconUrl(group.provider);
    if (group.provider === "chatgpt") {
      icon.className = "pv-invert-dark";
    }
    avatar.appendChild(icon);

    const copy = document.createElement("span");
    copy.className = "pv-group-copy";

    const title = document.createElement("span");
    title.className = "pv-group-title";
    title.textContent = group.title || "Untitled chat";
    title.title = group.title || "";

    const sub = document.createElement("span");
    sub.className = "pv-group-sub";
    const count = group.sessions.length;
    sub.innerHTML = `${hasLiveDraft ? '<span class="pv-live-dot" title="A draft is being saved right now"></span>' : ""}<span>${count} ${count === 1 ? "prompt" : "prompts"} · ${escapeHtml(formatRelativeTime(group.updatedAt))}</span>`;

    copy.append(title, sub);

    const chevronHolder = document.createElement("span");
    chevronHolder.innerHTML = ICONS.chevron;

    head.append(avatar, copy, chevronHolder.firstElementChild);

    const body = document.createElement("div");
    body.className = "pv-group-body";
    body.hidden = !isOpen;

    group.sessions.forEach((session) => {
      body.appendChild(createSessionItem(session, handlers));
    });

    head.addEventListener("click", () => {
      const shouldOpen = body.hidden;
      body.hidden = !shouldOpen;
      section.classList.toggle("is-open", shouldOpen);
      head.setAttribute("aria-expanded", shouldOpen ? "true" : "false");
      if (shouldOpen) {
        uiState.expandedGroups.add(group.key);
      } else {
        uiState.expandedGroups.delete(group.key);
      }
    });

    section.append(head, body);
    return section;
  }

  function renderSessionList(container, sessions, handlers, options = {}) {
    container.innerHTML = "";
    const query = normalizeGroupText(options.query || "");

    if (!sessions || !sessions.length) {
      container.appendChild(
        createEmptyState(
          options.emptyTitle || "Nothing saved yet",
          options.emptyBody || "Start typing in ChatGPT or Claude and your drafts will appear here."
        )
      );
      return;
    }

    const groups = groupSessionsByChat(sessions)
      .map((group) => ({
        ...group,
        sessions: group.sessions.filter((session) => matchesQuery(session, group.title, query))
      }))
      .filter((group) => group.sessions.length);

    if (!groups.length) {
      container.appendChild(
        createEmptyState("No matches", "Try a different search — drafts, sent prompts, and chat titles are all searchable.")
      );
      return;
    }

    const list = document.createElement("div");
    list.className = "pv-card-list";

    groups.forEach((group) => {
      const hasLiveDraft = group.sessions.some((session) => session.state === "active");
      list.appendChild(createGroupSection(group, handlers, hasLiveDraft));
    });

    container.appendChild(list);
  }

  globalScope.PromptVaultUI = {
    ICONS,
    renderSessionList,
    createEmptyState,
    escapeHtml
  };
})(typeof self !== "undefined" ? self : window);
