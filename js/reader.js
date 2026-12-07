/* ============================================================
   Reader — main controller
   - Renders chapters from EBOOK_CONTENT
   - Manages TOC sidebar, settings panel, share modal
   - Audio (TTS) playback UI
   - Reading progress, scroll spy, persistent settings
   ============================================================ */

(function () {
    const $ = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

    // ── Bengali helpers ────────────────────────────────────────
    const BN_DIGITS = { '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯' };
    const toBn = (n) => String(n).replace(/[0-9]/g, d => BN_DIGITS[d]);
    const normalizeBn = (s) => (s || '').replace(/[\u200B-\u200D\uFEFF]/g, '');
    const stripTags = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent || ''; };
    const bnReadingMinutes = (text) => Math.max(1, Math.round(normalizeBn(text).length / 190));
    const allChapterData = () => [
        ...EBOOK_CONTENT.chapters,
        EBOOK_CONTENT.interactive,
        EBOOK_CONTENT.glossary,
        EBOOK_CONTENT.resources,
        EBOOK_CONTENT.about,
    ].filter(Boolean);

    // ── State ──────────────────────────────────────────────────
    const state = {
        currentChapter: null,
        settings: {
            theme: localStorage.getItem('ebook-theme') || 'day',
            font: localStorage.getItem('ebook-font') || 'serif',
            fontSize: parseInt(localStorage.getItem('ebook-fontsize') || '17', 10),
            lineHeight: parseInt(localStorage.getItem('ebook-lineheight') || '180', 10) / 100,
        },
        audio: {
            visible: false,
            isPlaying: false,
            speed: 1.0,
        },
        read: new Set(JSON.parse(localStorage.getItem('ebook-read') || '[]')),
        lastPosition: null,
        searchResults: [],
        searchSelected: 0,
        searchQuery: '',
    };

    // ── Render book content ────────────────────────────────────
    function renderBook() {
        const root = $('#bookContent');
        const html = [];

        const renderChapter = (ch, prev, next) => {
            const epigraph = ch.epigraph
                ? `<div class="epigraph">${ch.epigraph}</div>`
                : '';
            const mins = bnReadingMinutes(ch.ttsText || '');
            const readtime = ch.ttsText
                ? `<span class="chapter-readtime"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> পড়তে ≈ ${toBn(mins)} মিনিট</span>`
                : '';
            const pager = `
<nav class="chapter-pager" aria-label="অধ্যায় নেভিগেশন">
  ${prev ? `<a href="#${prev.id}" class="pager-link pager-prev" data-target="${prev.id}"><span class="pager-dir">← পূর্ববর্তী</span><span class="pager-title">${prev.title}</span></a>` : '<span class="pager-spacer"></span>'}
  ${next ? `<a href="#${next.id}" class="pager-link pager-next" data-target="${next.id}"><span class="pager-dir">পরবর্তী →</span><span class="pager-title">${next.title}</span></a>` : '<span class="pager-spacer pager-right"></span>'}
</nav>`;
            return `
<section class="chapter" id="${ch.id}" data-chapter="${ch.id}" data-num="${ch.numLabel}">
  <div class="chapter-header">
    <span class="chapter-num">${ch.numLabel}</span>
    <h2 class="chapter-title">${ch.title}</h2>
    <p class="chapter-subtitle">${ch.subtitle}</p>
    ${readtime}
  </div>
  ${epigraph}
  <div class="chapter-body">${ch.html}</div>
  ${pager}
</section>`;
        };

        // Chapters with prev/next navigation
        const list = allChapterData();
        list.forEach((ch, i) => {
            html.push(renderChapter(ch, list[i - 1], list[i + 1]));
        });

        root.innerHTML = html.join('\n');
    }

    // ── Render TOC sidebar ─────────────────────────────────────
    function renderToc() {
        const nav = $('#tocNav');
        const html = [];
        for (const item of EBOOK_TOC) {
            if (item.section) {
                html.push(`<div class="toc-section-header">${item.section}</div>`);
            } else {
                html.push(`
<a href="#${item.id}" class="toc-item" data-target="${item.id}">
  <span class="toc-num">${item.num}</span>
  <span class="toc-text-block">
    <span class="toc-item-title">${item.title}</span>
    <span class="toc-item-sub">${item.sub}</span>
  </span>
  <span class="toc-check" data-check="${item.id}" title="পঠিত">✓</span>
</a>`);
            }
        }
        nav.innerHTML = html.join('');
        updateTocProgress();
    }

    // ── TOC read-progress ─────────────────────────────────────
    function updateTocProgress() {
        const list = allChapterData();
        const total = list.length;
        const readCount = list.filter(ch => state.read.has(ch.id)).length;
        const elCount = $('#tocReadCount');
        const elTotal = $('#tocReadTotal');
        const elFill = $('#tocProgressFill');
        if (elCount) elCount.textContent = toBn(readCount);
        if (elTotal) elTotal.textContent = toBn(total);
        if (elFill) elFill.style.width = total ? Math.round((readCount / total) * 100) + '%' : '0%';
        $$('.toc-check').forEach(el => el.classList.toggle('done', state.read.has(el.dataset.check)));
    }

    function markRead(chapterId) {
        if (!chapterId || state.read.has(chapterId)) return;
        state.read.add(chapterId);
        try { localStorage.setItem('ebook-read', JSON.stringify([...state.read])); } catch (e) {}
        updateTocProgress();
    }

    // ── Apply settings ─────────────────────────────────────────
    function applySettings() {
        document.documentElement.setAttribute('data-theme', state.settings.theme);
        document.documentElement.style.setProperty('--font-size', state.settings.fontSize + 'px');
        document.documentElement.style.setProperty('--line-height', state.settings.lineheight || state.settings.lineHeight);
        // Font family
        if (state.settings.font === 'sans') {
            document.documentElement.style.setProperty('--font-body', "'NotoSansBengali', sans-serif");
            document.documentElement.style.setProperty('--font-head', "'NotoSansBengali', sans-serif");
        } else {
            document.documentElement.style.setProperty('--font-body', "'NotoSerifBengali', serif");
            document.documentElement.style.setProperty('--font-head', "'NotoSansBengali', sans-serif");
        }
        // Update UI controls
        $('#fontSizeRange').value = state.settings.fontSize;
        $('#fontSizeValue').textContent = state.settings.fontSize + 'px';
        $('#lineHeightRange').value = Math.round(state.settings.lineHeight * 100);
        $('#lineHeightValue').textContent = state.settings.lineHeight.toFixed(2);
        $$('.theme-btn').forEach(b => b.classList.toggle('active', b.dataset.theme === state.settings.theme));
        $$('.font-btn').forEach(b => b.classList.toggle('active', b.dataset.font === state.settings.font));
    }

    // ── Sidebar / panel toggle helpers ────────────────────────
    function openToc() {
        $('#tocSidebar').classList.add('open');
        $('#tocOverlay').classList.add('visible');
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.tocOpen();
    }
    function closeToc() {
        $('#tocSidebar').classList.remove('open');
        $('#tocOverlay').classList.remove('visible');
    }
    function openSettings() {
        $('#settingsPanel').classList.add('open');
        $('#settingsOverlay').classList.add('visible');
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.settingsOpen();
    }
    function closeSettings() {
        $('#settingsPanel').classList.remove('open');
        $('#settingsOverlay').classList.remove('visible');
    }

    // ── Share modal ────────────────────────────────────────────
    function openShare(chapterId) {
        $('#shareModal').classList.add('visible');
        $('#shareLinkInput').value = chapterId
            ? `https://moniruzjaman.github.io/nursery-guidelines-2008/#${chapterId}`
            : 'https://moniruzjaman.github.io/nursery-guidelines-2008/';
        // Hide native share button if unsupported
        $('#btnNativeShare').style.display = EBOOK_SHARE.isNativeSupported() ? '' : 'none';
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.shareModalOpen(chapterId);
    }
    function closeShare() {
        $('#shareModal').classList.remove('visible');
    }

    // ── Full-text search ──────────────────────────────────────
    let searchIndex = null;
    function getSearchIndex() {
        if (searchIndex) return searchIndex;
        searchIndex = allChapterData().map(ch => ({
            id: ch.id,
            num: ch.numLabel,
            title: ch.title,
            text: normalizeBn(ch.ttsText || stripTags(ch.html)),
        }));
        return searchIndex;
    }

    function openSearch() {
        $('#searchModal').classList.add('visible');
        setTimeout(() => $('#searchInput').focus(), 50);
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.searchOpen();
    }
    function closeSearch() {
        $('#searchModal').classList.remove('visible');
    }

    function doSearch(query) {
        const q = normalizeBn(query).trim();
        if (q.length < 2) return [];
        const results = [];
        for (const item of getSearchIndex()) {
            const inTitle = normalizeBn(item.title).indexOf(q) !== -1;
            const hay = item.text;
            const matches = [];
            let idx = 0;
            while (matches.length < 4) {
                const found = hay.indexOf(q, idx);
                if (found === -1) break;
                matches.push(found);
                idx = found + q.length;
            }
            if (!inTitle && matches.length === 0) continue;
            const first = matches.length ? matches[0] : 0;
            const start = Math.max(0, first - 55);
            const end = Math.min(hay.length, first + q.length + 75);
            const snippet = (start > 0 ? '…' : '') + hay.slice(start, end) + (end < hay.length ? '…' : '');
            results.push({
                id: item.id,
                num: item.num,
                title: item.title,
                snippet,
                hits: matches.length + (inTitle ? 1 : 0),
                inTitle,
            });
        }
        results.sort((a, b) => (b.inTitle - a.inTitle) || (b.hits - a.hits));
        return results.slice(0, 30);
    }

    function renderSearchResults(query) {
        const box = $('#searchResults');
        const q = normalizeBn(query).trim();
        state.searchQuery = q;
        if (q.length < 2) {
            state.searchResults = [];
            box.innerHTML = '<div class="search-empty">কমপক্ষে ২ অক্ষর লিখুন — সম্পূর্ণ বইয়ের পাঠ্যে মিল খোঁজা হবে।</div>';
            return;
        }
        state.searchResults = doSearch(query);
        state.searchSelected = 0;
        if (!state.searchResults.length) {
            box.innerHTML = `<div class="search-empty">"${q.replace(/</g, '&lt;')}" — কোনো মিল পাওয়া যায়নি। অন্য শব্দ দিয়ে চেষ্টা করুন।</div>`;
            return;
        }
        box.innerHTML = state.searchResults.map((r, i) => `
<button class="search-result${i === 0 ? ' selected' : ''}" data-index="${i}">
  <span class="search-result-loc">${r.num} · ${r.title}</span>
  <span class="search-result-snippet">${r.snippet.replace(/</g, '&lt;')}</span>
</button>`).join('');
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.searchPerformed(q, state.searchResults.length);
    }

    function clearSearchMarks() {
        $$('mark.search-hit').forEach(m => {
            const parent = m.parentNode;
            if (!parent) return;
            parent.replaceChild(document.createTextNode(m.textContent), m);
            parent.normalize();
        });
    }

    function jumpToResult(index) {
        const r = state.searchResults[index];
        if (!r) return;
        const sec = document.getElementById(r.id);
        if (!sec) return;
        closeSearch();
        clearSearchMarks();
        sec.scrollIntoView({ behavior: 'smooth' });
        history.replaceState(null, '', '#' + r.id);
        // Best-effort: wrap the first textual matches inside the chapter
        const q = state.searchQuery;
        if (!q) return;
        try {
            const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT, null);
            let node, wrapped = 0;
            while ((node = walker.nextNode()) && wrapped < 2) {
                const raw = node.nodeValue;
                const pos = raw.indexOf(q);
                if (pos === -1) continue;
                const range = document.createRange();
                range.setStart(node, pos);
                range.setEnd(node, pos + q.length);
                const mark = document.createElement('mark');
                mark.className = 'search-hit';
                try { range.surroundContents(mark); wrapped++; } catch (e) { break; }
            }
            if (wrapped) {
                const first = $('mark.search-hit');
                if (first) setTimeout(() => first.scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
            }
        } catch (e) { /* highlighting is best-effort */ }
    }

    // ── Resume reading ────────────────────────────────────────
    let posDebounce;
    function savePositionDebounced() {
        clearTimeout(posDebounce);
        posDebounce = setTimeout(() => {
            if (state.currentChapter && state.currentChapter !== 'hero') {
                try {
                    localStorage.setItem('ebook-position', JSON.stringify({
                        id: state.currentChapter,
                        y: Math.round(window.scrollY),
                    }));
                } catch (e) {}
            }
        }, 1500);
    }

    function restorePosition() {
        let pos = null;
        try { pos = JSON.parse(localStorage.getItem('ebook-position') || 'null'); } catch (e) {}
        if (!pos || !pos.id || (pos.y || 0) < 500) return;
        if (!document.getElementById(pos.id)) return;
        const ch = allChapterData().find(c => c.id === pos.id);
        if (!ch) return;
        state.lastPosition = pos;
        const btn = $('#btnHeroResume');
        if (!btn) return;
        btn.hidden = false;
        btn.dataset.target = pos.id;
        btn.dataset.y = pos.y;
        $('#btnHeroResumeLabel').textContent = `পড়া চালিয়ে যান — ${ch.numLabel ? ch.numLabel + ' · ' : ''}${ch.title}`;
    }

    function navigateChapter(dir) {
        const list = allChapterData();
        let fromId = state.currentChapter || 'hero';
        if (!state.currentChapter || state.currentChapter === 'hero') {
            const target = dir > 0 ? list[0] : null;
            if (target) {
                document.getElementById(target.id)?.scrollIntoView({ behavior: 'smooth' });
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.chapterNav(dir > 0 ? 'next' : 'prev', 'hero');
            }
            return;
        }
        const i = list.findIndex(c => c.id === state.currentChapter);
        const target = list[i + dir];
        if (target) {
            document.getElementById(target.id)?.scrollIntoView({ behavior: 'smooth' });
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.chapterNav(dir > 0 ? 'next' : 'prev', fromId);
        }
    }

    // ── Audio (TTS) UI ─────────────────────────────────────────
    function showAudioBar() {
        $('#audioBar').classList.add('visible');
        document.body.classList.add('audio-visible');
        state.audio.visible = true;
    }
    function hideAudioBar() {
        $('#audioBar').classList.remove('visible');
        document.body.classList.remove('audio-visible');
        state.audio.visible = false;
    }
    function setAudioPlayIcon(playing) {
        const icon = $('#audioPlayIcon');
        if (playing) {
            // Pause icon
            icon.innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
        } else {
            // Play icon
            icon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"/>';
        }
    }
    function updateAudioProgress(pct) {
        $('#audioProgressFill').style.width = pct + '%';
    }

    function startChapterAudio(chapterId) {
        // Find chapter
        const all = [
            ...EBOOK_CONTENT.chapters,
            EBOOK_CONTENT.interactive,
            EBOOK_CONTENT.glossary,
            EBOOK_CONTENT.resources,
            EBOOK_CONTENT.about,
        ];
        const ch = all.find(c => c.id === chapterId);
        if (!ch || !ch.ttsText) {
            alert('এই অধ্যায়ের জন্য অডিও উপলব্ধ নেই।');
            return;
        }

        if (!EBOOK_TTS.init()) {
            alert('আপনার ব্রাউজারে Speech Synthesis সাপোর্ট নেই। অডিও ফিচার ব্যবহার করা যাবে না।');
            return;
        }

        // If same chapter and playing, toggle pause/resume
        if (state.audio.isPlaying && EBOOK_TTS.currentChapter === chapterId) {
            if (EBOOK_TTS.isPaused) {
                EBOOK_TTS.resume();
                setAudioPlayIcon(true);
            } else {
                EBOOK_TTS.pause();
                setAudioPlayIcon(false);
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.ttsPause(chapterId);
            }
            return;
        }

        // Stop any previous
        EBOOK_TTS.stop();

        // Show audio bar with chapter title
        $('#audioTitle').textContent = ch.title;
        showAudioBar();
        setAudioPlayIcon(true);
        state.audio.isPlaying = true;

        // Wire callbacks
        EBOOK_TTS.onProgress = (info) => {
            updateAudioProgress(info.progress);
        };
        EBOOK_TTS.onEnd = (cid) => {
            setAudioPlayIcon(false);
            state.audio.isPlaying = false;
            updateAudioProgress(100);
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.ttsComplete(cid);
            setTimeout(() => {
                if (EBOOK_TTS.currentChapter === cid) {
                    updateAudioProgress(0);
                }
            }, 1500);
        };

        EBOOK_TTS.play(chapterId, ch.ttsText, { speed: state.audio.speed });
        if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.ttsPlay(chapterId, ch.title);
    }

    function stopAudio() {
        EBOOK_TTS.stop();
        setAudioPlayIcon(false);
        state.audio.isPlaying = false;
        updateAudioProgress(0);
        hideAudioBar();
    }

    // ── Progress bar + scroll spy ──────────────────────────────
    function onScroll() {
        // Progress
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        const pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
        $('#progressBar').style.width = Math.min(100, pct) + '%';

        // Back-to-top visibility
        const fabTop = $('#fabTop');
        if (fabTop) fabTop.classList.toggle('visible', scrollTop > 900);

        // Scroll spy — find current chapter
        const chapters = $$('section.chapter, section.hero');
        let current = null;
        for (const ch of chapters) {
            const rect = ch.getBoundingClientRect();
            if (rect.top < window.innerHeight * 0.35) {
                current = ch;
            } else {
                break;
            }
        }
        if (current && current.id !== state.currentChapter) {
            const prevChapter = state.currentChapter;
            state.currentChapter = current.id;
            updateActiveToc(current.id);
            // Update topbar title
            const data = current.dataset;
            if (data && data.num) {
                $('#topbarChapter').textContent = data.num + ' · ' + (current.querySelector('.chapter-title')?.textContent || '');
            } else if (current.id === 'hero') {
                $('#topbarChapter').textContent = EBOOK_CONTENT.subtitle;
            }
            // Analytics: chapter_read event when entering a chapter
            if (current.id !== 'hero' && current.id !== prevChapter) {
                const chTitle = current.querySelector('.chapter-title')?.textContent || current.id;
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.chapterRead(current.id, chTitle);
            }
        }
        // Analytics: reading progress (per chapter, milestone-based)
        if (state.currentChapter && state.currentChapter !== 'hero') {
            const cur = document.getElementById(state.currentChapter);
            if (cur) {
                const rect = cur.getBoundingClientRect();
                const chHeight = cur.offsetHeight;
                if (chHeight > 0) {
                    // % of chapter that has been scrolled past
                    const scrolledInCh = Math.max(0, -rect.top);
                    const visiblePortion = Math.min(chHeight, window.innerHeight - rect.top);
                    const progress = Math.min(100, Math.max(0, (scrolledInCh / (chHeight + window.innerHeight * 0.5)) * 100));
                    if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.readingProgress(state.currentChapter, progress);
                }
                // Mark chapter as read once fully scrolled past
                if (cur.getBoundingClientRect().bottom < window.innerHeight * 0.9) {
                    markRead(state.currentChapter);
                }
            }
        }
        savePositionDebounced();
    }

    function updateActiveToc(chapterId) {
        $$('.toc-item').forEach(item => {
            item.classList.toggle('active', item.dataset.target === chapterId);
        });
        // Auto-scroll TOC to active item
        const active = $('.toc-item.active');
        if (active) {
            const nav = $('#tocNav');
            const navRect = nav.getBoundingClientRect();
            const itemRect = active.getBoundingClientRect();
            if (itemRect.top < navRect.top || itemRect.bottom > navRect.bottom) {
                active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }

    // ── Event wiring ───────────────────────────────────────────
    function wireEvents() {
        // Topbar
        $('#btnToc').addEventListener('click', openToc);
        $('#btnCloseToc').addEventListener('click', closeToc);
        $('#tocOverlay').addEventListener('click', closeToc);

        $('#btnSettings').addEventListener('click', openSettings);
        $('#btnCloseSettings').addEventListener('click', closeSettings);
        $('#settingsOverlay').addEventListener('click', closeSettings);

        $('#btnShare').addEventListener('click', () => openShare(state.currentChapter));
        $('#fabShare').addEventListener('click', () => openShare(state.currentChapter));
        $('#btnCloseShare').addEventListener('click', closeShare);
        $('#shareModal').addEventListener('click', (e) => {
            if (e.target.id === 'shareModal') closeShare();
        });

        // Search modal
        $('#btnSearch').addEventListener('click', openSearch);
        $('#btnCloseSearch').addEventListener('click', closeSearch);
        $('#searchInput').addEventListener('input', (e) => renderSearchResults(e.target.value));
        $('#searchInput').addEventListener('keydown', (e) => {
            const items = $$('.search-result');
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!items.length) return;
                state.searchSelected = e.key === 'ArrowDown'
                    ? Math.min(items.length - 1, state.searchSelected + 1)
                    : Math.max(0, state.searchSelected - 1);
                items.forEach(el => el.classList.toggle('selected', +el.dataset.index === state.searchSelected));
                items[state.searchSelected]?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (items.length) jumpToResult(state.searchSelected);
            }
        });
        $('#searchModal').addEventListener('click', (e) => {
            if (e.target.id === 'searchModal') { closeSearch(); return; }
            const res = e.target.closest('.search-result');
            if (res) jumpToResult(+res.dataset.index);
        });

        // Resume reading / print / back-to-top
        $('#btnHeroResume').addEventListener('click', (e) => {
            const btn = e.currentTarget;
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.resumeReading(btn.dataset.target);
            window.scrollTo({ top: parseInt(btn.dataset.y || '0', 10), behavior: 'smooth' });
        });
        $('#btnPrint').addEventListener('click', () => {
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.printRequested();
            window.print();
        });
        $('#fabTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

        $('#btnAudio').addEventListener('click', () => {
            if (state.currentChapter && state.currentChapter !== 'hero') {
                startChapterAudio(state.currentChapter);
            } else {
                // Start chapter 1 if at hero
                startChapterAudio('ch1');
                // Scroll to ch1
                document.getElementById('ch1')?.scrollIntoView({ behavior: 'smooth' });
            }
        });

        // Audio bar controls
        $('#audioPlay').addEventListener('click', () => {
            if (state.audio.isPlaying) {
                if (EBOOK_TTS.isPaused) {
                    EBOOK_TTS.resume();
                    setAudioPlayIcon(true);
                } else {
                    EBOOK_TTS.pause();
                    setAudioPlayIcon(false);
                }
            } else if (EBOOK_TTS.currentChapter) {
                EBOOK_TTS.resume();
                setAudioPlayIcon(true);
            }
        });
        $('#audioStop').addEventListener('click', stopAudio);
        $('#audioSpeed').addEventListener('change', (e) => {
            state.audio.speed = parseFloat(e.target.value);
            EBOOK_TTS.setSpeed(state.audio.speed);
        });
        $('#audioProgress').addEventListener('click', (e) => {
            // Visual feedback only — Web Speech API doesn't support seek
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = ((e.clientX - rect.left) / rect.width) * 100;
            updateAudioProgress(pct);
        });

        // Share buttons
        $$('.share-btn[data-share]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const platform = btn.dataset.share;
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.shareClick(platform, state.currentChapter);
                if (platform === 'copy') {
                    const ok = await EBOOK_SHARE.copyLink();
                    btn.querySelector('span').textContent = ok ? 'কপি হয়েছে!' : 'ব্যর্থ';
                    setTimeout(() => btn.querySelector('span').textContent = 'লিঙ্ক কপি', 1500);
                    if (ok && window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.shareComplete(platform);
                } else {
                    await EBOOK_SHARE.share(platform, { chapter: state.currentChapter });
                    if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.shareComplete(platform);
                }
            });
        });
        $('#btnCopyLink').addEventListener('click', async () => {
            const ok = await EBOOK_SHARE.copyLink();
            $('#btnCopyLink').textContent = ok ? '✓ কপি হয়েছে' : '✗ ব্যর্থ';
            setTimeout(() => $('#btnCopyLink').textContent = 'কপি', 1500);
            if (ok && window.EBOOK_ANALYTICS) {
                EBOOK_ANALYTICS.shareClick('copy', state.currentChapter);
                EBOOK_ANALYTICS.shareComplete('copy');
            }
        });

        // Hero buttons
        $('#btnHeroStart').addEventListener('click', () => {
            document.getElementById('ch1')?.scrollIntoView({ behavior: 'smooth' });
            closeToc();
        });
        $('#btnHeroListen').addEventListener('click', () => {
            startChapterAudio('ch1');
            document.getElementById('ch1')?.scrollIntoView({ behavior: 'smooth' });
        });
        $('#btnHeroShare').addEventListener('click', () => openShare(null));
        $('#btnStartReading').addEventListener('click', () => {
            closeToc();
            document.getElementById('ch1')?.scrollIntoView({ behavior: 'smooth' });
        });

        // End buttons
        $('#btnEndShare').addEventListener('click', () => openShare(null));
        $('#btnEndRestart').addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        // Settings: theme
        $$('.theme-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const newTheme = btn.dataset.theme;
                const changed = newTheme !== state.settings.theme;
                state.settings.theme = newTheme;
                localStorage.setItem('ebook-theme', state.settings.theme);
                applySettings();
                if (changed && window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.themeChange(newTheme);
            });
        });
        // Settings: font
        $$('.font-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const newFont = btn.dataset.font;
                const changed = newFont !== state.settings.font;
                state.settings.font = newFont;
                localStorage.setItem('ebook-font', state.settings.font);
                applySettings();
                if (changed && window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.fontChange(newFont);
            });
        });
        // Settings: font size
        let fontSizeDebounce;
        $('#fontSizeRange').addEventListener('input', (e) => {
            state.settings.fontSize = parseInt(e.target.value, 10);
            localStorage.setItem('ebook-fontsize', state.settings.fontSize);
            applySettings();
            // Debounce analytics to avoid spamming while dragging
            clearTimeout(fontSizeDebounce);
            fontSizeDebounce = setTimeout(() => {
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.fontSizeChange(state.settings.fontSize);
            }, 800);
        });
        $('#btnFontInc').addEventListener('click', () => {
            state.settings.fontSize = Math.min(24, state.settings.fontSize + 1);
            localStorage.setItem('ebook-fontsize', state.settings.fontSize);
            applySettings();
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.fontSizeChange(state.settings.fontSize);
        });
        $('#btnFontDec').addEventListener('click', () => {
            state.settings.fontSize = Math.max(14, state.settings.fontSize - 1);
            localStorage.setItem('ebook-fontsize', state.settings.fontSize);
            applySettings();
            if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.fontSizeChange(state.settings.fontSize);
        });
        // Settings: line height
        let lineHtDebounce;
        $('#lineHeightRange').addEventListener('input', (e) => {
            state.settings.lineHeight = parseInt(e.target.value, 10) / 100;
            localStorage.setItem('ebook-lineheight', e.target.value);
            applySettings();
            clearTimeout(lineHtDebounce);
            lineHtDebounce = setTimeout(() => {
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.lineHeightChange(state.settings.lineHeight);
            }, 800);
        });

        // Chapter pager clicks
        document.addEventListener('click', (e) => {
            const pager = e.target.closest('.pager-link');
            if (pager) {
                e.preventDefault();
                const target = pager.dataset.target;
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.chapterNav(pager.classList.contains('pager-next') ? 'next' : 'prev', state.currentChapter);
                setTimeout(() => {
                    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
                    history.replaceState(null, '', '#' + target);
                }, 150);
            }
        });

        // TOC item clicks (smooth scroll + close sidebar)
        document.addEventListener('click', (e) => {
            const tocItem = e.target.closest('.toc-item');
            if (tocItem) {
                e.preventDefault();
                const target = tocItem.dataset.target;
                closeToc();
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.tocNavigate(target);
                setTimeout(() => {
                    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
                    history.replaceState(null, '', '#' + target);
                }, 200);
            }
        });

        // Track external link clicks (in Resources / About sections)
        document.addEventListener('click', (e) => {
            const a = e.target.closest('a[href^="http"]');
            if (a && a.href && !a.href.includes('moniruzjaman.github.io')) {
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.externalLink(a.href);
            }
        });

        // Track action plan checkbox clicks
        document.addEventListener('click', (e) => {
            const checkCell = e.target.closest('.action-row .check');
            if (checkCell) {
                const row = checkCell.closest('.action-row');
                const day = row?.querySelector('.day')?.textContent || 'unknown';
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.actionPlanCheck(day);
            }
        });

        // Track quiz option clicks
        document.addEventListener('click', (e) => {
            const opt = e.target.closest('.quiz-options li');
            if (opt) {
                const question = opt.closest('.quiz-question');
                const qNum = question?.querySelector('.qlabel')?.textContent?.match(/\d+/)?.[0] || '0';
                const answer = opt.textContent.trim().slice(0, 80);
                if (window.EBOOK_ANALYTICS) EBOOK_ANALYTICS.quizAttempt(qNum, answer);
            }
        });

        // Scroll
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            // Ctrl/Cmd+K — search (works even while focus is in an input)
            if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
                e.preventDefault();
                if ($('#searchModal').classList.contains('visible')) closeSearch();
                else openSearch();
                return;
            }
            // Escape — close whichever overlay is open, even inside inputs
            if (e.key === 'Escape') {
                if ($('#searchModal').classList.contains('visible')) { closeSearch(); return; }
                if ($('#shareModal').classList.contains('visible')) { closeShare(); return; }
                if ($('#tocSidebar').classList.contains('open')) { closeToc(); return; }
                if ($('#settingsPanel').classList.contains('open')) { closeSettings(); return; }
            }
            // Ignore when typing in inputs
            if (e.target.matches('input, textarea, select')) return;
            // '/' — quick open search
            if (e.key === '/' && !$('#searchModal').classList.contains('visible')) {
                e.preventDefault();
                openSearch();
                return;
            }
            switch (e.key) {
                case 'm':
                case 'M':
                    if (!$('#tocSidebar').classList.contains('open')) openToc();
                    else closeToc();
                    break;
                case 's':
                case 'S':
                    if (!$('#settingsPanel').classList.contains('open')) openSettings();
                    else closeSettings();
                    break;
                case 't':
                case 'T':
                    if (state.currentChapter && state.currentChapter !== 'hero') {
                        startChapterAudio(state.currentChapter);
                    }
                    break;
                case 'ArrowRight':
                    navigateChapter(1);
                    break;
                case 'ArrowLeft':
                    navigateChapter(-1);
                    break;
            }
        });
    }

    // ── Init ───────────────────────────────────────────────────
    function init() {
        renderBook();
        renderToc();
        applySettings();
        wireEvents();
        restorePosition();
        onScroll();

        // Open chapter from URL hash
        const hash = window.location.hash.slice(1);
        if (hash) {
            setTimeout(() => {
                document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
            }, 400);
        }

        // Pre-warm TTS voices
        if (window.EBOOK_TTS) EBOOK_TTS.init();

        console.log('%c📖 নার্সারি আইন, ২০০৮ — ই-বুক পাঠক', 'color:#145A32;font-weight:bold;font-size:14px');
        console.log('Shortcuts: M=সূচিপত্র · S=সেটিংস · T=শুনুন · Ctrl+K=খুঁজুন · ←→=অধ্যায় · Esc=বন্ধ');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
