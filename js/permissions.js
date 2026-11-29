/* =========================================================
   RESONA PERMISSIONS SYSTEM
   File: js/permissions.js

   Account roles:
   - Guest
   - Listener
   - Artist
   - Record Label

   IMPORTANT:
   This is a FRONT-END permission interface.

   Real permissions must eventually be enforced
   by Resona's backend.

   Never trust localStorage as proof of identity
   or authorization.
========================================================= */

(() => {
  "use strict";


  const ResonaPermissions = {


    /* =========================================
       ACCOUNT ROLES
    ========================================= */

    ROLES: Object.freeze({

      GUEST: "guest",

      LISTENER: "listener",

      ARTIST: "artist",

      LABEL: "label"

    }),


    /* =========================================
       FEATURE PERMISSIONS
    ========================================= */

    PERMISSIONS: Object.freeze({

      /* LISTENER FEATURES */

      STREAM_MUSIC: "stream_music",

      DOWNLOAD_MUSIC: "download_music",

      CREATE_PLAYLIST: "create_playlist",

      MANAGE_LIBRARY: "manage_library",

      FOLLOW_ARTISTS: "follow_artists",

      SAVE_FAVORITES: "save_favorites",


      /* ARTIST FEATURES */

      ACCESS_ARTIST_STUDIO: "access_artist_studio",

      UPLOAD_MUSIC: "upload_music",

      MANAGE_RELEASES: "manage_releases",

      VIEW_ARTIST_ANALYTICS: "view_artist_analytics",

      VIEW_ARTIST_EARNINGS: "view_artist_earnings",

      MANAGE_ARTIST_PROFILE: "manage_artist_profile",


      /* RECORD LABEL FEATURES */

      ACCESS_LABEL_DASHBOARD: "access_label_dashboard",

      MANAGE_ARTIST_ROSTER: "manage_artist_roster",

      MANAGE_LABEL_CATALOGUE: "manage_label_catalogue",

      VIEW_LABEL_ANALYTICS: "view_label_analytics"

    }),


    /* =========================================
       ROLE PERMISSION MAP
    ========================================= */

    ROLE_PERMISSIONS: Object.freeze({

      guest: [

        "stream_music",

        "follow_artists"

      ],


      listener: [

        "stream_music",

        "download_music",

        "create_playlist",

        "manage_library",

        "follow_artists",

        "save_favorites"

      ],


      artist: [

        "stream_music",

        "download_music",

        "create_playlist",

        "manage_library",

        "follow_artists",

        "save_favorites",

        "access_artist_studio",

        "upload_music",

        "manage_releases",

        "view_artist_analytics",

        "view_artist_earnings",

        "manage_artist_profile"

      ],


      label: [

        "stream_music",

        "download_music",

        "create_playlist",

        "manage_library",

        "follow_artists",

        "save_favorites",

        "access_artist_studio",

        "upload_music",

        "manage_releases",

        "view_artist_analytics",

        "view_artist_earnings",

        "manage_artist_profile",

        "access_label_dashboard",

        "manage_artist_roster",

        "manage_label_catalogue",

        "view_label_analytics"

      ]

    }),


    /* =========================================
       CURRENT ACCOUNT STATE
    ========================================= */

    state: {

      role: "guest",

      authenticated: false,

      artistVerified: false,

      labelVerified: false,

      userId: null

    },


    /* =========================================
       INITIALIZATION
    ========================================= */

    init() {

      console.log(
        "Resona Permissions System initialized."
      );

      this.updateInterface();

    },


    /* =========================================
       SET CURRENT USER
    ========================================= */

    setUser(user) {

      if (!user || typeof user !== "object") {

        this.clearUser();

        return;

      }


      /*
        This method is for front-end previews only.

        Later, the backend will provide verified
        account information.
      */

      const allowedRoles = Object.values(this.ROLES);

      const role = allowedRoles.includes(user.role)
        ? user.role
        : this.ROLES.GUEST;


      this.state = {

        role,

        authenticated: Boolean(user.authenticated),

        artistVerified: Boolean(user.artistVerified),

        labelVerified: Boolean(user.labelVerified),

        userId: user.userId || null

      };


      this.updateInterface();

    },


    /* =========================================
       CLEAR USER
    ========================================= */

    clearUser() {

      this.state = {

        role: this.ROLES.GUEST,

        authenticated: false,

        artistVerified: false,

        labelVerified: false,

        userId: null

      };


      this.updateInterface();

    },


    /* =========================================
       GET CURRENT ROLE
    ========================================= */

    getRole() {

      return this.state.role;

    },


    /* =========================================
       AUTHENTICATION CHECK
    ========================================= */

    isAuthenticated() {

      return this.state.authenticated;

    },


    /* =========================================
       GET ROLE PERMISSIONS
    ========================================= */

    getPermissions() {

      return [
        ...(this.ROLE_PERMISSIONS[this.state.role] || [])
      ];

    },


    /* =========================================
       CHECK PERMISSION
    ========================================= */

    hasPermission(permission) {

      const permissions = this.getPermissions();

      return permissions.includes(permission);

    },


    /* =========================================
       CHECK ARTIST STATUS
    ========================================= */

    isArtist() {

      return (
        this.state.role === this.ROLES.ARTIST ||
        this.state.role === this.ROLES.LABEL
      );

    },


    isVerifiedArtist() {

      return (
        this.isArtist() &&
        this.state.artistVerified
      );

    },


    /* =========================================
       CHECK LABEL STATUS
    ========================================= */

    isLabel() {

      return this.state.role === this.ROLES.LABEL;

    },


    isVerifiedLabel() {

      return (
        this.isLabel() &&
        this.state.labelVerified
      );

    },


    /* =========================================
       PERMISSION REQUIREMENT
    ========================================= */

    requirePermission(permission) {

      if (!this.state.authenticated) {

        this.showMessage(
          "Please log in to access this feature."
        );

        return false;

      }


      if (!this.hasPermission(permission)) {

        this.showMessage(
          "Your current account does not have access to this feature."
        );

        return false;

      }

      return true;

    },


    /* =========================================
       ARTIST STUDIO ACCESS
    ========================================= */

    canAccessArtistStudio() {

      if (!this.state.authenticated) {

        this.showMessage(
          "Please log in before accessing Artist Studio."
        );

        return false;

      }


      if (!this.isArtist()) {

        this.showMessage(
          "You need an artist account to access Artist Studio."
        );

        return false;

      }


      if (!this.isVerifiedArtist()) {

        this.showMessage(
          "Your artist account must be verified before accessing publishing features."
        );

        return false;

      }

      return true;

    },


    /* =========================================
       LABEL DASHBOARD ACCESS
    ========================================= */

    canAccessLabelDashboard() {

      if (!this.state.authenticated) {

        this.showMessage(
          "Please log in first."
        );

        return false;

      }


      if (!this.isVerifiedLabel()) {

        this.showMessage(
          "A verified record-label account is required."
        );

        return false;

      }

      return true;

    },


    /* =========================================
       INTERFACE VISIBILITY
    ========================================= */

    updateInterface() {

      /*
        Elements can use:

        data-permission="upload_music"

        data-role="artist"

        data-role="listener"

        data-role="label"
      */


      document.querySelectorAll(
        "[data-permission]"
      ).forEach(element => {

        const permission =
          element.dataset.permission;

        element.hidden =
          !this.hasPermission(permission);

      });


      document.querySelectorAll(
        "[data-role]"
      ).forEach(element => {

        const requiredRole =
          element.dataset.role;

        element.hidden =
          this.state.role !== requiredRole;

      });


      document.querySelectorAll(
        "[data-auth-required]"
      ).forEach(element => {

        element.hidden =
          !this.state.authenticated;

      });


      document.querySelectorAll(
        "[data-guest-only]"
      ).forEach(element => {

        element.hidden =
          this.state.authenticated;

      });


      document.querySelectorAll(
        "[data-artist-verified]"
      ).forEach(element => {

        element.hidden =
          !this.isVerifiedArtist();

      });


      document.querySelectorAll(
        "[data-label-verified]"
      ).forEach(element => {

        element.hidden =
          !this.isVerifiedLabel();

      });

    },


    /* =========================================
       MESSAGE SYSTEM
    ========================================= */

    showMessage(message) {

      let box = document.getElementById(
        "resonaPermissionMessage"
      );


      if (!box) {

        box = document.createElement("div");

        box.id = "resonaPermissionMessage";

        box.setAttribute("role", "status");

        box.style.cssText = `
          position: fixed;
          bottom: 25px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 10000;
          max-width: 90%;
          width: 420px;
          padding: 15px 18px;
          background: #281A3D;
          border: 1px solid #9147E8;
          border-radius: 12px;
          color: #FFFFFF;
          font-size: 13px;
          line-height: 1.6;
          text-align: center;
          box-shadow: 0 10px 35px rgba(0,0,0,.35);
        `;

        document.body.appendChild(box);

      }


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

      ResonaPermissions.init();

    }
  );


  window.ResonaPermissions = ResonaPermissions;


})();
