/* =========================================================
   RESONA AUTH GUARD
   Central authentication and page-access controller.

   Preview mode:
   - Allows frontend development without a backend.

   Enforced mode:
   - Requires a verified authentication session.
   - Redirects unauthenticated users to login.
   ========================================================= */

(function () {
    "use strict";

    const CONFIG = {
        // Change to "enforced" when real backend authentication
        // has been connected and tested.
        mode: "preview",

        loginPage: "./login.html",
        welcomePage: "./welcome.html",
        homePage: "./index.html",

        publicPages: [
            "welcome.html",
            "login.html",
            "signup.html",
            "forgot-password.html"
        ],

        protectedPages: [
            "index.html",
            "explore.html",
            "search.html",
            "player.html",
            "library.html",
            "album.html",
            "artist.html",
            "lyrics.html",
            "profile.html",
            "account.html",
            "settings.html",
            "artist-studio.html"
        ]
    };


    /* =====================================================
       PAGE INFORMATION
       ===================================================== */

    const currentURL = new URL(window.location.href);

    const currentPage = (
        currentURL.pathname.split("/").pop() || "index.html"
    ).toLowerCase();

    const isPublicPage = CONFIG.publicPages.includes(currentPage);

    const isProtectedPage = CONFIG.protectedPages.includes(currentPage);


    /* =====================================================
       AUTHENTICATION PROVIDER
       ===================================================== */

    function getAuthProvider() {
        return window.ResonaAuth || null;
    }


    async function getVerifiedSession() {
        const auth = getAuthProvider();

        if (!auth || typeof auth.getSession !== "function") {
            throw new Error(
                "Resona authentication provider is not connected."
            );
        }

        const session = await auth.getSession();

        if (!session || !session.user) {
            return null;
        }

        return session;
    }


    /* =====================================================
       REDIRECT HELPERS
       ===================================================== */

    function redirectToLogin() {
        const returnTo =
            currentURL.pathname +
            currentURL.search +
            currentURL.hash;

        const loginURL = new URL(
            CONFIG.loginPage,
            window.location.href
        );

        loginURL.searchParams.set("returnTo", returnTo);

        window.location.replace(loginURL.href);
    }


    function redirectToHome() {
        window.location.replace(CONFIG.homePage);
    }


    /* =====================================================
       AUTHENTICATION STATE
       ===================================================== */

    function setAuthenticatedUser(session) {
        window.ResonaSession = {
            authenticated: true,
            user: session.user
        };

        document.documentElement.dataset.authenticated = "true";
    }


    function clearAuthenticatedUser() {
        window.ResonaSession = {
            authenticated: false,
            user: null
        };

        document.documentElement.dataset.authenticated = "false";
    }


    /* =====================================================
       PREVIEW MODE
       ===================================================== */

    function startPreviewMode() {
        window.ResonaSession = {
            authenticated: false,
            preview: true,
            user: null
        };

        document.documentElement.dataset.authMode = "preview";

        console.info(
            "[Resona Auth] Preview mode active. " +
            "Pages are not protected by real authentication."
        );
    }


    /* =====================================================
       MAIN AUTHENTICATION CHECK
       ===================================================== */

    async function initializeAuthGuard() {

        document.documentElement.dataset.authMode = CONFIG.mode;

        // Frontend development mode.
        if (CONFIG.mode === "preview") {
            startPreviewMode();
            return;
        }

        // Unknown pages are not automatically treated as public.
        if (!isPublicPage && !isProtectedPage) {
            console.warn(
                "[Resona Auth] Page is not registered:",
                currentPage
            );

            redirectToLogin();
            return;
        }

        let session = null;

        try {
            session = await getVerifiedSession();
        } catch (error) {
            console.error(
                "[Resona Auth] Session verification failed:",
                error
            );

            clearAuthenticatedUser();

            if (isProtectedPage) {
                redirectToLogin();
            }

            return;
        }

        // Public pages remain accessible to signed-out users.
        if (isPublicPage) {

            if (session) {
                setAuthenticatedUser(session);
                redirectToHome();
                return;
            }

            clearAuthenticatedUser();
            return;
        }

        // Protected pages require a verified session.
        if (isProtectedPage) {

            if (!session) {
                clearAuthenticatedUser();
                redirectToLogin();
                return;
            }

            setAuthenticatedUser(session);
        }
    }


    /* =====================================================
       PUBLIC RESONA AUTH API
       ===================================================== */

    window.ResonaAuthGuard = {

        initialize: initializeAuthGuard,

        getSession: getVerifiedSession,

        isAuthenticated: function () {
            return Boolean(
                window.ResonaSession &&
                window.ResonaSession.authenticated
            );
        },

        getUser: function () {
            return window.ResonaSession?.user || null;
        },

        logout: async function () {

            const auth = getAuthProvider();

            if (
                auth &&
                typeof auth.signOut === "function"
            ) {
                try {
                    await auth.signOut();
                } catch (error) {
                    console.error(
                        "[Resona Auth] Logout failed:",
                        error
                    );

                    throw error;
                }
            }

            clearAuthenticatedUser();

            window.location.replace(CONFIG.welcomePage);
        }
    };


    /* =====================================================
       START GUARD
       ===================================================== */

    initializeAuthGuard();

})();
