/* =========================================================
   RESONA SETTINGS MANAGER
   File: js/settings.js

   FEATURES:
   - Settings navigation
   - Appearance preferences
   - Theme management
   - Playback preferences
   - Privacy preferences
   - Notification preferences
   - Local settings storage
   - Reset settings
   - Account management interface

   STORAGE:
   localStorage: resona_settings_v1

   BACKEND STATUS: NOT CONNECTED
========================================================= */

(() => {
  "use strict";


  const Settings = {

    STORAGE_KEY: "resona_settings_v1",

    state: {

      appearance: {
        theme: "dark",
        accent: "purple",
        compactMode: false,
        animations: true
      },

      playback: {
        audioQuality: "high",
        autoplay: true,
        crossfade: false,
        crossfadeDuration: 5,
        normalizeVolume: false,
        explicitContent: true
      },

      privacy: {
        publicProfile: true,
        showActivity: true,
        personalizedRecommendations: true,
        dataCollection: true
      },

      notifications: {
        newReleases: true,
        artistUpdates: true,
        playlistUpdates: true,
        recommendations: true,
        productUpdates: false,
        emailNotifications: true,
        pushNotifications: true
      }

    },


    /* =========================================
       INITIALIZATION
    ========================================= */

    init() {

      this.loadSettings();

      this.bindNavigation();

      this.bindSettingControls();

      this.bindThemeControls();

      this.bindActionButtons();

      this.restoreControls();

      this.applyAppearance();

      console.log(
        "Resona Settings initialized."
      );

    },


    /* =========================================
       LOAD SETTINGS
    ========================================= */

    loadSettings() {

      try {

        const saved = localStorage.getItem(
          this.STORAGE_KEY
        );

        if (!saved) return;

        const parsed = JSON.parse(saved);


        Object.keys(this.state).forEach(category => {

          if (
            parsed[category] &&
            typeof parsed[category] === "object"
          ) {

            this.state[category] = {

              ...this.state[category],

              ...parsed[category]

            };

          }

        });

      } catch (error) {

        console.error(
          "Unable to load Resona settings:",
          error
        );

      }

    },


    /* =========================================
       SAVE SETTINGS
    ========================================= */

    saveSettings() {

      try {

        localStorage.setItem(

          this.STORAGE_KEY,

          JSON.stringify(this.state)

        );

        return true;

      } catch (error) {

        console.error(
          "Unable to save Resona settings:",
          error
        );

        this.showMessage(
          "Unable to save settings on this device.",
          "error"
        );

        return false;

      }

    },


    /* =========================================
       UPDATE SETTING
    ========================================= */

    updateSetting(category, key, value) {

      if (!this.state[category]) return false;

      if (
        !Object.prototype.hasOwnProperty.call(
          this.state[category],
          key
        )
      ) {

        console.warn(
          "Unknown setting:",
          category,
          key
        );

        return false;

      }


      this.state[category][key] = value;


      this.saveSettings();


      if (category === "appearance") {

        this.applyAppearance();

      }


      this.showMessage(
        "Setting saved on this device.",
        "success"
      );


      return true;

    },


    /* =========================================
       GET SETTING
    ========================================= */

    getSetting(category, key) {

      return this.state[category]?.[key];

    },


    /* =========================================
       SETTINGS NAVIGATION
    ========================================= */

    bindNavigation() {

      const buttons = document.querySelectorAll(
        "[data-settings-section]"
      );


      buttons.forEach(button => {

        button.addEventListener("click", event => {

          event.preventDefault();

          this.openSection(
            button.dataset.settingsSection
          );

        });

      });


      const shortcuts = document.querySelectorAll(
        "[data-open-settings]"
      );


      shortcuts.forEach(button => {

        button.addEventListener("click", () => {

          this.openSection(
            button.dataset.openSettings
          );

        });

      });

    },


    openSection(sectionName) {

      const sections = document.querySelectorAll(
        "[data-settings-panel]"
      );


      const buttons = document.querySelectorAll(
        "[data-settings-section]"
      );


      const target = document.querySelector(
        `[data-settings-panel="${sectionName}"]`
      );


      if (!target) {

        console.warn(
          "Settings section not found:",
          sectionName
        );

        return;

      }


      sections.forEach(section => {

        section.hidden =
          section.dataset.settingsPanel !== sectionName;

      });


      buttons.forEach(button => {

        const active =
          button.dataset.settingsSection === sectionName;


        button.classList.toggle(
          "active",
          active
        );


        if (active) {

          button.setAttribute(
            "aria-current",
            "page"
          );

        } else {

          button.removeAttribute(
            "aria-current"
          );

        }

      });


      window.scrollTo({

        top: 0,

        behavior: "smooth"

      });

    },


    /* =========================================
       SETTING CONTROLS
    ========================================= */

    bindSettingControls() {

      const controls = document.querySelectorAll(
        "[data-setting]"
      );


      controls.forEach(control => {

        const identifier =
          control.dataset.setting;


        const parts = identifier.split(".");


        if (parts.length !== 2) return;


        const [category, key] = parts;


        const eventName =

          control.type === "checkbox" ||
          control.type === "radio"

            ? "change"

            : "change";


        control.addEventListener(
          eventName,
          () => {

            let value;


            if (control.type === "checkbox") {

              value = control.checked;

            } else if (control.type === "number") {

              value = Number(control.value);

            } else {

              value = control.value;

            }


            this.updateSetting(
              category,
              key,
              value
            );

          }
        );

      });

    },


    /* =========================================
       RESTORE CONTROL VALUES
    ========================================= */

    restoreControls() {

      const controls = document.querySelectorAll(
        "[data-setting]"
      );


      controls.forEach(control => {

        const parts =
          control.dataset.setting.split(".");


        if (parts.length !== 2) return;


        const [category, key] = parts;


        const value =
          this.getSetting(category, key);


        if (value === undefined) return;


        if (control.type === "checkbox") {

          control.checked = Boolean(value);

        } else if (control.type === "radio") {

          control.checked =
            control.value === String(value);

        } else {

          control.value = value;

        }

      });

    },


    /* =========================================
       APPEARANCE / THEME
    ========================================= */

    bindThemeControls() {

      const themeButtons = document.querySelectorAll(
        "[data-theme]"
      );


      themeButtons.forEach(button => {

        button.addEventListener("click", () => {

          const theme = button.dataset.theme;


          const allowedThemes = [
            "dark",
            "light",
            "system"
          ];


          if (!allowedThemes.includes(theme)) return;


          this.updateSetting(
            "appearance",
            "theme",
            theme
          );


          this.updateThemeButtons();

        });

      });


      const accentButtons = document.querySelectorAll(
        "[data-accent]"
      );


      accentButtons.forEach(button => {

        button.addEventListener("click", () => {

          const accent = button.dataset.accent;


          const allowedAccents = [
            "purple",
            "teal",
            "blue",
            "pink"
          ];


          if (!allowedAccents.includes(accent)) return;


          this.updateSetting(
            "appearance",
            "accent",
            accent
          );


          this.updateAccentButtons();

        });

      });


      this.updateThemeButtons();

      this.updateAccentButtons();

    },


    applyAppearance() {

      const root = document.documentElement;


      const appearance = this.state.appearance;


      let theme = appearance.theme;


      if (theme === "system") {

        theme = window.matchMedia(
          "(prefers-color-scheme: light)"
        ).matches

          ? "light"

          : "dark";

      }


      root.dataset.theme = theme;


      root.dataset.accent = appearance.accent;


      root.classList.toggle(
        "compact-mode",
        appearance.compactMode
      );


      root.classList.toggle(
        "reduced-motion",
        !appearance.animations
      );


      const accents = {

        purple: "#9147E8",

        teal: "#35D6C0",

        blue: "#4287F5",

        pink: "#E85AA9"

      };


      root.style.setProperty(
        "--resona-accent",
        accents[appearance.accent] || accents.purple
      );


      root.style.setProperty(
        "--purple",
        accents[appearance.accent] || accents.purple
      );


      root.style.setProperty(
        "--purple-2",
        accents[appearance.accent] || accents.purple
      );

    },


    updateThemeButtons() {

      document.querySelectorAll(
        "[data-theme]"
      ).forEach(button => {

        const active =
          button.dataset.theme ===
          this.state.appearance.theme;


        button.classList.toggle(
          "active",
          active
        );

        button.setAttribute(
          "aria-pressed",
          String(active)
        );

      });

    },


    updateAccentButtons() {

      document.querySelectorAll(
        "[data-accent]"
      ).forEach(button => {

        const active =
          button.dataset.accent ===
          this.state.appearance.accent;


        button.classList.toggle(
          "active",
          active
        );

        button.setAttribute(
          "aria-pressed",
          String(active)
        );

      });

    },


    /* =========================================
       RESET SETTINGS
    ========================================= */

    resetSettings() {

      const confirmed = window.confirm(
        "Are you sure you want to restore all settings to their default values?"
      );


      if (!confirmed) return;


      this.state = {

        appearance: {
          theme: "dark",
          accent: "purple",
          compactMode: false,
          animations: true
        },

        playback: {
          audioQuality: "high",
          autoplay: true,
          crossfade: false,
          crossfadeDuration: 5,
          normalizeVolume: false,
          explicitContent: true
        },

        privacy: {
          publicProfile: true,
          showActivity: true,
          personalizedRecommendations: true,
          dataCollection: true
        },

        notifications: {
          newReleases: true,
          artistUpdates: true,
          playlistUpdates: true,
          recommendations: true,
          productUpdates: false,
          emailNotifications: true,
          pushNotifications: true
        }

      };


      this.saveSettings();

      this.restoreControls();

      this.applyAppearance();

      this.updateThemeButtons();

      this.updateAccentButtons();


      this.showMessage(
        "Settings restored to their defaults.",
        "success"
      );

    },


    /* =========================================
       ACCOUNT ACTIONS
    ========================================= */

    bindActionButtons() {

      const resetButton = document.querySelector(
        "[data-reset-settings]"
      );


      resetButton?.addEventListener(
        "click",
        () => this.resetSettings()
      );


      const buttons = document.querySelectorAll(
        "[data-settings-action]"
      );


      buttons.forEach(button => {

        button.addEventListener("click", () => {

          const action =
            button.dataset.settingsAction;


          const messages = {

            logout:
              "Logout will become available after authentication is connected.",

            changePassword:
              "Password changes will be handled through Resona's authentication system.",

            deleteAccount:
              "Account deletion requires secure server-side verification.",

            manageSubscription:
              "Subscription management will become available when billing is connected.",

            downloadData:
              "Your account data export will become available when the backend is connected.",

            privacyPolicy:
              "The Resona Privacy Policy will be available here.",

            help:
              "Resona Help Centre will be connected here."

          };


          if (messages[action]) {

            this.showMessage(
              messages[action],
              "info"
            );

          }

        });

      });

    },


    /* =========================================
       SYSTEM THEME LISTENER
    ========================================= */

    watchSystemTheme() {

      const media = window.matchMedia(
        "(prefers-color-scheme: light)"
      );


      media.addEventListener("change", () => {

        if (
          this.state.appearance.theme === "system"
        ) {

          this.applyAppearance();

        }

      });

    },


    /* =========================================
       MESSAGE SYSTEM
    ========================================= */

    showMessage(message, type = "info") {

      let box = document.getElementById(
        "resonaSettingsMessage"
      );


      if (!box) {

        box = document.createElement("div");

        box.id = "resonaSettingsMessage";

        box.setAttribute("role", "status");

        box.setAttribute("aria-live", "polite");

        box.style.cssText = `
          position: fixed;
          bottom: 25px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 99999;
          width: min(90%, 420px);
          padding: 15px 18px;
          border-radius: 12px;
          font-size: 13px;
          line-height: 1.6;
          text-align: center;
          box-shadow: 0 10px 35px rgba(0,0,0,.3);
        `;


        document.body.appendChild(box);

      }


      const styles = {

        success: {
          background: "#12372F",
          border: "1px solid #35D6C0",
          color: "#8FF5DF"
        },

        error: {
          background: "#3A1922",
          border: "1px solid #FF8090",
          color: "#FFADB7"
        },

        info: {
          background: "#281A3D",
          border: "1px solid #9147E8",
          color: "#D3A9FF"
        }

      };


      Object.assign(
        box.style,
        styles[type] || styles.info
      );


      box.textContent = message;


      clearTimeout(this.messageTimer);


      this.messageTimer = setTimeout(() => {

        box.remove();

      }, 4000);

    }

  };


  /* =========================================
     INITIALIZE
  ========================================= */

  document.addEventListener(
    "DOMContentLoaded",
    () => {

      Settings.init();

      Settings.watchSystemTheme();

    }
  );


  window.ResonaSettings = Settings;


})();
