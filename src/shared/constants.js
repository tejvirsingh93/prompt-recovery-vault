(function initPromptVaultConstants(globalScope) {
  const DEFAULT_SETTINGS = {
    autoTrack: true,
    checkpointIntervalSeconds: 60,
    recentLimit: 50,
    theme: "system"
  };

  const STORAGE_KEYS = {
    settings: "promptVault.settings",
    trackedChats: "promptVault.trackedChats"
  };

  const DB = {
    name: "promptRecoveryVault",
    version: 1,
    stores: {
      sessions: "sessions",
      checkpoints: "checkpoints"
    }
  };

  const ALARMS = {
    cleanupTrash: "promptVault.cleanupTrash"
  };

  globalScope.PromptVaultConstants = {
    DEFAULT_SETTINGS,
    STORAGE_KEYS,
    DB,
    ALARMS
  };
})(typeof self !== "undefined" ? self : window);
