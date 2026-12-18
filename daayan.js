'use strict';

/**
 * DAAYAN बंधन — Interactive Book Experience
 * Handles: dual-edition toggle (Myth / Realistic), persistent reading state
 *          (active version, font scale, per-version scroll position),
 *          slide-out table-of-contents drawer, side chapter dots, particles,
 *          and keyboard navigation.
 */

document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = 'devluz_daayan_v1';
  const MIN_FONT_SCALE = 0.85;
  const MAX_FONT_SCALE = 1.33;
  const FONT_STEP = 0.08;

  // ═══════════════════════════════════════════════
  //  REFERENCES
  // ═══════════════════════════════════════════════

  const body = document.body;
  const root = document.documentElement;
  const toggle = document.getElementById('version-toggle');
  const labelMyth = document.getElementById('label-myth');
  const labelRealistic = document.getElementById('label-realistic');
  const mythContent = document.getElementById('myth-content');
  const realisticContent = document.getElementById('realistic-content');
  const progressBar = document.getElementById('reading-progress');
  const readingPercent = document.getElementById('reading-percent');
  const chapterNav = document.getElementById('chapter-nav');
  const particlesContainer = document.getElementById('particles-container');
  const versionHint = document.getElementById('cover-version-hint');
  const coverMeta = document.getElementById('cover-meta');
  const bookCover = document.getElementById('book-cover');
  const scrollHint = document.getElementById('scroll-hint');
  const resumePill = document.getElementById('resume-pill');

  const drawerToggle = document.getElementById('drawer-toggle');
  const drawerClose = document.getElementById('drawer-close');
  const drawer = document.getElementById('chapter-drawer');
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const drawerList = document.getElementById('drawer-list');
  const drawerEdition = document.getElementById('drawer-edition');

  const fontDec = document.getElementById('font-dec');
  const fontInc = document.getElementById('font-inc');

  // ═══════════════════════════════════════════════
  //  STATE & PERSISTENCE
  // ═══════════════════════════════════════════════

  function loadState() {
    const fallback = {
      version: 'myth',
      fontScale: 1,
      scroll: { myth: 0, realistic: 0 },
    };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        version: parsed.version === 'realistic' ? 'realistic' : 'myth',
        fontScale:
          typeof parsed.fontScale === 'number'
            ? Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, parsed.fontScale))
            : 1,
        scroll: {
          myth: Number(parsed.scroll?.myth) || 0,
          realistic: Number(parsed.scroll?.realistic) || 0,
        },
      };
    } catch {
      return fallback;
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
  }

  const state = loadState();
  let currentVersion = state.version;
  let isToggling = false;
  let particles = [];
  let ticking = false;
  let scrollSaveTimer = null;

  function resolveInitialVersion() {
    const hash = window.location.hash.toLowerCase();
    if (hash === '#realistic' || hash.startsWith('#real-')) return 'realistic';
    if (hash === '#myth' || hash.startsWith('#myth-')) return 'myth';
    return state.version;
  }

  // ═══════════════════════════════════════════════
  //  FONT SCALE CONTROLS
  // ═══════════════════════════════════════════════

  function applyFontScale(scale) {
    const clamped = Math.round(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, scale)) * 100) / 100;
    state.fontScale = clamped;
    root.style.setProperty('--reader-scale', String(clamped));
    if (fontDec) fontDec.disabled = clamped <= MIN_FONT_SCALE + 0.01;
    if (fontInc) fontInc.disabled = clamped >= MAX_FONT_SCALE - 0.01;
    saveState();
  }

  if (fontDec) {
    fontDec.addEventListener('click', () => applyFontScale(state.fontScale - FONT_STEP));
  }
  if (fontInc) {
    fontInc.addEventListener('click', () => applyFontScale(state.fontScale + FONT_STEP));
  }

  // ═══════════════════════════════════════════════
  //  VERSION THEME & EDITION SWITCHING
  // ═══════════════════════════════════════════════

  function applyVersionChrome(version) {
    body.setAttribute('data-version', version);
    labelMyth.classList.toggle('active', version === 'myth');
    labelRealistic.classList.toggle('active', version === 'realistic');
    toggle.setAttribute('aria-checked', version === 'realistic' ? 'true' : 'false');

    const label = version === 'myth' ? 'Myth Version' : 'Realistic Version';
    if (versionHint) versionHint.textContent = `Currently Reading: ${label}`;
    if (drawerEdition) drawerEdition.textContent = label;
  }

  function setParticlesFor(version) {
    if (version === 'myth') {
      createParticles();
      particlesContainer.style.opacity = '1';
    } else {
      destroyParticles();
      particlesContainer.style.opacity = '0';
    }
  }

  function getContentTop() {
    return bookCover ? Math.max(0, bookCover.offsetHeight - 60) : 0;
  }

  function setVersion(version) {
    if (isToggling || version === currentVersion) return;
    isToggling = true;

    // Persist scroll depth before leaving the active version
    state.scroll[currentVersion] = Math.max(0, Math.round(window.scrollY));
    currentVersion = version;
    state.version = version;
    saveState();

    applyVersionChrome(version);

    const outgoing = version === 'myth' ? realisticContent : mythContent;
    const incoming = version === 'myth' ? mythContent : realisticContent;

    outgoing.classList.add('fade-out');

    setTimeout(() => {
      outgoing.style.display = 'none';
      outgoing.classList.remove('fade-out');

      incoming.style.display = 'block';
      incoming.classList.add('fade-out');
      void incoming.offsetHeight;

      incoming.classList.remove('fade-out');
      incoming.classList.add('fade-in');

      buildNavigation();
      setParticlesFor(version);

      const contentTop = getContentTop();
      const savedY = state.scroll[version] || 0;
      const targetY = savedY > contentTop + 120 ? savedY : contentTop;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
      updateResumePill();

      setTimeout(() => {
        incoming.classList.remove('fade-in');
        updateProgress();
        updateActiveChapter();
        isToggling = false;
      }, 450);
    }, 350);
  }

  toggle.addEventListener('click', () => {
    setVersion(currentVersion === 'myth' ? 'realistic' : 'myth');
  });

  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setVersion(currentVersion === 'myth' ? 'realistic' : 'myth');
    }
  });

  labelMyth.addEventListener('click', () => setVersion('myth'));
  labelRealistic.addEventListener('click', () => setVersion('realistic'));

  // ═══════════════════════════════════════════════
  //  CHAPTER DRAWER
  // ═══════════════════════════════════════════════

  function isDrawerOpen() {
    return drawer && drawer.classList.contains('open');
  }

  function openDrawer() {
    if (!drawer || !drawerBackdrop) return;
    drawer.classList.add('open');
    drawerBackdrop.classList.add('open');
    body.classList.add('drawer-open');
    if (drawerToggle) drawerToggle.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer() {
    if (!drawer || !drawerBackdrop) return;
    drawer.classList.remove('open');
    drawerBackdrop.classList.remove('open');
    body.classList.remove('drawer-open');
    if (drawerToggle) drawerToggle.setAttribute('aria-expanded', 'false');
  }

  if (drawerToggle) {
    drawerToggle.addEventListener('click', () => {
      if (isDrawerOpen()) closeDrawer();
      else openDrawer();
    });
  }
  if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
  if (drawerBackdrop) drawerBackdrop.addEventListener('click', closeDrawer);

  // ═══════════════════════════════════════════════
  //  READING PROGRESS & NAVIGATION
  // ═══════════════════════════════════════════════

  function updateProgress() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const percent = docHeight > 0 ? Math.min(Math.round((scrollTop / docHeight) * 100), 100) : 0;

    progressBar.style.width = `${percent}%`;
    if (readingPercent) {
      readingPercent.textContent = `${percent}%`;
    }
  }

  let chapterElements = [];

  function scrollToTarget(el) {
    if (!el) return;
    const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 72);
    window.scrollTo({ top, behavior: 'smooth' });
  }

  function buildNavigation() {
    chapterNav.innerHTML = '';
    if (drawerList) drawerList.innerHTML = '';
    chapterElements = [];

    const activeContent = currentVersion === 'myth' ? mythContent : realisticContent;
    const sections = activeContent.querySelectorAll('.book-section');

    sections.forEach((section, index) => {
      const tocLabel =
        section.getAttribute('data-toc-label') ||
        section.querySelector('.chapter-heading, .section-label')?.textContent ||
        `Section ${index + 1}`;
      const tocSub = section.getAttribute('data-toc-sub') || '';

      // Desktop dot rail
      const dot = document.createElement('div');
      dot.className = 'chapter-nav-dot';
      dot.setAttribute('data-index', String(index));

      const label = document.createElement('span');
      label.className = 'dot-label';
      label.textContent = tocLabel;
      dot.appendChild(label);
      dot.addEventListener('click', () => scrollToTarget(section));
      chapterNav.appendChild(dot);

      // Drawer entry
      let drawerBtn = null;
      if (drawerList) {
        drawerBtn = document.createElement('button');
        drawerBtn.type = 'button';
        drawerBtn.className = 'drawer-section-link';

        const titleSpan = document.createElement('span');
        titleSpan.className = 'drawer-sec-title';
        titleSpan.textContent = tocLabel;
        drawerBtn.appendChild(titleSpan);

        if (tocSub) {
          const subSpan = document.createElement('span');
          subSpan.className = 'drawer-sec-sub';
          subSpan.textContent = tocSub;
          drawerBtn.appendChild(subSpan);
        }

        drawerBtn.addEventListener('click', () => {
          closeDrawer();
          scrollToTarget(section);
        });
        drawerList.appendChild(drawerBtn);

        const subHeadings = section.querySelectorAll('.sub-section-heading');
        if (subHeadings.length > 0) {
          const subList = document.createElement('div');
          subList.className = 'drawer-sublist';
          subHeadings.forEach((sub) => {
            const subBtn = document.createElement('button');
            subBtn.type = 'button';
            subBtn.className = 'drawer-sub-link';
            subBtn.textContent = sub.getAttribute('data-sub-label') || sub.textContent;
            subBtn.addEventListener('click', () => {
              closeDrawer();
              scrollToTarget(sub);
            });
            subList.appendChild(subBtn);
          });
          drawerList.appendChild(subList);
        }
      }

      chapterElements.push({ dot, drawerBtn, section });
    });
  }

  function updateActiveChapter() {
    const scrollPos = window.scrollY + 200;

    let activeIndex = -1;
    chapterElements.forEach((item, index) => {
      if (item.section.offsetTop <= scrollPos) {
        activeIndex = index;
      }
    });

    chapterElements.forEach((item, index) => {
      const isActive = index === activeIndex;
      item.dot.classList.toggle('active', isActive);
      if (item.drawerBtn) {
        item.drawerBtn.classList.toggle('active', isActive);
      }
    });
  }

  function updateChapterNavVisibility() {
    const scrollPos = window.scrollY;
    const coverHeight = bookCover ? bookCover.offsetHeight : window.innerHeight;
    chapterNav.classList.toggle('visible', scrollPos > coverHeight * 0.6);
  }

  function scheduleScrollSave() {
    if (isToggling) return;
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => {
      state.scroll[currentVersion] = Math.max(0, Math.round(window.scrollY));
      saveState();
      updateResumePill();
    }, 250);
  }

  function updateResumePill() {
    if (!resumePill) return;
    const savedY = state.scroll[currentVersion] || 0;
    const minThreshold = getContentTop() + 200;
    if (savedY > minThreshold) {
      resumePill.hidden = false;
    } else {
      resumePill.hidden = true;
    }
  }

  if (resumePill) {
    resumePill.addEventListener('click', () => {
      const savedY = state.scroll[currentVersion] || 0;
      if (savedY > 0) {
        window.scrollTo({ top: savedY, behavior: 'smooth' });
      }
    });
  }

  if (scrollHint) {
    scrollHint.addEventListener('click', () => {
      window.scrollTo({ top: getContentTop(), behavior: 'smooth' });
    });
  }

  function onScroll() {
    scheduleScrollSave();
    if (!ticking) {
      requestAnimationFrame(() => {
        updateProgress();
        updateActiveChapter();
        updateChapterNavVisibility();
        ticking = false;
      });
      ticking = true;
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });

  // ═══════════════════════════════════════════════
  //  ATMOSPHERIC PARTICLES (Myth Version)
  // ═══════════════════════════════════════════════

  function createParticles() {
    destroyParticles();

    const count = 25;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'particle';

      const size = Math.random() * 2 + 1;
      const left = Math.random() * 100;
      const delay = Math.random() * 15;
      const duration = Math.random() * 15 + 12;
      const drift = (Math.random() - 0.5) * 60;

      p.style.cssText = `
        width: ${size}px;
        height: ${size}px;
        left: ${left}%;
        bottom: -10px;
        animation-duration: ${duration}s;
        animation-delay: ${delay}s;
        --drift: ${drift}px;
      `;
      p.style.animationName = 'particleFloat';

      particlesContainer.appendChild(p);
      particles.push(p);
    }
  }

  function destroyParticles() {
    particles.forEach((p) => p.remove());
    particles = [];
  }

  // ═══════════════════════════════════════════════
  //  PAGE ENTER ANIMATION
  // ═══════════════════════════════════════════════

  function playEnterAnimation() {
    const elements = [
      { el: document.getElementById('cover-title'), delay: 200 },
      { el: document.getElementById('cover-subtitle'), delay: 500 },
      { el: document.getElementById('cover-english'), delay: 750 },
      { el: document.getElementById('cover-ornament'), delay: 1000 },
      { el: document.getElementById('cover-author'), delay: 1200 },
      { el: versionHint, delay: 1450 },
      { el: coverMeta, delay: 1650 },
    ];

    elements.forEach(({ el, delay }) => {
      if (!el) return;
      setTimeout(() => {
        el.classList.add('animate-in');
      }, delay);
    });

    if (scrollHint) {
      setTimeout(() => {
        scrollHint.style.opacity = '1';
      }, 1900);
    }
  }

  // ═══════════════════════════════════════════════
  //  KEYBOARD NAVIGATION
  // ═══════════════════════════════════════════════

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isDrawerOpen()) {
        closeDrawer();
        if (drawerToggle) drawerToggle.focus();
        return;
      }
      window.location.href = 'index.html';
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (isDrawerOpen()) return;
      e.preventDefault();
      navigateChapter(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  function navigateChapter(direction) {
    if (chapterElements.length === 0) return;

    const scrollPos = window.scrollY + 200;
    let currentIndex = -1;

    chapterElements.forEach((item, index) => {
      if (item.section.offsetTop <= scrollPos) {
        currentIndex = index;
      }
    });

    const targetIndex = Math.max(
      0,
      Math.min(currentIndex + direction, chapterElements.length - 1)
    );
    scrollToTarget(chapterElements[targetIndex].section);
  }

  // ═══════════════════════════════════════════════
  //  INITIALIZATION
  // ═══════════════════════════════════════════════

  currentVersion = resolveInitialVersion();
  state.version = currentVersion;

  applyFontScale(state.fontScale);
  applyVersionChrome(currentVersion);

  mythContent.style.display = currentVersion === 'myth' ? 'block' : 'none';
  realisticContent.style.display = currentVersion === 'realistic' ? 'block' : 'none';

  buildNavigation();
  setParticlesFor(currentVersion);
  updateProgress();
  updateActiveChapter();
  updateChapterNavVisibility();
  updateResumePill();
  playEnterAnimation();

  // Honour deep links (e.g. daayan.html#myth-ch-3 or #real-s-2-2)
  if (window.location.hash && window.location.hash.length > 1) {
    const hashTarget = document.querySelector(window.location.hash);
    if (hashTarget && (hashTarget.closest('#myth-content') || hashTarget.closest('#realistic-content'))) {
      requestAnimationFrame(() => scrollToTarget(hashTarget));
    }
  }
});
