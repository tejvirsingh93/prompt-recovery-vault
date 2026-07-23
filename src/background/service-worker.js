importScripts(
  "../shared/constants.js",
  "../shared/utils.js",
  "../storage/indexeddb.js"
);

(function initPromptVaultServiceWorker(globalScope) {
  const { ALARMS, STORAGE_KEYS } = globalScope.PromptVaultConstants;
  const {
    createId,
    getSettings,
    saveSettings,
    nowIso,
    normalizeText,
    readChromeStorage,
    writeChromeStorage
  } = globalScope.PromptVaultUtils;
  const {
    putSession,
    getSession,
    getSessions,
    putCheckpoint,
    getAllCheckpoints,
    getCheckpointsBySession,
    deleteCheckpoint,
    deleteSession,
    findActiveSessionByChat
  } = globalScope.PromptVaultDB;

  async function ensureDefaults() {
    await getSettings();
    const stored = await readChromeStorage([STORAGE_KEYS.trackedChats]);
    if (!stored[STORAGE_KEYS.trackedChats]) {
      await writeChromeStorage({ [STORAGE_KEYS.trackedChats]: {} });
    }
  }

  async function getTrackedChats() {
    const stored = await readChromeStorage([STORAGE_KEYS.trackedChats]);
    return stored[STORAGE_KEYS.trackedChats] || {};
  }

  async function saveTrackedChats(nextTrackedChats) {
    await writeChromeStorage({ [STORAGE_KEYS.trackedChats]: nextTrackedChats });
  }

  function getTrackedThreadKey(payload, trackedChat) {
    return (
      (trackedChat && trackedChat.threadKey) ||
      payload.threadKey ||
      payload.chatKey ||
      createId("thread")
    );
  }

  function getPromptTitle(text, fallbackTitle) {
    const cleanText = normalizeText(text);
    if (!cleanText) {
      const cleanFallback = normalizeText(fallbackTitle);
      return cleanFallback || "Unknown Chat";
    }

    const words = cleanText.split(/\s+/).filter(Boolean).slice(0, 8).join(" ");
    return words.length > 48 ? `${words.slice(0, 45).trim()}...` : words;
  }

  function getTrackingCandidates(trackedChats, payload) {
    const entries = Object.entries(trackedChats);
    return entries.filter(([, tracked]) => {
      if (!tracked || tracked.provider !== payload.provider) {
        return false;
      }
      if (tracked.threadKey && payload.threadKey && tracked.threadKey === payload.threadKey) {
        return true;
      }
      if (tracked.chatId && payload.chatId && tracked.chatId === payload.chatId) {
        return true;
      }
      if (tracked.url && payload.url && tracked.url === payload.url) {
        return true;
      }
      return false;
    });
  }

  async function resolveTrackingState(payload) {
    const settings = await getSettings();
    const trackedChats = await getTrackedChats();
    const directMatch = trackedChats[payload.chatKey];
    if (directMatch) {
      return {
        trackingEnabled: directMatch.enabled !== false,
        canonicalChatKey: payload.chatKey,
        threadKey: getTrackedThreadKey(payload, directMatch),
        trackedChats
      };
    }

    const candidates = getTrackingCandidates(trackedChats, payload);
    if (!candidates.length) {
      return {
        trackingEnabled: Boolean(settings.autoTrack),
        canonicalChatKey: payload.chatKey,
        threadKey: payload.threadKey || payload.chatKey,
        trackedChats
      };
    }

    const [oldChatKey, trackedChat] = candidates[0];
    if (oldChatKey !== payload.chatKey) {
      delete trackedChats[oldChatKey];
      trackedChats[payload.chatKey] = {
        ...trackedChat,
        threadKey: getTrackedThreadKey(payload, trackedChat),
        chatId: payload.chatId,
        url: payload.url,
        title: payload.title || trackedChat.title,
        updatedAt: nowIso()
      };
      await saveTrackedChats(trackedChats);
    }

    const migrated = trackedChats[payload.chatKey] || candidates[0][1];
    return {
      trackingEnabled: migrated.enabled !== false,
      canonicalChatKey: payload.chatKey,
      threadKey: getTrackedThreadKey(payload, migrated),
      trackedChats
    };
  }

  async function cleanupExpiredTrash() {
    const sessions = await getSessions();
    const now = Date.now();
    const expired = sessions.filter(
      (session) =>
        session.isInTrash &&
        session.trashExpiresAt &&
        new Date(session.trashExpiresAt).getTime() <= now
    );

    for (const session of expired) {
      await deleteSession(session.id);
    }
  }

  async function enforceRecentLimit() {
    const settings = await getSettings();
    const recentSessions = (await getSessions())
      .filter((session) => session.isRecent && !session.isInTrash)
      .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt));

    if (recentSessions.length <= settings.recentLimit) {
      return;
    }

    const overflow = recentSessions.slice(settings.recentLimit);
    for (const session of overflow) {
      if (session.favourite) {
        session.isRecent = false;
      } else {
        session.isRecent = false;
        session.isInTrash = true;
        session.trashedAt = nowIso();
        session.trashExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      }
      await putSession(session);
    }
  }

  // One checkpoint load for the whole list instead of one query per session.
  async function buildCheckpointIndex() {
    const checkpoints = await getAllCheckpoints();
    const bySession = new Map();
    checkpoints.forEach((checkpoint) => {
      const list = bySession.get(checkpoint.promptSessionId) || [];
      list.push(checkpoint);
      bySession.set(checkpoint.promptSessionId, list);
    });
    bySession.forEach((list) =>
      list.sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
    );
    return bySession;
  }

  async function findBestSessionMatch(payload, options = {}) {
    if (payload.sessionId) {
      const existingSession = await getSession(payload.sessionId);
      if (existingSession) {
        return existingSession;
      }
    }

    if (payload.chatKey && !options.anyState) {
      const activeSession = await findActiveSessionByChat(payload.chatKey);
      if (activeSession) {
        return activeSession;
      }
    }

    const sessions = (await getSessions())
      .filter((session) => session.provider === payload.provider && !session.isInTrash)
      .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt));

    return (
      (options.matchThreadKey &&
        payload.threadKey &&
        sessions.find((session) => session.threadKey && session.threadKey === payload.threadKey)) ||
      (options.includeSameChatHistory &&
        sessions.find((session) => payload.chatId && session.chatId && session.chatId === payload.chatId)) ||
      (options.includeSameChatHistory &&
        sessions.find((session) => payload.url && session.url && session.url === payload.url)) ||
      null
    );
  }

  async function listAllViews() {
    await cleanupExpiredTrash();
    const [sessions, checkpointIndex] = await Promise.all([
      getSessions(),
      buildCheckpointIndex()
    ]);

    const hydrate = (session) => ({
      ...session,
      checkpoints: checkpointIndex.get(session.id) || []
    });
    const newestFirst = (left, right) => new Date(right.updatedAt) - new Date(left.updatedAt);

    return {
      recent: sessions
        .filter((session) => session.isRecent && !session.isInTrash)
        .sort(newestFirst)
        .map(hydrate),
      favourites: sessions
        .filter((session) => session.favourite && !session.isInTrash)
        .sort(newestFirst)
        .map(hydrate)
    };
  }

  async function createOrUpdateActiveSession(payload) {
    const text = normalizeText(payload.text);
    if (!text) {
      return null;
    }

    let session = await findBestSessionMatch(payload);
    const isNewSession = !session;
    if (!session) {
      session = {
        id: createId("session"),
        provider: payload.provider,
        chatId: payload.chatId,
        chatKey: payload.chatKey,
        threadKey: payload.threadKey || payload.chatKey,
        title: getPromptTitle(text, payload.title),
        url: payload.url,
        favourite: false,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        latestText: text,
        attachments: payload.attachments || [],
        state: "active",
        isRecent: true,
        isInTrash: false,
        trashedAt: null,
        trashExpiresAt: null
      };
    } else {
      session.chatKey = payload.chatKey || session.chatKey;
      session.threadKey = payload.threadKey || session.threadKey || payload.chatKey;
      session.title = getPromptTitle(text, payload.title || session.title);
      session.url = payload.url || session.url;
      session.chatId = payload.chatId || session.chatId;
      session.latestText = text;
      session.attachments = payload.attachments || session.attachments || [];
      session.updatedAt = nowIso();
      session.endedAt = null;
      session.state = "active";
      session.isRecent = true;
      session.isInTrash = false;
      session.trashedAt = null;
      session.trashExpiresAt = null;
    }

    await putSession(session);
    if (isNewSession) {
      await enforceRecentLimit();
    }
    return session;
  }

  async function addCheckpoint(payload) {
    const text = normalizeText(payload.text);
    if (!text) {
      return null;
    }

    let session = await findBestSessionMatch(payload, {
      includeSameChatHistory: true,
      matchThreadKey: true
    });
    if (!session) {
      session = await createOrUpdateActiveSession(payload);
    }
    if (!session) {
      return null;
    }

    const checkpointType = payload.checkpointType || "auto";
    const existingCheckpoints = await getCheckpointsBySession(session.id);
    const lastCheckpoint = existingCheckpoints[0];
    if (checkpointType === "auto" && lastCheckpoint && lastCheckpoint.text === text) {
      return null;
    }

    const checkpoint = {
      id: createId("checkpoint"),
      promptSessionId: session.id,
      text,
      type: checkpointType,
      timestamp: nowIso()
    };

    await putCheckpoint(checkpoint);

    if (checkpointType === "auto") {
      const autoCheckpoints = (await getCheckpointsBySession(session.id))
        .filter((item) => item.type === "auto")
        .sort((left, right) => new Date(left.timestamp) - new Date(right.timestamp));
      while (autoCheckpoints.length > 15) {
        const oldest = autoCheckpoints.shift();
        await deleteCheckpoint(oldest.id);
      }
    }

    session.latestText = text;
    session.updatedAt = nowIso();
    session.isRecent = true;
    session.isInTrash = false;
    session.trashedAt = null;
    session.trashExpiresAt = null;
    await putSession(session);
    await enforceRecentLimit();
    return {
      checkpoint,
      session
    };
  }

  async function finalizeSession(payload, state) {
    let session = await findBestSessionMatch(payload, {
      anyState: true,
      includeSameChatHistory: true,
      matchThreadKey: true
    });
    if (!session && payload.text) {
      session = await createOrUpdateActiveSession(payload);
    }
    if (!session) {
      return null;
    }

    const text = normalizeText(payload.text);
    if (text) {
      session.latestText = text;
    }
    session.chatKey = payload.chatKey || session.chatKey;
    session.threadKey = payload.threadKey || session.threadKey || payload.chatKey;
    session.attachments = payload.attachments || session.attachments || [];
    session.title = getPromptTitle(text || session.latestText, payload.title || session.title);
    session.url = payload.url || session.url;
    session.updatedAt = nowIso();
    session.endedAt = nowIso();
    session.state = state;
    await putSession(session);
    await enforceRecentLimit();
    return session;
  }

  async function toggleTracking(payload) {
    const trackedChats = await getTrackedChats();
    const existingTrackedChat = trackedChats[payload.chatKey];
    trackedChats[payload.chatKey] = {
      provider: payload.provider,
      chatId: payload.chatId,
      url: payload.url,
      threadKey: getTrackedThreadKey(payload, existingTrackedChat),
      title: payload.title || "Unknown Chat",
      enabled: Boolean(payload.enabled),
      updatedAt: nowIso()
    };
    await saveTrackedChats(trackedChats);
    return Boolean(payload.enabled);
  }

  async function getPageState(payload) {
    const settings = await getSettings();
    const trackingState = await resolveTrackingState(payload);
    return {
      settings,
      trackingEnabled: trackingState.trackingEnabled,
      chatKey: trackingState.canonicalChatKey,
      threadKey: trackingState.threadKey
    };
  }

  async function toggleFavourite(sessionId) {
    const session = await getSession(sessionId);
    if (!session) {
      return null;
    }
    session.favourite = !session.favourite;
    if (session.favourite) {
      session.isInTrash = false;
      session.trashedAt = null;
      session.trashExpiresAt = null;
    }
    session.updatedAt = nowIso();
    await putSession(session);
    await enforceRecentLimit();
    return session;
  }

  async function migrateSession(payload) {
    const session = await getSession(payload.sessionId);
    if (!session || !payload.chatKey) {
      return null;
    }

    const oldChatKey = session.chatKey;
    session.chatId = payload.chatId || session.chatId;
    session.chatKey = payload.chatKey;
    session.threadKey = payload.threadKey || payload.chatKey;
    session.url = payload.url || session.url;
    const cleanTitle = normalizeText(payload.title);
    if (cleanTitle && cleanTitle !== "Unknown Chat") {
      session.title = cleanTitle;
    }
    session.updatedAt = session.updatedAt || nowIso();
    await putSession(session);

    // Carry any per-chat tracking override across the key change.
    if (oldChatKey && oldChatKey !== payload.chatKey) {
      const trackedChats = await getTrackedChats();
      if (trackedChats[oldChatKey]) {
        trackedChats[payload.chatKey] = {
          ...trackedChats[oldChatKey],
          chatId: payload.chatId,
          url: payload.url,
          threadKey: payload.threadKey || payload.chatKey,
          updatedAt: nowIso()
        };
        delete trackedChats[oldChatKey];
        await saveTrackedChats(trackedChats);
      }
    }

    return session;
  }

  async function restoreSession(sessionId) {
    const session = await getSession(sessionId);
    if (!session) {
      return null;
    }
    session.isRecent = true;
    session.isInTrash = false;
    session.trashedAt = null;
    session.trashExpiresAt = null;
    session.updatedAt = nowIso();
    await putSession(session);
    await enforceRecentLimit();
    return session;
  }

  async function trashSession(sessionId) {
    const session = await getSession(sessionId);
    if (!session) {
      return null;
    }
    session.favourite = false;
    session.isRecent = false;
    session.isInTrash = true;
    session.trashedAt = nowIso();
    session.trashExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    session.updatedAt = nowIso();
    await putSession(session);
    return session;
  }

  chrome.runtime.onInstalled.addListener(async () => {
    await ensureDefaults();
    chrome.alarms.create(ALARMS.cleanupTrash, { periodInMinutes: 60 });
  });

  chrome.runtime.onStartup.addListener(async () => {
    await ensureDefaults();
    chrome.alarms.create(ALARMS.cleanupTrash, { periodInMinutes: 60 });
  });

  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === ALARMS.cleanupTrash) {
      await cleanupExpiredTrash();
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
      switch (message.type) {
        case "page.getState":
          sendResponse(await getPageState(message));
          return;
        case "tracking.set":
          sendResponse({ enabled: await toggleTracking(message) });
          return;
        case "draft.sync":
          sendResponse({ session: await createOrUpdateActiveSession(message) });
          return;
        case "checkpoint.add":
          sendResponse(await addCheckpoint(message));
          return;
        case "session.submit":
          sendResponse({ session: await finalizeSession(message, "submitted") });
          return;
        case "session.cleared":
          sendResponse({ session: await finalizeSession(message, "cleared") });
          return;
        case "popup.getData": {
          const [settings, views] = await Promise.all([getSettings(), listAllViews()]);
          sendResponse({ settings, ...views });
          return;
        }
        case "session.toggleFavourite":
          sendResponse({ session: await toggleFavourite(message.sessionId) });
          return;
        case "session.delete":
          sendResponse({ session: await trashSession(message.sessionId) });
          return;
        case "session.restore":
          sendResponse({ session: await restoreSession(message.sessionId) });
          return;
        case "session.migrate":
          sendResponse({ session: await migrateSession(message) });
          return;
        case "settings.save":
          sendResponse({ settings: await saveSettings(message.settings || {}) });
          await enforceRecentLimit();
          return;
        default:
          sendResponse({ error: "Unknown message type" });
      }
    })().catch((error) => {
      sendResponse({ error: error.message || String(error) });
    });
    return true;
  });

  ensureDefaults().catch((error) => {
    console.error("Prompt Recovery Vault initialization failed", error);
  });
})(self);
