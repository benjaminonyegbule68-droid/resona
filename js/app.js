/* =========================================================
   RESONA — APPLICATION CORE
   js/app.js

   Compatible with:
   - player.js v3
   - shell-bridge.js v2
   - library.js v3

   Responsibilities:
   - Application navigation
   - Catalogue loading
   - Track rendering and search
   - Likes and listening history
   - Player controls and UI synchronization

   The persistent audio engine belongs to shell.html.
   This file does NOT create Audio() or overwrite ResonaPlayer.
   ========================================================= */

"use strict";

(function (window, document) {
  if (window.__ResonaAppCoreLoaded) {
    console.warn("[Resona App] Already loaded.");
    return;
  }

  window.__ResonaAppCoreLoaded = true;

  /* =========================================================
     1. MODULE REFERENCES
     ========================================================= */

  const config = window.ResonaConfig || {};
  const api = window.ResonaAPI || null;
  const player = window.ResonaPlayer || null;
  const bridge = window.ResonaShellBridge || null;
  const library = window.ResonaLibrary || window.ResonaLib || null;
  const ui = window.ResonaUI || null;

  /* =========================================================
     2. APPLICATION STATE
     ========================================================= */

  const state = {
    initialized: false,
    currentPage: "home",

    tracks: [],

    likedTracks: [],
    history: [],

    searchQuery: "",

    libraryTab: "liked",

    selectedContinent: "",
    selectedCountry: "",

    catalogueLoading: false,
    catalogueLoaded: false
  };

  const VALID_PAGES = new Set([
    "home",
    "explore",
    "search",
    "library",
    "artists",
    "albums",
    "playlists",
    "settings"
  ]);

  const PAGE_MAP = {
    home: "home-page",
    explore: "explore-page",
    search: "search-page",
    library: "library-page",
    artists: "artists-page",
    albums: "albums-page",
    playlists: "playlists-page",
    settings: "settings-page"
  };

  const REPEAT_MODES = [
    "off",
    "all",
    "one"
  ];

  /* =========================================================
     3. GENERAL UTILITIES
     ========================================================= */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.from(
      (root || document).querySelectorAll(selector)
    );
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });
  }

  function storageKey(key) {
    const prefix =
      (config.storage && config.storage.prefix) || "resona_";

    return prefix + key;
  }

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(storageKey(key));

      if (raw === null) {
        return fallback;
      }

      return JSON.parse(raw);

    } catch (error) {
      console.warn(
        "[Resona] Could not read storage:",
        key,
        error
      );

      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(
        storageKey(key),
        JSON.stringify(value)
      );

      return true;

    } catch (error) {
      console.warn(
        "[Resona] Storage write failed:",
        key,
        error
      );

      return false;
    }
  }

  function toast(message) {
    if (ui && typeof ui.showToast === "function") {
      ui.showToast(message);
      return;
    }

    let element =
      $("#resona-toast") || $("#toast");

    if (!element) {
      element = document.createElement("div");

      element.id = "resona-toast";

      element.setAttribute(
        "role",
        "status"
      );

      document.body.appendChild(element);
    }

    element.textContent = String(message);

    element.classList.add("show");
    element.style.display = "block";

    clearTimeout(element._timer);

    element._timer = setTimeout(function () {
      element.classList.remove("show");
      element.style.display = "";
    }, 2800);
  }

  function formatTime(seconds) {
    const value = Math.max(
      0,
      Math.floor(Number(seconds) || 0)
    );

    const minutes = Math.floor(value / 60);
    const remaining = value % 60;

    return (
      minutes +
      ":" +
      String(remaining).padStart(2, "0")
    );
  }

  function normalizeTrack(input) {
    if (!input || typeof input !== "object") {
      return null;
    }

    const id = String(
      input.id ??
      input.track_id ??
      input.trackId ??
      ""
    ).trim();

    const title = String(
      input.title ??
      input.name ??
      ""
    ).trim();

    const artist = String(
      input.artist ??
      input.artist_name ??
      ""
    ).trim();

    if (!id || !title) {
      return null;
    }

    const artwork = String(
      input.artwork ??
      input.artwork_url ??
      input.album_artwork_url ??
      input.cover_url ??
      input.cover_art_url ??
      input.image_url ??
      input.image ??
      ""
    );

    const audioUrl = String(
      input.audioUrl ??
      input.audio_url ??
      input.stream_url ??
      input.file_url ??
      ""
    );

    return {
      ...input,

      id: id,

      title: title,

      artist: artist || "Unknown artist",

      album: String(
        input.album ??
        input.album_title ??
        ""
      ),

      artwork: artwork,

      audioUrl: audioUrl,

      duration: Number(
        input.duration ??
        input.duration_seconds ??
        0
      ) || 0,

      country: String(
        input.country ?? ""
      ),

      continent: String(
        input.continent ?? ""
      ).toLowerCase(),

      genre: String(
        input.genre ?? ""
      ),

      featured:
        input.featured === true,

      rightsConfirmed:
        input.rightsConfirmed === true ||
        input.rights_confirmed === true
    };
  }

  function getTrackById(id) {
    return state.tracks.find(function (track) {
      return String(track.id) === String(id);
    }) || null;
  }

  function getPageFromHash() {
    return String(window.location.hash || "")
      .replace(/^#\/?/, "")
      .split("?")[0]
      .toLowerCase();
  }

  function getPlayerState() {
    if (!player || typeof player.getState !== "function") {
      return {};
    }

    try {
      return player.getState() || {};
    } catch (error) {
      console.warn(
        "[Resona] Could not read player state:",
        error
      );

      return {};
    }
  }

  /* =========================================================
     4. NAVIGATION
     ========================================================= */

  function showPage(pageName, button, options) {
    const target = String(
      pageName || "home"
    ).toLowerCase();

    if (!VALID_PAGES.has(target)) {
      toast("That page is not available.");
      return false;
    }

    const pageId = PAGE_MAP[target];
    const pageElement = $("#" + pageId);

    if (!pageElement) {
      console.error(
        "[Resona] Page missing:",
        pageId
      );

      toast("Page could not be opened.");

      return false;
    }

    // Hide all application pages.

    Object.keys(PAGE_MAP).forEach(function (name) {
      const element = $("#" + PAGE_MAP[name]);

      if (!element) return;

      element.classList.remove("active");

      element.setAttribute(
        "aria-hidden",
        "true"
      );

      element.hidden = true;
      element.style.display = "none";
    });

    // Display requested page.

    pageElement.hidden = false;
    pageElement.style.display = "";

    pageElement.classList.add("active");

    pageElement.setAttribute(
      "aria-hidden",
      "false"
    );

    state.currentPage = target;

    writeStorage("last_page", target);

    // Update navigation buttons.

    $$(
      "[data-navigate], [data-page-target], [data-page], .nav-button"
    ).forEach(function (element) {
      const buttonPage =
        element.dataset.navigate ||
        element.dataset.pageTarget ||
        element.dataset.page ||
        "";

      element.classList.remove(
        "active",
        "on"
      );

      element.removeAttribute("aria-current");

      if (buttonPage === target) {
        element.classList.add(
          "active",
          "on"
        );

        element.setAttribute(
          "aria-current",
          "page"
        );
      }
    });

    if (button && button instanceof Element) {
      button.classList.add(
        "active",
        "on"
      );

      button.setAttribute(
        "aria-current",
        "page"
      );
    }

    // Update browser navigation.

    if (!options || !options.fromHistory) {
      try {
        const newHash = "#" + target;

        if (window.location.hash !== newHash) {
          window.history.pushState(
            { page: target },
            "",
            newHash
          );
        }

      } catch (error) {
        console.warn(
          "[Resona] Navigation history warning:",
          error
        );
      }
    }

    renderCurrentPage();

    try {
      window.scrollTo({
        top: 0,
        behavior: "auto"
      });
    } catch (error) {
      // Some embedded browsers may not support this.
    }

    return true;
  }

  function renderCurrentPage() {
    switch (state.currentPage) {
      case "home":
        renderHome();
        break;

      case "library":
        renderLibrary();
        break;

      case "explore":
        renderExplore();
        break;

      case "search":
        renderSearch();
        break;

      case "artists":
        renderArtists();
        break;

      case "albums":
        renderAlbums();
        break;

      case "playlists":
        renderPlaylists();
        break;

      case "settings":
        break;

      default:
        break;
    }
  }

  /* =========================================================
     5. LIBRARY
     ========================================================= */

  function loadLibrary() {
    const liked = readStorage(
      "liked_tracks",
      []
    );

    const history = readStorage(
      "history",
      []
    );

    state.likedTracks = Array.isArray(liked)
      ? liked.map(String)
      : [];

    state.history = Array.isArray(history)
      ? history
      : [];
  }

  function isLiked(trackId) {
    return state.likedTracks.some(function (id) {
      return String(id) === String(trackId);
    });
  }

  function toggleLike(trackId) {
    const id = String(trackId);

    if (!id) return false;

    if (isLiked(id)) {
      state.likedTracks =
        state.likedTracks.filter(function (item) {
          return String(item) !== id;
        });

      writeStorage(
        "liked_tracks",
        state.likedTracks
      );

      toast("Removed from liked songs.");

      return false;
    }

    state.likedTracks.push(id);

    writeStorage(
      "liked_tracks",
      state.likedTracks
    );

    toast("Added to liked songs.");

    return true;
  }

  function addHistory(track) {
    if (!track || !track.id) {
      return;
    }

    state.history = state.history.filter(
      function (item) {
        return String(item.id) !== String(track.id);
      }
    );

    state.history.unshift({
      id: track.id,
      title: track.title,
      artist: track.artist,
      playedAt: new Date().toISOString()
    });

    state.history = state.history.slice(0, 100);

    writeStorage(
      "history",
      state.history
    );
  }

  function clearLiked() {
    state.likedTracks = [];

    writeStorage(
      "liked_tracks",
      []
    );

    renderLibrary();

    toast("Liked songs cleared.");
  }

  function clearHistory() {
    state.history = [];

    writeStorage(
      "history",
      []
    );

    renderLibrary();

    toast("Listening history cleared.");
  }

  /* =========================================================
     6. CATALOGUE
     ========================================================= */

  async function loadCatalogue() {
    if (state.catalogueLoading) {
      return false;
    }

    if (!api) {
      console.warn(
        "[Resona] API module unavailable."
      );

      return false;
    }

    state.catalogueLoading = true;

    try {
      let response = null;

      if (typeof api.getTracks === "function") {
        response = await api.getTracks();

      } else if (typeof api.request === "function") {
        response = await api.request("/tracks");

      } else if (typeof api.get === "function") {
        response = await api.get("/tracks");

      } else {
        console.warn(
          "[Resona] No supported catalogue API method found."
        );

        return false;
      }

      let list = [];

      if (Array.isArray(response)) {
        list = response;

      } else if (
        response &&
        Array.isArray(response.tracks)
      ) {
        list = response.tracks;

      } else if (
        response &&
        Array.isArray(response.data)
      ) {
        list = response.data;

      } else if (
        response &&
        response.data &&
        Array.isArray(response.data.tracks)
      ) {
        list = response.data.tracks;
      }

      const normalized = list
        .map(normalizeTrack)
        .filter(Boolean);

      state.tracks = normalized;

      state.catalogueLoaded = true;

      console.info(
        "[Resona] Catalogue loaded:",
        state.tracks.length,
        "tracks"
      );

      return true;

    } catch (error) {
      console.error(
        "[Resona] Catalogue error:",
        error
      );

      toast("Could not load music catalogue.");

      return false;

    } finally {
      state.catalogueLoading = false;
    }
  }

  /* =========================================================
     7. PLAYER INTEGRATION
     ========================================================= */

  async function playTrackById(trackId) {
    if (
      !player ||
      typeof player.playTrack !== "function"
    ) {
      toast("Player is not available.");
      return false;
    }

    const track = getTrackById(trackId);

    if (!track) {
      toast("Track not found in catalogue.");
      return false;
    }

    if (!track.audioUrl && !track.audio_url) {
      toast("This track has no available audio stream.");
      return false;
    }

    /*
       PLAYER V3 QUEUE CONTRACT

       Player v3 expects:
       player.setQueue(tracks, startIndex)

       It does not expect the queue array as the
       second argument of playTrack().
    */

    const queue = state.tracks.slice();

    const startIndex = queue.findIndex(function (item) {
      return String(item.id) === String(track.id);
    });

    try {
      // Set the complete queue first.

      if (typeof player.setQueue === "function") {
        await Promise.resolve(
          player.setQueue(
            queue,
            Math.max(0, startIndex)
          )
        );
      }

      // Start the selected track without replacing the queue.

      const result = await Promise.resolve(
        player.playTrack(track, {
          updateQueue: false
        })
      );

      if (result === false) {
        toast("Unable to start playback.");
        return false;
      }

      addHistory(track);

      updatePlayerUI();

      return true;

    } catch (error) {
      console.error(
        "[Resona] Playback error:",
        error
      );

      toast("Unable to start playback.");

      return false;
    }
  }

  function togglePlayback() {
    if (!player) return;

    try {
      if (typeof player.toggle === "function") {
        return player.toggle();
      }

      if (typeof player.togglePlayback === "function") {
        return player.togglePlayback();
      }

    } catch (error) {
      console.error(
        "[Resona] Playback toggle failed:",
        error
      );
    }
  }

  function playNext() {
    if (!player) return;

    try {
      if (typeof player.next === "function") {
        return player.next();
      }

      if (typeof player.playNext === "function") {
        return player.playNext();
      }

    } catch (error) {
      console.error(
        "[Resona] Next track failed:",
        error
      );
    }
  }

  function playPrevious() {
    if (!player) return;

    try {
      if (typeof player.previous === "function") {
        return player.previous();
      }

      if (typeof player.playPrevious === "function") {
        return player.playPrevious();
      }

    } catch (error) {
      console.error(
        "[Resona] Previous track failed:",
        error
      );
    }
  }

  function toggleShuffle() {
    if (!player || typeof player.setShuffle !== "function") {
      toast("Shuffle is not available.");
      return;
    }

    const currentState = getPlayerState();

    const nextValue = !Boolean(currentState.shuffle);

    Promise.resolve(
      player.setShuffle(nextValue)
    ).catch(function (error) {
      console.error(
        "[Resona] Shuffle update failed:",
        error
      );

      toast("Could not change shuffle mode.");
    });
  }

  function cycleRepeat() {
    if (!player || typeof player.setRepeat !== "function") {
      toast("Repeat is not available.");
      return;
    }

    const currentState = getPlayerState();

    const currentMode = String(
      currentState.repeat || "off"
    ).toLowerCase();

    const currentIndex = REPEAT_MODES.indexOf(
      currentMode
    );

    const nextIndex =
      (currentIndex + 1) % REPEAT_MODES.length;

    const nextMode = REPEAT_MODES[nextIndex];

    Promise.resolve(
      player.setRepeat(nextMode)
    ).then(function () {
      const labels = {
        off: "Repeat off",
        all: "Repeat all",
        one: "Repeat one"
      };

      toast(labels[nextMode]);

      updatePlayerUI();

    }).catch(function (error) {
      console.error(
        "[Resona] Repeat update failed:",
        error
      );

      toast("Could not change repeat mode.");
    });
  }

  /* =========================================================
     8. PLAYER UI
     ========================================================= */

  function updatePlayerUI() {
    const playerState = getPlayerState();

    const track = playerState.currentTrack || null;

    const playing = Boolean(
      playerState.playing
    );

    function setText(selector, value) {
      const element = $(selector);

      if (element) {
        element.textContent = value || "";
      }
    }

    setText(
      "#mini-player-title",
      track ? track.title : "Nothing playing"
    );

    setText(
      "#mini-player-artist",
      track ? track.artist : "Choose a track"
    );

    setText(
      "#now-playing-title",
      track ? track.title : "Nothing playing"
    );

    setText(
      "#now-playing-artist",
      track ? track.artist : "Choose a track to begin"
    );

    // Artwork.

    const artwork = track
      ? (
          track.artwork ||
          track.artwork_url ||
          track.album_artwork_url ||
          track.cover_url ||
          track.cover_art_url ||
          track.image_url ||
          ""
        )
      : "";

    const miniCover = $("#mini-player-cover");
    const nowPlayingCover = $("#now-playing-cover");

    if (miniCover) {
      if (artwork) {
        miniCover.src = artwork;
      } else {
        miniCover.removeAttribute("src");
      }
    }

    if (nowPlayingCover) {
      if (artwork) {
        nowPlayingCover.src = artwork;
      } else {
        nowPlayingCover.removeAttribute("src");
      }
    }

    // Play/pause buttons.

    const label = playing ? "❚❚" : "▶";

    [
      "#mini-player-toggle",
      "#player-toggle"
    ].forEach(function (selector) {
      const button = $(selector);

      if (!button) return;

      button.textContent = label;

      button.setAttribute(
        "aria-label",
        playing ? "Pause" : "Play"
      );
    });

    // Mini-player visibility.

    const miniPlayer = $("#mini-player");

    if (miniPlayer) {
      miniPlayer.hidden = !track;
    }

    // Progress.

    const duration = Number(
      playerState.duration || 0
    );

    const currentTime = Number(
      playerState.currentTime || 0
    );

    const progressFill = $("#player-progress-fill");

    if (progressFill) {
      const percentage = duration > 0
        ? Math.min(
            100,
            (currentTime / duration) * 100
          )
        : 0;

      progressFill.style.width =
        percentage + "%";
    }

    const currentTimeElement = $("#player-current-time");
    const durationElement = $("#player-duration");

    if (currentTimeElement) {
      currentTimeElement.textContent =
        formatTime(currentTime);
    }

    if (durationElement) {
      durationElement.textContent =
        formatTime(duration);
    }

    // Shuffle and repeat button states.

    const shuffleButton = $(
      '[data-resona-action="shuffle"]'
    );

    if (shuffleButton) {
      shuffleButton.setAttribute(
        "aria-pressed",
        String(Boolean(playerState.shuffle))
      );
    }

    const repeatButton = $(
      '[data-resona-action="repeat"]'
    );

    if (repeatButton) {
      repeatButton.setAttribute(
        "data-repeat-mode",
        String(playerState.repeat || "off")
      );

      repeatButton.setAttribute(
        "aria-label",
        "Repeat: " + String(playerState.repeat || "off")
      );
    }
  }

  function bindPlayerEvents() {
    if (!player || typeof player.on !== "function") {
      return;
    }

    const events = [
      "resona:play",
      "resona:pause",
      "resona:track-change",
      "resona:player-state-change",
      "resona:time-update",
      "resona:ended",
      "resona:queue-change"
    ];

    events.forEach(function (eventName) {
      try {
        player.on(
          eventName,
          updatePlayerUI
        );

      } catch (error) {
        console.warn(
          "[Resona] Player event binding warning:",
          eventName,
          error
        );
      }
    });
  }

  /* =========================================================
     9. TRACK RENDERING
     ========================================================= */

  function trackRow(track) {
    const liked = isLiked(track.id);

    const artwork = track.artwork
      ? (
          '<img class="track-artwork" src="' +
          escapeHtml(track.artwork) +
          '" alt="" loading="lazy">'
        )
      : (
          '<span class="track-artwork-placeholder">♫</span>'
        );

    return (
      '<article class="row resona-track-row">' +

        '<button type="button" class="m resona-track-info" ' +
          'data-action="play" ' +
          'data-track-id="' + escapeHtml(track.id) + '">' +

          artwork +

          '<span class="track-text">' +

            '<span class="tt">' +
              escapeHtml(track.title) +
            '</span>' +

            '<span class="tag">' +
              escapeHtml(track.artist) +
            '</span>' +

          '</span>' +

        '</button>' +

        '<button type="button" class="icon-button" ' +
          'data-action="like" ' +
          'data-track-id="' + escapeHtml(track.id) + '" ' +
          'aria-pressed="' + String(liked) + '" ' +
          'aria-label="' +
            (liked ? "Remove from liked songs" : "Add to liked songs") +
          '">' +

          (liked ? "♥" : "♡") +

        '</button>' +

        '<button type="button" class="icon-button" ' +
          'data-action="play" ' +
          'data-track-id="' + escapeHtml(track.id) + '" ' +
          'aria-label="Play ' + escapeHtml(track.title) + '">' +

          "▶" +

        '</button>' +

      '</article>'
    );
  }

  function renderTrackList(selector, tracks, emptyMessage) {
    const container = $(selector);

    if (!container) return;

    if (!Array.isArray(tracks) || !tracks.length) {
      container.innerHTML =
        '<div class="empty-state">' +

          '<div class="empty-icon">♫</div>' +

          '<p>' +
            escapeHtml(emptyMessage) +
          '</p>' +

        '</div>';

      return;
    }

    container.innerHTML = tracks
      .map(trackRow)
      .join("");
  }

  /* =========================================================
     10. PAGE RENDERING
     ========================================================= */

  function renderHome() {
    const featured = state.tracks.filter(function (track) {
      return track.featured;
    });

    const list = featured.length
      ? featured
      : state.tracks.slice(0, 12);

    renderTrackList(
      "#featured-tracks",
      list,
      "No featured music available yet."
    );

    renderTrackList(
      "#trending-tracks",
      state.tracks.slice(0, 12),
      "Trending tracks will appear here."
    );

    const recent = state.history
      .map(function (item) {
        return getTrackById(item.id);
      })
      .filter(Boolean)
      .slice(0, 8);

    renderTrackList(
      "#recently-played",
      recent,
      "Your recently played music will appear here."
    );
  }

  function renderLibrary() {
    const liked = state.likedTracks
      .map(getTrackById)
      .filter(Boolean);

    const history = state.history
      .map(function (item) {
        return getTrackById(item.id);
      })
      .filter(Boolean);

    renderTrackList(
      "#liked-tracks",
      liked,
      "Your liked songs will appear here."
    );

    renderTrackList(
      "#listening-history",
      history,
      "Your listening history is empty."
    );

    /*
       Downloads are managed by ResonaLibrary.

       We deliberately do not pretend that the app's
       separate localStorage history is the download store.
       The download UI will be connected in the Library
       integration stage.
    */

    renderTrackList(
      "#saved-tracks",
      [],
      "Your saved downloads will appear here."
    );
  }

  function renderExplore() {
    renderTrackList(
      "#explore-tracks",
      state.tracks,
      "No music is available yet."
    );
  }

  function renderSearch() {
    const query = String(
      state.searchQuery || ""
    ).trim().toLowerCase();

    const results = !query
      ? []
      : state.tracks.filter(function (track) {
          return (
            track.title.toLowerCase().includes(query) ||
            track.artist.toLowerCase().includes(query) ||
            track.album.toLowerCase().includes(query) ||
            track.genre.toLowerCase().includes(query) ||
            track.country.toLowerCase().includes(query)
          );
        });

    renderTrackList(
      "#search-results",
      results,
      query
        ? "No matching tracks found."
        : "Search for songs, artists, albums or genres."
    );
  }

  function renderArtists() {
    const artists = new Map();

    state.tracks.forEach(function (track) {
      const name = track.artist;

      if (!artists.has(name)) {
        artists.set(name, []);
      }

      artists.get(name).push(track);
    });

    const container = $("#artists-list");

    if (!container) return;

    if (!artists.size) {
      container.innerHTML =
        '<div class="empty-state">Artists will appear here.</div>';

      return;
    }

    container.innerHTML = Array.from(artists.entries())
      .map(function (entry) {
        return (
          '<article class="row">' +

            '<button type="button" data-action="artist-search" ' +
              'data-artist="' + escapeHtml(entry[0]) + '">' +

              '<strong>' +
                escapeHtml(entry[0]) +
              '</strong>' +

              '<span>' +
                entry[1].length +
                ' tracks' +
              '</span>' +

            '</button>' +

          '</article>'
        );
      })
      .join("");
  }

  function renderAlbums() {
    const albums = new Map();

    state.tracks.forEach(function (track) {
      if (!track.album) return;

      if (!albums.has(track.album)) {
        albums.set(track.album, []);
      }

      albums.get(track.album).push(track);
    });

    const container = $("#albums-list");

    if (!container) return;

    if (!albums.size) {
      container.innerHTML =
        '<div class="empty-state">Albums will appear here.</div>';

      return;
    }

    container.innerHTML = Array.from(albums.entries())
      .map(function (entry) {
        return (
          '<article class="row">' +

            '<button type="button" data-action="album-search" ' +
              'data-album="' + escapeHtml(entry[0]) + '">' +

              '<strong>' +
                escapeHtml(entry[0]) +
              '</strong>' +

              '<span>' +
                entry[1].length +
                ' tracks' +
              '</span>' +

            '</button>' +

          '</article>'
        );
      })
      .join("");
  }

  function renderPlaylists() {
    const container = $("#playlists-list");

    if (!container) return;

    /*
       Playlist rendering remains compatible with the
       existing app storage while we prepare the single
       Library storage integration.
    */

    const playlists = readStorage(
      "playlists",
      []
    );

    if (!Array.isArray(playlists) || !playlists.length) {
      container.innerHTML =
        '<div class="empty-state">' +
          'Your playlists will appear here.' +
        '</div>';

      return;
    }

    container.innerHTML = playlists
      .map(function (playlist, index) {
        return (
          '<article class="row">' +

            '<button type="button" data-action="open-playlist" ' +
              'data-playlist-index="' + index + '">' +

              escapeHtml(
                playlist.name || "Untitled playlist"
              ) +

            '</button>' +

          '</article>'
        );
      })
      .join("");
  }

  /* =========================================================
     11. SEARCH
     ========================================================= */

  function renderExploreSearch() {
    const input = $("#explore-search-input");

    if (!input) return;

    const query = input.value
      .trim()
      .toLowerCase();

    const results = !query
      ? state.tracks
      : state.tracks.filter(function (track) {
          return (
            track.title.toLowerCase().includes(query) ||
            track.artist.toLowerCase().includes(query) ||
            track.album.toLowerCase().includes(query) ||
            track.genre.toLowerCase().includes(query) ||
            track.country.toLowerCase().includes(query)
          );
        });

    renderTrackList(
      "#explore-tracks",
      results,
      "No matching music found."
    );
  }

  function searchArtist(name) {
    state.searchQuery = String(name || "");

    showPage("search");

    const input = $("#search-input");

    if (input) {
      input.value = state.searchQuery;
    }

    renderSearch();
  }

  function searchAlbum(name) {
    state.searchQuery = String(name || "");

    showPage("search");

    const input = $("#search-input");

    if (input) {
      input.value = state.searchQuery;
    }

    renderSearch();
  }

  /* =========================================================
     12. EVENT HANDLING
     ========================================================= */

  function bindNavigationAndTrackEvents() {
    document.addEventListener("click", function (event) {
      const target = event.target;

      if (!(target instanceof Element)) return;

      // Navigation.

      const pageButton = target.closest(
        "[data-navigate], [data-page-target], [data-page]"
      );

      if (pageButton) {
        const page =
          pageButton.dataset.navigate ||
          pageButton.dataset.pageTarget ||
          pageButton.dataset.page ||
          "";

        if (page && VALID_PAGES.has(page)) {
          event.preventDefault();

          showPage(
            page,
            pageButton
          );

          return;
        }
      }

      // Track actions.

      const actionButton = target.closest(
        "[data-action]"
      );

      if (!actionButton) return;

      const action = actionButton.dataset.action;

      const trackId =
        actionButton.dataset.trackId;

      if (action === "play" && trackId) {
        event.preventDefault();

        playTrackById(trackId);

        return;
      }

      if (action === "like" && trackId) {
        event.preventDefault();

        toggleLike(trackId);

        renderCurrentPage();

        return;
      }

      if (action === "artist-search") {
        event.preventDefault();

        searchArtist(
          actionButton.dataset.artist
        );

        return;
      }

      if (action === "album-search") {
        event.preventDefault();

        searchAlbum(
          actionButton.dataset.album
        );

        return;
      }
    });
  }

  function bindSearchEvents() {
    [
      "#search-input",
      "#explore-search-input"
    ].forEach(function (selector) {
      const input = $(selector);

      if (!input) return;

      input.addEventListener("input", function () {
        state.searchQuery = input.value || "";

        if (selector === "#search-input") {
          renderSearch();

        } else {
          renderExploreSearch();
        }
      });
    });
  }

  function bindPlayerControlEvents() {
    document.addEventListener("click", function (event) {
      const target = event.target;

      if (!(target instanceof Element)) return;

      const control = target.closest(
        "#mini-player-toggle, #player-toggle, " +
        "#mini-player-next, #player-next, " +
        "#mini-player-previous, #player-previous, " +
        "#mini-player-open, #now-playing-close, " +
        "#player-progress-track"
      );

      if (!control) return;

      const id = control.id;

      if (
        id === "mini-player-toggle" ||
        id === "player-toggle"
      ) {
        event.preventDefault();
        event.stopPropagation();

        togglePlayback();

        return;
      }

      if (
        id === "mini-player-next" ||
        id === "player-next"
      ) {
        event.preventDefault();

        playNext();

        return;
      }

      if (
        id === "mini-player-previous" ||
        id === "player-previous"
      ) {
        event.preventDefault();

        playPrevious();

        return;
      }

      if (id === "now-playing-close") {
        event.preventDefault();

        const overlay = $("#now-playing");

        if (overlay) {
          overlay.hidden = true;
          overlay.classList.remove("open");
        }

        return;
      }

      if (id === "mini-player-open") {
        event.preventDefault();

        const overlay = $("#now-playing");

        if (overlay) {
          overlay.hidden = false;
          overlay.classList.add("open");
        }

        return;
      }

      if (id === "player-progress-track") {
        if (!player || typeof player.seek !== "function") {
          return;
        }

        const rect = control.getBoundingClientRect();

        if (!rect.width) return;

        const ratio = Math.max(
          0,
          Math.min(
            1,
            (event.clientX - rect.left) / rect.width
          )
        );

        const playerState = getPlayerState();

        const duration = Number(
          playerState.duration || 0
        );

        if (duration > 0) {
          player.seek(
            ratio * duration
          );
        }
      }
    });
  }

  function bindResonaActionEvents() {
    document.addEventListener("click", function (event) {
      const target = event.target;

      if (!(target instanceof Element)) return;

      const action = target.closest(
        "[data-resona-action]"
      );

      if (!action) return;

      switch (action.dataset.resonaAction) {
        case "clear-liked":
          event.preventDefault();

          clearLiked();

          break;

        case "clear-history":
          event.preventDefault();

          clearHistory();

          break;

        case "refresh":
          event.preventDefault();

          loadCatalogue().then(function (success) {
            if (success) {
              renderCurrentPage();

              toast("Catalogue refreshed.");
            }
          });

          break;

        case "shuffle":
          event.preventDefault();

          toggleShuffle();

          break;

        case "repeat":
          event.preventDefault();

          cycleRepeat();

          break;
      }
    });
  }

  function bindBrowserNavigation() {
    window.addEventListener("popstate", function () {
      const page = getPageFromHash();

      if (VALID_PAGES.has(page)) {
        showPage(page, null, {
          fromHistory: true
        });

      } else {
        showPage("home", null, {
          fromHistory: true
        });
      }
    });

    window.addEventListener("hashchange", function () {
      const page = getPageFromHash();

      if (
        VALID_PAGES.has(page) &&
        page !== state.currentPage
      ) {
        showPage(page, null, {
          fromHistory: true
        });
      }
    });
  }

  function bindEvents() {
    bindNavigationAndTrackEvents();

    bindSearchEvents();

    bindPlayerControlEvents();

    bindResonaActionEvents();

    bindBrowserNavigation();
  }

  /* =========================================================
     13. INITIALIZATION
     ========================================================= */

  async function init() {
    if (state.initialized) return;

    state.initialized = true;

    console.info(
      "[Resona App] Initializing..."
    );

    loadLibrary();

    bindEvents();

    // Initialize the existing shell-aware player.

    if (player && typeof player.init === "function") {
      try {
        await Promise.resolve(
          player.init()
        );

      } catch (error) {
        console.warn(
          "[Resona] Player initialization warning:",
          error
        );
      }
    }

    bindPlayerEvents();

    // Load catalogue.

    await loadCatalogue();

    // Restore the last valid page.

    const hashPage = getPageFromHash();

    const savedPage = readStorage(
      "last_page",
      "home"
    );

    const startPage = VALID_PAGES.has(hashPage)
      ? hashPage
      : VALID_PAGES.has(savedPage)
        ? savedPage
        : "home";

    showPage(
      startPage,
      null,
      {
        fromHistory: true
      }
    );

    updatePlayerUI();

    console.info(
      "[Resona App] Initialized.",
      "Tracks:",
      state.tracks.length
    );

    if (player) {
      console.info(
        "[Resona App] Existing ResonaPlayer connected."
      );
    } else {
      console.warn(
        "[Resona App] ResonaPlayer unavailable."
      );
    }

    if (bridge) {
      console.info(
        "[Resona App] Shell bridge detected."
      );
    }
  }

  /* =========================================================
     14. PUBLIC APPLICATION API
     ========================================================= */

  window.ResonaApp = {
    init: init,

    showPage: showPage,

    playTrackById: playTrackById,

    toggleLike: toggleLike,

    loadCatalogue: loadCatalogue,

    renderCurrentPage: renderCurrentPage,

    updatePlayerUI: updatePlayerUI,

    toggleShuffle: toggleShuffle,

    cycleRepeat: cycleRepeat,

    getState: function () {
      return Object.assign({}, state, {
        tracks: state.tracks.slice(),

        likedTracks: state.likedTracks.slice(),

        history: state.history.slice()
      });
    },

    getTracks: function () {
      return state.tracks.slice();
    },

    getTrackById: getTrackById
  };

  /* =========================================================
     15. LEGACY COMPATIBILITY
     ========================================================= */

  window.showPage = showPage;

  window.togglePlay = togglePlayback;

  window.nextSong = playNext;

  window.prevSong = playPrevious;

  /* =========================================================
     16. AUTO START
     ========================================================= */

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      init,
      { once: true }
    );

  } else {
    init();
  }

})(window, document);
