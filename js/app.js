/* =========================================================
   RESONA — APPLICATION CORE
   File: js/app.js
   Version: 3.3.0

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
   - Playlist playback
   - Offline download playback
   - Player controls
   - Basic settings

   IMPORTANT:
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

    eventsBound: false,
    playerEventsBound: false,

    currentPage: "home",

    tracks: [],

    likedTracks: [],
    history: [],
    playlists: [],
    downloads: [],

    activePlaylist: null,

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

    return String(value ?? "").replace(
      /[&<>"']/g,
      function (character) {

        return {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        }[character];

      }
    );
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
        input.audioUrl ??
        ""
      ),

      duration: Number(
        input.duration ??
        input.duration_seconds ??
        0
      ) || 0,

      genre: String(input.genre || ""),
      country: String(input.country || ""),

      continent: String(
        input.continent || ""
      ).toLowerCase(),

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

  function getDownloadById(id) {

    return state.downloads.find(function (track) {

      return String(track.id) === String(id);

    }) || null;
  }

  function getAnyTrackById(id) {

    return (
      getTrackById(id) ||
      getDownloadById(id) ||
      null
    );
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

  async function callLibraryAsync(
    method,
    args,
    fallback
  ) {

    if (
      !library ||
      typeof library[method] !== "function"
    ) {
      return fallback;
    }

    try {

      return await library[method].apply(
        library,
        args || []
      );

    } catch (error) {

      console.error(
        "[Resona] Async library operation failed:",
        method,
        error
      );

      return fallback;
    }
  }

  function getPlaylistId(playlist) {

    if (!playlist) return "";

    return String(
      playlist.id ??
      playlist.playlistId ??
      playlist.playlist_id ??
      ""
    );
  }

  function getPlaylistTrackIds(playlist) {

    if (!playlist) return [];

    const tracks = Array.isArray(playlist.tracks)
      ? playlist.tracks
      : [];

    return tracks.map(function (item) {

      if (
        typeof item === "string" ||
        typeof item === "number"
      ) {
        return String(item);
      }

      return String(
        item?.id ??
        item?.track_id ??
        item?.trackId ??
        ""
      );

    }).filter(Boolean);
  }

  /* =========================================================
     4. LIBRARY DATA
     ========================================================= */

  function loadLibrary() {

    /*
       Likes remain in App storage.

       Library v3.2 does not expose a complete
       liked-songs management API.
    */

    const liked = readStorage(
      "liked_tracks",
      []
    );

    state.likedTracks = Array.isArray(liked)
      ? Array.from(new Set(liked.map(String)))
      : [];

    /*
       Listening history belongs to ResonaLibrary.
    */

    let libraryHistory = callLibrary(
      "getHistory",
      [],
      []
    );

    if (!Array.isArray(libraryHistory)) {
      libraryHistory = [];
    }

    /*
       Migrate old history only if the new
       Library history is empty.
    */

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

        oldHistory.slice().reverse().forEach(
          function (item) {

            if (!item || !item.id) return;

            const track =
              getAnyTrackById(item.id) || item;

            callLibrary(
              "addToHistory",
              [track],
              null
            );

          }
        );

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
       Playlists belong to ResonaLibrary.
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
       Download metadata belongs to ResonaLibrary.
    */

    const downloads = callLibrary(
      "getSavedTracks",
      [],
      []
    );

    state.downloads = Array.isArray(downloads)
      ? downloads.map(normalizeTrack).filter(Boolean)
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
       Fallback when Library is unavailable.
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

  function getNavigationTarget(element) {

    if (!element) return "";

    let page =
      element.dataset.navigate ||
      element.dataset.pageTarget ||
      element.dataset.page ||
      "";

    if (!page && element.getAttribute("href")) {

      const href = element.getAttribute("href");

      if (href.startsWith("#")) {

        page = href
          .replace(/^#\/?/, "")
          .split("?")[0];
      }
    }

    if (!page && element.id) {

      const match = Object.entries(PAGE_MAP).find(
        function (entry) {

          return entry[1] === element.id;
        }
      );

      if (match) {
        page = match[0];
      }
    }

    return String(page || "").toLowerCase();
  }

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
        getNavigationTarget(element);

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
     7. PLAYBACK
     ========================================================= */

  async function playOnlineTrack(track) {

    if (
      !player ||
      typeof player.playTrack !== "function"
    ) {
      throw new Error("Player is unavailable.");
    }

    const normalized = normalizeTrack(track);

    if (!normalized) {
      throw new Error("Invalid track.");
    }

    const audioUrl =
      normalized.audioUrl ||
      normalized.audio_url ||
      normalized.stream_url ||
      normalized.file_url;

    if (!audioUrl) {
      throw new Error("Track has no streaming URL.");
    }

    const queue = state.tracks.slice();

    let startIndex = queue.findIndex(function (item) {

      return String(item.id) === String(normalized.id);

    });

    if (startIndex < 0) {

      queue.unshift(normalized);
      startIndex = 0;
    }

    if (typeof player.setQueue === "function") {

      const result = await Promise.resolve(
        player.setQueue(queue, startIndex)
      );

      if (result === false) {
        throw new Error("Could not set playback queue.");
      }
    }

    const result = await Promise.resolve(
      player.playTrack(normalized, {
        updateQueue: false
      })
    );

    if (result === false) {
      throw new Error("Playback request failed.");
    }

    return true;
  }

  async function playDownloadedTrack(trackId) {

    if (
      !library ||
      typeof library.getOfflinePlaybackData !== "function"
    ) {

      throw new Error(
        "Offline playback is unavailable."
      );
    }

    if (
      !player ||
      typeof player.playOfflineTrack !== "function"
    ) {

      throw new Error(
        "Player does not support offline playback."
      );
    }

    const result = await callLibraryAsync(
      "getOfflinePlaybackData",
      [String(trackId)],
      null
    );

    if (
      !result ||
      !result.track ||
      !result.blob
    ) {

      throw new Error(
        "The downloaded audio file could not be found."
      );
    }

    if (
      typeof Blob !== "undefined" &&
      !(result.blob instanceof Blob)
    ) {

      throw new Error(
        "The downloaded audio file is invalid."
      );
    }

    if (result.blob.size <= 0) {

      throw new Error(
        "The downloaded audio file is empty."
      );
    }

    const track = normalizeTrack(result.track);

    if (!track) {

      throw new Error(
        "Downloaded track metadata is invalid."
      );
    }

    const queue = state.tracks.slice();

    if (
      !queue.some(function (item) {
        return String(item.id) === String(track.id);
      })
    ) {

      queue.unshift(track);
    }

    const startIndex = queue.findIndex(function (item) {

      return String(item.id) === String(track.id);

    });

    if (typeof player.setQueue === "function") {

      const queueResult = await Promise.resolve(
        player.setQueue(
          queue,
          Math.max(0, startIndex)
        )
      );

      if (queueResult === false) {

        throw new Error(
          "Could not prepare offline playback queue."
        );
      }
    }

    const playbackResult = await Promise.resolve(
      player.playOfflineTrack(
        track,
        result.blob
      )
    );

    if (playbackResult === false) {

      throw new Error(
        "Offline playback request failed."
      );
    }

    return true;
  }

  async function playTrackById(trackId) {

    const id = String(trackId || "");

    if (!id) {
      return false;
    }

    if (!player) {

      toast("Player is not available.");

      return false;
    }

    const track = getAnyTrackById(id);

    if (!track) {

      toast("Track not found.");

      return false;
    }

    try {

      const audioUrl =
        track.audioUrl ||
        track.audio_url ||
        track.stream_url ||
        track.file_url;

      if (audioUrl) {

        await playOnlineTrack(track);

      } else {

        await playDownloadedTrack(id);
      }

      addHistory(track);

      updatePlayerUI();

      return true;

    } catch (error) {

      console.error(
        "[Resona] Playback failed:",
        error
      );

      toast(
        error.message ||
        "Unable to start playback."
      );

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

    if (
      !player ||
      typeof player.setShuffle !== "function"
    ) {

      toast("Shuffle is not available.");

      return;
    }

    const next = !Boolean(
      getPlayerState().shuffle
    );

    Promise.resolve(
      player.setShuffle(next)
    ).then(function () {

      updatePlayerUI();

    }).catch(function (error) {

      console.error(
        "[Resona] Shuffle failed:",
        error
      );

      toast("Could not change shuffle mode.");
    });
  }

  function cycleRepeat() {

    if (
      !player ||
      typeof player.setRepeat !== "function"
    ) {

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

      toast("Repeat " + next);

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
     8. PLAYLIST PLAYBACK
     ========================================================= */

  async function getPlaylistTracks(playlist) {

    if (!playlist) return [];

    const playlistId = getPlaylistId(playlist);

    /*
       Prefer the Library's verified method.
       It checks whether downloaded audio is actually present.
    */

    if (
      playlistId &&
      library &&
      typeof library.getPlaylistTracksVerified === "function"
    ) {

      const verified = await callLibraryAsync(
        "getPlaylistTracksVerified",
        [playlistId],
        null
      );

      if (Array.isArray(verified)) {
        return verified.map(normalizeTrack).filter(Boolean);
      }
    }

    /*
       Fall back to the Library's regular playlist method.
    */

    if (
      playlistId &&
      library &&
      typeof library.getPlaylistTracks === "function"
    ) {

      const tracks = await callLibraryAsync(
        "getPlaylistTracks",
        [playlistId],
        null
      );

      if (Array.isArray(tracks)) {
        return tracks.map(normalizeTrack).filter(Boolean);
      }
    }

    /*
       Last fallback: resolve stored playlist references.
    */

    const ids = getPlaylistTrackIds(playlist);

    return ids.map(function (id) {

      return getAnyTrackById(id);

    }).filter(Boolean);
  }

  async function playPlaylist(playlist) {

    if (!playlist) {
      toast("Playlist not found.");
      return false;
    }

    if (!player) {
      toast("Player is unavailable.");
      return false;
    }

    try {

      const tracks = await getPlaylistTracks(playlist);

      if (!tracks.length) {

        toast(
          "This playlist has no available tracks."
        );

        return false;
      }

      /*
         The playlist queue is prepared in its original order.
         Player handles queue navigation and offline retrieval.
      */

      if (typeof player.setQueue === "function") {

        const queueResult = await Promise.resolve(
          player.setQueue(tracks, 0)
        );

        if (queueResult === false) {

          throw new Error(
            "Could not prepare playlist queue."
          );
        }
      }

      const firstTrack = tracks[0];

      const audioUrl =
        firstTrack.audioUrl ||
        firstTrack.audio_url ||
        firstTrack.stream_url ||
        firstTrack.file_url;

      if (audioUrl) {

        if (typeof player.playTrack !== "function") {

          throw new Error(
            "Player cannot stream this track."
          );
        }

        const result = await Promise.resolve(
          player.playTrack(firstTrack, {
            updateQueue: false
          })
        );

        if (result === false) {
          throw new Error("Playlist playback failed.");
        }

      } else {

        await playDownloadedTrack(firstTrack.id);
      }

      state.activePlaylist = {
        id: getPlaylistId(playlist),
        name: playlist.name || "Untitled playlist"
      };

      addHistory(firstTrack);

      updatePlayerUI();

      toast(
        "Playing " +
        (playlist.name || "playlist")
      );

      return true;

    } catch (error) {

      console.error(
        "[Resona] Playlist playback failed:",
        error
      );

      toast(
        error.message ||
        "Could not play this playlist."
      );

      return false;
    }
  }

  /* =========================================================
     9. PLAYER UI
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

    const currentTime = Number(
      ps.currentTime || 0
    );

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

    if (state.playerEventsBound) return;

    if (
      !player ||
      typeof player.on !== "function"
    ) {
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
          function () {

            updatePlayerUI();

            if (
              eventName === "resona:track-change"
            ) {

              const current = getPlayerState().currentTrack;

              if (current) {
                addHistory(current);
              }
            }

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

    state.playerEventsBound = true;
  }

  /* =========================================================
     10. TRACK RENDERING
     ========================================================= */

  function trackRow(track) {

    const normalized = normalizeTrack(track);

    if (!normalized) return "";

    const liked = isLiked(normalized.id);

    const artwork = normalized.artwork
      ? (

          '<img class="track-artwork" src="' +
          escapeHtml(normalized.artwork) +
          '" alt="" loading="lazy">'

        )
      : (

          '<span class="track-artwork-placeholder">♫</span>'

        );

    const downloaded = Boolean(
      getDownloadById(normalized.id)
    );

    return (

      '<article class="row resona-track-row">' +

        '<button type="button" class="m resona-track-info" ' +
          'data-action="play" ' +
          'data-track-id="' +
            escapeHtml(normalized.id) +
          '">' +

          artwork +

          '<span class="track-text">' +

            '<span class="tt">' +
              escapeHtml(normalized.title) +
            '</span>' +

            '<span class="tag">' +
              escapeHtml(normalized.artist) +
            '</span>' +

          '</span>' +

        '</button>' +

        (downloaded
          ? '<span class="download-indicator" aria-label="Downloaded">↓</span>'
          : ''
        ) +

        '<button type="button" class="icon-button" ' +
          'data-action="like" ' +
          'data-track-id="' +
            escapeHtml(normalized.id) +
          '" ' +
          'aria-pressed="' + String(liked) + '" ' +
          'aria-label="' +
            (
              liked
                ? "Remove from liked songs"
                : "Add to liked songs"
            ) +
          '">' +

          (liked ? "♥" : "♡") +

        '</button>' +

        '<button type="button" class="icon-button" ' +
          'data-action="play" ' +
          'data-track-id="' +
            escapeHtml(normalized.id) +
          '" ' +
          'aria-label="Play ' +
            escapeHtml(normalized.title) +
          '">' +

          "▶" +

        '</button>' +

      '</article>'
    );
  }

  function renderTrackList(
    selector,
    tracks,
    emptyMessage
  ) {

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
     11. PAGE RENDERING
     ========================================================= */

  function renderHome() {

    const featured = state.tracks.filter(
      function (track) {
        return track.featured;
      }
    );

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

        return (
          getAnyTrackById(item.id) ||
          normalizeTrack(item)
        );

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

    /*
       Keep liked tracks visible even when they
       temporarily disappear from the catalogue.
    */

    const liked = state.likedTracks
      .map(function (id) {

        return (
          getAnyTrackById(id) ||
          normalizeTrack({
            id: id,
            title: "Unavailable track",
            artist: "Track temporarily unavailable"
          })
        );

      })
      .filter(Boolean);

    const history = state.history
      .map(function (item) {

        return (
          getAnyTrackById(item.id) ||
          normalizeTrack(item)
        );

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

    container.innerHTML = Array.from(
      artists.entries()
    ).map(function (entry) {

      return (

        '<article class="row">' +

          '<button type="button" data-action="artist-search" ' +
            'data-artist="' +
              escapeHtml(entry[0]) +
            '">' +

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

    }).join("");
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

    container.innerHTML = Array.from(
      albums.entries()
    ).map(function (entry) {

      return (

        '<article class="row">' +

          '<button type="button" data-action="album-search" ' +
            'data-album="' +
              escapeHtml(entry[0]) +
            '">' +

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

    }).join("");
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

        const name = playlist.name ||
          "Untitled playlist";

        const trackCount = getPlaylistTrackIds(
          playlist
        ).length;

        return (

          '<article class="row resona-playlist-row">' +

            '<button type="button" ' +
              'data-action="open-playlist" ' +
              'data-playlist-index="' +
                index +
              '">' +

              '<strong>' +
                escapeHtml(name) +
              '</strong>' +

              '<span>' +
                trackCount +
                ' tracks' +
              '</span>' +

            '</button>' +

            '<button type="button" ' +
              'data-action="play-playlist" ' +
              'data-playlist-index="' +
                index +
              '" ' +
              'aria-label="Play playlist">' +

              '▶' +

            '</button>' +

          '</article>'
        );

      })
      .join("");
  }

  /* =========================================================
     12. SETTINGS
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

    return writeStorage(
      SETTINGS_KEY,
      state.settings
    );
  }

  function renderSettings() {

    const container = $("#settings-page");

    if (!container) return;

    let panel = $(
      ".resona-settings",
      container
    );

    if (!panel) {

      container.insertAdjacentHTML(

        "beforeend",

        '<section class="resona-settings">' +

          '<h2>Playback preferences</h2>' +

          '<label class="setting-row">' +

            '<span>Autoplay preference</span>' +

            '<input type="checkbox" ' +
              'data-setting="autoplay">' +

          '</label>' +

          '<label class="setting-row">' +

            '<span>High quality preference</span>' +

            '<input type="checkbox" ' +
              'data-setting="highQuality">' +

          '</label>' +

          '<p class="settings-note">' +

            'These are saved preferences. ' +
            'Automatic playback and audio quality ' +
            'selection are not yet connected to the ' +
            'playback engine.' +

          '</p>' +

          '<h2>Application</h2>' +

          '<p>Resona</p>' +

          '<p>Version 3.3.0</p>' +

        '</section>'
      );

      panel = $(
        ".resona-settings",
        container
      );
    }

    if (!panel) return;

    $$(
      "[data-setting]",
      panel
    ).forEach(function (input) {

      const key = input.dataset.setting;

      if (
        Object.prototype.hasOwnProperty.call(
          state.settings,
          key
        )
      ) {

        input.checked = Boolean(
          state.settings[key]
        );
      }
    });
  }

  /* =========================================================
     13. SEARCH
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
     14. EVENT HANDLING
     ========================================================= */

  function bindNavigationAndTrackEvents() {

    document.addEventListener(
      "click",
      function (event) {

        const target = event.target;

        if (!(target instanceof Element)) return;

        const pageButton = target.closest(

          "[data-navigate], " +
          "[data-page-target], " +
          "[data-page], " +
          ".nav-button"

        );

        if (pageButton) {

          const page = getNavigationTarget(
            pageButton
          );

          if (VALID_PAGES.has(page)) {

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

        if (
          action === "open-playlist" ||
          action === "play-playlist"
        ) {

          event.preventDefault();

          const index = Number(
            actionButton.dataset.playlistIndex
          );

          const playlist = state.playlists[index];

          if (!playlist) {

            toast("Playlist not found.");

            return;
          }

          if (action === "play-playlist") {

            playPlaylist(playlist);

          } else {

            state.activePlaylist = {
              id: getPlaylistId(playlist),
              name: playlist.name || "Untitled playlist"
            };

            playPlaylist(playlist);
          }

          return;
        }
      }
    );
  }

  function bindSearchEvents() {

    [
      "#search-input",
      "#explore-search-input"

    ].forEach(function (selector) {

      const input = $(selector);

      if (!input) return;

      input.addEventListener(
        "input",
        function () {

          state.searchQuery = input.value || "";

          if (selector === "#search-input") {

            renderSearch();

          } else {

            renderExploreSearch();
          }
        }
      );
    });
  }

  function bindPlayerControlEvents() {

    document.addEventListener(
      "click",
      function (event) {

        const target = event.target;

        if (!(target instanceof Element)) return;

        const control = target.closest(

          "#mini-player-toggle, " +
          "#player-toggle, " +
          "#mini-player-next, " +
          "#player-next, " +
          "#mini-player-previous, " +
          "#player-previous, " +
          "#mini-player-open, " +
          "#now-playing-close, " +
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

          if (
            !player ||
            typeof player.seek !== "function"
          ) {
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

            player.seek(
              ratio * duration
            );
          }
        }
      }
    );
  }

  function bindResonaActionEvents() {

    document.addEventListener(
      "click",
      function (event) {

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

                loadLibrary();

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

          case "refresh-library":

            event.preventDefault();

            refreshLibrary();

            break;
        }
      }
    );

    document.addEventListener(
      "change",
      function (event) {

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

          state.settings[setting] = Boolean(
            target.checked
          );

          saveSettings();

          toast("Preference saved.");
        }
      }
    );
  }

  function bindBrowserNavigation() {

    window.addEventListener(
      "popstate",
      function () {

        const page = getPageFromHash();

        showPage(

          VALID_PAGES.has(page)
            ? page
            : "home",

          null,

          { fromHistory: true }

        );
      }
    );

    window.addEventListener(
      "hashchange",
      function () {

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
      }
    );
  }

  function bindEvents() {

    if (state.eventsBound) return;

    bindNavigationAndTrackEvents();

    bindSearchEvents();

    bindPlayerControlEvents();

    bindResonaActionEvents();

    bindBrowserNavigation();

    state.eventsBound = true;
  }

  /* =========================================================
     15. LIBRARY REFRESH
     ========================================================= */

  function refreshLibrary() {

    loadLibrary();

    renderCurrentPage();

    return true;
  }

  /* =========================================================
     16. INITIALIZATION
     ========================================================= */

  async function init() {

    if (
      state.initialized ||
      state.initializing
    ) {
      return;
    }

    state.initializing = true;

    console.info(
      "[Resona App] Initializing v3.3.0..."
    );

    try {

      loadSettings();

      /*
         Bind application events once.
         A failed initialization will not duplicate
         document-level event listeners on retry.
      */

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

      toast(
        "Resona could not initialize completely."
      );

    } finally {

      state.initializing = false;
    }
  }

  /* =========================================================
     17. PUBLIC APPLICATION API
     ========================================================= */

  window.ResonaApp = {

    init,

    showPage,

    playTrackById,

    playDownloadedTrack,

    playPlaylist,

    toggleLike,

    loadCatalogue,

    renderCurrentPage,

    updatePlayerUI,

    toggleShuffle,

    cycleRepeat,

    clearLiked,

    clearHistory,

    refreshLibrary,

    getState: function () {

      return Object.assign(
        {},
        state,
        {

          tracks: state.tracks.slice(),

          likedTracks: state.likedTracks.slice(),

          history: state.history.slice(),

          playlists: state.playlists.slice(),

          downloads: state.downloads.slice()

        }
      );
    },

    getTracks: function () {

      return state.tracks.slice();
    },

    getTrackById,

    getAnyTrackById,

    getPlaylists: function () {

      return state.playlists.slice();
    },

    getDownloads: function () {

      return state.downloads.slice();
    },

    getActivePlaylist: function () {

      return state.activePlaylist
        ? Object.assign({}, state.activePlaylist)
        : null;
    }

  };

  /* =========================================================
     18. LEGACY COMPATIBILITY
     ========================================================= */

  window.showPage = showPage;

  window.togglePlay = togglePlayback;

  window.nextSong = playNext;

  window.prevSong = playPrevious;

  /* =========================================================
     19. AUTO START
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
