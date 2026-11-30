/* =========================================================
   RESONA SHELL BRIDGE
   Connects Resona pages to the persistent shell audio engine.

   Architecture:
   shell.html              = Persistent audio engine
   js/shell-bridge.js      = Communication bridge
   js/player.js            = Player controller
   js/library.js           = Library and offline downloads

   Software Version: 2.0.0
   Message Protocol: 1.0.0

   Supports:
   - Online playback
   - Offline Blob playback
   - Queue management
   - Playback controls
   - Player state synchronization
   - Shell event communication
========================================================= */

(function () {
  "use strict";

  if (window.ResonaShellBridge) return;

  /* =======================================================
     VERSION
  ======================================================= */

  const VERSION = "2.0.0";
  const PROTOCOL_VERSION = "1.0.0";
  const MESSAGE_TIMEOUT = 7000;

  /* =======================================================
     ENVIRONMENT
  ======================================================= */

  let shellWindow = null;
  let insideShell = false;
  let shellReady = false;

  const pendingRequests = new Map();

  let requestCounter = 0;

  function detectShell() {
    try {
      insideShell =
        window.parent &&
        window.parent !== window;

      shellWindow = insideShell
        ? window.parent
        : null;

    } catch (error) {
      insideShell = false;
      shellWindow = null;
    }

    return insideShell;
  }

  detectShell();

  /* =======================================================
     PLAYER STATE
  ======================================================= */

  let playerState = {
    ready: false,
    playing: false,
    currentTrack: null,
    currentTime: 0,
    duration: 0,
    volume: 0.8,
    muted: false,
    shuffle: false,
    repeat: "off",
    queue: [],
    currentIndex: -1,
    offline: false
  };

  /* =======================================================
     EVENT SYSTEM
  ======================================================= */

  const eventNames = [
    "state",
    "play",
    "pause",
    "ended",
    "trackchange",
    "timeupdate",
    "ready",
    "error"
  ];

  const listeners = {};

  eventNames.forEach(function (name) {
    listeners[name] = new Set();
  });

  function emit(name, detail) {
    const callbacks = listeners[name];

    if (!callbacks) return;

    callbacks.forEach(function (callback) {
      try {
        callback(detail);
      } catch (error) {
        console.error(
          "[Resona Bridge] Listener error:",
          error
        );
      }
    });
  }

  function on(name, callback) {
    if (!listeners[name]) {
      console.warn(
        "[Resona Bridge] Unknown event:",
        name
      );

      return function () {};
    }

    if (typeof callback !== "function") {
      return function () {};
    }

    listeners[name].add(callback);

    return function unsubscribe() {
      listeners[name].delete(callback);
    };
  }

  /* =======================================================
     REQUEST IDENTIFIERS
  ======================================================= */

  function createRequestId() {
    requestCounter++;

    return (
      "resona_" +
      Date.now() +
      "_" +
      requestCounter
    );
  }

  /* =======================================================
     MESSAGE SENDING
  ======================================================= */

  function send(action, payload) {
    if (!detectShell()) {
      return Promise.resolve({
        success: false,
        error: "Resona is not running inside its shell."
      });
    }

    if (!shellWindow) {
      return Promise.resolve({
        success: false,
        error: "Shell window is unavailable."
      });
    }

    const requestId = createRequestId();

    return new Promise(function (resolve) {
      const timeout = setTimeout(function () {
        pendingRequests.delete(requestId);

        resolve({
          success: false,
          error: "Shell request timed out: " + action
        });

      }, MESSAGE_TIMEOUT);

      pendingRequests.set(requestId, {
        resolve: resolve,
        timeout: timeout,
        action: action
      });

      try {
        shellWindow.postMessage(
          {
            source: "resona-page",
            version: PROTOCOL_VERSION,
            action: action,
            requestId: requestId,
            payload: payload || {}
          },
          window.location.origin
        );

      } catch (error) {
        clearTimeout(timeout);
        pendingRequests.delete(requestId);

        resolve({
          success: false,
          error: error.message
        });
      }
    });
  }

  /* =======================================================
     TRACK NORMALIZATION
  ======================================================= */

  function normalizeTrack(track) {
    if (!track || typeof track !== "object") {
      throw new Error("Invalid track.");
    }

    const id = String(
      track.id ||
      track.track_id ||
      track.trackId ||
      ""
    ).trim();

    const title = String(
      track.title ||
      track.name ||
      ""
    ).trim();

    const audioUrl = String(
      track.audio_url ||
      track.stream_url ||
      track.file_url ||
      track.audioUrl ||
      ""
    ).trim();

    if (!id) {
      throw new Error("Track is missing its ID.");
    }

    if (!title) {
      throw new Error("Track is missing its title.");
    }

    return Object.assign({}, track, {
      id: id,
      title: title,
      audio_url: audioUrl
    });
  }

  function normalizeQueue(queue) {
    if (!Array.isArray(queue)) return [];

    return queue.map(normalizeTrack);
  }

  /* =======================================================
     STATE NORMALIZATION
  ======================================================= */

  function normalizeState(state) {
    if (!state || typeof state !== "object") {
      return null;
    }

    const normalized = Object.assign({}, state);

    if ("isPlaying" in normalized) {
      normalized.playing =
        Boolean(normalized.isPlaying);
    }

    normalized.playing =
      Boolean(normalized.playing);

    normalized.currentTrack =
      normalized.currentTrack || null;

    normalized.currentTime = Math.max(
      0,
      Number(normalized.currentTime) || 0
    );

    normalized.duration = Math.max(
      0,
      Number(normalized.duration) || 0
    );

    normalized.volume = Math.max(
      0,
      Math.min(
        1,
        Number(normalized.volume ?? 0.8)
      )
    );

    normalized.muted =
      Boolean(normalized.muted);

    normalized.shuffle =
      Boolean(normalized.shuffle);

    normalized.repeat =
      ["off", "all", "one"].includes(normalized.repeat)
        ? normalized.repeat
        : "off";

    normalized.queue =
      Array.isArray(normalized.queue)
        ? normalized.queue.slice()
        : [];

    normalized.currentIndex =
      Number.isInteger(Number(normalized.currentIndex))
        ? Number(normalized.currentIndex)
        : -1;

    normalized.offline =
      Boolean(normalized.offline);

    return normalized;
  }

  function updateState(state) {
    const normalized = normalizeState(state);

    if (!normalized) return;

    playerState = Object.assign(
      {},
      playerState,
      normalized,
      {
        ready: true
      }
    );

    shellReady = true;

    emit("state", getState());
  }

  function getState() {
    return Object.assign({}, playerState, {
      queue: playerState.queue.slice()
    });
  }

  /* =======================================================
     REQUEST RESPONSE HANDLING
  ======================================================= */

  function resolvePendingRequest(message) {
    if (!message.requestId) return;

    const pending = pendingRequests.get(
      message.requestId
    );

    if (!pending) return;

    clearTimeout(pending.timeout);

    pendingRequests.delete(message.requestId);

    const payload = message.payload;

    pending.resolve(
      payload && typeof payload === "object"
        ? payload
        : {
            success: true
          }
    );
  }

  /* =======================================================
     INCOMING SHELL MESSAGES
  ======================================================= */

  function handleMessage(event) {
    if (!detectShell()) return;

    if (event.source !== shellWindow) return;

    if (event.origin !== window.location.origin) return;

    const message = event.data;

    if (!message || typeof message !== "object") {
      return;
    }

    if (message.source !== "resona-shell") {
      return;
    }

    if (message.version !== PROTOCOL_VERSION) {
      console.warn(
        "[Resona Bridge] Protocol mismatch.",
        message.version
      );

      return;
    }

    const payload =
      message.payload &&
      typeof message.payload === "object"
        ? message.payload
        : {};

    /* REQUEST RESULTS */

    if (
      typeof message.action === "string" &&
      message.action.endsWith("_RESULT")
    ) {
      resolvePendingRequest(message);
      return;
    }

    /* SHELL READY */

    if (message.action === "SHELL_READY") {
      shellReady = true;
      playerState.ready = true;

      emit("ready", getState());

      refreshState().catch(function () {});

      return;
    }

    /* PAGE READY */

    if (message.action === "PAGE_READY") {
      shellReady = true;
      playerState.ready = true;

      emit("ready", getState());

      return;
    }

    /* PLAYER STATE */

    if (message.action === "PLAYER_STATE") {
      updateState(payload);
      return;
    }

    /* TRACK CHANGED */

    if (message.action === "TRACK_CHANGED") {
      const track =
        payload.track ||
        payload ||
        null;

      playerState.currentTrack = track;
      playerState.currentTime = 0;
      playerState.offline = Boolean(payload.offline);

      emit("trackchange", {
        track: track,
        offline: playerState.offline
      });

      return;
    }

    /* PLAYBACK STARTED */

    if (message.action === "PLAYBACK_PLAY") {
      playerState.playing = true;

      if ("offline" in payload) {
        playerState.offline =
          Boolean(payload.offline);
      }

      emit("play", getState());
      return;
    }

    /* PLAYBACK PAUSED */

    if (message.action === "PLAYBACK_PAUSE") {
      playerState.playing = false;

      emit("pause", getState());
      return;
    }

    /* PLAYBACK ENDED */

    if (message.action === "PLAYBACK_ENDED") {
      playerState.playing = false;

      emit("ended", getState());
      return;
    }

    /* TIME UPDATE */

    if (message.action === "TIME_UPDATE") {
      playerState.currentTime = Math.max(
        0,
        Number(payload.currentTime) || 0
      );

      playerState.duration = Math.max(
        0,
        Number(payload.duration) || 0
      );

      emit("timeupdate", getState());
      return;
    }

    /* PLAYER ERROR */

    if (message.action === "PLAYER_ERROR") {
      playerState.playing = false;

      emit("error", payload);
    }
  }

  window.addEventListener("message", handleMessage);

  /* =======================================================
     ONLINE PLAYBACK
  ======================================================= */

  async function play(track, queue) {
    try {
      const normalizedTrack = normalizeTrack(track);

      const normalizedQueue = Array.isArray(queue)
        ? normalizeQueue(queue)
        : [normalizedTrack];

      return await send("PLAY_TRACK", {
        track: normalizedTrack,
        queue: normalizedQueue
      });

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /* =======================================================
     OFFLINE PLAYBACK
     The Blob is transferred to shell.html.
     The shell owns the resulting object URL.
  ======================================================= */

  async function playOffline(track, blob, queue) {
    try {
      const normalizedTrack = normalizeTrack(track);

      if (!(blob instanceof Blob)) {
        throw new Error(
          "Offline audio data is not a valid Blob."
        );
      }

      if (blob.size <= 0) {
        throw new Error(
          "The downloaded audio file is empty."
        );
      }

      const normalizedQueue = Array.isArray(queue)
        ? normalizeQueue(queue)
        : [normalizedTrack];

      return await send("PLAY_OFFLINE_TRACK", {
        track: normalizedTrack,
        blob: blob,
        queue: normalizedQueue
      });

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /* =======================================================
     QUEUE MANAGEMENT
  ======================================================= */

  async function setQueue(tracks, startTrackId) {
    if (!Array.isArray(tracks)) {
      return {
        success: false,
        error: "Queue must be an array."
      };
    }

    try {
      return await send("SET_QUEUE", {
        tracks: normalizeQueue(tracks),
        startTrackId: startTrackId || null
      });

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async function addToQueue(track) {
    try {
      return await send("ADD_TO_QUEUE", {
        track: normalizeTrack(track)
      });

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /* =======================================================
     PLAYBACK CONTROLS
  ======================================================= */

  function pause() {
    return send("PAUSE");
  }

  function resume() {
    return send("RESUME");
  }

  function toggle() {
    return send("TOGGLE_PLAY");
  }

  function next() {
    return send("NEXT_TRACK");
  }

  function previous() {
    return send("PREVIOUS_TRACK");
  }

  function seek(seconds) {
    const value = Number(seconds);

    if (!Number.isFinite(value) || value < 0) {
      return Promise.resolve({
        success: false,
        error: "Invalid seek position."
      });
    }

    return send("SEEK", {
      seconds: value
    });
  }

  function setVolume(volume) {
    const value = Number(volume);

    if (!Number.isFinite(value)) {
      return Promise.resolve({
        success: false,
        error: "Invalid volume."
      });
    }

    return send("SET_VOLUME", {
      volume: Math.max(0, Math.min(1, value))
    });
  }

  function mute() {
    return send("MUTE");
  }

  function unmute() {
    return send("UNMUTE");
  }

  function setShuffle(enabled) {
    return send("SET_SHUFFLE", {
      enabled: Boolean(enabled)
    });
  }

  function setRepeat(mode) {
    if (!["off", "all", "one"].includes(mode)) {
      return Promise.resolve({
        success: false,
        error: "Invalid repeat mode."
      });
    }

    return send("SET_REPEAT", {
      mode: mode
    });
  }

  /* =======================================================
     NAVIGATION
  ======================================================= */

  const SPA_PAGES = [
    "home",
    "explore",
    "search",
    "library",
    "artists",
    "albums",
    "playlists",
    "settings"
  ];

  const ALLOWED_PAGES = [
    "welcome.html",
    "login.html",
    "signup.html",
    "forgot-password.html",
    "index.html",
    "explore.html",
    "search.html",
    "library.html",
    "player.html",
    "album.html",
    "artist.html",
    "lyrics.html",
    "profile.html",
    "account.html",
    "settings.html",
    "artist-studio.html"
  ];

  function normalizePageName(page) {
    let value = String(page || "").trim();

    if (!value) return "";

    value = value
      .replace(/^#/, "")
      .replace(/^\/+/, "")
      .split("?")[0]
      .split("#")[0]
      .split("/")
      .pop()
      .toLowerCase();

    if (value.endsWith(".html")) {
      value = value.slice(0, -5);
    }

    return value;
  }

  function buildQueryString(query) {
    if (!query) return "";

    if (typeof query === "string") {
      const cleaned = query.replace(/^\?/, "");

      return cleaned ? "?" + cleaned : "";
    }

    if (query instanceof URLSearchParams) {
      const result = query.toString();

      return result ? "?" + result : "";
    }

    if (
      typeof query === "object" &&
      !Array.isArray(query)
    ) {
      const params = new URLSearchParams();

      Object.keys(query).forEach(function (key) {
        const value = query[key];

        if (value === undefined || value === null) {
          return;
        }

        if (Array.isArray(value)) {
          value.forEach(function (item) {
            params.append(key, String(item));
          });

          return;
        }

        params.set(key, String(value));
      });

      const result = params.toString();

      return result ? "?" + result : "";
    }

    return "";
  }

  function navigate(page, query) {
    const cleanPage = normalizePageName(page);

    if (!cleanPage) {
      return Promise.resolve({
        success: false,
        error: "A destination page is required."
      });
    }

    const queryString = buildQueryString(query);

    if (SPA_PAGES.includes(cleanPage)) {
      try {
        const newHash = "#" + cleanPage + queryString;

        if (window.location.hash !== newHash) {
          window.location.hash = newHash;
        } else {
          window.dispatchEvent(new Event("hashchange"));
        }

        return Promise.resolve({
          success: true,
          navigation: "spa",
          page: cleanPage
        });

      } catch (error) {
        return Promise.resolve({
          success: false,
          error: error.message
        });
      }
    }

    const filename = cleanPage + ".html";

    if (!ALLOWED_PAGES.includes(filename)) {
      return Promise.resolve({
        success: false,
        error: "Page is not allowed."
      });
    }

    return send("NAVIGATE", {
      url: filename + queryString
    });
  }

  /* =======================================================
     STATE REFRESH
  ======================================================= */

  function containsPlayerState(value) {
    if (!value || typeof value !== "object") {
      return false;
    }

    return (
      "playing" in value ||
      "isPlaying" in value ||
      "currentTrack" in value ||
      "currentTime" in value ||
      "duration" in value ||
      "volume" in value ||
      "queue" in value ||
      "currentIndex" in value
    );
  }

  async function refreshState() {
    const response = await send("GET_PLAYER_STATE");

    if (!response || response.success === false) {
      return response;
    }

    const candidate =
      response.state &&
      typeof response.state === "object"
        ? response.state
        : response;

    if (containsPlayerState(candidate)) {
      updateState(candidate);
    }

    return response;
  }

  /* =======================================================
     STATUS
  ======================================================= */

  function isReady() {
    return Boolean(insideShell && shellReady);
  }

  /* =======================================================
     CLEANUP
  ======================================================= */

  function destroy() {
    window.removeEventListener(
      "message",
      handleMessage
    );

    pendingRequests.forEach(function (pending) {
      clearTimeout(pending.timeout);

      pending.resolve({
        success: false,
        error: "Bridge destroyed."
      });
    });

    pendingRequests.clear();

    Object.keys(listeners).forEach(function (key) {
      listeners[key].clear();
    });

    shellReady = false;
  }

  /* =======================================================
     PUBLIC API
  ======================================================= */

  window.ResonaShellBridge = Object.freeze({

    version: VERSION,
    protocolVersion: PROTOCOL_VERSION,

    isInsideShell: function () {
      return insideShell;
    },

    isReady: isReady,

    play: play,
    playTrack: play,
    playOffline: playOffline,
    playOfflineTrack: playOffline,

    pause: pause,
    resume: resume,
    toggle: toggle,

    next: next,
    previous: previous,

    seek: seek,
    setVolume: setVolume,

    mute: mute,
    unmute: unmute,

    setShuffle: setShuffle,
    setRepeat: setRepeat,

    setQueue: setQueue,
    addToQueue: addToQueue,

    navigate: navigate,

    getState: getState,
    refreshState: refreshState,

    on: on,
    destroy: destroy

  });

  /* =======================================================
     INITIAL CONNECTION
  ======================================================= */

  if (insideShell) {
    send("PAGE_READY", {
      page: window.location.pathname,
      application: "resona",
      version: VERSION
    }).then(function (response) {
      if (response && response.success !== false) {
        shellReady = true;
        playerState.ready = true;

        emit("ready", getState());

        refreshState().catch(function () {});
      }
    });
  }

  /* =======================================================
     DIAGNOSTICS
  ======================================================= */

  console.info(
    "[Resona Shell Bridge] Loaded v" + VERSION,
    {
      insideShell: insideShell,
      shellOwnsAudio: true,
      offlinePlayback: true,
      protocol: PROTOCOL_VERSION
    }
  );

})();
