/* =========================================================
   RESONA LIBRARY v3.1.0
   ---------------------------------------------------------
   Main sections:
   1. Streamed  - 20 most recent streamed tracks
   2. Downloads - Actual offline audio files (IndexedDB)
   3. Playlists - Organised downloaded tracks

   Storage:
   - localStorage: library metadata
   - IndexedDB: downloaded audio files

   Offline playback:
   - Library retrieves the stored Blob.
   - Library sends the Blob to the Player.
   - Player/Shell owns audio playback and Object URLs.

   Backend integration will be added later.
========================================================= */

(function (window, document) {
    "use strict";

    if (window.ResonaLibrary) {
        console.warn("[Resona Library] Already initialized.");
        return;
    }

    const VERSION = "3.1.0";

    const STORAGE_KEYS = {
        streamed: "resona_streamed_v3",
        downloads: "resona_downloads_v3",
        playlists: "resona_playlists_v3",
        metadata: "resona_track_metadata_v3"
    };

    const MAX_STREAMED = 20;
    const MAX_PLAYLISTS = 100;
    const MAX_TRACKS_PER_PLAYLIST = 2000;

    const DB_NAME = "ResonaOfflineLibrary";
    const DB_VERSION = 1;
    const AUDIO_STORE = "audio";

    let database = null;
    let initialized = false;

    /* =====================================================
       BASIC HELPERS
    ===================================================== */

    function createId(prefix) {
        return (
            prefix +
            "_" +
            Date.now().toString(36) +
            "_" +
            Math.random().toString(36).slice(2, 10)
        );
    }

    function safeJSONParse(value, fallback) {
        try {
            return value ? JSON.parse(value) : fallback;
        } catch (error) {
            console.warn(
                "[Resona Library] Invalid stored data:",
                error
            );

            return fallback;
        }
    }

    function readStorage(key, fallback) {
        try {
            return safeJSONParse(
                localStorage.getItem(key),
                fallback
            );
        } catch (error) {
            console.error(
                "[Resona Library] Storage read failed:",
                error
            );

            return fallback;
        }
    }

    function writeStorage(key, value) {
        try {
            localStorage.setItem(
                key,
                JSON.stringify(value)
            );

            return true;

        } catch (error) {
            console.error(
                "[Resona Library] Storage write failed:",
                error
            );

            return false;
        }
    }

    function dispatch(name, detail) {
        window.dispatchEvent(
            new CustomEvent(name, {
                detail: detail || {}
            })
        );
    }

    function cleanText(value, maxLength) {
        return String(value || "")
            .trim()
            .slice(0, maxLength || 500);
    }

    function normalizeTrack(track) {
        if (!track || typeof track !== "object") {
            throw new Error(
                "A valid track object is required."
            );
        }

        const id = cleanText(
            track.id ||
            track.trackId ||
            track.songId ||
            track.audioId,
            200
        );

        if (!id) {
            throw new Error(
                "Track is missing its ID."
            );
        }

        return {
            id: id,

            title: cleanText(
                track.title || track.name || "Untitled",
                200
            ),

            artist: cleanText(
                track.artist ||
                track.artistName ||
                "Unknown Artist",
                200
            ),

            album: cleanText(
                track.album || "",
                200
            ),

            artwork: cleanText(
                track.artwork ||
                track.cover ||
                track.image ||
                "",
                2000
            ),

            audioUrl: cleanText(
                track.audioUrl ||
                track.audio_url ||
                track.url ||
                track.src ||
                "",
                3000
            ),

            duration: Number(track.duration) || 0,

            genre: cleanText(
                track.genre || "",
                100
            ),

            releaseDate: cleanText(
                track.releaseDate || "",
                50
            ),

            addedAt: Number(track.addedAt) || Date.now()
        };
    }

    function getStreamed() {
        const tracks = readStorage(
            STORAGE_KEYS.streamed,
            []
        );

        return Array.isArray(tracks) ? tracks : [];
    }

    function getDownloads() {
        const tracks = readStorage(
            STORAGE_KEYS.downloads,
            []
        );

        return Array.isArray(tracks) ? tracks : [];
    }

    function getPlaylists() {
        const playlists = readStorage(
            STORAGE_KEYS.playlists,
            []
        );

        return Array.isArray(playlists)
            ? playlists
            : [];
    }

    function getMetadata() {
        const metadata = readStorage(
            STORAGE_KEYS.metadata,
            {}
        );

        return metadata && typeof metadata === "object"
            ? metadata
            : {};
    }

    function saveMetadata(track) {
        const metadata = getMetadata();

        metadata[track.id] = track;

        writeStorage(
            STORAGE_KEYS.metadata,
            metadata
        );
    }

    function getTrackMetadata(trackId) {
        const metadata = getMetadata();

        return metadata[trackId] || null;
    }

    /* =====================================================
       INDEXEDDB - OFFLINE AUDIO STORAGE
    ===================================================== */

    function openDatabase() {
        return new Promise(function (resolve, reject) {
            if (!("indexedDB" in window)) {
                reject(
                    new Error("IndexedDB is not supported.")
                );

                return;
            }

            if (database) {
                resolve(database);
                return;
            }

            const request = indexedDB.open(
                DB_NAME,
                DB_VERSION
            );

            request.onupgradeneeded = function (event) {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(AUDIO_STORE)) {
                    const store = db.createObjectStore(
                        AUDIO_STORE,
                        {
                            keyPath: "trackId"
                        }
                    );

                    store.createIndex(
                        "downloadedAt",
                        "downloadedAt",
                        {
                            unique: false
                        }
                    );
                }
            };

            request.onsuccess = function (event) {
                database = event.target.result;

                database.onversionchange = function () {
                    database.close();
                    database = null;
                };

                resolve(database);
            };

            request.onerror = function () {
                reject(
                    request.error ||
                    new Error(
                        "Could not open offline storage."
                    )
                );
            };
        });
    }

    function saveAudioFile(trackId, blob) {
        return openDatabase().then(function (db) {
            return new Promise(function (resolve, reject) {
                const transaction = db.transaction(
                    AUDIO_STORE,
                    "readwrite"
                );

                const store = transaction.objectStore(
                    AUDIO_STORE
                );

                store.put({
                    trackId: trackId,
                    audio: blob,
                    downloadedAt: Date.now(),
                    contentType:
                        blob.type || "application/octet-stream",
                    size: blob.size
                });

                transaction.oncomplete = function () {
                    resolve(true);
                };

                transaction.onerror = function () {
                    reject(
                        transaction.error ||
                        new Error("Could not save audio.")
                    );
                };

                transaction.onabort = function () {
                    reject(
                        transaction.error ||
                        new Error(
                            "Audio storage transaction was aborted."
                        )
                    );
                };
            });
        });
    }

    function getAudioFile(trackId) {
        return openDatabase().then(function (db) {
            return new Promise(function (resolve, reject) {
                const transaction = db.transaction(
                    AUDIO_STORE,
                    "readonly"
                );

                const request = transaction
                    .objectStore(AUDIO_STORE)
                    .get(trackId);

                request.onsuccess = function () {
                    resolve(request.result || null);
                };

                request.onerror = function () {
                    reject(
                        request.error ||
                        new Error("Could not retrieve audio.")
                    );
                };
            });
        });
    }

    function removeAudioFile(trackId) {
        return openDatabase().then(function (db) {
            return new Promise(function (resolve, reject) {
                const transaction = db.transaction(
                    AUDIO_STORE,
                    "readwrite"
                );

                transaction
                    .objectStore(AUDIO_STORE)
                    .delete(trackId);

                transaction.oncomplete = function () {
                    resolve(true);
                };

                transaction.onerror = function () {
                    reject(
                        transaction.error ||
                        new Error("Could not delete audio.")
                    );
                };
            });
        });
    }

    /* =====================================================
       STREAMED SECTION
       Keeps only the latest 20 unique tracks.
    ===================================================== */

    function recordStream(track) {
        try {
            track = normalizeTrack(track);

            saveMetadata(track);

            let streamed = getStreamed();

            streamed = streamed.filter(function (item) {
                return item.id !== track.id;
            });

            streamed.unshift({
                ...track,
                streamedAt: Date.now()
            });

            streamed = streamed.slice(
                0,
                MAX_STREAMED
            );

            const saved = writeStorage(
                STORAGE_KEYS.streamed,
                streamed
            );

            if (!saved) {
                throw new Error(
                    "Could not save streaming history."
                );
            }

            dispatch("resona:streamed-updated", {
                track: track,
                tracks: streamed
            });

            return true;

        } catch (error) {
            console.error(
                "[Resona Library] Stream recording failed:",
                error
            );

            return false;
        }
    }

    function getRecentStreams() {
        return getStreamed();
    }

    function clearStreamed() {
        const saved = writeStorage(
            STORAGE_KEYS.streamed,
            []
        );

        if (!saved) return false;

        dispatch("resona:streamed-updated", {
            tracks: []
        });

        return true;
    }

    /* =====================================================
       DOWNLOADS SECTION
       Actual audio is stored in IndexedDB.
    ===================================================== */

    async function addDownload(track, audioBlob) {
        try {
            track = normalizeTrack(track);

            if (!(audioBlob instanceof Blob)) {
                throw new Error(
                    "The audio file must be supplied as a Blob."
                );
            }

            if (audioBlob.size === 0) {
                throw new Error(
                    "The supplied audio file is empty."
                );
            }

            await saveAudioFile(
                track.id,
                audioBlob
            );

            let downloads = getDownloads();

            const existing = downloads.find(function (item) {
                return item.id === track.id;
            });

            const downloadRecord = {
                ...track,
                downloadedAt: Date.now(),
                size: audioBlob.size,
                contentType:
                    audioBlob.type || "audio/mpeg",
                status: "downloaded"
            };

            if (existing) {
                downloads = downloads.map(function (item) {
                    return item.id === track.id
                        ? downloadRecord
                        : item;
                });
            } else {
                downloads.unshift(downloadRecord);
            }

            if (
                !writeStorage(
                    STORAGE_KEYS.downloads,
                    downloads
                )
            ) {
                await removeAudioFile(track.id);

                throw new Error(
                    "Could not save download information."
                );
            }

            saveMetadata(track);

            dispatch("resona:downloads-updated", {
                track: downloadRecord,
                downloads: downloads
            });

            return {
                success: true,
                track: downloadRecord
            };

        } catch (error) {
            console.error(
                "[Resona Library] Download failed:",
                error
            );

            return {
                success: false,
                error: error.message
            };
        }
    }

    function getDownloadsList() {
        return getDownloads();
    }

    function isDownloaded(trackId) {
        return getDownloads().some(function (track) {
            return (
                track.id === trackId &&
                track.status !== "missing-audio"
            );
        });
    }

    async function getOfflineAudio(trackId) {
        if (!isDownloaded(trackId)) {
            throw new Error(
                "This track is not available in Downloads."
            );
        }

        const result = await getAudioFile(trackId);

        if (
            !result ||
            !(result.audio instanceof Blob) ||
            result.audio.size <= 0
        ) {
            throw new Error(
                "The audio file is missing. Download this track again."
            );
        }

        return result.audio;
    }

    /* =====================================================
       OFFLINE PLAYBACK DATA

       Returns the track and its actual stored Blob.

       No Object URL is created here.
       The playback engine owns Object URLs.
    ===================================================== */

    async function getOfflinePlaybackData(trackId) {
        trackId = cleanText(trackId, 200);

        if (!trackId) {
            throw new Error(
                "A track ID is required."
            );
        }

        const track = getDownloads().find(function (item) {
            return item.id === trackId;
        });

        if (!track) {
            throw new Error(
                "Track is not downloaded."
            );
        }

        const audioBlob = await getOfflineAudio(trackId);

        return {
            track: track,
            blob: audioBlob
        };
    }

    /* =====================================================
       OFFLINE PLAYBACK REQUEST

       Library sends the Blob to the Player.
       The Player forwards it to the Shell.
    ===================================================== */

    async function playOffline(trackId) {
        try {
            const playbackData =
                await getOfflinePlaybackData(trackId);

            const request = {
                track: playbackData.track,
                audioBlob: playbackData.blob
            };

            dispatch(
                "resona:offline-play-request",
                request
            );

            return {
                success: true,
                track: playbackData.track,
                blob: playbackData.blob
            };

        } catch (error) {
            console.error(
                "[Resona Library] Offline playback request failed:",
                error
            );

            throw error;
        }
    }

    async function removeDownload(trackId) {
        try {
            trackId = cleanText(trackId, 200);

            if (!trackId) {
                throw new Error(
                    "A track ID is required."
                );
            }

            await removeAudioFile(trackId);

            const downloads = getDownloads().filter(
                function (track) {
                    return track.id !== trackId;
                }
            );

            if (
                !writeStorage(
                    STORAGE_KEYS.downloads,
                    downloads
                )
            ) {
                throw new Error(
                    "Could not update download information."
                );
            }

            dispatch("resona:downloads-updated", {
                removedTrackId: trackId,
                downloads: downloads
            });

            return true;

        } catch (error) {
            console.error(
                "[Resona Library] Download removal failed:",
                error
            );

            return false;
        }
    }

    async function clearDownloads() {
        try {
            const downloads = getDownloads();

            for (const track of downloads) {
                await removeAudioFile(track.id);
            }

            if (
                !writeStorage(
                    STORAGE_KEYS.downloads,
                    []
                )
            ) {
                throw new Error(
                    "Could not clear download information."
                );
            }

            dispatch("resona:downloads-updated", {
                downloads: []
            });

            return true;

        } catch (error) {
            console.error(
                "[Resona Library] Clear downloads failed:",
                error
            );

            return false;
        }
    }

    /* =====================================================
       PLAYLISTS SECTION
       Playlists accept downloaded tracks only.

       Removing a download does not remove its playlist
       reference. The entry remains, but offline playback
       requires downloading the track again.
    ===================================================== */

    function createPlaylist(name, description) {
        name = cleanText(name, 100);

        if (!name) {
            throw new Error(
                "Playlist name is required."
            );
        }

        let playlists = getPlaylists();

        if (playlists.length >= MAX_PLAYLISTS) {
            throw new Error(
                "You have reached the playlist limit."
            );
        }

        const playlist = {
            id: createId("playlist"),
            name: name,
            description: cleanText(
                description || "",
                500
            ),
            tracks: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };

        playlists.unshift(playlist);

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            throw new Error(
                "Could not save playlist."
            );
        }

        dispatch("resona:playlists-updated", {
            playlist: playlist,
            playlists: playlists
        });

        return playlist;
    }

    function getPlaylist(playlistId) {
        return getPlaylists().find(function (playlist) {
            return playlist.id === playlistId;
        }) || null;
    }

    function updatePlaylist(playlistId, changes) {
        let playlists = getPlaylists();

        const index = playlists.findIndex(function (playlist) {
            return playlist.id === playlistId;
        });

        if (index === -1) {
            throw new Error(
                "Playlist not found."
            );
        }

        changes = changes || {};

        if (typeof changes.name === "string") {
            const name = cleanText(
                changes.name,
                100
            );

            if (!name) {
                throw new Error(
                    "Playlist name cannot be empty."
                );
            }

            playlists[index].name = name;
        }

        if (typeof changes.description === "string") {
            playlists[index].description = cleanText(
                changes.description,
                500
            );
        }

        playlists[index].updatedAt = Date.now();

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            throw new Error(
                "Could not update playlist."
            );
        }

        dispatch("resona:playlists-updated", {
            playlist: playlists[index],
            playlists: playlists
        });

        return playlists[index];
    }

    function deletePlaylist(playlistId) {
        const playlists = getPlaylists().filter(
            function (playlist) {
                return playlist.id !== playlistId;
            }
        );

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            return false;
        }

        dispatch("resona:playlists-updated", {
            playlists: playlists
        });

        return true;
    }

    function addToPlaylist(playlistId, trackId) {
        const playlist = getPlaylist(playlistId);

        if (!playlist) {
            throw new Error(
                "Playlist not found."
            );
        }

        if (!isDownloaded(trackId)) {
            throw new Error(
                "Download this song before adding it to a playlist."
            );
        }

        if (playlist.tracks.includes(trackId)) {
            return false;
        }

        if (
            playlist.tracks.length >=
            MAX_TRACKS_PER_PLAYLIST
        ) {
            throw new Error(
                "This playlist has reached its track limit."
            );
        }

        let playlists = getPlaylists();

        playlists = playlists.map(function (item) {
            if (item.id !== playlistId) {
                return item;
            }

            return {
                ...item,
                tracks: [
                    ...item.tracks,
                    trackId
                ],
                updatedAt: Date.now()
            };
        });

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            throw new Error(
                "Could not update playlist."
            );
        }

        dispatch("resona:playlists-updated", {
            playlists: playlists,
            playlistId: playlistId
        });

        return true;
    }

    function removeFromPlaylist(playlistId, trackId) {
        let playlists = getPlaylists();

        playlists = playlists.map(function (playlist) {
            if (playlist.id !== playlistId) {
                return playlist;
            }

            return {
                ...playlist,
                tracks: playlist.tracks.filter(
                    function (id) {
                        return id !== trackId;
                    }
                ),
                updatedAt: Date.now()
            };
        });

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            return false;
        }

        dispatch("resona:playlists-updated", {
            playlists: playlists,
            playlistId: playlistId
        });

        return true;
    }

    function reorderPlaylist(playlistId, trackIds) {
        const playlist = getPlaylist(playlistId);

        if (!playlist) {
            throw new Error(
                "Playlist not found."
            );
        }

        if (!Array.isArray(trackIds)) {
            throw new Error(
                "A track ID array is required."
            );
        }

        const existing = playlist.tracks;

        const valid =
            trackIds.length === existing.length &&
            new Set(trackIds).size === existing.length &&
            trackIds.every(function (id) {
                return existing.includes(id);
            });

        if (!valid) {
            throw new Error(
                "Invalid playlist order."
            );
        }

        let playlists = getPlaylists();

        playlists = playlists.map(function (item) {
            if (item.id !== playlistId) {
                return item;
            }

            return {
                ...item,
                tracks: [...trackIds],
                updatedAt: Date.now()
            };
        });

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            throw new Error(
                "Could not save playlist order."
            );
        }

        dispatch("resona:playlists-updated", {
            playlists: playlists,
            playlistId: playlistId
        });

        return true;
    }

    function getPlaylistTracks(playlistId) {
        const playlist = getPlaylist(playlistId);

        if (!playlist) {
            return [];
        }

        const downloads = getDownloads();
        const metadata = getMetadata();

        return playlist.tracks.map(function (trackId) {
            const downloaded = downloads.find(
                function (track) {
                    return (
                        track.id === trackId &&
                        track.status !== "missing-audio"
                    );
                }
            );

            const track =
                downloaded || metadata[trackId];

            if (!track) {
                return {
                    id: trackId,
                    title: "Unavailable Track",
                    artist: "Unknown Artist",
                    downloaded: false,
                    availableOffline: false
                };
            }

            return {
                ...track,
                downloaded: !!downloaded,
                availableOffline: !!downloaded
            };
        });
    }

    /* =====================================================
       PLAYBACK REQUESTS
    ===================================================== */

    function requestPlay(track, options) {
        track = normalizeTrack(track);

        dispatch("resona:play-request", {
            track: track,
            options: options || {}
        });

        return true;
    }

    /* =====================================================
       LIBRARY SEARCH
    ===================================================== */

    function searchLibrary(query) {
        query = cleanText(
            query,
            200
        ).toLowerCase();

        if (!query) {
            return {
                streamed: getStreamed(),
                downloads: getDownloads(),
                playlists: getPlaylists()
            };
        }

        function matches(track) {
            return (
                String(track.title || "")
                    .toLowerCase()
                    .includes(query) ||

                String(track.artist || "")
                    .toLowerCase()
                    .includes(query) ||

                String(track.album || "")
                    .toLowerCase()
                    .includes(query)
            );
        }

        return {
            streamed: getStreamed().filter(matches),

            downloads: getDownloads().filter(matches),

            playlists: getPlaylists().filter(
                function (playlist) {
                    return String(playlist.name || "")
                        .toLowerCase()
                        .includes(query);
                }
            )
        };
    }

    /* =====================================================
       STORAGE INFORMATION
    ===================================================== */

    async function getStorageInfo() {
        let totalBytes = 0;

        getDownloads().forEach(function (track) {
            totalBytes += Number(track.size) || 0;
        });

        let browserEstimate = null;

        if (
            navigator.storage &&
            navigator.storage.estimate
        ) {
            try {
                browserEstimate =
                    await navigator.storage.estimate();

            } catch (error) {
                console.warn(
                    "[Resona Library] Storage estimate unavailable."
                );
            }
        }

        return {
            downloadCount: getDownloads().length,

            totalAudioBytes: totalBytes,

            totalAudioMB: Number(
                (
                    totalBytes /
                    (1024 * 1024)
                ).toFixed(2)
            ),

            browserUsage: browserEstimate
                ? browserEstimate.usage
                : null,

            browserQuota: browserEstimate
                ? browserEstimate.quota
                : null
        };
    }

    /* =====================================================
       EXPORT / IMPORT
       Metadata only. Audio files are not exported.
    ===================================================== */

    function exportLibrary() {
        return {
            version: VERSION,
            exportedAt: new Date().toISOString(),
            streamed: getStreamed(),
            downloads: getDownloads(),
            playlists: getPlaylists(),
            metadata: getMetadata()
        };
    }

    function importLibrary(data) {
        if (!data || typeof data !== "object") {
            throw new Error(
                "Invalid library backup."
            );
        }

        if (
            !Array.isArray(data.streamed) ||
            !Array.isArray(data.downloads) ||
            !Array.isArray(data.playlists)
        ) {
            throw new Error(
                "Backup is missing required library sections."
            );
        }

        const streamed = data.streamed
            .slice(0, MAX_STREAMED)
            .map(normalizeTrack);

        const downloads = data.downloads.map(
            function (item) {
                const track = normalizeTrack(item);

                return {
                    ...track,

                    downloadedAt:
                        Number(item.downloadedAt) ||
                        Date.now(),

                    size: Number(item.size) || 0,

                    contentType: cleanText(
                        item.contentType || "",
                        100
                    ),

                    status: "missing-audio"
                };
            }
        );

        const playlists = data.playlists
            .slice(0, MAX_PLAYLISTS)
            .map(function (playlist) {
                return {
                    id:
                        cleanText(playlist.id, 200) ||
                        createId("playlist"),

                    name:
                        cleanText(playlist.name, 100) ||
                        "Imported Playlist",

                    description: cleanText(
                        playlist.description,
                        500
                    ),

                    tracks: Array.isArray(playlist.tracks)
                        ? playlist.tracks.slice(
                            0,
                            MAX_TRACKS_PER_PLAYLIST
                        )
                        : [],

                    createdAt:
                        Number(playlist.createdAt) ||
                        Date.now(),

                    updatedAt: Date.now()
                };
            });

        if (
            !writeStorage(
                STORAGE_KEYS.streamed,
                streamed
            )
        ) {
            throw new Error(
                "Could not import streaming history."
            );
        }

        if (
            !writeStorage(
                STORAGE_KEYS.downloads,
                downloads
            )
        ) {
            throw new Error(
                "Could not import download information."
            );
        }

        if (
            !writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            )
        ) {
            throw new Error(
                "Could not import playlists."
            );
        }

        if (
            data.metadata &&
            typeof data.metadata === "object"
        ) {
            if (
                !writeStorage(
                    STORAGE_KEYS.metadata,
                    data.metadata
                )
            ) {
                throw new Error(
                    "Could not import track metadata."
                );
            }
        }

        dispatch("resona:library-imported", {
            streamed: streamed,
            downloads: downloads,
            playlists: playlists
        });

        return true;
    }

    /* =====================================================
       LIBRARY SUMMARY
    ===================================================== */

    function getSummary() {
        return {
            version: VERSION,
            streamedCount: getStreamed().length,
            downloadCount: getDownloads().length,
            playlistCount: getPlaylists().length,
            streamedLimit: MAX_STREAMED
        };
    }

    /* =====================================================
       INITIALIZATION
    ===================================================== */

    async function init() {
        if (initialized) {
            return true;
        }

        try {
            await openDatabase();

            initialized = true;

            console.log(
                "[Resona Library] v" +
                VERSION +
                " initialized."
            );

            dispatch("resona:library-ready", {
                version: VERSION,
                summary: getSummary()
            });

            return true;

        } catch (error) {
            console.error(
                "[Resona Library] Initialization failed:",
                error
            );

            return false;
        }
    }

    /* =====================================================
       PUBLIC API
    ===================================================== */

    const ResonaLibrary = {

        version: VERSION,

        init: init,

        // Main sections

        getRecentStreams: getRecentStreams,
        recordStream: recordStream,
        clearStreamed: clearStreamed,

        getDownloads: getDownloadsList,
        addDownload: addDownload,
        removeDownload: removeDownload,
        clearDownloads: clearDownloads,
        isDownloaded: isDownloaded,

        getOfflineAudio: getOfflineAudio,
        getOfflinePlaybackData: getOfflinePlaybackData,
        playOffline: playOffline,

        getPlaylists: getPlaylists,
        getPlaylist: getPlaylist,
        createPlaylist: createPlaylist,
        updatePlaylist: updatePlaylist,
        deletePlaylist: deletePlaylist,
        addToPlaylist: addToPlaylist,
        removeFromPlaylist: removeFromPlaylist,
        reorderPlaylist: reorderPlaylist,
        getPlaylistTracks: getPlaylistTracks,

        // Playback and discovery

        requestPlay: requestPlay,
        search: searchLibrary,

        // Information and backups

        getSummary: getSummary,
        getStorageInfo: getStorageInfo,
        exportLibrary: exportLibrary,
        importLibrary: importLibrary,

        // Compatibility helpers

        getHistory: getRecentStreams,
        addToHistory: recordStream,
        getSavedTracks: getDownloadsList,

        getLikedTracks: function () {
            return [];
        },

        // Metadata

        getTrackMetadata: getTrackMetadata
    };

    window.ResonaLibrary = ResonaLibrary;

    // Previous versions may use this global name.
    window.ResonaLib = ResonaLibrary;

    // Start the Library when the script loads.

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            init
        );
    } else {
        init();
    }

})(window, document);
