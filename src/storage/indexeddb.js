(function initPromptVaultDb(globalScope) {
  const {
    DB: { name, version, stores }
  } = globalScope.PromptVaultConstants;

  let dbPromise = null;

  function openDb() {
    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, version);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(stores.sessions)) {
          const sessionStore = db.createObjectStore(stores.sessions, {
            keyPath: "id"
          });
          sessionStore.createIndex("by_updatedAt", "updatedAt", { unique: false });
          sessionStore.createIndex("by_chatKey_state", ["chatKey", "state"], {
            unique: false
          });
          sessionStore.createIndex("by_favourite", "favourite", { unique: false });
          sessionStore.createIndex("by_recent", "isRecent", { unique: false });
          sessionStore.createIndex("by_trash", "isInTrash", { unique: false });
        }

        if (!db.objectStoreNames.contains(stores.checkpoints)) {
          const checkpointStore = db.createObjectStore(stores.checkpoints, {
            keyPath: "id"
          });
          checkpointStore.createIndex("by_session", "promptSessionId", { unique: false });
          checkpointStore.createIndex("by_session_type", ["promptSessionId", "type"], {
            unique: false
          });
          checkpointStore.createIndex("by_timestamp", "timestamp", { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return dbPromise;
  }

  function promisifyRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function runTransaction(storeNames, mode, executor) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      const scopedStores = {};
      storeNames.forEach((storeName) => {
        scopedStores[storeName] = transaction.objectStore(storeName);
      });

      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);

      result = executor(scopedStores, transaction);
    });
  }

  async function putSession(session) {
    return runTransaction([stores.sessions], "readwrite", ({ [stores.sessions]: sessionStore }) => {
      sessionStore.put(session);
      return session;
    });
  }

  async function getSession(id) {
    const db = await openDb();
    const transaction = db.transaction([stores.sessions], "readonly");
    return promisifyRequest(transaction.objectStore(stores.sessions).get(id));
  }

  async function getSessions() {
    const db = await openDb();
    const transaction = db.transaction([stores.sessions], "readonly");
    return promisifyRequest(transaction.objectStore(stores.sessions).getAll());
  }

  async function getAllCheckpoints() {
    const db = await openDb();
    const transaction = db.transaction([stores.checkpoints], "readonly");
    return promisifyRequest(transaction.objectStore(stores.checkpoints).getAll());
  }

  async function getCheckpointsBySession(promptSessionId) {
    const db = await openDb();
    const transaction = db.transaction([stores.checkpoints], "readonly");
    const index = transaction.objectStore(stores.checkpoints).index("by_session");
    const items = await promisifyRequest(index.getAll(promptSessionId));
    return items.sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp));
  }

  async function putCheckpoint(checkpoint) {
    return runTransaction([stores.checkpoints], "readwrite", ({ [stores.checkpoints]: checkpointStore }) => {
      checkpointStore.put(checkpoint);
      return checkpoint;
    });
  }

  async function deleteCheckpoint(id) {
    return runTransaction([stores.checkpoints], "readwrite", ({ [stores.checkpoints]: checkpointStore }) => {
      checkpointStore.delete(id);
      return true;
    });
  }

  async function deleteSession(id) {
    return runTransaction(
      [stores.sessions, stores.checkpoints],
      "readwrite",
      ({ [stores.sessions]: sessionStore, [stores.checkpoints]: checkpointStore }) => {
        sessionStore.delete(id);
        const index = checkpointStore.index("by_session");
        const request = index.openCursor(IDBKeyRange.only(id));
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
        return true;
      }
    );
  }

  async function findActiveSessionByChat(chatKey) {
    const db = await openDb();
    const transaction = db.transaction([stores.sessions], "readonly");
    const index = transaction.objectStore(stores.sessions).index("by_chatKey_state");
    const items = await promisifyRequest(index.getAll([chatKey, "active"]));
    return items.sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))[0] || null;
  }

  globalScope.PromptVaultDB = {
    openDb,
    putSession,
    getSession,
    getSessions,
    putCheckpoint,
    getAllCheckpoints,
    getCheckpointsBySession,
    deleteCheckpoint,
    deleteSession,
    findActiveSessionByChat
  };
})(typeof self !== "undefined" ? self : window);
