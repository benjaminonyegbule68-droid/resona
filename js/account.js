/* =========================================================
   RESONA ACCOUNT MANAGEMENT
   File: js/account.js

   Handles:
   - Account dashboard navigation
   - Profile information
   - Personal information editing
   - Local preference storage
   - Privacy controls
   - Security interface
   - Artist account interface
   - Account management

   BACKEND STATUS: NOT CONNECTED
========================================================= */

(() => {
  "use strict";

  const Account = {

    STORAGE_KEY: "resona_account_ui_v1",

    state: {
      activeSection: "overview",
      profile: {
        name: "",
        email: "",
        username: "",
        bio: ""
      },
      preferences: {
        publicProfile: true,
        personalizedRecommendations: true,
        activityStatus: true,
        emailNotifications: true
      }
    },


    /* =========================================
       INITIALIZATION
    ========================================= */

    init() {

      this.loadLocalData();

      this.bindNavigation();

      this.bindProfileForms();

      this.bindPreferenceControls();

      this.bindAccountActions();

      this.bindArtistActions();

      this.updateProfileDisplay();

      this.showInitialSection();

      console.log("Resona Account UI initialized.");

    },


    /* =========================================
       LOCAL STORAGE
    ========================================= */

    loadLocalData() {

      try {

        const saved = localStorage.getItem(this.STORAGE_KEY);

        if (!saved) return;

        const data = JSON.parse(saved);

        if (data.profile) {

          this.state.profile = {
            ...this.state.profile,
            ...data.profile
          };

        }

        if (data.preferences) {

          this.state.preferences = {
            ...this.state.preferences,
            ...data.preferences
          };

        }

      } catch (error) {

        console.error(
          "Unable to load Resona account preferences:",
          error
        );

      }

    },


    saveLocalData() {

      try {

        const data = {
          profile: this.state.profile,
          preferences: this.state.preferences
        };

        localStorage.setItem(
          this.STORAGE_KEY,
          JSON.stringify(data)
        );

        return true;

      } catch (error) {

        console.error(
          "Unable to save account information:",
          error
        );

        return false;

      }

    },


    /* =========================================
       SECTION NAVIGATION
    ========================================= */

    bindNavigation() {

      const navigationItems = document.querySelectorAll(
        "[data-account-section]"
      );

      navigationItems.forEach(item => {

        item.addEventListener("click", event => {

          event.preventDefault();

          const section = item.dataset.accountSection;

          if (section) {
            this.openSection(section);
          }

        });

      });


      const sectionButtons = document.querySelectorAll(
        "[data-open-account]"
      );

      sectionButtons.forEach(button => {

        button.addEventListener("click", () => {

          this.openSection(
            button.dataset.openAccount
          );

        });

      });

    },


    openSection(sectionName) {

      const sections = document.querySelectorAll(
        "[data-account-panel]"
      );

      const navigationItems = document.querySelectorAll(
        "[data-account-section]"
      );

      const target = document.querySelector(
        `[data-account-panel="${sectionName}"]`
      );

      if (!target) {

        console.warn(
          "Account section not found:",
          sectionName
        );

        return;

      }

      sections.forEach(section => {

        section.hidden =
          section.dataset.accountPanel !== sectionName;

      });

      navigationItems.forEach(item => {

        const active =
          item.dataset.accountSection === sectionName;

        item.classList.toggle("active", active);

        if (active) {
          item.setAttribute("aria-current", "page");
        } else {
          item.removeAttribute("aria-current");
        }

      });

      this.state.activeSection = sectionName;

      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });

    },


    showInitialSection() {

      const initial =
        document.querySelector("[data-account-panel='overview']");

      if (initial) {

        this.openSection("overview");

      }

    },


    /* =========================================
       PROFILE INFORMATION
    ========================================= */

    bindProfileForms() {

      const forms = document.querySelectorAll(
        "[data-account-profile-form]"
      );

      forms.forEach(form => {

        form.addEventListener("submit", event => {

          event.preventDefault();

          const name = form.querySelector(
            '[name="name"], [name="fullName"]'
          );

          const username = form.querySelector(
            '[name="username"]'
          );

          const email = form.querySelector(
            '[name="email"]'
          );

          const bio = form.querySelector(
            '[name="bio"]'
          );


          if (name) {
            this.state.profile.name = name.value.trim();
          }

          if (username) {
            this.state.profile.username =
              username.value.trim();
          }

          if (email) {
            this.state.profile.email =
              email.value.trim();
          }

          if (bio) {
            this.state.profile.bio =
              bio.value.trim();
          }


          this.saveLocalData();

          this.updateProfileDisplay();

          this.showMessage(
            form,
            "Your changes have been saved on this device. They have not been sent to Resona's server.",
            "success"
          );

        });

      });

    },


    updateProfileDisplay() {

      const profile = this.state.profile;

      const fields = {

        name: profile.name,

        username: profile.username,

        email: profile.email,

        bio: profile.bio

      };


      Object.entries(fields).forEach(([key, value]) => {

        const elements = document.querySelectorAll(
          `[data-account-value="${key}"]`
        );

        elements.forEach(element => {

          if (value) {
            element.textContent = value;
          }

        });

      });


      const inputs = document.querySelectorAll(
        "[data-account-edit]"
      );

      inputs.forEach(input => {

        const key = input.dataset.accountEdit;

        if (
          key &&
          Object.prototype.hasOwnProperty.call(profile, key) &&
          profile[key]
        ) {

          input.value = profile[key];

        }

      });

    },


    /* =========================================
       PREFERENCE CONTROLS
    ========================================= */

    bindPreferenceControls() {

      const controls = document.querySelectorAll(
        "[data-account-preference]"
      );

      controls.forEach(control => {

        const key = control.dataset.accountPreference;

        if (!key) return;


        if (
          Object.prototype.hasOwnProperty.call(
            this.state.preferences,
            key
          )
        ) {

          control.checked =
            Boolean(this.state.preferences[key]);

        }


        control.addEventListener("change", () => {

          this.state.preferences[key] =
            control.checked;

          this.saveLocalData();

          this.showGlobalMessage(
            "Preference saved on this device.",
            "success"
          );

        });

      });

    },


    /* =========================================
       SECURITY ACTIONS
    ========================================= */

    bindAccountActions() {

      const securityButtons = document.querySelectorAll(
        "[data-account-security]"
      );

      securityButtons.forEach(button => {

        button.addEventListener("click", () => {

          const action =
            button.dataset.accountSecurity;

          if (action === "change-password") {

            this.showGlobalMessage(
              "Password changes will be available after authentication is connected.",
              "info"
            );

          }

          if (action === "two-factor") {

            this.showGlobalMessage(
              "Two-factor authentication will be configured through the backend.",
              "info"
            );

          }

          if (action === "sessions") {

            this.showGlobalMessage(
              "Active session management requires server-side authentication.",
              "info"
            );

          }

        });

      });


      const managementButtons = document.querySelectorAll(
        "[data-account-management]"
      );

      managementButtons.forEach(button => {

        button.addEventListener("click", () => {

          const action =
            button.dataset.accountManagement;

          if (action === "logout") {

            this.showGlobalMessage(
              "Logout will become available when Resona authentication is connected.",
              "info"
            );

          }

          if (action === "delete-account") {

            this.showGlobalMessage(
              "Account deletion will require secure server-side verification.",
              "info"
            );

          }

        });

      });

    },


    /* =========================================
       ARTIST ACCOUNT
    ========================================= */

    bindArtistActions() {

      const buttons = document.querySelectorAll(
        "[data-become-artist]"
      );

      buttons.forEach(button => {

        button.addEventListener("click", () => {

          this.requestArtistActivation();

        });

      });


      const studioButtons = document.querySelectorAll(
        "[data-open-artist-studio]"
      );

      studioButtons.forEach(button => {

        button.addEventListener("click", () => {

          window.location.href =
            "./artist-studio.html";

        });

      });

    },


    requestArtistActivation() {

      const confirmed = window.confirm(
        "Artist accounts will require identity, ownership and music-rights verification. Would you like to continue to the artist application preview?"
      );

      if (!confirmed) return;


      this.showGlobalMessage(
        "Artist applications will become available when Resona's backend and verification system are ready.",
        "info"
      );

    },


    /* =========================================
       MESSAGE SYSTEM
    ========================================= */

    showMessage(form, message, type = "info") {

      let box = form.querySelector(
        ".account-feedback"
      );

      if (!box) {

        box = document.createElement("div");

        box.className = "account-feedback";

        box.setAttribute("role", "status");

        box.style.cssText = `
          margin-top: 15px;
          padding: 12px 14px;
          border-radius: 10px;
          font-size: 13px;
          line-height: 1.6;
        `;

        form.appendChild(box);

      }

      this.styleMessage(box, message, type);

    },


    showGlobalMessage(message, type = "info") {

      let box = document.getElementById(
        "resonaAccountGlobalMessage"
      );

      if (!box) {

        box = document.createElement("div");

        box.id = "resonaAccountGlobalMessage";

        box.setAttribute("role", "status");

        box.style.cssText = `
          position: fixed;
          bottom: 25px;
          right: 25px;
          z-index: 9999;
          max-width: 350px;
          padding: 15px 18px;
          border-radius: 12px;
          font-size: 13px;
          line-height: 1.6;
          box-shadow: 0 10px 35px rgba(0,0,0,.3);
        `;

        document.body.appendChild(box);

      }

      this.styleMessage(box, message, type);

      clearTimeout(this.messageTimer);

      this.messageTimer = setTimeout(() => {

        box.remove();

      }, 4500);

    },


    styleMessage(box, message, type) {

      const colors = {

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
        colors[type] || colors.info
      );

      box.textContent = message;

    }

  };


  /* =========================================
     INITIALIZE
  ========================================= */

  document.addEventListener(
    "DOMContentLoaded",
    () => Account.init()
  );


  window.ResonaAccount = Account;

})();
