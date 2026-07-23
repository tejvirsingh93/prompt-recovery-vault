(function initPromptVaultAdapters(globalScope) {
  const registry = new Map();

  function register(adapter) {
    registry.set(adapter.provider, adapter);
  }

  function get(provider) {
    return registry.get(provider) || null;
  }

  function detectProvider(hostname) {
    if (hostname === "chat.openai.com" || hostname === "chatgpt.com") {
      return "chatgpt";
    }
    if (hostname === "claude.ai") {
      return "claude";
    }
    return null;
  }

  globalScope.PromptVaultAdapters = {
    register,
    get,
    detectProvider
  };
})(typeof self !== "undefined" ? self : window);
