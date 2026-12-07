/* ============================================================
   Analytics — GA4 event tracking via Google Tag Manager or gtag.js
   ID comes from js/config.js (window.SITE_CONFIG.ANALYTICS_ID):
     • 'GTM-XXXXXXX'  → Google Tag Manager container (gtm.js loader).
       Events are routed two ways:
         1. gtag('event', …) — forwarded to the linked GA4 property by
            the container's Google tag.
         2. dataLayer.push({event: 'ebook_*', …}) — custom events on
            which manual GTM triggers can be built.
     • 'G-XXXXXXXXXX' → direct GA4 measurement ID (gtag.js loader).
   If the ID is empty, analytics stays disabled and all event calls
   become safe no-ops (console-debug only when
   window.EBOOK_DEBUG_ANALYTICS is true).
   Tracks: page_view, chapter_read, reading_progress,
           tts_play, tts_pause, tts_complete,
           share_click, share_complete,
           quiz_attempt, action_plan_check,
           theme_change, font_change, settings_change,
           toc_open, external_link,
           search_open, search, resume_reading,
           chapter_nav, print_request
   ============================================================ */

(function () {
    const RAW_ID = ((window.SITE_CONFIG && (window.SITE_CONFIG.ANALYTICS_ID ||
                    window.SITE_CONFIG.GA_MEASUREMENT_ID)) || '').trim();
    const IS_GTM = /^GTM-/i.test(RAW_ID);
    const GA_ID = RAW_ID;

    // ── Loader: Google Tag Manager container ──────────────────
    function loadGTM(id) {
        // Mirrors the official GTM install snippet:
        //   <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-XXXX"></script>
        //   window.dataLayer = window.dataLayer || [];
        //   function gtag(){dataLayer.push(arguments);} gtag('js', new Date());
        window.dataLayer = window.dataLayer || [];
        const s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtm.js?id=' + id;
        document.head.appendChild(s);
        window.gtag = window.gtag || function () {
            window.dataLayer.push(arguments);
        };
        window.gtag('js', new Date());
        // NOTE: no gtag('config') in GTM mode — page_view is sent
        // automatically by the container's GA4 Google tag.
        console.log('%c📊 GTM analytics loaded', 'color:#1E8449;font-weight:bold', id);
    }

    // ── Loader: direct GA4 (gtag.js) ──────────────────────────
    function loadGA() {
        // Standard gtag.js loader
        const s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
        document.head.appendChild(s);

        window.dataLayer = window.dataLayer || [];
        window.gtag = function () {
            window.dataLayer.push(arguments);
        };
        window.gtag('js', new Date());

        // Configure with Bengali locale & anonymize IP for privacy
        window.gtag('config', GA_ID, {
            'page_title': document.title,
            'language': 'bn-BD',
            'anonymize_ip': true,
            'allow_google_signals': true,
            'send_page_view': true  // auto page_view event
        });

        console.log('%c📊 GA4 analytics loaded', 'color:#1E8449;font-weight:bold', GA_ID);
    }

    // ── Event tracking helpers ─────────────────────────────────
    const EBOOK_ANALYTICS = {
        GA_ID: GA_ID,
        mode: IS_GTM ? 'gtm' : 'ga4',
        loaded: false,
        enabled: false,
        lastProgress: {},  // track last reported progress per chapter

        init() {
            if (this.loaded) return;
            this.loaded = true;
            if (!GA_ID) {
                console.log('%c📊 Analytics disabled — set ANALYTICS_ID in js/config.js', 'color:#7f8c8d');
                return;
            }
            if (IS_GTM) {
                loadGTM(GA_ID);
            } else {
                loadGA();
            }
            this.enabled = true;
        },

        /**
         * Send event to GA4.
         * @param {string} name - event name (snake_case, ≤40 chars)
         * @param {object} params - event parameters
         */
        event(name, params = {}) {
            if (!this.enabled || typeof window.gtag !== 'function') {
                if (window.EBOOK_DEBUG_ANALYTICS) {
                    console.debug('[analytics:no-op]', name, params);
                }
                return;
            }
            // GA4 requires param values to be strings/numbers/booleans
            const clean = {};
            for (const [k, v] of Object.entries(params)) {
                if (v == null) continue;
                if (typeof v === 'object') v = JSON.stringify(v);
                clean[k] = v;
            }
            // Route 1: gtag-style event — GTM's Google tag forwards it
            // to the linked GA4 property (gtag.js mode: direct to GA4).
            window.gtag('event', name, clean);
            // Route 2 (GTM mode): dataLayer custom event 'ebook_*' so
            // manual GTM triggers can be built for any reader event.
            if (IS_GTM) {
                window.dataLayer.push(Object.assign({ event: 'ebook_' + name }, clean));
            }
        },

        // ── Specific event helpers ────────────────────────────

        chapterRead(chapterId, chapterTitle) {
            this.event('chapter_read', {
                chapter_id: chapterId,
                chapter_title: chapterTitle,
                engagement_time_msec: 100
            });
        },

        readingProgress(chapterId, percent) {
            // Report 25/50/75/100 milestones only
            const milestones = [25, 50, 75, 100];
            const last = this.lastProgress[chapterId] || 0;
            for (const m of milestones) {
                if (percent >= m && last < m) {
                    this.event('reading_progress', {
                        chapter_id: chapterId,
                        progress_percent: m
                    });
                    this.lastProgress[chapterId] = m;
                    break;
                }
            }
        },

        ttsPlay(chapterId, chapterTitle) {
            this.event('tts_play', {
                chapter_id: chapterId,
                chapter_title: chapterTitle
            });
        },

        ttsPause(chapterId) {
            this.event('tts_pause', {
                chapter_id: chapterId
            });
        },

        ttsComplete(chapterId) {
            this.event('tts_complete', {
                chapter_id: chapterId
            });
        },

        shareClick(platform, chapterId) {
            this.event('share_click', {
                platform: platform,
                chapter_id: chapterId || 'none'
            });
        },

        shareComplete(platform) {
            this.event('share_complete', {
                platform: platform
            });
        },

        quizAttempt(questionNum, answer) {
            this.event('quiz_attempt', {
                question_number: questionNum,
                answer: answer
            });
        },

        actionPlanCheck(day) {
            this.event('action_plan_check', {
                day: day
            });
        },

        themeChange(theme) {
            this.event('theme_change', {
                theme: theme
            });
        },

        fontChange(font) {
            this.event('font_change', {
                font: font
            });
        },

        fontSizeChange(size) {
            this.event('font_size_change', {
                font_size: size
            });
        },

        lineHeightChange(height) {
            this.event('line_height_change', {
                line_height: height
            });
        },

        tocOpen() {
            this.event('toc_open', {});
        },

        tocNavigate(chapterId) {
            this.event('toc_navigate', {
                chapter_id: chapterId
            });
        },

        settingsOpen() {
            this.event('settings_open', {});
        },

        shareModalOpen(chapterId) {
            this.event('share_modal_open', {
                chapter_id: chapterId || 'none'
            });
        },

        externalLink(url) {
            this.event('external_link', {
                link_url: url
            });
        },

        searchOpen() {
            this.event('search_open', {});
        },

        searchPerformed(query, resultCount) {
            this.event('search', {
                search_term: String(query || '').slice(0, 60),
                result_count: resultCount
            });
        },

        resumeReading(chapterId) {
            this.event('resume_reading', {
                chapter_id: chapterId || 'none'
            });
        },

        chapterNav(direction, fromChapterId) {
            this.event('chapter_nav', {
                direction: direction,
                from_chapter: fromChapterId || 'none'
            });
        },

        printRequested() {
            this.event('print_request', {});
        },

        searchEngine() {
            // Useful to detect when site is being indexed
            this.event('site_loaded', {
                referrer: document.referrer || 'direct',
                timestamp: Date.now()
            });
        }
    };

    window.EBOOK_ANALYTICS = EBOOK_ANALYTICS;

    // Auto-init on DOMContentLoaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => EBOOK_ANALYTICS.init());
    } else {
        EBOOK_ANALYTICS.init();
    }
})();
