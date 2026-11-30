/* =========================================================
   RESONA LIBRARY v3.2.0
   ---------------------------------------------------------
   Sections:
   1. Streamed history
   2. Offline downloads
   3. Playlists
   4. Library search
   5. Storage information and backups

   Storage:
   - localStorage: library metadata
   - IndexedDB: actual audio Blobs

   Playback:
   - Library retrieves offline audio.
   - Player owns playback.
   - Shell owns persistent audio and Object URLs.

   Compatible with:
   - Resona Player v3.x
   - Resona Shell Bridge v2.x
   - Resona Shell Engine v2.x
========================================================= */

(function (window, document) {
    "use strict";

    if (window.ResonaLibrary) {
        console.warn("[Resona Library] Already initialized.");
        return;
    }

    const VERSION = "3.2.0";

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
    let databasePromise = null;
    let initialized = false;
    let initializationPromise = null;

    // Tracks whose actual IndexedDB audio has been verified.
    const verifiedDownloads = new Set();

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
                window.localStorage.getItem(key),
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
            window.localStorage.setItem(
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
                track.title ||
                track.name ||
                "Untitled",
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
                track.artwork_url ||
                track.cover ||
                track.image ||
                "",
                2000
            ),

            audioUrl: cleanText(
                track.audioUrl ||
                track.audio_url ||
                track.stream_url ||
                track.url ||
                track.src ||
                "",
                3000
            ),

            duration: Math.max(
                0,
                Number(track.duration) || 0
            ),

            genre: cleanText(
                track.genre || "",
                100
            ),

            releaseDate: cleanText(
                track.releaseDate ||
                track.release_date ||
                "",
                50
            ),

            addedAt:
                Number(track.addedAt) ||
                Date.now()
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

        return metadata &&
            typeof metadata === "object" &&
            !Array.isArray(metadata)
                ? metadata
                : {};
    }

    function saveMetadata(track) {
        const metadata = getMetadata();

        metadata[track.id] = track;

        return writeStorage(
            STORAGE_KEYS.metadata,
            metadata
        );
    }

    function getTrackMetadata(trackId) {
        return getMetadata()[trackId] || null;
    }

    function isValidBlob(blob) {
        return (
            typeof Blob !== "undefined" &&
            blob instanceof Blob &&
            blob.size > 0
        );
    }

    function isDownloadRecord(track) {
        return !!(
            track &&
            track.id &&
            track.status !== "missing-audio"
        );
    }

    /* =====================================================
       INDEXEDDB
    ===================================================== */

    function openDatabase() {
        if (database) {
            return Promise.resolve(database);
        }

        if (databasePromise) {
            return databasePromise;
        }

        databasePromise = new Promise(
            function (resolve, reject) {
                if (!("indexedDB" in window)) {
                    reject(
                        new Error(
                            "IndexedDB is not supported."
                        )
                    );

                    return;
                }

                let request;

                try {
                    request = window.indexedDB.open(
                        DB_NAME,
                        DB_VERSION
                    );
                } catch (error) {
                    reject(error);
                    return;
                }

                request.onupgradeneeded = function (event) {
                    const db = event.target.result;

                    if (
                        !db.objectStoreNames.contains(
                            AUDIO_STORE
                        )
                    ) {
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

                request.onblocked = function () {
                    console.warn(
                        "[Resona Library] Database upgrade is blocked by another connection."
                    );
                };

                request.onsuccess = function (event) {
                    const db = event.target.result;

                    if (
                        !db.objectStoreNames.contains(
                            AUDIO_STORE
                        )
                    ) {
                        db.close();

                        databasePromise = null;

                        reject(
                            new Error(
                                "Offline audio storage is missing its required object store."
                            )
                        );

                        return;
                    }

                    database = db;

                    database.onversionchange = function () {
                        database.close();

                        database = null;
                        databasePromise = null;

                        verifiedDownloads.clear();
                    };

                    database.onclose = function () {
                        database = null;
                        databasePromise = null;

                        verifiedDownloads.clear();
                    };

                    resolve(db);
                };

                request.onerror = function () {
                    reject(
                        request.error ||
                        new Error(
                            "Could not open offline storage."
                        )
                    );
                };
            }
        );

        // Clear failed connection attempts so a later call
        // can retry initialization.
        databasePromise = databasePromise.catch(
            function (error) {
                databasePromise = null;
                throw error;
            }
        );

        return databasePromise;
    }

    function runTransaction(mode, operation) {
        return openDatabase().then(
            function (db) {
                return new Promise(
                    function (resolve, reject) {
                        let transaction;
                        let result;
                        let operationError = null;

                        try {
                            transaction = db.transaction(
                                AUDIO_STORE,
                                mode
                            );

                            const store =
                                transaction.objectStore(
                                    AUDIO_STORE
                                );

                            result = operation(
                                store,
                                transaction
                            );

                        } catch (error) {
                            reject(error);
                            return;
                        }

                        transaction.oncomplete = function () {
                            resolve(result);
                        };

                        transaction.onerror = function () {
                            reject(
                                operationError ||
                                transaction.error ||
                                new Error(
                                    "IndexedDB transaction failed."
                                )
                            );
                        };

                        transaction.onabort = function () {
                            reject(
                                operationError ||
                                transaction.error ||
                                new Error(
                                    "IndexedDB transaction was aborted."
                                )
                            );
                        };
                    }
                );
            }
        );
    }

    function saveAudioFile(trackId, blob) {
        return runTransaction(
            "readwrite",
            function (store) {
                store.put({
                    trackId: trackId,
                    audio: blob,
                    downloadedAt: Date.now(),
                    contentType:
                        blob.type ||
                        "application/octet-stream",
                    size: blob.size
                });

                return true;
            }
        );
    }

    function getAudioFile(trackId) {
        return openDatabase().then(
            function (db) {
                return new Promise(
                    function (resolve, reject) {
                        let transaction;

                        try {
                            transaction = db.transaction(
                                AUDIO_STORE,
                                "readonly"
                            );

                            const request = transaction
                                .objectStore(AUDIO_STORE)
                                .get(trackId);

                            request.onsuccess = function () {
                                resolve(
                                    request.result || null
                                );
                            };

                            request.onerror = function () {
                                reject(
                                    request.error ||
                                    new Error(
                                        "Could not retrieve audio."
                                    )
                                );
                            };

                        } catch (error) {
                            reject(error);
                        }
                    }
                );
            }
        );
    }

    function removeAudioFile(trackId) {
        return runTransaction(
            "readwrite",
            function (store) {
                store.delete(trackId);
                return true;
            }
        );
    }

    function clearAudioStore() {
        return runTransaction(
            "readwrite",
            function (store) {
                store.clear();
                return true;
            }
        );
    }

    /* =====================================================
       STREAMED HISTORY
    ===================================================== */

    function recordStream(track) {
        try {
            track = normalizeTrack(track);

            const previousMetadata = getMetadata();

            if (!saveMetadata(track)) {
                throw new Error(
                    "Could not save track metadata."
                );
            }

            let streamed = getStreamed();

            streamed = streamed.filter(
                function (item) {
                    return item.id !== track.id;
                }
            );

            streamed.unshift({
                ...track,
                streamedAt: Date.now()
            });

            streamed = streamed.slice(
                0,
                MAX_STREAMED
            );

            if (
                !writeStorage(
                    STORAGE_KEYS.streamed,
                    streamed
                )
            ) {
                writeStorage(
                    STORAGE_KEYS.metadata,
                    previousMetadata
                );

                throw new Error(
                    "Could not save streaming history."
                );
            }

            dispatch(
                "resona:streamed-updated",
                {
                    track: track,
                    tracks: streamed
                }
            );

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
        if (
            !writeStorage(
                STORAGE_KEYS.streamed,
                []
            )
        ) {
            return false;
        }

        dispatch(
            "resona:streamed-updated",
            {
                tracks: []
            }
        );

        return true;
    }

    /* =====================================================
       DOWNLOADS
    ===================================================== */

    async function addDownload(track, audioBlob) {
        let oldAudio = null;
        let oldAudioChecked = false;
        let audioWasWritten = false;

        try {
            track = normalizeTrack(track);

            if (!isValidBlob(audioBlob)) {
                throw new Error(
                    "A valid, non-empty audio Blob is required."
                );
            }

            const oldDownloads = getDownloads();
            const oldMetadata = getMetadata();

            const existing = oldDownloads.find(
                function (item) {
                    return item.id === track.id;
                }
            );

            // Preserve the previous audio before replacing it.
            try {
                oldAudio = await getAudioFile(track.id);
                oldAudioChecked = true;
            } catch (error) {
                console.warn(
                    "[Resona Library] Previous audio could not be inspected.",
                    error
                );
            }

            if (!oldAudioChecked) {
                throw new Error(
                    "Could not safely inspect the existing download."
                );
            }

            const downloadRecord = {
                ...track,

                downloadedAt: Date.now(),

                size: audioBlob.size,

                contentType:
                    audioBlob.type ||
                    "application/octet-stream",

                status: "downloaded"
            };

            let downloads;

            if (existing) {
                downloads = oldDownloads.map(
                    function (item) {
                        return item.id === track.id
                            ? downloadRecord
                            : item;
                    }
                );
            } else {
                downloads = [
                    downloadRecord,
                    ...oldDownloads
                ];
            }

            // Save the new audio first.
            await saveAudioFile(
                track.id,
                audioBlob
            );

            audioWasWritten = true;

            // Save metadata and download information.
            const metadata = {
                ...oldMetadata,
                [track.id]: track
            };

            if (
                !writeStorage(
                    STORAGE_KEYS.downloads,
                    downloads
                )
            ) {
                throw new Error(
                    "Could not save download information."
                );
            }

            if (
                !writeStorage(
                    STORAGE_KEYS.metadata,
                    metadata
                )
            ) {
                writeStorage(
                    STORAGE_KEYS.downloads,
                    oldDownloads
                );

                throw new Error(
                    "Could not save track metadata."
                );
            }

            verifiedDownloads.add(track.id);

            dispatch(
                "resona:downloads-updated",
                {
                    track: downloadRecord,
                    downloads: downloads
                }
            );

            return {
                success: true,
                track: downloadRecord
            };

        } catch (error) {
            // Restore the previous audio if the new download
            // was written but metadata could not be committed.
            if (audioWasWritten) {
                try {
                    if (oldAudio && isValidBlob(oldAudio.audio)) {
                        await saveAudioFile(
                            track.id,
                            oldAudio.audio
                        );
                    } else {
                        await removeAudioFile(track.id);
                    }
                } catch (restoreError) {
                    console.error(
                        "[Resona Library] Audio rollback failed:",
                        restoreError
                    );
                }
            }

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
        return getDownloads().some(
            function (track) {
                return (
                    track.id === trackId &&
                    isDownloadRecord(track)
                );
            }
        );
    }

    async function verifyDownload(trackId) {
        trackId = cleanText(trackId, 200);

        if (!trackId || !isDownloaded(trackId)) {
            verifiedDownloads.delete(trackId);
            return false;
        }

        try {
            const result = await getAudioFile(trackId);

            const valid = !!(
                result &&
                isValidBlob(result.audio)
            );

            if (valid) {
                verifiedDownloads.add(trackId);
            } else {
                verifiedDownloads.delete(trackId);
            }

            return valid;

        } catch (error) {
            verifiedDownloads.delete(trackId);

            console.error(
                "[Resona Library] Download verification failed:",
                error
            );

            return false;
        }
    }

    async function verifyAllDownloads() {
        const downloads = getDownloads();

        const results = [];

        for (const track of downloads) {
            const valid = await verifyDownload(
                track.id
            );

            results.push({
                id: track.id,
                availableOffline: valid
            });
        }

        return results;
    }

    async function getOfflineAudio(trackId) {
        trackId = cleanText(trackId, 200);

        if (!trackId || !isDownloaded(trackId)) {
            throw new Error(
                "This track is not available in Downloads."
            );
        }

        const result = await getAudioFile(trackId);

        if (
            !result ||
            !isValidBlob(result.audio)
        ) {
            verifiedDownloads.delete(trackId);

            throw new Error(
                "The audio file is missing or invalid. Download this track again."
            );
        }

        verifiedDownloads.add(trackId);

        return result.audio;
    }

    /* =====================================================
       OFFLINE PLAYBACK
    ===================================================== */

    async function getOfflinePlaybackData(trackId) {
        trackId = cleanText(trackId, 200);

        if (!trackId) {
            throw new Error(
                "A track ID is required."
            );
        }

        const track = getDownloads().find(
            function (item) {
                return (
                    item.id === trackId &&
                    isDownloadRecord(item)
                );
            }
        );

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

    async function playOffline(trackId) {
        try {
            const playbackData =
                await getOfflinePlaybackData(trackId);

            dispatch(
                "resona:offline-play-request",
                {
                    track: playbackData.track,
                    audioBlob: playbackData.blob
                }
            );

            return {
                success: true,
                track: playbackData.track,
                blob: playbackData.blob
            };

        } catch (error) {
            console.error(
                "[Resona Library] Offline playback failed:",
                error
            );

            throw error;
        }
    }

    /* =====================================================
       REMOVE DOWNLOAD
    ===================================================== */

    async function removeDownload(trackId) {
        trackId = cleanText(trackId, 200);

        if (!trackId) {
            return false;
        }

        const oldDownloads = getDownloads();

        const oldAudio = await getAudioFile(
            trackId
        ).catch(function () {
            return null;
        });

        const downloads = oldDownloads.filter(
            function (track) {
                return track.id !== trackId;
            }
        );

        // Update metadata first.
        if (
            !writeStorage(
                STORAGE_KEYS.downloads,
                downloads
            )
        ) {
            return false;
        }

        try {
            await removeAudioFile(trackId);

            verifiedDownloads.delete(trackId);

            dispatch(
                "resona:downloads-updated",
                {
                    removedTrackId: trackId,
                    downloads: downloads
                }
            );

            return true;

        } catch (error) {
            // Restore metadata if audio deletion fails.
            writeStorage(
                STORAGE_KEYS.downloads,
                oldDownloads
            );

            if (oldAudio && isValidBlob(oldAudio.audio)) {
                verifiedDownloads.add(trackId);
            }

            console.error(
                "[Resona Library] Download removal failed:",
                error
            );

            return false;
        }
    }

    /* =====================================================
       CLEAR DOWNLOADS
    ===================================================== */

    async function clearDownloads() {
        const oldDownloads = getDownloads();

        if (
            !writeStorage(
                STORAGE_KEYS.downloads,
                []
            )
        ) {
            return false;
        }

        try {
            await clearAudioStore();

            verifiedDownloads.clear();

            dispatch(
                "resona:downloads-updated",
                {
                    downloads: []
                }
            );

            return true;

        } catch (error) {
            writeStorage(
                STORAGE_KEYS.downloads,
                oldDownloads
            );

            console.error(
                "[Resona Library] Clear downloads failed:",
                error
            );

            return false;
        }
    }

    /* =====================================================
       PLAYLISTS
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

        dispatch(
            "resona:playlists-updated",
            {
                playlist: playlist,
                playlists: playlists
            }
        );

        return playlist;
    }

    function getPlaylist(playlistId) {
        return getPlaylists().find(
            function (playlist) {
                return playlist.id === playlistId;
            }
        ) || null;
    }

    function updatePlaylist(playlistId, changes) {
        const playlists = getPlaylists();

        const index = playlists.findIndex(
            function (playlist) {
                return playlist.id === playlistId;
            }
        );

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
            playlists[index].description =
                cleanText(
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

        dispatch(
            "resona:playlists-updated",
            {
                playlist: playlists[index],
                playlists: playlists
            }
        );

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

        dispatch(
            "resona:playlists-updated",
            {
                playlists: playlists
            }
        );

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

        const playlists = getPlaylists().map(
            function (item) {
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
            }
        );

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

        dispatch(
            "resona:playlists-updated",
            {
                playlists: playlists,
                playlistId: playlistId
            }
        );

        return true;
    }

    function removeFromPlaylist(playlistId, trackId) {
        const playlists = getPlaylists().map(
            function (playlist) {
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

        dispatch(
            "resona:playlists-updated",
            {
                playlists: playlists,
                playlistId: playlistId
            }
        );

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

        const playlists = getPlaylists().map(
            function (item) {
                if (item.id !== playlistId) {
                    return item;
                }

                return {
                    ...item,

                    tracks: [...trackIds],

                    updatedAt: Date.now()
                };
            }
        );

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

        dispatch(
            "resona:playlists-updated",
            {
                playlists: playlists,
                playlistId: playlistId
            }
        );

        return true;
    }

    function getPlaylistTracks(playlistId) {
        const playlist = getPlaylist(playlistId);

        if (!playlist) {
            return [];
        }

        const downloads = getDownloads();
        const metadata = getMetadata();

        return playlist.tracks.map(
            function (trackId) {
                const downloaded = downloads.find(
                    function (track) {
                        return (
                            track.id === trackId &&
                            isDownloadRecord(track)
                        );
                    }
                );

                const track =
                    downloaded ||
                    metadata[trackId];

                if (!track) {
                    return {
                        id: trackId,
                        title: "Unavailable Track",
                        artist: "Unknown Artist",
                        downloaded: false,
                        availableOffline: false,
                        verificationRequired: false
                    };
                }

                const verified =
                    verifiedDownloads.has(trackId);

                return {
                    ...track,

                    downloaded: !!downloaded,

                    availableOffline:
                        !!downloaded && verified,

                    verificationRequired:
                        !!downloaded && !verified
                };
            }
        );
    }

    async function getPlaylistTracksVerified(playlistId) {
        const tracks = getPlaylistTracks(playlistId);

        const results = [];

        for (const track of tracks) {
            const available = track.downloaded
                ? await verifyDownload(track.id)
                : false;

            results.push({
                ...track,
                availableOffline: available,
                verificationRequired: false
            });
        }

        return results;
    }

    /* =====================================================
       PLAYBACK REQUESTS
    ===================================================== */

    function requestPlay(track, options) {
        track = normalizeTrack(track);

        dispatch(
            "resona:play-request",
            {
                track: track,
                options: options || {}
            }
        );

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
                    return String(
                        playlist.name || ""
                    ).toLowerCase().includes(query);
                }
            )
        };
    }

    /* =====================================================
       STORAGE INFORMATION
    ===================================================== */

    async function getStorageInfo() {
        const downloads = getDownloads();

        let totalBytes = 0;

        downloads.forEach(
            function (track) {
                totalBytes +=
                    Number(track.size) || 0;
            }
        );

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
            downloadCount: downloads.length,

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
       Audio files are not included in backups.
    ===================================================== */

    function exportLibrary() {
        return {
            version: VERSION,

            exportedAt:
                new Date().toISOString(),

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

                    size:
                        Number(item.size) || 0,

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
            .map(
                function (playlist) {
                    return {
                        id:
                            cleanText(
                                playlist.id,
                                200
                            ) ||
                            createId("playlist"),

                        name:
                            cleanText(
                                playlist.name,
                                100
                            ) ||
                            "Imported Playlist",

                        description: cleanText(
                            playlist.description,
                            500
                        ),

                        tracks:
                            Array.isArray(
                                playlist.tracks
                            )
                                ? playlist.tracks.slice(
                                    0,
                                    MAX_TRACKS_PER_PLAYLIST
                                )
                                : [],

                        createdAt:
                            Number(
                                playlist.createdAt
                            ) || Date.now(),

                        updatedAt: Date.now()
                    };
                }
            );

        const metadata =
            data.metadata &&
            typeof data.metadata === "object" &&
            !Array.isArray(data.metadata)
                ? data.metadata
                : {};

        // Snapshot current values to avoid partially
        // replacing the library if a write fails.
        const previous = {
            streamed: getStreamed(),
            downloads: getDownloads(),
            playlists: getPlaylists(),
            metadata: getMetadata()
        };

        const success =
            writeStorage(
                STORAGE_KEYS.streamed,
                streamed
            ) &&
            writeStorage(
                STORAGE_KEYS.downloads,
                downloads
            ) &&
            writeStorage(
                STORAGE_KEYS.playlists,
                playlists
            ) &&
            writeStorage(
                STORAGE_KEYS.metadata,
                metadata
            );

        if (!success) {
            writeStorage(
                STORAGE_KEYS.streamed,
                previous.streamed
            );

            writeStorage(
                STORAGE_KEYS.downloads,
                previous.downloads
            );

            writeStorage(
                STORAGE_KEYS.playlists,
                previous.playlists
            );

            writeStorage(
                STORAGE_KEYS.metadata,
                previous.metadata
            );

            throw new Error(
                "Import failed. Previous library information was restored where storage permitted."
            );
        }

        verifiedDownloads.clear();

        dispatch(
            "resona:library-imported",
            {
                streamed: streamed,
                downloads: downloads,
                playlists: playlists
            }
        );

        return true;
    }

    /* =====================================================
       LIBRARY SUMMARY
    ===================================================== */

    function getSummary() {
        return {
            version: VERSION,

            streamedCount:
                getStreamed().length,

            downloadCount:
                getDownloads().length,

            playlistCount:
                getPlaylists().length,

            streamedLimit:
                MAX_STREAMED
        };
    }

    /* =====================================================
       INITIALIZATION
    ===================================================== */

    async function init() {
        if (initialized) {
            return true;
        }

        if (initializationPromise) {
            return initializationPromise;
        }

        initializationPromise = (async function () {
            try {
                await openDatabase();

                initialized = true;

                console.log(
                    "[Resona Library] v" +
                    VERSION +
                    " initialized."
                );

                dispatch(
                    "resona:library-ready",
                    {
                        version: VERSION,
                        summary: getSummary()
                    }
                );

                return true;

            } catch (error) {
                initialized = false;

                console.error(
                    "[Resona Library] Initialization failed:",
                    error
                );

                return false;

            } finally {
                initializationPromise = null;
            }
        })();

        return initializationPromise;
    }

    /* =====================================================
       PUBLIC API
    ===================================================== */

    const ResonaLibrary = {

        version: VERSION,

        init: init,

        // Streamed history

        getRecentStreams: getRecentStreams,
        recordStream: recordStream,
        clearStreamed: clearStreamed,

        // Downloads

        getDownloads: getDownloadsList,
        addDownload: addDownload,
        removeDownload: removeDownload,
        clearDownloads: clearDownloads,

        isDownloaded: isDownloaded,
        verifyDownload: verifyDownload,
        verifyAllDownloads: verifyAllDownloads,

        getOfflineAudio: getOfflineAudio,
        getOfflinePlaybackData:
            getOfflinePlaybackData,

        playOffline: playOffline,

        // Playlists

        getPlaylists: getPlaylists,
        getPlaylist: getPlaylist,
        createPlaylist: createPlaylist,
        updatePlaylist: updatePlaylist,
        deletePlaylist: deletePlaylist,

        addToPlaylist: addToPlaylist,
        removeFromPlaylist: removeFromPlaylist,
        reorderPlaylist: reorderPlaylist,

        getPlaylistTracks: getPlaylistTracks,
        getPlaylistTracksVerified:
            getPlaylistTracksVerified,

        // Playback and discovery

        requestPlay: requestPlay,
        search: searchLibrary,

        // Storage and backups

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

    window.ResonaLib = ResonaLibrary;

    /* =====================================================
       AUTOMATIC STARTUP
    ===================================================== */

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            init,
            {
                once: true
            }
        );
    } else {
        init();
    }

})(window, document);
