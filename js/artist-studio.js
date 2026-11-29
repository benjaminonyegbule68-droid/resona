/* =========================================================
   RESONA ARTIST STUDIO
   File: js/artist-studio.js

   FRONTEND FEATURES:
   - Dashboard navigation
   - Audio upload preview
   - Artwork preview
   - Release form validation
   - Artist profile editing
   - Release management interface
   - Dashboard feedback
   - Local draft information

   BACKEND STATUS: NOT CONNECTED

   No music is uploaded or published by this file.
========================================================= */

(() => {
  "use strict";


  const ArtistStudio = {

    STORAGE_KEY: "resona_artist_studio_preview_v1",

    state: {
      activePanel: "overview",
      audioPreviewURL: null,
      artworkPreviewURL: null,
      releaseDraft: {},
      artistProfile: {}
    },


    /* =========================================
       INITIALIZATION
    ========================================= */

    init() {

      this.loadLocalData();

      this.bindNavigation();

      this.bindUploadForm();

      this.bindFilePreviews();

      this.bindProfileForm();

      this.bindReleaseActions();

      this.bindDashboardActions();

      this.restoreProfileFields();

      this.openPanel("overview");

      console.log(
        "Resona Artist Studio initialized."
      );

    },


    /* =========================================
       LOCAL DATA
    ========================================= */

    loadLocalData() {

      try {

        const saved = localStorage.getItem(
          this.STORAGE_KEY
        );

        if (!saved) return;

        const data = JSON.parse(saved);

        this.state.releaseDraft =
          data.releaseDraft || {};

        this.state.artistProfile =
          data.artistProfile || {};

      } catch (error) {

        console.error(
          "Could not load Artist Studio data:",
          error
        );

      }

    },


    saveLocalData() {

      try {

        const data = {

          releaseDraft: this.state.releaseDraft,

          artistProfile: this.state.artistProfile

        };

        localStorage.setItem(
          this.STORAGE_KEY,
          JSON.stringify(data)
        );

        return true;

      } catch (error) {

        console.error(
          "Could not save Artist Studio data:",
          error
        );

        this.showMessage(
          "Your browser could not save this information.",
          "error"
        );

        return false;

      }

    },


    /* =========================================
       DASHBOARD NAVIGATION
    ========================================= */

    bindNavigation() {

      const navigationButtons = document.querySelectorAll(
        "[data-open]"
      );

      navigationButtons.forEach(button => {

        button.addEventListener("click", event => {

          event.preventDefault();

          const panel = button.dataset.open;

          if (panel) {
            this.openPanel(panel);
          }

        });

      });


      const backButtons = document.querySelectorAll(
        "[data-studio-back]"
      );

      backButtons.forEach(button => {

        button.addEventListener("click", () => {

          this.openPanel("overview");

        });

      });

    },


    openPanel(panelName) {

      const panels = document.querySelectorAll(
        "[data-panel]"
      );

      const navigationButtons = document.querySelectorAll(
        "[data-open]"
      );

      const target = document.querySelector(
        `[data-panel="${panelName}"]`
      );

      if (!target) {

        console.warn(
          "Artist Studio panel not found:",
          panelName
        );

        return;

      }


      panels.forEach(panel => {

        panel.hidden =
          panel.dataset.panel !== panelName;

      });


      navigationButtons.forEach(button => {

        const active =
          button.dataset.open === panelName;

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


      this.state.activePanel = panelName;


      window.scrollTo({

        top: 0,

        behavior: "smooth"

      });

    },


    /* =========================================
       MUSIC UPLOAD FORM
    ========================================= */

    bindUploadForm() {

      const form = document.querySelector(
        "#artistUploadForm, " +
        "#uploadMusicForm, " +
        "[data-upload-form]"
      );

      if (!form) {

        console.warn(
          "Artist upload form was not found."
        );

        return;

      }


      form.addEventListener("submit", event => {

        event.preventDefault();

        this.handleUploadPreview(form);

      });

    },


    handleUploadPreview(form) {

      const getField = (...selectors) => {

        for (const selector of selectors) {

          const field = form.querySelector(selector);

          if (field) return field;

        }

        return null;

      };


      const releaseType = getField(
        '[name="releaseType"]',
        '[name="release_type"]',
        "#releaseType"
      );


      const title = getField(
        '[name="title"]',
        '[name="releaseTitle"]',
        "#releaseTitle"
      );


      const artist = getField(
        '[name="artistName"]',
        '[name="artist"]',
        "#artistName"
      );


      const genre = getField(
        '[name="genre"]',
        "#genre"
      );


      const audio = getField(
        '[name="audio"]',
        '[name="audioFile"]',
        '[name="audio_file"]',
        "#audioFile"
      );


      const artwork = getField(
        '[name="artwork"]',
        '[name="coverArtwork"]',
        '[name="cover_artwork"]',
        "#coverArtwork"
      );


      const description = getField(
        '[name="description"]',
        "#description"
      );


      const releaseDate = getField(
        '[name="releaseDate"]',
        '[name="release_date"]',
        "#releaseDate"
      );


      /* REQUIRED INFORMATION */

      if (!title || !title.value.trim()) {

        this.showMessage(
          "Please enter your release title.",
          "error"
        );

        title?.focus();

        return;

      }


      if (!artist || !artist.value.trim()) {

        this.showMessage(
          "Please enter the artist name.",
          "error"
        );

        artist?.focus();

        return;

      }


      if (!audio || !audio.files.length) {

        this.showMessage(
          "Please select an audio recording.",
          "error"
        );

        audio?.focus();

        return;

      }


      if (!artwork || !artwork.files.length) {

        this.showMessage(
          "Please select your release artwork.",
          "error"
        );

        artwork?.focus();

        return;

      }


      const audioFile = audio.files[0];

      const artworkFile = artwork.files[0];


      /* AUDIO VALIDATION */

      const validAudioExtensions = [
        "mp3",
        "wav",
        "flac",
        "m4a",
        "aac",
        "ogg"
      ];

      const audioExtension =
        audioFile.name.split(".").pop().toLowerCase();


      if (
        !audioFile.type.startsWith("audio/") &&
        !validAudioExtensions.includes(audioExtension)
      ) {

        this.showMessage(
          "Please select a supported audio file.",
          "error"
        );

        return;

      }


      /* ARTWORK VALIDATION */

      if (!artworkFile.type.startsWith("image/")) {

        this.showMessage(
          "Your cover artwork must be an image.",
          "error"
        );

        return;

      }


      /* SAVE DRAFT INFORMATION */

      this.state.releaseDraft = {

        releaseType: releaseType?.value || "single",

        title: title.value.trim(),

        artistName: artist.value.trim(),

        genre: genre?.value || "",

        description: description?.value.trim() || "",

        releaseDate: releaseDate?.value || "",

        audioFileName: audioFile.name,

        artworkFileName: artworkFile.name,

        status: "draft"

      };


      this.saveLocalData();


      this.showMessage(
        "Your release information passed the preliminary checks. It has been saved as a local draft, not uploaded or submitted.",
        "success"
      );


      this.showReleaseSummary();

    },


    /* =========================================
       FILE PREVIEWS
    ========================================= */

    bindFilePreviews() {

      const audioInputs = document.querySelectorAll(
        'input[type="file"][name="audio"], ' +
        'input[type="file"][name="audioFile"], ' +
        'input[type="file"][name="audio_file"], ' +
        '#audioFile'
      );


      audioInputs.forEach(input => {

        input.addEventListener("change", () => {

          const file = input.files[0];

          if (!file) return;

          if (
            !file.type.startsWith("audio/") &&
            !/\.(mp3|wav|flac|m4a|aac|ogg)$/i.test(file.name)
          ) {

            this.showMessage(
              "Please choose a valid audio recording.",
              "error"
            );

            input.value = "";

            return;

          }


          this.createAudioPreview(file);

        });

      });


      const artworkInputs = document.querySelectorAll(
        'input[type="file"][name="artwork"], ' +
        'input[type="file"][name="coverArtwork"], ' +
        'input[type="file"][name="cover_artwork"], ' +
        '#coverArtwork'
      );


      artworkInputs.forEach(input => {

        input.addEventListener("change", () => {

          const file = input.files[0];

          if (!file) return;

          if (!file.type.startsWith("image/")) {

            this.showMessage(
              "Please choose an image file.",
              "error"
            );

            input.value = "";

            return;

          }


          this.createArtworkPreview(file);

        });

      });

    },


    createAudioPreview(file) {

      if (this.state.audioPreviewURL) {

        URL.revokeObjectURL(
          this.state.audioPreviewURL
        );

      }


      this.state.audioPreviewURL =
        URL.createObjectURL(file);


      const preview = document.querySelector(
        "[data-audio-preview]"
      );


      if (preview) {

        preview.src =
          this.state.audioPreviewURL;

        preview.hidden = false;

        preview.load();

      }


      const filename = document.querySelector(
        "[data-audio-filename]"
      );


      if (filename) {

        filename.textContent = file.name;

      }


      this.showMessage(
        "Audio file selected successfully. It has not been uploaded.",
        "success"
      );

    },


    createArtworkPreview(file) {

      if (this.state.artworkPreviewURL) {

        URL.revokeObjectURL(
          this.state.artworkPreviewURL
        );

      }


      this.state.artworkPreviewURL =
        URL.createObjectURL(file);


      const preview = document.querySelector(
        "[data-artwork-preview]"
      );


      if (preview) {

        preview.src =
          this.state.artworkPreviewURL;

        preview.hidden = false;

      }


      const filename = document.querySelector(
        "[data-artwork-filename]"
      );


      if (filename) {

        filename.textContent = file.name;

      }


      this.showMessage(
        "Cover artwork selected successfully.",
        "success"
      );

    },


    /* =========================================
       RELEASE SUMMARY
    ========================================= */

    showReleaseSummary() {

      const draft = this.state.releaseDraft;

      let summary = document.querySelector(
        "#resonaReleaseDraftSummary"
      );


      if (!summary) {

        summary = document.createElement("div");

        summary.id = "resonaReleaseDraftSummary";

        summary.style.cssText = `
          margin-top: 22px;
          padding: 18px;
          border-radius: 13px;
          background: rgba(145,71,232,.09);
          border: 1px solid rgba(145,71,232,.3);
        `;


        const form = document.querySelector(
          "#artistUploadForm, " +
          "#uploadMusicForm, " +
          "[data-upload-form]"
        );


        form?.appendChild(summary);

      }


      summary.innerHTML = "";


      const heading = document.createElement("h3");

      heading.textContent = "Release Draft Preview";

      heading.style.marginBottom = "12px";


      summary.appendChild(heading);


      const details = [

        ["Release", draft.title],

        ["Artist", draft.artistName],

        ["Type", draft.releaseType],

        ["Genre", draft.genre],

        ["Audio", draft.audioFileName],

        ["Artwork", draft.artworkFileName],

        ["Release Date", draft.releaseDate || "Not selected"],

        ["Status", "Local Draft"]

      ];


      details.forEach(([label, value]) => {

        const row = document.createElement("p");

        row.style.cssText = `
          font-size: 13px;
          line-height: 1.8;
          color: #B8A9C9;
        `;


        const strong = document.createElement("strong");

        strong.textContent = label + ": ";

        strong.style.color = "#FFFFFF";


        row.appendChild(strong);

        row.appendChild(
          document.createTextNode(value || "Not provided")
        );


        summary.appendChild(row);

      });

    },


    /* =========================================
       ARTIST PROFILE
    ========================================= */

    bindProfileForm() {

      const form = document.querySelector(
        "#artistProfileForm, " +
        "[data-artist-profile-form]"
      );


      if (!form) return;


      form.addEventListener("submit", event => {

        event.preventDefault();


        const name = form.querySelector(
          '[name="artistName"], [name="name"]'
        );


        const bio = form.querySelector(
          '[name="bio"], [name="biography"]'
        );


        const genre = form.querySelector(
          '[name="genre"], [name="primaryGenre"]'
        );


        const website = form.querySelector(
          '[name="website"], [name="artistWebsite"]'
        );


        const social = form.querySelector(
          '[name="socialLink"], [name="social"]'
        );


        this.state.artistProfile = {

          name: name?.value.trim() || "",

          bio: bio?.value.trim() || "",

          genre: genre?.value || "",

          website: website?.value.trim() || "",

          social: social?.value.trim() || ""

        };


        this.saveLocalData();


        this.showMessage(
          "Artist profile changes saved locally. They have not been published.",
          "success"
        );

      });

    },


    restoreProfileFields() {

      const profile = this.state.artistProfile;


      document.querySelectorAll(
        "[data-artist-profile-value]"
      ).forEach(element => {

        const key =
          element.dataset.artistProfileValue;

        if (profile[key]) {

          element.textContent = profile[key];

        }

      });


      const form = document.querySelector(
        "#artistProfileForm, " +
        "[data-artist-profile-form]"
      );


      if (!form) return;


      Object.entries(profile).forEach(([key, value]) => {

        const field = form.querySelector(
          `[name="${key}"]`
        );

        if (field && value) {

          field.value = value;

        }

      });

    },


    /* =========================================
       RELEASE MANAGEMENT
    ========================================= */

    bindReleaseActions() {

      const buttons = document.querySelectorAll(
        "[data-release-action]"
      );


      buttons.forEach(button => {

        button.addEventListener("click", () => {

          const action =
            button.dataset.releaseAction;


          if (action === "edit") {

            this.showMessage(
              "Release editing will become available when release management is connected.",
              "info"
            );

          }


          if (action === "view") {

            this.showMessage(
              "Release details will become available when your music catalogue is connected.",
              "info"
            );

          }


          if (action === "delete") {

            this.showMessage(
              "Release deletion requires server-side ownership verification.",
              "info"
            );

          }


          if (action === "submit") {

            this.showMessage(
              "Release submission will become available after the music upload and rights-verification system is connected.",
              "info"
            );

          }

        });

      });

    },


    /* =========================================
       DASHBOARD ACTIONS
    ========================================= */

    bindDashboardActions() {

      const buttons = document.querySelectorAll(
        "[data-studio-action]"
      );


      buttons.forEach(button => {

        button.addEventListener("click", () => {

          const action =
            button.dataset.studioAction;


          const messages = {

            analytics:
              "Artist analytics will display once streaming data is connected.",

            earnings:
              "Artist earnings will display once royalty tracking is connected.",

            payments:
              "Payment management will become available after payment integration.",

            notifications:
              "Artist notifications will become available when the notification system is connected.",

            support:
              "Artist support services will be connected later."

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
       MESSAGE SYSTEM
    ========================================= */

    showMessage(message, type = "info") {

      let box = document.getElementById(
        "resonaArtistStudioMessage"
      );


      if (!box) {

        box = document.createElement("div");

        box.id = "resonaArtistStudioMessage";

        box.setAttribute("role", "status");

        box.setAttribute("aria-live", "polite");

        box.style.cssText = `
          position: fixed;
          bottom: 25px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 99999;
          width: min(90%, 430px);
          padding: 15px 18px;
          border-radius: 12px;
          font-size: 13px;
          line-height: 1.6;
          text-align: center;
          box-shadow: 0 10px 35px rgba(0,0,0,.35);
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

      }, 4500);

    },


    /* =========================================
       CLEAN UP PREVIEWS
    ========================================= */

    destroy() {

      if (this.state.audioPreviewURL) {

        URL.revokeObjectURL(
          this.state.audioPreviewURL
        );

      }


      if (this.state.artworkPreviewURL) {

        URL.revokeObjectURL(
          this.state.artworkPreviewURL
        );

      }

    }

  };


  /* =========================================
     INITIALIZATION
  ========================================= */

  document.addEventListener(
    "DOMContentLoaded",
    () => {

      ArtistStudio.init();

    }
  );


  window.addEventListener(
    "beforeunload",
    () => {

      ArtistStudio.destroy();

    }
  );


  window.ResonaArtistStudio = ArtistStudio;


})();
