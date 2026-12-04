// ==========================================================================
// Anniversary Website - Scripts
// Chapter One Scrapbook Slideshow & Interactive Easter Eggs
// ==========================================================================

// --------------------------------------------------------------------------
// 1. Scroll Animations for Cards
// --------------------------------------------------------------------------
function initScrollObserver() {
  const animatedEntries = document.querySelectorAll('[data-animate]');

  if ('IntersectionObserver' in window) {
    const observerOptions = {
      root: null,
      rootMargin: '0px 0px -80px 0px',
      threshold: 0.1
    };

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          obs.unobserve(entry.target);
        }
      });
    }, observerOptions);

    animatedEntries.forEach(entry => observer.observe(entry));
  } else {
    animatedEntries.forEach(entry => entry.classList.add('visible'));
  }
}

// --------------------------------------------------------------------------
// 2. Story Slideshow Controller (Chapter One)
// --------------------------------------------------------------------------
function bindHorizontalSwipe(element, navigate, ignore = '') {
  let start;
  element.addEventListener('touchstart', event => {
    start = event.touches.length === 1 && (!ignore || !event.target.closest(ignore))
      ? event.touches[0] : null;
  }, { passive: true });
  element.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  element.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const x = end.clientX - start.clientX;
    const y = end.clientY - start.clientY;
    start = null;
    if (Math.abs(x) > 48 && Math.abs(x) > Math.abs(y) * 1.5) navigate(x < 0 ? 1 : -1);
  }, { passive: true });
}

