/* =========================================================
   RESONA — PUBLIC PROFILE SYSTEM
   File: js/profile.js

   FRONTEND VERSION

   Handles:
   - Profile information
   - Profile picture preview
   - Profile editing
   - Artist information
   - Follow / unfollow interactions
   - Profile visibility
   - Local profile storage

   Backend integration will be added later.
========================================================= */

(function () {
    "use strict";

    const STORAGE_KEY = "resona_profile_v1";
    const FOLLOW_KEY = "resona_following_v1";

    const DEFAULT_PROFILE = {
        displayName: "",
        username: "",
        bio: "",
        location: "",
        website: "",
        socialLink: "",
        accountType: "listener",
        artistName: "",
        artistGenre: "",
        isPublic: true,
        avatar: ""
    };

    let profile = { ...DEFAULT_PROFILE };
    let following = [];
    let avatarPreviewUrl = null;

    /* =====================================================
       STORAGE
    ===================================================== */

    function loadProfile() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);

            if (saved) {
                profile = {
                    ...DEFAULT_PROFILE,
                    ...JSON.parse(saved)
                };
            }
        } catch (error) {
            console.error("Resona profile loading error:", error);
        }

        restoreProfileFields();
        updateProfileDisplay();
    }

    function saveProfile() {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(profile)
            );

            showMessage("Profile saved successfully.", "success");

            updateProfileDisplay();

            return true;

        } catch (error) {
            console.error("Resona profile saving error:", error);

            showMessage(
                "Unable to save your profile. Storage may be full.",
                "error"
            );

            return false;
        }
    }

    function loadFollowing() {
        try {
            const saved = localStorage.getItem(FOLLOW_KEY);

            following = saved ? JSON.parse(saved) : [];

            if (!Array.isArray(following)) {
                following = [];
            }

        } catch (error) {
            following = [];
        }
    }

    function saveFollowing() {
        localStorage.setItem(
            FOLLOW_KEY,
            JSON.stringify(following)
        );
    }


    /* =====================================================
       PROFILE FIELD RESTORATION
    ===================================================== */

    function restoreProfileFields() {
        const fields = {
            displayName: [
                "[name='displayName']",
                "[name='fullName']",
                "#displayName"
            ],

            username: [
                "[name='username']",
                "#username"
            ],

            bio: [
                "[name='bio']",
                "#bio"
            ],

            location: [
                "[name='location']",
                "#location"
            ],

            website: [
                "[name='website']",
                "#website"
            ],

            socialLink: [
                "[name='socialLink']",
                "#socialLink"
            ],

            artistName: [
                "[name='artistName']",
                "#artistName"
            ],

            artistGenre: [
                "[name='artistGenre']",
                "#artistGenre"
            ]
        };

        Object.entries(fields).forEach(([key, selectors]) => {
            selectors.forEach(selector => {
                document.querySelectorAll(selector).forEach(element => {
                    if (
                        document.activeElement !== element &&
                        profile[key] !== undefined
                    ) {
                        element.value = profile[key];
                    }
                });
            });
        });

        document.querySelectorAll("[data-profile-visibility]").forEach(input => {
            if (input.type === "checkbox") {
                input.checked = profile.isPublic;
            }
        });
    }


    /* =====================================================
       PROFILE DISPLAY
    ===================================================== */

    function updateProfileDisplay() {
        const textElements = {
            displayName: profile.displayName || "Resona Listener",
            username: profile.username
                ? "@" + profile.username.replace(/^@/, "")
                : "@username",

            bio: profile.bio || "No biography added yet.",
            location: profile.location || "",
            website: profile.website || "",
            socialLink: profile.socialLink || "",
            artistName: profile.artistName || "",
            artistGenre: profile.artistGenre || ""
        };

        Object.entries(textElements).forEach(([key, value]) => {
            document.querySelectorAll(
                `[data-profile-display="${key}"]`
            ).forEach(element => {
                element.textContent = value;
            });
        });

        document.querySelectorAll("[data-profile-avatar]").forEach(image => {
            if (profile.avatar) {
                image.src = profile.avatar;
                image.hidden = false;
            } else {
                image.removeAttribute("src");
            }
        });

        document.querySelectorAll("[data-profile-visibility-status]").forEach(element => {
            element.textContent = profile.isPublic
                ? "Public profile"
                : "Private profile";
        });

        document.querySelectorAll("[data-profile-account-type]").forEach(element => {
            element.textContent = profile.accountType;
        });

        document.querySelectorAll("[data-profile-website]").forEach(link => {
            if (isSafeUrl(profile.website)) {
                link.href = profile.website;
                link.hidden = false;
            } else {
                link.removeAttribute("href");
                link.hidden = true;
            }
        });

        document.querySelectorAll("[data-profile-social]").forEach(link => {
            if (isSafeUrl(profile.socialLink)) {
                link.href = profile.socialLink;
                link.hidden = false;
            } else {
                link.removeAttribute("href");
                link.hidden = true;
            }
        });
    }


    /* =====================================================
       PROFILE EDITING
    ===================================================== */

    function bindProfileForm() {
        const forms = document.querySelectorAll(
            "[data-profile-form], #profileForm"
        );

        forms.forEach(form => {
            form.addEventListener("submit", function (event) {
                event.preventDefault();

                const getValue = name => {
                    const field = form.querySelector(
                        `[name="${name}"], #${name}`
                    );

                    return field ? field.value.trim() : profile[name];
                };

                profile.displayName = getValue("displayName");
                profile.username = getValue("username")
                    .replace(/^@/, "");

                profile.bio = getValue("bio");
                profile.location = getValue("location");
                profile.website = normalizeUrl(getValue("website"));
                profile.socialLink = normalizeUrl(getValue("socialLink"));
                profile.artistName = getValue("artistName");
                profile.artistGenre = getValue("artistGenre");

                const visibility = form.querySelector(
                    "[data-profile-visibility]"
                );

                if (visibility && visibility.type === "checkbox") {
                    profile.isPublic = visibility.checked;
                }

                if (!profile.displayName) {
                    showMessage(
                        "Please enter a display name.",
                        "error"
                    );
                    return;
                }

                if (!profile.username) {
                    showMessage(
                        "Please enter a username.",
                        "error"
                    );
                    return;
                }

                if (!/^[a-zA-Z0-9._]{3,30}$/.test(profile.username)) {
                    showMessage(
                        "Username must be 3–30 characters and contain only letters, numbers, dots or underscores.",
                        "error"
                    );
                    return;
                }

                if (profile.website && !isSafeUrl(profile.website)) {
                    showMessage(
                        "Please enter a valid website address.",
                        "error"
                    );
                    return;
                }

                if (profile.socialLink && !isSafeUrl(profile.socialLink)) {
                    showMessage(
                        "Please enter a valid social media address.",
                        "error"
                    );
                    return;
                }

                saveProfile();
            });
        });
    }


    /* =====================================================
       PROFILE PICTURE
    ===================================================== */

    function bindAvatarUpload() {
        document.querySelectorAll(
            "[data-profile-avatar-upload]"
        ).forEach(input => {

            input.addEventListener("change", function () {
                const file = input.files && input.files[0];

                if (!file) return;

                if (!file.type.startsWith("image/")) {
                    showMessage(
                        "Please select a valid image.",
                        "error"
                    );
                    input.value = "";
                    return;
                }

                const maxSize = 2 * 1024 * 1024;

                if (file.size > maxSize) {
                    showMessage(
                        "Profile pictures must be 2 MB or smaller.",
                        "error"
                    );
                    input.value = "";
                    return;
                }

                const reader = new FileReader();

                reader.onload = function () {
                    profile.avatar = reader.result;

                    saveProfile();
                };

                reader.onerror = function () {
                    showMessage(
                        "Unable to read this image.",
                        "error"
                    );
                };

                reader.readAsDataURL(file);
            });
        });
    }


    /* =====================================================
       REMOVE PROFILE PICTURE
    ===================================================== */

    function bindAvatarRemoval() {
        document.querySelectorAll(
            "[data-remove-profile-avatar]"
        ).forEach(button => {

            button.addEventListener("click", function () {
                profile.avatar = "";

                document.querySelectorAll(
                    "[data-profile-avatar]"
                ).forEach(image => {
                    image.removeAttribute("src");
                });

                saveProfile();
            });
        });
    }


    /* =====================================================
       FOLLOW / UNFOLLOW
    ===================================================== */

    function bindFollowButtons() {
        document.querySelectorAll(
            "[data-follow-user]"
        ).forEach(button => {

            const userId = button.dataset.followUser;

            if (!userId) return;

            updateFollowButton(button, userId);

            button.addEventListener("click", function () {
                toggleFollow(userId);
                updateFollowButton(button, userId);
            });
        });
    }

    function toggleFollow(userId) {
        const index = following.indexOf(userId);

        if (index === -1) {
            following.push(userId);
        } else {
            following.splice(index, 1);
        }

        saveFollowing();

        updateFollowCounts();
    }

    function updateFollowButton(button, userId) {
        const isFollowing = following.includes(userId);

        button.textContent = isFollowing
            ? "Following"
            : "Follow";

        button.classList.toggle(
            "is-following",
            isFollowing
        );

        button.setAttribute(
            "aria-pressed",
            String(isFollowing)
        );
    }

    function updateFollowCounts() {
        document.querySelectorAll(
            "[data-following-count]"
        ).forEach(element => {
            element.textContent = following.length;
        });
    }


    /* =====================================================
       PROFILE VISIBILITY
    ===================================================== */

    function bindVisibilityControls() {
        document.querySelectorAll(
            "[data-profile-visibility]"
        ).forEach(input => {

            input.addEventListener("change", function () {
                profile.isPublic = input.checked;

                saveProfile();
            });
        });
    }


    /* =====================================================
       PROFILE MESSAGES
    ===================================================== */

    function showMessage(message, type = "info") {
        let container = document.querySelector(
            "[data-profile-message]"
        );

        if (!container) {
            container = document.createElement("div");

            container.dataset.profileMessage = "";

            container.style.position = "fixed";
            container.style.bottom = "24px";
            container.style.left = "50%";
            container.style.transform = "translateX(-50%)";
            container.style.padding = "12px 20px";
            container.style.borderRadius = "10px";
            container.style.zIndex = "9999";
            container.style.maxWidth = "90%";
            container.style.textAlign = "center";
            container.style.fontSize = "14px";

            document.body.appendChild(container);
        }

        container.textContent = message;

        container.style.background =
            type === "error" ? "#8f2525" :
            type === "success" ? "#176b45" :
            "#30213F";

        container.style.color = "#ffffff";

        container.hidden = false;

        clearTimeout(container._hideTimer);

        container._hideTimer = setTimeout(() => {
            container.hidden = true;
        }, 3500);
    }


    /* =====================================================
       URL HELPERS
    ===================================================== */

    function normalizeUrl(value) {
        if (!value) return "";

        value = value.trim();

        if (!value) return "";

        if (!/^https?:\/\//i.test(value)) {
            value = "https://" + value;
        }

        return value;
    }

    function isSafeUrl(value) {
        if (!value) return false;

        try {
            const url = new URL(value);

            return (
                url.protocol === "https:" ||
                url.protocol === "http:"
            );

        } catch (error) {
            return false;
        }
    }


    /* =====================================================
       PUBLIC PROFILE DATA
    ===================================================== */

    function getProfile() {
        return { ...profile };
    }

    function getFollowing() {
        return [...following];
    }

    function isFollowing(userId) {
        return following.includes(userId);
    }


    /* =====================================================
       INITIALIZATION
    ===================================================== */

    function init() {
        loadProfile();
        loadFollowing();

        bindProfileForm();
        bindAvatarUpload();
        bindAvatarRemoval();
        bindFollowButtons();
        bindVisibilityControls();

        updateFollowCounts();
        updateProfileDisplay();

        console.log("Resona Profile System initialized.");
    }


    /* =====================================================
       PUBLIC API
    ===================================================== */

    window.ResonaProfile = {
        init,
        getProfile,
        saveProfile,
        getFollowing,
        isFollowing,
        updateProfileDisplay
    };


    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
