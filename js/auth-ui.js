/* =========================================================
   RESONA AUTHENTICATION UI
   Handles:
   - Signup form validation
   - Login form validation
   - Forgot password form validation
   - Password visibility
   - Password confirmation
   - Form feedback
   - Loading states

   BACKEND STATUS:
   Not connected yet.
========================================================= */

(() => {
  "use strict";

  const AuthUI = {

    init() {
      this.bindPasswordToggles();
      this.bindForms();
      this.bindPasswordStrength();
    },

    /* =========================================
       PASSWORD VISIBILITY
    ========================================= */

    bindPasswordToggles() {

      const toggles = document.querySelectorAll(
        "[data-toggle-password], .password-toggle"
      );

      toggles.forEach(button => {

        button.addEventListener("click", () => {

          const targetId = button.dataset.togglePassword;

          let input = targetId
            ? document.getElementById(targetId)
            : button.parentElement.querySelector("input");

          if (!input) return;

          const showing = input.type === "text";

          input.type = showing ? "password" : "text";

          button.setAttribute(
            "aria-label",
            showing ? "Show password" : "Hide password"
          );

          if (button.tagName === "BUTTON") {
            button.textContent = showing ? "Show" : "Hide";
          }

        });

      });

    },


    /* =========================================
       FORM DETECTION
    ========================================= */

    bindForms() {

      const forms = document.querySelectorAll("form");

      forms.forEach(form => {

        form.addEventListener("submit", event => {

          const page = window.location.pathname.toLowerCase();

          if (page.includes("forgot-password")) {
            event.preventDefault();
            this.handleForgotPassword(form);
            return;
          }

          if (page.includes("signup")) {
            event.preventDefault();
            this.handleSignup(form);
            return;
          }

          if (page.includes("login")) {
            event.preventDefault();
            this.handleLogin(form);
            return;
          }

        });

      });

    },


    /* =========================================
       FIND FORM INPUTS
    ========================================= */

    getEmail(form) {

      return form.querySelector(
        'input[type="email"], input[name="email"]'
      );

    },

    getPassword(form) {

      return form.querySelector(
        'input[type="password"][name="password"], #password, input[type="password"]'
      );

    },

    getConfirmPassword(form) {

      return form.querySelector(
        'input[name="confirmPassword"], ' +
        'input[name="confirm_password"], ' +
        '#confirmPassword, #confirm-password'
      );

    },


    /* =========================================
       FORM FEEDBACK
    ========================================= */

    showMessage(form, message, type = "info") {

      let box = form.querySelector(".auth-feedback");

      if (!box) {

        box = document.createElement("div");

        box.className = "auth-feedback";

        box.setAttribute("role", "status");

        box.setAttribute("aria-live", "polite");

        box.style.cssText = `
          margin-top: 18px;
          padding: 13px 15px;
          border-radius: 10px;
          font-size: 13px;
          line-height: 1.6;
        `;

        form.appendChild(box);

      }

      const styles = {

        success: {
          background: "rgba(53,214,192,.10)",
          border: "1px solid rgba(53,214,192,.35)",
          color: "#35D6C0"
        },

        error: {
          background: "rgba(255,75,100,.10)",
          border: "1px solid rgba(255,75,100,.35)",
          color: "#FF8090"
        },

        info: {
          background: "rgba(145,71,232,.10)",
          border: "1px solid rgba(145,71,232,.35)",
          color: "#C99AFF"
        }

      };

      Object.assign(box.style, styles[type] || styles.info);

      box.textContent = message;

    },


    /* =========================================
       BUTTON LOADING STATE
    ========================================= */

    setLoading(form, loading, originalText) {

      const button = form.querySelector(
        'button[type="submit"], input[type="submit"]'
      );

      if (!button) return;

      if (loading) {

        button.dataset.originalText =
          button.textContent || button.value;

        button.disabled = true;

        if (button.tagName === "INPUT") {
          button.value = "Please wait...";
        } else {
          button.textContent = "Please wait...";
        }

      } else {

        button.disabled = false;

        const previous =
          button.dataset.originalText || originalText || "Continue";

        if (button.tagName === "INPUT") {
          button.value = previous;
        } else {
          button.textContent = previous;
        }

      }

    },


    /* =========================================
       SIGNUP
    ========================================= */

    handleSignup(form) {

      const email = this.getEmail(form);

      const password = this.getPassword(form);

      const confirmPassword =
        this.getConfirmPassword(form);

      if (!email || !password) {

        this.showMessage(
          form,
          "Please provide your email address and password.",
          "error"
        );

        return;

      }

      if (password.value.length < 8) {

        this.showMessage(
          form,
          "Your password must contain at least 8 characters.",
          "error"
        );

        password.focus();

        return;

      }

      if (confirmPassword &&
          password.value !== confirmPassword.value) {

        this.showMessage(
          form,
          "Your passwords do not match.",
          "error"
        );

        confirmPassword.focus();

        return;

      }

      this.showMessage(
        form,
        "Your information passed the front-end checks. Account registration will be available when Resona's backend is connected.",
        "info"
      );

    },


    /* =========================================
       LOGIN
    ========================================= */

    handleLogin(form) {

      const email = this.getEmail(form);

      const password = this.getPassword(form);

      if (!email || !password) {

        this.showMessage(
          form,
          "Please enter your email address and password.",
          "error"
        );

        return;

      }

      if (!password.value.trim()) {

        this.showMessage(
          form,
          "Please enter your password.",
          "error"
        );

        password.focus();

        return;

      }

      this.showMessage(
        form,
        "Your login details have been entered. Login will become available once the authentication backend is connected.",
        "info"
      );

    },


    /* =========================================
       FORGOT PASSWORD
    ========================================= */

    handleForgotPassword(form) {

      const email = this.getEmail(form);

      if (!email || !email.value.trim()) {

        this.showMessage(
          form,
          "Please enter the email address associated with your account.",
          "error"
        );

        return;

      }

      this.showMessage(
        form,
        "Your email address is ready. Password recovery will become available when Resona's backend is connected.",
        "info"
      );

    },


    /* =========================================
       PASSWORD STRENGTH
    ========================================= */

    bindPasswordStrength() {

      const passwordInputs = document.querySelectorAll(
        'input[type="password"][data-password-strength]'
      );

      passwordInputs.forEach(input => {

        let indicator = input.parentElement.querySelector(
          ".password-strength"
        );

        if (!indicator) {

          indicator = document.createElement("div");

          indicator.className = "password-strength";

          indicator.style.cssText = `
            margin-top: 9px;
            font-size: 12px;
            color: #B8A9C9;
          `;

          input.parentElement.appendChild(indicator);

        }

        input.addEventListener("input", () => {

          const value = input.value;

          let score = 0;

          if (value.length >= 8) score++;

          if (/[A-Z]/.test(value)) score++;

          if (/[a-z]/.test(value)) score++;

          if (/[0-9]/.test(value)) score++;

          if (/[^A-Za-z0-9]/.test(value)) score++;

          let label = "Very weak";

          if (score === 2) label = "Weak";

          if (score === 3) label = "Fair";

          if (score === 4) label = "Strong";

          if (score === 5) label = "Very strong";

          indicator.textContent = value
            ? "Password strength: " + label
            : "";

        });

      });

    }

  };


  /* =========================================
     INITIALIZE
  ========================================= */

  document.addEventListener("DOMContentLoaded", () => {

    AuthUI.init();

  });


  window.ResonaAuthUI = AuthUI;

})();