const StorySlideshow = {
  slides: [],
  currentIndex: 0,
  prevBtn: null,
  nextBtn: null,
  currentNumEl: null,
  totalNumEl: null,

  init() {
    this.slides = Array.from(document.querySelectorAll('.story-slide'));
    if (this.slides.length === 0) return;

    this.prevBtn = document.getElementById('btn-prev-slide');
    this.nextBtn = document.getElementById('btn-next-slide');
    this.currentNumEl = document.getElementById('current-slide-num');
    this.totalNumEl = document.getElementById('total-slides-num');

    if (this.totalNumEl) {
      this.totalNumEl.textContent = this.slides.length;
    }

    this.buildTimeline();
    this.bindEvents();
    this.goToSlide(0);
  },

  buildTimeline() {
    const list = document.getElementById('timeline-list');
    if (!list) return;
    this.timeline = this.slides.map((slide, index) => {
      const title = slide.querySelector('.slide-title, .final-completed-title').textContent.trim();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'timeline-chapter';
      button.textContent = String(index + 1).padStart(2, '0');
      button.setAttribute('aria-label', `Chapter ${index + 1}: ${title}`);
      button.title = title;
      slide.id = `story-chapter-${index + 1}`;
      button.setAttribute('aria-controls', slide.id);
      button.addEventListener('click', () => this.goToSlide(index));
      list.appendChild(button);
      if (!slide.classList.contains('final-slide')) {
        const label = document.createElement('p');
        label.className = 'chapter-label';
        label.textContent = `CHAPTER ${String(index + 1).padStart(2, '0')}`;
        slide.querySelector('.slide-text-col').prepend(label);
      }
      return button;
    });
  },

  goToSlide(index) {
    if (index < 0 || index >= this.slides.length) return;

    this.slides.forEach((slide, i) => {
      slide.classList.toggle('active', i === index);
    });

    this.currentIndex = index;
    this.timeline?.forEach((button, i) => {
      button.classList.toggle('active', i === index);
      button.classList.toggle('earlier', i < index);
      if (i === index) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    if (this.currentNumEl) {
      this.currentNumEl.textContent = index + 1;
    }

    // Update navigation button states
    if (this.prevBtn) {
      this.prevBtn.disabled = index === 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled = index === this.slides.length - 1;
    }
  },

  bindEvents() {
    if (this.prevBtn) {
      this.prevBtn.addEventListener('click', () => this.turnPage(-1));
    }
    if (this.nextBtn) {
      this.nextBtn.addEventListener('click', () => this.turnPage(1));
    }

    document.querySelector('.hero .story-button')?.addEventListener('click', () => this.goToSlide(0));
    document.querySelector('.restart-story')?.addEventListener('click', () => {
      this.goToSlide(0);
      document.getElementById('story-slideshow').scrollIntoView({ block: 'start' });
      this.timeline[0]?.focus({ preventScroll: true });
    });

    const viewport = document.querySelector('.slideshow-viewport');
    viewport.addEventListener('keydown', event => {
      if (event.target !== viewport) return;
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      this.goToSlide(this.currentIndex + (event.key === 'ArrowRight' ? 1 : -1));
    });
    bindHorizontalSwipe(viewport, direction => {
      const previous = this.currentIndex;
      this.goToSlide(previous + direction);
      if (this.currentIndex !== previous && viewport.getBoundingClientRect().top < 85) {
        viewport.scrollIntoView({ block: 'start' });
      }
    },
      '.travel-carousel, a, .restart-story');
  },

  turnPage(direction) {
    this.goToSlide(this.currentIndex + direction);
    const viewport = document.querySelector('.slideshow-viewport');
    viewport.focus({ preventScroll: true });
    viewport.scrollIntoView({ block: 'start' });
  }

};

// --------------------------------------------------------------------------
// 3. Easter Eggs System (Interactive Spider)
// --------------------------------------------------------------------------
const EasterEggs = {
  spider: {
    container: null,
    triggerBtn: null,
    bubble: null,
    timerId: null,
    retreatTimerId: null,
    isDescending: false,

    init() {
      this.container = document.getElementById('spider-easter-egg');
      this.triggerBtn = document.getElementById('spider-trigger');
      this.bubble = document.getElementById('spider-message');

      if (!this.container || !this.triggerBtn) return;

      // Click or tap reveals the cute easter egg message
      this.triggerBtn.addEventListener('click', () => this.handleSpiderClick());

      // Respect reduced motion accessibility preferences
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) return;

      // Start the interval cycle (between 45 and 90 seconds)
      this.scheduleNextDrop();

      // Expose a helper to trigger the spider in the browser console for testing:
      window.triggerSpider = () => this.descend();
    },

    scheduleNextDrop() {
      const minInterval = 45000;
      const maxInterval = 90000;
      const delay = Math.floor(Math.random() * (maxInterval - minInterval + 1)) + minInterval;

      clearTimeout(this.timerId);
      this.timerId = setTimeout(() => {
        this.descend();
      }, delay);
    },

    descend() {
      if (this.isDescending) return;
      this.isDescending = true;

      // Randomly pick left or right side, staying near the edges (6% to 14%)
      const side = Math.random() < 0.5 ? 'left' : 'right';
      const offsetPercent = (Math.random() * 8 + 6).toFixed(1);

      this.container.style.left = side === 'left' ? `${offsetPercent}%` : 'auto';
      this.container.style.right = side === 'right' ? `${offsetPercent}%` : 'auto';

      // Reset speech bubble state and descend
      this.container.classList.remove('show-bubble');
      this.container.classList.add('descended');

      // Stay visible for 6 to 8 seconds before climbing back up
      const visibleDuration = Math.floor(Math.random() * 2000) + 6000;
      clearTimeout(this.retreatTimerId);
      this.retreatTimerId = setTimeout(() => {
        this.retreat();
      }, visibleDuration);
    },

    handleSpiderClick() {
      if (!this.isDescending) return;

      // Reveal message
      this.container.classList.add('show-bubble');

      // Keep message visible for 2.5 seconds, then climb back up smoothly
      clearTimeout(this.retreatTimerId);
      this.retreatTimerId = setTimeout(() => {
        this.retreat();
      }, 2500);
    },

    retreat() {
      this.container.classList.remove('descended');

      // Reset state after climb animation finishes (1.2s transition)
      setTimeout(() => {
        this.container.classList.remove('show-bubble');
        this.isDescending = false;
        this.scheduleNextDrop();
      }, 1200);
    }
  },

  initAll() {
    this.spider.init();
  }
};

// --------------------------------------------------------------------------
// Initialization
// --------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  initScrollObserver();
  StorySlideshow.init();
  EasterEggs.initAll();
});
