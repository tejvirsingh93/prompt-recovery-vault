(function registerChatGptAdapter(globalScope) {
  function isEditableNode(element) {
    return Boolean(
      element &&
      element.nodeType === Node.ELEMENT_NODE &&
      (
        element.matches("textarea") ||
        element.matches("[contenteditable='true']") ||
        element.getAttribute("role") === "textbox"
      )
    );
  }

  function isVisible(element) {
    if (!element) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  }

  function getCandidates() {
    return Array.from(
      document.querySelectorAll(
        [
          "#prompt-textarea",
          "textarea#prompt-textarea",
          "textarea[aria-label*='ChatGPT']",
          "textarea[placeholder*='Message']",
          "[contenteditable='true'][role='textbox']",
          "[contenteditable='true'][data-lexical-editor='true']",
          "[contenteditable='true']#prompt-textarea",
          "[contenteditable='true'][aria-label*='ChatGPT']",
          "[contenteditable='true'][data-testid*='prompt']"
        ].join(",")
      )
    ).filter(isVisible);
  }

  function resolveInput(target) {
    if (!target) {
      return null;
    }

    const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
    if (!element) {
      return null;
    }

    const directMatch = isEditableNode(element) ? element : null;
    const ancestorMatch = element.closest(
      [
        "#prompt-textarea",
        "textarea[aria-label*='ChatGPT']",
        "textarea[placeholder*='Message']",
        "[contenteditable='true'][role='textbox']",
        "[contenteditable='true'][data-lexical-editor='true']",
        "[contenteditable='true']#prompt-textarea",
        "[contenteditable='true'][aria-label*='ChatGPT']",
        "[contenteditable='true'][data-testid*='prompt']"
      ].join(",")
    );

    const resolved = ancestorMatch || directMatch;
    return resolved && isVisible(resolved) ? resolved : null;
  }

  function findInput() {
    const candidates = getCandidates();
    if (!candidates.length) {
      return null;
    }
    return (
      candidates.find((element) => element.id === "prompt-textarea") ||
      candidates.find((element) => element.getAttribute("role") === "textbox") ||
      candidates[0]
    );
  }

  function getText(input) {
    if (!input) {
      return "";
    }
    if ("value" in input) {
      return input.value || "";
    }
    const blockNodes = input.querySelectorAll("p, div, li");
    if (blockNodes.length) {
      const text = Array.from(blockNodes)
        .map((node) => (node.innerText || node.textContent || "").trim())
        .filter(Boolean)
        .join("\n");
      if (text) {
        return text;
      }
    }
    return input.innerText || input.textContent || "";
  }

  function isGenericTitle(text) {
    return (
      !text ||
      text.length < 3 ||
      /^(chatgpt|chatgpt plus|new chat|untitled)$/i.test(text) ||
      /^(what can i help|what are you working|where should we begin|ready when you are)/i.test(text)
    );
  }

  function getTitle() {
    const docTitle = (document.title || "")
      .replace(/\s*[-–|]\s*ChatGPT.*$/i, "")
      .replace(/^ChatGPT\s*[-–|]\s*/i, "")
      .trim();
    if (!isGenericTitle(docTitle)) {
      return docTitle;
    }

    const candidates = ["[data-testid='conversation-title']", "main h1", "header h1"];
    for (const selector of candidates) {
      const node = document.querySelector(selector);
      const text = ((node && node.textContent) || "").trim();
      if (!isGenericTitle(text)) {
        return text;
      }
    }
    return "Unknown Chat";
  }

  function getChatId() {
    const match = window.location.pathname.match(/\/c\/([^/?#]+)/);
    return match ? match[1] : null;
  }

  function getAttachmentNames(input) {
    const scope = input && input.closest("form") ? input.closest("form") : document;
    const names = new Set();
    scope.querySelectorAll("button, span, div").forEach((node) => {
      const text = (node.textContent || "").trim();
      if (!text || text.length < 3 || text.length > 120) {
        return;
      }
      if (/\.(pdf|docx|doc|txt|csv|png|jpg|jpeg|gif|webp|json|md)$/i.test(text)) {
        names.add(text);
      }
    });
    return Array.from(names).slice(0, 10);
  }

  function installSubmitListeners(input, onSubmit) {
    if (!input) {
      return () => {};
    }

    const keyHandler = (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        onSubmit();
      }
    };

    const root = input.closest("form") || document;
    const clickHandler = (event) => {
      const button = event.target && event.target.closest("button");
      if (!button) {
        return;
      }
      const label = [
        button.getAttribute("aria-label"),
        button.getAttribute("data-testid"),
        button.textContent
      ]
        .join(" ")
        .toLowerCase();
      if (label.includes("send") || label.includes("submit")) {
        onSubmit();
      }
    };

    input.addEventListener("keydown", keyHandler, true);
    root.addEventListener("click", clickHandler, true);

    return () => {
      input.removeEventListener("keydown", keyHandler, true);
      root.removeEventListener("click", clickHandler, true);
    };
  }

  globalScope.PromptVaultAdapters.register({
    provider: "chatgpt",
    findInput,
    resolveInput,
    getText,
    getTitle,
    getChatId,
    getAttachmentNames,
    installSubmitListeners
  });
})(typeof self !== "undefined" ? self : window);
