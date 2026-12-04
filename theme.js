(function () {
  "use strict";

  const STORAGE_KEY = "patideneyim_theme";

  function readStoredTheme() {
    try {
      const val = window.localStorage.getItem(STORAGE_KEY);
      return val === "dark" || val === "light" ? val : null;
    } catch (_err) {
      return null;
    }
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (_err) {
      // Depolama kısıtlıysa sessizce devam et
    }
  }

  function getSystemTheme() {
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function getEffectiveTheme() {
    return readStoredTheme() || getSystemTheme();
  }

  function updateToggleButtons(theme) {
    const isDark = theme === "dark";
    const buttons = document.querySelectorAll("[data-theme-toggle]");
    buttons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", isDark ? "true" : "false");
      btn.setAttribute("aria-label", isDark ? "Açık moda geç" : "Karanlık moda geç");

      const labelEl = btn.querySelector(".theme-toggle-label");
      if (labelEl) {
        labelEl.textContent = isDark ? "Açık Mod" : "Karanlık Mod";
      }

      const sunIcon = btn.querySelector(".theme-icon-sun");
      const moonIcon = btn.querySelector(".theme-icon-moon");
      if (sunIcon) {
        sunIcon.classList.toggle("hidden", !isDark);
      }
      if (moonIcon) {
        moonIcon.classList.toggle("hidden", isDark);
      }
    });
  }

  function applyTheme(theme) {
    const normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    updateToggleButtons(normalized);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || getEffectiveTheme();
    const next = current === "dark" ? "light" : "dark";
    writeStoredTheme(next);
    applyTheme(next);
  }

  function initTheme() {
    applyTheme(getEffectiveTheme());

    const buttons = document.querySelectorAll("[data-theme-toggle]");
    buttons.forEach(function (btn) {
      btn.addEventListener("click", toggleTheme);
    });

    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onSystemChange = function (event) {
        if (!readStoredTheme()) {
          applyTheme(event.matches ? "dark" : "light");
        }
      };
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", onSystemChange);
      } else if (typeof mq.addListener === "function") {
        mq.addListener(onSystemChange);
      }
    }

    window.addEventListener("storage", function (event) {
      if (event.key === STORAGE_KEY) {
        applyTheme(getEffectiveTheme());
      }
    });
  }

  function initLegalModal() {
    const modal = document.getElementById("legal-modal");
    if (!modal || modal.dataset.legalModalBound === "1") {
      return;
    }
    modal.dataset.legalModalBound = "1";

    const openBtns = document.querySelectorAll("[data-open-legal-modal]");
    const closeTop = document.getElementById("close-legal-modal");
    const closeFooter = document.getElementById("close-legal-modal-footer");

    const openModal = function () {
      modal.classList.remove("hidden");
    };
    const closeModal = function () {
      modal.classList.add("hidden");
    };

    openBtns.forEach(function (btn) {
      btn.addEventListener("click", openModal);
    });
    if (closeTop) {
      closeTop.addEventListener("click", closeModal);
    }
    if (closeFooter) {
      closeFooter.addEventListener("click", closeModal);
    }
    modal.addEventListener("click", function (event) {
      if (event.target === modal) {
        closeModal();
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initTheme();
    initLegalModal();
  });
})();
