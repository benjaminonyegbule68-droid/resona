/* =========================================================
   RESONA — APPLICATION CORE
   js/app.js
   Version: 3.2.0

   Compatible with:
   - player.js v3.1
   - shell-bridge.js v2
   - library.js v3.2

   Responsibilities:
   - Application navigation
   - Catalogue loading
   - Search and track rendering
   - Library integration
   - Likes
   - Listening history
   - Playlists
   - Downloads
   - Player controls
   - Basic settings

   The persistent audio engine belongs to shell.html.
   This file never creates another Audio instance.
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

  const library =
    window.ResonaLibrary ||
    window.ResonaLib ||
    null;

  const ui = window.ResonaUI || null;

  /* =========================================================
     2. APPLICATION STATE
     ========================================================= */

  const state = {

    initialized: false,
    initializing: false,

    currentPage: "home",

    tracks: [],

    likedTracks: [],
    history: [],
    playlists: [],
    downloads: [],

    searchQuery: "",

    libraryTab: "liked",

    catalogueLoading: false,
    catalogueLoaded: false,

    settings: {
      autoplay: false,
      highQuality: true
    }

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

  const SETTINGS_KEY = "app_settings";

  /* =========================================================
     3. UTILITIES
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
      (config.storage && config.storage.prefix) ||
      "resona_";

    return prefix + key;
  }

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(
        storageKey(key)
      );

      return value === null
        ? fallback
        : JSON.parse(value);

    } catch (error) {
      console.warn(
        "[Resona] Storage read failed:",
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
      console.error(
        "[Resona] Storage write failed:",
        key,
        error
      );

      return false;
    }
  }

  function toast(message) {
    if (
      ui &&
      typeof ui.showToast === "function"
    ) {
      ui.showToast(message);
      return;
    }

    let element =
      $("#resona-toast") ||
      $("#toast");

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

    return (
      Math.floor(value / 60) +
      ":" +
      String(value % 60).padStart(2, "0")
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

    if (!id || !title) {
      return null;
    }

    return {
      ...input,

      id,

      title,

      artist: String(
        input.artist ??
        input.artist_name ??
        "Unknown artist"
      ),

      album: String(
        input.album ??
        input.album_title ??
        ""
      ),

      artwork: String(
        input.artwork ??
        input.artwork_url ??
        input.album_artwork_url ??
        input.cover_url ??
        input.cover_art_url ??
        input.image_url ??
        input.image ??
        ""
      ),

      audioUrl: String(
        input.audioUrl ??
        input.audio_url ??
        input.stream_url ??
        input.file_url ??
        ""
      ),

      duration: Number(
        input.duration ??
        input.duration_seconds ??
        0
      ) || 0,

      genre: String(input.genre || ""),
      country: String(input.country || ""),
      continent: String(input.continent || "").toLowerCase(),

      featured: input.featured === true,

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

  function getPlayerState() {
    if (
      !player ||
      typeof player.getState !== "function"
    ) {
      return {};
    }

    try {
      return player.getState() || {};
    } catch (error) {
      console.warn(
        "[Resona] Player state unavailable:",
        error
      );

      return {};
    }
  }

  function getPageFromHash() {
    return String(window.location.hash || "")
      .replace(/^#\/?/, "")
      .split("?")[0]
      .toLowerCase();
  }

  function callLibrary(method, args, fallback) {
    if (
      !library ||
      typeof library[method] !== "function"
    ) {
      return fallback;
    }

    try {
      return library[method].apply(
        library,
        args || []
      );

    } catch (error) {
      console.error(
        "[Resona] Library operation failed:",
        method,
        error
      );

      return fallback;
    }
  }

  /* =========================================================
     4. LIBRARY DATA
     ========================================================= */

  function loadLibrary() {

    /*
       Likes currently remain in the App's persistent
       storage because Library v3.2 does not yet expose
       a proper liked-songs API.
    */

    const liked = readStorage(
      "liked_tracks",
      []
    );

    state.likedTracks = Array.isArray(liked)
      ? liked.map(String)
      : [];

    /*
       Listening history comes from ResonaLibrary.
       The old App history is only used as migration
       fallback when Library history is empty.
    */

    let libraryHistory = callLibrary(
      "getHistory",
      [],
      []
    );

    if (!Array.isArray(libraryHistory)) {
      libraryHistory = [];
    }

    if (!libraryHistory.length) {

      const oldHistory = readStorage(
        "history",
        []
      );

      if (
        Array.isArray(oldHistory) &&
        oldHistory.length &&
        library &&
        typeof library.addToHistory === "function"
      ) {
        oldHistory.slice().reverse().forEach(function (item) {

          const track = getTrackById(item.id) || item;

          callLibrary(
            "addToHistory",
            [track],
            null
          );

        });

        libraryHistory = callLibrary(
          "getHistory",
          [],
          []
        );
      }
    }

    state.history = Array.isArray(libraryHistory)
      ? libraryHistory
      : [];

    /*
       Playlists come from ResonaLibrary where available.
    */

    const playlists = callLibrary(
      "getPlaylists",
      [],
      null
    );

    state.playlists = Array.isArray(playlists)
      ? playlists
      : readStorage("playlists", []);

    /*
       Download metadata comes from ResonaLibrary.
    */

    const downloads = callLibrary(
      "getSavedTracks",
      [],
      []
    );

    state.downloads = Array.isArray(downloads)
      ? downloads
      : [];

  }

  function saveLikes() {
    return writeStorage(
      "liked_tracks",
      state.likedTracks
    );
  }

  function isLiked(trackId) {
    return state.likedTracks.some(function (id) {
      return String(id) === String(trackId);
    });
  }

  function toggleLike(trackId) {

    const id = String(trackId || "");

    if (!id) return false;

    if (isLiked(id)) {

      state.likedTracks =
        state.likedTracks.filter(function (item) {
          return String(item) !== id;
        });

      saveLikes();

      toast("Removed from liked songs.");

      return false;
    }

    state.likedTracks.push(id);

    saveLikes();

    toast("Added to liked songs.");

    return true;
  }

  function addHistory(track) {

    if (!track || !track.id) {
      return;
    }

    if (
      library &&
      typeof library.addToHistory === "function"
    ) {

      callLibrary(
        "addToHistory",
        [track],
        null
      );

      state.history = callLibrary(
        "getHistory",
        [],
        state.history
      );

      if (!Array.isArray(state.history)) {
        state.history = [];
      }

      return;
    }

    /*
       Fallback only if Library is unavailable.
    */

    state.history = [
      {
        id: track.id,
        title: track.title,
        artist: track.artist,
        playedAt: new Date().toISOString()
      },
      ...state.history.filter(function (item) {
        return String(item.id) !== String(track.id);
      })
    ].slice(0, 100);

    writeStorage(
      "history",
      state.history
    );
  }

  function clearLiked() {

    state.likedTracks = [];

    saveLikes();

    renderCurrentPage();

    toast("Liked songs cleared.");
  }

  function clearHistory() {

    if (
      library &&
      typeof library.clearHistory === "function"
    ) {
      callLibrary(
        "clearHistory",
        [],
        null
      );
    } else {
      writeStorage("history", []);
    }

    state.history = [];

    renderCurrentPage();

    toast("Listening history cleared.");
  }

  /* =========================================================
     5. CATALOGUE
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

      let response;

      if (typeof api.getTracks === "function") {
        response = await api.getTracks();

      } else if (typeof api.request === "function") {
        response = await api.request("/tracks");

      } else if (typeof api.get === "function") {
        response = await api.get("/tracks");

      } else {
        throw new Error(
          "No supported catalogue API method."
        );
      }

      let list = [];

      if (Array.isArray(response)) {
        list = response;

      } else if (Array.isArray(response?.tracks)) {
        list = response.tracks;

      } else if (Array.isArray(response?.data)) {
        list = response.data;

      } else if (
        Array.isArray(response?.data?.tracks)
      ) {
        list = response.data.tracks;
      }

      state.tracks = list
        .map(normalizeTrack)
        .filter(Boolean);

      state.catalogueLoaded = true;

      console.info(
        "[Resona] Catalogue loaded:",
        state.tracks.length
      );

      return true;

    } catch (error) {

      console.error(
        "[Resona] Catalogue loading failed:",
        error
      );

      toast("Could not load music catalogue.");

      return false;

    } finally {
      state.catalogueLoading = false;
    }
  }

  /* =========================================================
     6. NAVIGATION
     ========================================================= */

  function showPage(pageName, button, options) {

    const target = String(
      pageName || "home"
    ).toLowerCase();

    if (!VALID_PAGES.has(target)) {
      toast("That page is not available.");
      return false;
    }

    const pageElement = $(
      "#" + PAGE_MAP[target]
    );

    if (!pageElement) {

      console.error(
        "[Resona] Missing page:",
        PAGE_MAP[target]
      );

      toast("Page could not be opened.");

      return false;
    }

    Object.keys(PAGE_MAP).forEach(function (name) {

      const element = $(
        "#" + PAGE_MAP[name]
      );

      if (!element) return;

      element.classList.remove("active");

      element.hidden = true;

      element.style.display = "none";

      element.setAttribute(
        "aria-hidden",
        "true"
      );

    });

    pageElement.hidden = false;
    pageElement.style.display = "";

    pageElement.classList.add("active");

    pageElement.setAttribute(
      "aria-hidden",
      "false"
    );

    state.currentPage = target;

    writeStorage(
      "last_page",
      target
    );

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

    if (button instanceof Element) {

      button.classList.add(
        "active",
        "on"
      );

      button.setAttribute(
        "aria-current",
        "page"
      );
    }

    if (!options?.fromHistory) {

      const newHash = "#" + target;

      if (window.location.hash !== newHash) {

        window.history.pushState(
          { page: target },
          "",
          newHash
        );
      }
    }

    renderCurrentPage();

    try {
      window.scrollTo({
        top: 0,
        behavior: "auto"
      });
    } catch (error) {}

    return true;
  }

  function renderCurrentPage() {

    switch (state.currentPage) {

      case "home":
        renderHome();
        break;

      case "explore":
        renderExplore();
        break;

      case "search":
        renderSearch();
        break;

      case "library":
        renderLibrary();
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
        renderSettings();
        break;
    }
  }

  /* =========================================================
     7. PLAYER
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
      toast("Track not found.");
      return false;
    }

    if (!track.audioUrl && !track.audio_url) {
      toast("This track has no available audio stream.");
      return false;
    }

    const queue = state.tracks.slice();

    const startIndex = queue.findIndex(function (item) {
      return String(item.id) === String(track.id);
    });

    try {

      if (typeof player.setQueue === "function") {

        const queueResult = await Promise.resolve(
          player.setQueue(
            queue,
            Math.max(0, startIndex)
          )
        );

        if (queueResult === false) {
          throw new Error("Could not set playback queue.");
        }
      }

      const result = await Promise.resolve(
        player.playTrack(track, {
          updateQueue: false
        })
      );

      if (result === false) {
        throw new Error("Playback request failed.");
      }

      addHistory(track);

      updatePlayerUI();

      return true;

    } catch (error) {

      console.error(
        "[Resona] Playback failed:",
        error
      );

      toast("Unable to start playback.");

      return false;
    }
  }

  function togglePlayback() {

    if (!player) return;

    if (typeof player.toggle === "function") {
      return player.toggle();
    }

    if (typeof player.togglePlayback === "function") {
      return player.togglePlayback();
    }
  }

  function playNext() {

    if (!player) return;

    if (typeof player.next === "function") {
      return player.next();
    }

    if (typeof player.playNext === "function") {
      return player.playNext();
    }
  }

  function playPrevious() {

    if (!player) return;

    if (typeof player.previous === "function") {
      return player.previous();
    }

    if (typeof player.playPrevious === "function") {
      return player.playPrevious();
    }
  }

  function toggleShuffle() {

    if (!player || typeof player.setShuffle !== "function") {
      toast("Shuffle is not available.");
      return;
    }

    const next = !Boolean(
      getPlayerState().shuffle
    );

    Promise.resolve(
      player.setShuffle(next)
    ).then(updatePlayerUI).catch(function (error) {

      console.error(
        "[Resona] Shuffle failed:",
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

    const current = String(
      getPlayerState().repeat || "off"
    ).toLowerCase();

    const index = REPEAT_MODES.indexOf(current);

    const next = REPEAT_MODES[
      (index + 1) % REPEAT_MODES.length
    ];

    Promise.resolve(
      player.setRepeat(next)
    ).then(function () {

      toast(
        "Repeat " + next
      );

      updatePlayerUI();

    }).catch(function (error) {

      console.error(
        "[Resona] Repeat failed:",
        error
      );

      toast("Could not change repeat mode.");
    });
  }

  /* =========================================================
     8. PLAYER UI
     ========================================================= */

  function updatePlayerUI() {

    const ps = getPlayerState();

    const track = ps.currentTrack || null;

    const playing = Boolean(ps.playing);

    function setText(selector, value) {

      const element = $(selector);

      if (element) {
        element.textContent = value || "";
      }
    }

    setText(
      "#mini-player-title",
      track?.title || "Nothing playing"
    );

    setText(
      "#mini-player-artist",
      track?.artist || "Choose a track"
    );

    setText(
      "#now-playing-title",
      track?.title || "Nothing playing"
    );

    setText(
      "#now-playing-artist",
      track?.artist || "Choose a track to begin"
    );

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

    [
      "#mini-player-cover",
      "#now-playing-cover"
    ].forEach(function (selector) {

      const image = $(selector);

      if (!image) return;

      if (artwork) {
        image.src = artwork;
      } else {
        image.removeAttribute("src");
      }
    });

    const icon = playing ? "❚❚" : "▶";

    [
      "#mini-player-toggle",
      "#player-toggle"
    ].forEach(function (selector) {

      const button = $(selector);

      if (!button) return;

      button.textContent = icon;

      button.setAttribute(
        "aria-label",
        playing ? "Pause" : "Play"
      );
    });

    const miniPlayer = $("#mini-player");

    if (miniPlayer) {
      miniPlayer.hidden = !track;
    }

    const duration = Number(ps.duration || 0);

    const currentTime = Number(ps.currentTime || 0);

    const progress = $("#player-progress-fill");

    if (progress) {

      const percentage = duration > 0
        ? Math.min(
            100,
            currentTime / duration * 100
          )
        : 0;

      progress.style.width =
        percentage + "%";
    }

    setText(
      "#player-current-time",
      formatTime(currentTime)
    );

    setText(
      "#player-duration",
      formatTime(duration)
    );

    const shuffle = $(
      '[data-resona-action="shuffle"]'
    );

    if (shuffle) {

      shuffle.setAttribute(
        "aria-pressed",
        String(Boolean(ps.shuffle))
      );
    }

    const repeat = $(
      '[data-resona-action="repeat"]'
    );

    if (repeat) {

      repeat.setAttribute(
        "data-repeat-mode",
        String(ps.repeat || "off")
      );

      repeat.setAttribute(
        "aria-label",
        "Repeat: " + String(ps.repeat || "off")
      );
    }
  }

  function bindPlayerEvents() {

    if (!player || typeof player.on !== "function") {
      return;
    }

    [
      "resona:play",
      "resona:pause",
      "resona:track-change",
      "resona:player-state-change",
      "resona:time-update",
      "resona:ended",
      "resona:queue-change"
    ].forEach(function (eventName) {

      try {
        player.on(
          eventName,
          function () {
            updatePlayerUI();
          }
        );
      } catch (error) {
        console.warn(
          "[Resona] Could not bind player event:",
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
          '<p>' + escapeHtml(emptyMessage) + '</p>' +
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

    renderTrackList(
      "#featured-tracks",
      featured.length
        ? featured
        : state.tracks.slice(0, 12),
      "No featured music available yet."
    );

    renderTrackList(
      "#trending-tracks",
      state.tracks.slice(0, 12),
      "Trending tracks will appear here."
    );

    const recent = state.history
      .map(function (item) {
        return getTrackById(item.id) || normalizeTrack(item);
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
        return getTrackById(item.id) || normalizeTrack(item);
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

    renderTrackList(
      "#saved-tracks",
      state.downloads,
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

      if (!artists.has(track.artist)) {
        artists.set(track.artist, []);
      }

      artists.get(track.artist).push(track);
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

    const playlists = Array.isArray(state.playlists)
      ? state.playlists
      : [];

    if (!playlists.length) {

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
     11. SETTINGS
     ========================================================= */

  function loadSettings() {

    const saved = readStorage(
      SETTINGS_KEY,
      {}
    );

    state.settings = Object.assign(
      {},
      state.settings,
      saved && typeof saved === "object"
        ? saved
        : {}
    );
  }

  function saveSettings() {

    writeStorage(
      SETTINGS_KEY,
      state.settings
    );
  }

  function renderSettings() {

    const container = $("#settings-page");

    if (!container) return;

    /*
       Only render the settings panel if the existing
       page does not already contain settings controls.
    */

    if (
      container.querySelector("[data-setting]")
    ) {
      return;
    }

    container.insertAdjacentHTML(
      "beforeend",

      '<section class="resona-settings">' +

        '<h2>Playback</h2>' +

        '<label class="setting-row">' +

          '<span>Autoplay</span>' +

          '<input type="checkbox" ' +
            'data-setting="autoplay" ' +
            (state.settings.autoplay ? "checked" : "") +
          '>' +

        '</label>' +

        '<label class="setting-row">' +

          '<span>High quality preference</span>' +

          '<input type="checkbox" ' +
            'data-setting="highQuality" ' +
            (state.settings.highQuality ? "checked" : "") +
          '>' +

        '</label>' +

        '<p class="settings-note">' +
          'Playback quality options depend on the audio ' +
          'formats available for each track.' +
        '</p>' +

        '<h2>Application</h2>' +

        '<p>Resona application settings</p>' +

        '<p>Version 3.2.0</p>' +

      '</section>'
    );
  }

  /* =========================================================
     12. SEARCH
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
     13. EVENT HANDLING
     ========================================================= */

  function bindNavigationAndTrackEvents() {

    document.addEventListener("click", function (event) {

      const target = event.target;

      if (!(target instanceof Element)) return;

      const pageButton = target.closest(
        "[data-navigate], [data-page-target], [data-page], .nav-button"
      );

      if (pageButton) {

        const page =
          pageButton.dataset.navigate ||
          pageButton.dataset.pageTarget ||
          pageButton.dataset.page;

        if (page && VALID_PAGES.has(page)) {

          event.preventDefault();

          showPage(
            page,
            pageButton
          );

          return;
        }
      }

      const actionButton = target.closest(
        "[data-action]"
      );

      if (!actionButton) return;

      const action = actionButton.dataset.action;

      const trackId = actionButton.dataset.trackId;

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

      if (action === "open-playlist") {

        event.preventDefault();

        const index = Number(
          actionButton.dataset.playlistIndex
        );

        const playlist = state.playlists[index];

        if (playlist) {
          toast(
            "Playlist selected: " +
            (playlist.name || "Untitled playlist")
          );
        }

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

        const duration = Number(
          getPlayerState().duration || 0
        );

        if (duration > 0) {
          player.seek(ratio * duration);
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

    document.addEventListener("change", function (event) {

      const target = event.target;

      if (!(target instanceof Element)) return;

      const setting = target.dataset.setting;

      if (!setting) return;

      if (
        Object.prototype.hasOwnProperty.call(
          state.settings,
          setting
        )
      ) {

        state.settings[setting] = Boolean(target.checked);

        saveSettings();

        toast("Setting saved.");
      }
    });
  }

  function bindBrowserNavigation() {

    window.addEventListener("popstate", function () {

      const page = getPageFromHash();

      showPage(
        VALID_PAGES.has(page)
          ? page
          : "home",
        null,
        { fromHistory: true }
      );
    });

    window.addEventListener("hashchange", function () {

      const page = getPageFromHash();

      if (
        VALID_PAGES.has(page) &&
        page !== state.currentPage
      ) {

        showPage(
          page,
          null,
          { fromHistory: true }
        );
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
     14. INITIALIZATION
     ========================================================= */

  async function init() {

    if (state.initialized || state.initializing) {
      return;
    }

    state.initializing = true;

    console.info(
      "[Resona App] Initializing..."
    );

    try {

      loadSettings();

      bindEvents();

      if (
        player &&
        typeof player.init === "function"
      ) {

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

      await loadCatalogue();

      loadLibrary();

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
        { fromHistory: true }
      );

      updatePlayerUI();

      state.initialized = true;

      console.info(
        "[Resona App] Initialized.",
        "Tracks:",
        state.tracks.length
      );

      console.info(
        "[Resona App] Library:",
        library ? "Connected" : "Unavailable"
      );

      console.info(
        "[Resona App] Player:",
        player ? "Connected" : "Unavailable"
      );

      console.info(
        "[Resona App] Shell bridge:",
        bridge ? "Detected" : "Not detected"
      );

    } catch (error) {

      console.error(
        "[Resona App] Initialization failed:",
        error
      );

      toast("Resona could not initialize completely.");

    } finally {
      state.initializing = false;
    }
  }

  /* =========================================================
     15. PUBLIC APPLICATION API
     ========================================================= */

  window.ResonaApp = {

    init,

    showPage,

    playTrackById,

    toggleLike,

    loadCatalogue,

    renderCurrentPage,

    updatePlayerUI,

    toggleShuffle,

    cycleRepeat,

    clearLiked,

    clearHistory,

    getState: function () {

      return Object.assign({}, state, {

        tracks: state.tracks.slice(),

        likedTracks: state.likedTracks.slice(),

        history: state.history.slice(),

        playlists: state.playlists.slice(),

        downloads: state.downloads.slice()

      });
    },

    getTracks: function () {
      return state.tracks.slice();
    },

    getTrackById,

    refreshLibrary: function () {

      loadLibrary();

      renderCurrentPage();

      return true;
    }

  };

  /* =========================================================
     16. LEGACY COMPATIBILITY
     ========================================================= */

  window.showPage = showPage;

  window.togglePlay = togglePlayback;

  window.nextSong = playNext;

  window.prevSong = playPrevious;

  /* =========================================================
     17. AUTO START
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
