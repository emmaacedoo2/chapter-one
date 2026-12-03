// ==========================================================================
// Our Little Calendar - JavaScript Controller & Logic
// Chapter One Shared Calendar for Emma & Dom
// ==========================================================================

const CalendarApp = {
  // Storage keys
  STORAGE_CUSTOM_EVENTS: 'chapter_one_calendar_custom_events',
  RELATIONSHIP_START_DATE: '2025-12-08',
  STORAGE_MONTHIVERSARY_DISMISSED: 'chapter_one_monthiversary_dismissed',
  monthiversaryMessages: [
    'another month of putting up with each other hahaha ❤️',
    'look at us, still choosing each other.',
    'one more month of being my favorite person.',
    'another month, another million memories.',
    'still my favorite notification.',
    'another month of us being us.',
    'how are you still not tired of me? hahaha',
    'another month closer to all our future adventures.',
    'same two idiots, another month together ❤️',
    "i'd still choose you. even when you're annoying.",
    'thanks for being my favorite person to do nothing with.',
    'another month of making ordinary days better.',
    'you are still my favorite plot twist.',
    'one more month of laughing at our own jokes.',
    'another month, and you still have not returned my hoodie.',
    'you make even the boring bits my favorite.',
    'still glad we ended up in each other’s story.',
    'another month of being each other’s plus-one for everything.'
  ],

  // Current view state
  currentYear: new Date().getFullYear(),
  currentMonth: new Date().getMonth(), // 0-indexed (0 = Jan, 11 = Dec)
  selectedDateStr: null, // "YYYY-MM-DD"

  // Custom events array
  customEvents: [],

  owners: {
    emma: { name: 'Emma', color: '#9c4a66', bg: '#f8e4eb', border: '#e78da9' },
    dom: { name: 'Dom', color: '#466c99', bg: '#e6eef7', border: '#6b9acb' },
    together: { name: 'Together', color: '#8b1e2d', bg: '#f1dce1', border: '#d9adb7' }
  },

  // Category definitions with aesthetic muted pastel palette
  categories: {
    anniversary: { name: 'Anniversary / Romantic', color: '#8B1E2D', bg: '#f1dce1', border: '#d9adb7', icon: '❤️' },
    birthday: { name: 'Birthday', color: '#685378', bg: '#eee8f4', border: '#cdbde0', icon: '🎂' },
    trip: { name: 'Trip / Travel', color: '#4e7892', bg: '#e7f1f7', border: '#b8d6e8', icon: '✈️' },
    holiday: { name: 'Holiday', color: '#5f8067', bg: '#e8efe9', border: '#bdd0c1', icon: '🎄' },
    date: { name: 'Date / Little Plan', color: '#9a7045', bg: '#f4e8d5', border: '#dfc7a4', icon: '✨' }
  },

  // --------------------------------------------------------------------------
  // Initialization
  // --------------------------------------------------------------------------
  init() {
    this.selectedDateStr = this.formatDate(new Date());
    this.customEvents = this.getSeedCustomEvents();
    this.initCountdown();
    this.renderYearSelector();
    this.renderMonth();
    this.bindEvents();
    this.renderUpcoming();
    this.maybeShowTodayMilestone();
    CalendarStorage.init(this);
  },

  // --------------------------------------------------------------------------
  // Date Utilities & Recurring Calculations
  // --------------------------------------------------------------------------
  formatDate(d) {
    const y = String(d.getFullYear()).padStart(4, '0');
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[char]);
  },

  parseDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    const date = new Date(0);
    date.setHours(0, 0, 0, 0);
    date.setFullYear(y, m - 1, d);
    return date;
  },

  getOrdinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  },

  getMonthsTogether(date) {
    const [startYear, startMonth, startDay] = this.RELATIONSHIP_START_DATE.split('-').map(Number);
    if (date.getFullYear() < startYear ||
        (date.getFullYear() === startYear && date.getMonth() + 1 < startMonth) ||
        (date.getFullYear() === startYear && date.getMonth() + 1 === startMonth && date.getDate() < startDay)) {
      return null;
    }

    return (date.getFullYear() - startYear) * 12 + date.getMonth() + 1 - startMonth;
  },

  getRelationshipMilestone(dateStr) {
    const date = this.parseDate(dateStr);
    if (date.getDate() !== 8) return null;

    const monthsTogether = this.getMonthsTogether(date);
    if (monthsTogether === null) return null;

    const isAnnualAnniversary = date.getMonth() === 11 && monthsTogether > 0 && monthsTogether % 12 === 0;
    const anniversaryNumber = isAnnualAnniversary ? monthsTogether / 12 : 0;
    const message = this.getMonthiversaryMessage(monthsTogether);

    return {
      id: `relationship-milestone-${dateStr}`,
      date: dateStr,
      isRelationshipMilestone: true,
      isAnnualAnniversary,
      monthsTogether,
      anniversaryNumber,
      title: monthsTogether === 0
        ? 'Our story begins ❤️'
        : isAnnualAnniversary
          ? `Our ${this.getOrdinal(anniversaryNumber)} anniversary ❤️`
          : `${monthsTogether} ${monthsTogether === 1 ? 'month' : 'months'} together ❤️`,
      message,
      time: '',
      isAllDay: true,
      category: 'anniversary',
      notes: message
    };
  },

  getRelationshipMilestonesForYear(year) {
    return Array.from({ length: 12 }, (_, month) => {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-08`;
      return this.getRelationshipMilestone(dateStr);
    }).filter(Boolean);
  },

  getMonthiversaryMessage(monthsTogether) {
    if (monthsTogether <= 0) return 'the start of our story ❤️';
    return this.monthiversaryMessages[(monthsTogether - 1) % this.monthiversaryMessages.length];
  },

  openMilestoneSurprise(milestone) {
    const modal = document.getElementById('monthiversary-modal');
    if (!modal || !milestone) return;

    const title = document.getElementById('monthiversary-title');
    const message = document.getElementById('monthiversary-message');
    const date = document.getElementById('monthiversary-date');
    const heart = document.getElementById('monthiversary-heart');

    if (milestone.isAnnualAnniversary) {
      title.textContent = `happy ${this.getOrdinal(milestone.anniversaryNumber)} anniversary, us! ❤️`;
    } else if (milestone.monthsTogether === 0) {
      title.textContent = 'our story starts today ❤️';
    } else {
      title.textContent = `happy ${milestone.monthsTogether} months, us! ❤️`;
    }
    message.textContent = milestone.message;
    date.textContent = this.parseDate(milestone.date).toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric'
    });
    heart.classList.remove('heart-pop');
    void heart.offsetWidth;
    heart.classList.add('heart-pop');
    modal.classList.toggle('annual', milestone.isAnnualAnniversary);
    modal.dataset.monthKey = milestone.date.slice(0, 7);
    modal.classList.remove('hidden');
  },

  maybeShowTodayMilestone() {
    const todayStr = this.formatDate(new Date());
    const milestone = this.getRelationshipMilestone(todayStr);
    if (!milestone) return;

    const monthKey = todayStr.slice(0, 7);
    if (localStorage.getItem(`${this.STORAGE_MONTHIVERSARY_DISMISSED}_${monthKey}`)) return;
    this.openMilestoneSurprise(milestone);
  },

  closeMilestoneSurprise() {
    const modal = document.getElementById('monthiversary-modal');
    if (!modal) return;

    const monthKey = modal.dataset.monthKey;
    if (monthKey) {
      localStorage.setItem(`${this.STORAGE_MONTHIVERSARY_DISMISSED}_${monthKey}`, 'true');
    }
    modal.classList.add('hidden');
  },

  getThanksgivingDate(year) {
    // 4th Thursday in November
    // Nov 1st day of week: 0 (Sun) - 6 (Sat)
    const nov1 = new Date(year, 10, 1);
    const dayOfWeek = nov1.getDay(); // 4 = Thursday
    const firstThursday = dayOfWeek <= 4 ? 1 + (4 - dayOfWeek) : 1 + (11 - dayOfWeek);
    const fourthThursday = firstThursday + 21;
    return `${year}-11-${String(fourthThursday).padStart(2, '0')}`;
  },

  // Generate fixed recurring events for a specific year
  getRecurringEventsForYear(year) {
    const tgDate = this.getThanksgivingDate(year);

    // Dom was born Dec 7, 2001 (turns 26 in 2027)
    const domAge = year - 2001;
    const domAgeText = domAge > 0 ? `dom's ${this.getOrdinal(domAge)} birthday 🎂` : "dom's birthday 🎂";

    const events = [
      {
        id: `rec-val-${year}`,
        isRecurring: true,
        title: "valentine's day ❤️",
        date: `${year}-02-14`,
        time: '',
        isAllDay: true,
        category: 'anniversary',
        notes: 'a day for chocolate, love, and us.'
      },
      {
        id: `rec-emma-bday-${year}`,
        isRecurring: true,
        title: "emma's birthday 🎂",
        date: `${year}-09-09`,
        time: '',
        isAllDay: true,
        owner: 'emma',
        category: 'birthday',
        notes: 'celebrating Emma! 🎉'
      },
      {
        id: `rec-tg-${year}`,
        isRecurring: true,
        title: "thanksgiving 🦃",
        date: tgDate,
        time: '',
        isAllDay: true,
        category: 'holiday',
        notes: 'fourth Thursday of November every year.'
      },
      {
        id: `rec-dom-bday-${year}`,
        isRecurring: true,
        title: domAgeText,
        date: `${year}-12-07`,
        time: '',
        isAllDay: true,
        owner: 'dom',
        category: 'birthday',
        notes: `celebrating Dom! (${domAge > 0 ? this.getOrdinal(domAge) + ' birthday' : 'birthday'})`
      },
      {
        id: `rec-xmas-eve-${year}`,
        isRecurring: true,
        title: "christmas eve 🎄",
        date: `${year}-12-24`,
        time: '',
        isAllDay: true,
        category: 'holiday',
        notes: 'cozy winter nights.'
      },
      {
        id: `rec-xmas-${year}`,
        isRecurring: true,
        title: "christmas 🎁",
        date: `${year}-12-25`,
        time: '',
        isAllDay: true,
        category: 'holiday',
        notes: 'merry christmas!'
      },
      {
        id: `rec-nye-${year}`,
        isRecurring: true,
        title: "new year's eve ✨",
        date: `${year}-12-31`,
        time: '',
        isAllDay: true,
        category: 'holiday',
        notes: 'ringing in another year together.'
      }
    ];

    return events;
  },

  getCustomEventsForYear(year) {
    return this.customEvents.flatMap(event => {
      if (!event.isRecurring) {
        return event.date.startsWith(`${year}-`) ? [event] : [];
      }
      const date = `${year}-${event.date.slice(5)}`;
      return this.formatDate(this.parseDate(date)) === date ? [{ ...event, date }] : [];
    });
  },

  // Initial one-time events seed (Jan 6, 2027)
  getSeedCustomEvents() {
    return [
      {
        id: 'seed-back-usa-2027',
        title: "Emma returns to the US ✈️",
        owner: "emma",
        date: '2027-01-06',
        time: '',
        isAllDay: true,
        category: 'trip',
        notes: 'flying back home together.'
      }
    ];
  },

  // --------------------------------------------------------------------------
  // Storage & Events Management
  // --------------------------------------------------------------------------
  replaceSharedEvents(events) {
    this.customEvents = [...this.getSeedCustomEvents(), ...events];
    this.renderMonth();
    this.renderUpcoming();
  },

  eventStyle(event) {
    const category = this.categories[event.category] || this.categories.date;
    return { ...category, ...this.owners[event.owner] };
  },

  getAllEventsForMonth(year, month) {
    const recurring = this.getRecurringEventsForYear(year);
    const customRecurring = this.getCustomEventsForYear(year);
    const monthStr = String(month + 1).padStart(2, '0');
    const milestoneDate = `${year}-${monthStr}-08`;
    const milestone = this.getRelationshipMilestone(milestoneDate);

    // Recurring in this month
    const recInMonth = recurring.filter(e => e.date.startsWith(`${year}-${monthStr}`));

    // Custom events in this month
    const customInMonth = customRecurring.filter(e => e.date.startsWith(`${year}-${monthStr}`));

    return [...recInMonth, ...customInMonth, ...(milestone ? [milestone] : [])];
  },

  getEventsForDate(dateStr) {
    const [y] = dateStr.split('-').map(Number);
    const recurring = this.getRecurringEventsForYear(y);
    const customRecurring = this.getCustomEventsForYear(y);

    const matchRec = recurring.filter(e => e.date === dateStr);
    const matchCustom = customRecurring.filter(e => e.date === dateStr);
    const milestone = this.getRelationshipMilestone(dateStr);

    return [...matchRec, ...matchCustom, ...(milestone ? [milestone] : [])];
  },

  // --------------------------------------------------------------------------
  // Calendar Grid Rendering
  // --------------------------------------------------------------------------
  renderYearSelector() {
    const select = document.getElementById('calendar-year-select');
    if (!select) return;
    select.innerHTML = '';

    const startYear = 2020;
    const endYear = 2040;

    for (let y = startYear; y <= endYear; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      if (y === this.currentYear) opt.selected = true;
      select.appendChild(opt);
    }
  },

  renderMonth() {
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    const titleEl = document.getElementById('calendar-month-title');
    if (titleEl) {
      titleEl.textContent = `${monthNames[this.currentMonth]} ${this.currentYear}`;
    }

    const yearSelect = document.getElementById('calendar-year-select');
    if (yearSelect) {
      yearSelect.value = this.currentYear;
    }

    const gridEl = document.getElementById('calendar-days-grid');
    if (!gridEl) return;
    gridEl.innerHTML = '';

    const firstDayOfWeek = new Date(this.currentYear, this.currentMonth, 1).getDay(); // 0 = Sun
    const totalDaysInMonth = new Date(this.currentYear, this.currentMonth + 1, 0).getDate();
    const prevMonthDays = new Date(this.currentYear, this.currentMonth, 0).getDate();

    const todayStr = this.formatDate(new Date());

    // 1. Padding days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell other-month';
      cell.innerHTML = `<span class="day-number">${dayNum}</span>`;
      gridEl.appendChild(cell);
    }

    // 2. Days of current month
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const dateStr = `${this.currentYear}-${String(this.currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const events = this.getEventsForDate(dateStr);
      const milestone = this.getRelationshipMilestone(dateStr);

      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell';
      cell.setAttribute('data-date', dateStr);

      if (dateStr === todayStr) cell.classList.add('is-today');
      if (dateStr === this.selectedDateStr) cell.classList.add('is-selected');
      if (milestone) cell.classList.add('has-relationship-milestone');
      if (milestone?.isAnnualAnniversary) cell.classList.add('is-annual-anniversary');

      // Milestone hearts and birthday markers
      const isDomBday = (this.currentMonth === 11 && d === 7);
      const isEmmaBday = (this.currentMonth === 8 && d === 9);

      let specialIconBadge = '';
      if (milestone?.isAnnualAnniversary) {
        specialIconBadge = `<span class="day-special-icon annual-heart" title="${this.escapeHtml(milestone.title)}">♥</span>`;
      } else if (milestone) {
        specialIconBadge = `<span class="day-special-icon monthiversary-heart" title="${this.escapeHtml(milestone.title)}">♡</span>`;
      } else if (isDomBday || isEmmaBday) {
        specialIconBadge = `<span class="day-special-icon bday-cake" title="Birthday!">🎂</span>`;
      }

      // Event dots / pills
      let eventsHtml = '<div class="day-events-wrapper">';
      events.forEach(ev => {
        const cat = this.eventStyle(ev);
        const safeTitle = this.escapeHtml(ev.title);
        eventsHtml += `
          <div class="day-event-pill" style="background:${cat.bg}; border-color:${cat.border}; color:${cat.color};" title="${safeTitle}">
            <span class="pill-dot" style="background:${cat.color}"></span>
            <span class="pill-title">${safeTitle}</span>
          </div>
        `;
      });
      eventsHtml += '</div>';

      cell.innerHTML = `
        <div class="day-header-row">
          <span class="day-number">${d}</span>
          ${specialIconBadge}
        </div>
        ${eventsHtml}
      `;

      cell.addEventListener('click', () => {
        this.selectDate(dateStr);
        if (milestone) this.openMilestoneSurprise(milestone);
      });

      gridEl.appendChild(cell);
    }

    // 3. Trailing padding days to fill 7-col grid (up to 35 or 42 cells)
    const totalCellsSoFar = firstDayOfWeek + totalDaysInMonth;
    const remainingCells = (7 - (totalCellsSoFar % 7)) % 7;
    for (let j = 1; j <= remainingCells; j++) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell other-month';
      cell.innerHTML = `<span class="day-number">${j}</span>`;
      gridEl.appendChild(cell);
    }

    this.renderSelectedDay();
  },

  selectDate(dateStr) {
    this.selectedDateStr = dateStr;

    // Highlight selected cell
    document.querySelectorAll('.calendar-day-cell').forEach(cell => {
      cell.classList.toggle('is-selected', cell.getAttribute('data-date') === dateStr);
    });

    this.renderSelectedDay();
  },

  renderSelectedDay() {
    const container = document.getElementById('selected-day-details');
    if (!container) return;

    if (!this.selectedDateStr) {
      container.innerHTML = '<p class="empty-note">Click any day on the calendar to see what we have planned!</p>';
      return;
    }

    const d = this.parseDate(this.selectedDateStr);
    const options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
    const dateFormatted = d.toLocaleDateString('en-US', options);

    const events = this.getEventsForDate(this.selectedDateStr);
    const milestone = this.getRelationshipMilestone(this.selectedDateStr);
    const milestoneDetails = milestone ? `
      <div class="relationship-milestone-details${milestone.isAnnualAnniversary ? ' annual' : ''}">
        <span class="milestone-heart" aria-hidden="true">${milestone.isAnnualAnniversary ? '♥' : '♡'}</span>
        <strong>${milestone.isAnnualAnniversary
          ? `Our ${this.getOrdinal(milestone.anniversaryNumber)} anniversary ❤️`
          : milestone.monthsTogether === 0
            ? 'Our story begins ❤️'
            : `${milestone.monthsTogether} ${milestone.monthsTogether === 1 ? 'month' : 'months'} together ❤️`}</strong>
        <span>${milestone.monthsTogether} full ${milestone.monthsTogether === 1 ? 'month' : 'months'} together</span>
        ${milestone.anniversaryNumber
          ? `<span>${this.getOrdinal(milestone.anniversaryNumber)} anniversary · ${milestone.anniversaryNumber} ${milestone.anniversaryNumber === 1 ? 'year' : 'years'} together</span>`
          : milestone.monthsTogether >= 12
            ? `<span>${Math.floor(milestone.monthsTogether / 12)} full ${Math.floor(milestone.monthsTogether / 12) === 1 ? 'year' : 'years'} together</span>`
            : ''}
        <span class="milestone-message">${this.escapeHtml(milestone.message)}</span>
      </div>
    ` : '';

    let eventsHtml = '';
    if (events.length === 0) {
      eventsHtml = `
        <div class="empty-day-state">
          <span class="empty-spider-art">🕸️</span>
          <p class="empty-day-quote">${CalendarStorage.ready ? 'nothing planned... yet.' : 'Shared plans appear after sign-in and sync.'}</p>
          <button type="button" class="btn-calendar-primary" onclick="CalendarApp.openAddModal('${this.selectedDateStr}')" ${CalendarStorage.ready ? '' : 'disabled'}>
            + add a little plan
          </button>
        </div>
      `;
    } else {
      eventsHtml = events.map(ev => {
        const cat = this.eventStyle(ev);
        const safeTitle = this.escapeHtml(ev.title);
        const safeNotes = this.escapeHtml(ev.notes);
        const safeTime = this.escapeHtml([ev.time, ev.endTime].filter(Boolean).join(' – '));
        return `
          <article class="event-detail-card" style="border-left: 3px solid ${cat.color};">
            <div class="event-detail-header">
              <span class="event-cat-badge" style="background:${cat.bg}; color:${cat.color};">
                ${cat.icon} ${cat.name}
              </span>
              ${ev.isRelationshipMilestone ? `
                <button type="button" class="btn-milestone-reopen" onclick="event.stopPropagation(); CalendarApp.openMilestoneSurprise(CalendarApp.getRelationshipMilestone('${ev.date}'))">
                  celebrate ♡
                </button>
              ` : ev.version == null ? (ev.isRecurring ? '<span class="recurring-tag">Recurring Yearly</span>' : '') : `
                <div class="event-action-btns">
                  <button type="button" class="btn-icon-action" onclick="CalendarApp.openEditModal('${ev.id}')" title="Edit">✎</button>
                  <button type="button" class="btn-icon-action" onclick="CalendarApp.deleteEvent('${ev.id}')" title="Delete">✕</button>
                </div>
              `}
            </div>
            <h4 class="event-detail-title">${safeTitle}</h4>
            ${ev.isAllDay ? '<p class="event-detail-time">All day</p>' : safeTime ? `<p class="event-detail-time">⏰ ${safeTime}</p>` : ''}
            ${ev.location ? `<p class="event-detail-notes">${this.escapeHtml(ev.location)}</p>` : ''}
            ${ev.notes ? `<p class="event-detail-notes">"${safeNotes}"</p>` : ''}
          </article>
        `;
      }).join('');
    }

    container.innerHTML = `
      <div class="selected-day-header">
        <div>
          <span class="section-badge-tag">Selected Day</span>
          <h3 class="selected-date-heading">${dateFormatted}</h3>
        </div>
        ${events.length > 0 ? `
          <button type="button" class="btn-calendar-add-compact" onclick="CalendarApp.openAddModal('${this.selectedDateStr}')" ${CalendarStorage.ready ? '' : 'disabled'}>
            + Add
          </button>
        ` : ''}
      </div>
      <div class="selected-day-events-list">
        ${milestoneDetails}
        ${eventsHtml}
      </div>
    `;
  },

  // --------------------------------------------------------------------------
  // Upcoming Events ("coming up for us")
  // --------------------------------------------------------------------------
  renderUpcoming() {
    const listEl = document.getElementById('upcoming-events-list');
    if (!listEl) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Collect events for current year and next year
    const y1 = today.getFullYear();
    const y2 = y1 + 1;

    const allEvents = [
      ...this.getRecurringEventsForYear(y1),
      ...this.getRecurringEventsForYear(y2),
      ...this.getRelationshipMilestonesForYear(y1),
      ...this.getRelationshipMilestonesForYear(y2),
      ...this.getCustomEventsForYear(y1),
      ...this.getCustomEventsForYear(y2)
    ];

    // Filter to upcoming
    const upcoming = allEvents.filter(ev => {
      const evDate = this.parseDate(ev.date);
      return evDate >= today;
    }).sort((a, b) => this.parseDate(a.date) - this.parseDate(b.date));

    const top5 = upcoming.slice(0, 5);

    if (top5.length === 0) {
      listEl.innerHTML = '<p class="empty-note">No upcoming events found.</p>';
      return;
    }

    listEl.innerHTML = top5.map(ev => {
      const evDate = this.parseDate(ev.date);
      const options = { month: 'short', day: 'numeric' };
      const formatted = evDate.toLocaleDateString('en-US', options);
      const cat = this.eventStyle(ev);
      const safeTitle = this.escapeHtml(ev.title);
      const safeMeta = this.escapeHtml(ev.notes ? ev.notes : cat.name);

      return `
        <div class="upcoming-item-row" onclick="CalendarApp.jumpToDate('${ev.date}')">
          <div class="upcoming-date-badge" style="background:${cat.bg}; color:${cat.color};">
            <span class="badge-month">${evDate.toLocaleDateString('en-US', { month: 'short' })}</span>
            <span class="badge-day">${evDate.getDate()}</span>
          </div>
          <div class="upcoming-info">
            <span class="upcoming-title">${safeTitle}</span>
            <span class="upcoming-meta">${safeMeta}</span>
          </div>
        </div>
      `;
    }).join('');
  },

  jumpToDate(dateStr) {
    const d = this.parseDate(dateStr);
    this.currentYear = d.getFullYear();
    this.currentMonth = d.getMonth();
    this.selectedDateStr = dateStr;
    this.renderMonth();
  },

  // --------------------------------------------------------------------------
  // Anniversary Countdown
  // --------------------------------------------------------------------------
  initCountdown() {
    this.updateCountdown();
    clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => this.updateCountdown(), 1000);
  },

  updateCountdown() {
    const now = new Date();
    // December 8 is always in Eastern Standard Time (UTC−5).
    const newYorkDate = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(now);
    const part = (type) => Number(newYorkDate.find((item) => item.type === type).value);
    const year = part('year');
    const month = part('month');
    const day = part('day');
    const celebrating = year >= 2026 && month === 12 && day === 8;
    const targetYear = Math.max(2026, month === 12 && day > 8 ? year + 1 : year);
    const target = Date.UTC(targetYear, 11, 8, 5);
    let remaining = Math.max(0, Math.floor((target - now.getTime()) / 1000));
    const days = Math.floor(remaining / 86400);
    remaining %= 86400;
    const hours = Math.floor(remaining / 3600);
    remaining %= 3600;
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    const values = document.querySelector('.countdown-values');
    const copy = document.querySelector('.countdown-copy');
    const celebration = document.querySelector('.anniversary-celebration');

    if (values) values.hidden = celebrating;
    if (copy) copy.hidden = celebrating;
    if (celebration) celebration.hidden = !celebrating;
    const label = document.getElementById('countdown-anni-label');
    if (label && !celebrating) {
      label.textContent = `Countdown to our ${this.getOrdinal(targetYear - 2025)} anniversary ❤️`;
    }
    for (const [unit, value] of Object.entries({ days, hours, minutes, seconds })) {
      const element = document.getElementById(`countdown-${unit}`);
      if (element) element.textContent = unit === 'days' ? value : String(value).padStart(2, '0');
    }
  },

  // --------------------------------------------------------------------------
  // Event Add / Edit / Delete Modals
  // --------------------------------------------------------------------------
  openAddModal(dateStr = '') {
    this.openEventModal({
      id: crypto.randomUUID(), date: dateStr || this.selectedDateStr, isAllDay: true
    });
  },

  openEditModal(id) {
    const event = this.customEvents.find(event => event.id === id && event.version != null);
    if (event) this.openEventModal(event);
  },

  openEventModal(event) {
    if (!CalendarStorage.ready || CalendarStorage.busy) {
      document.getElementById('calendar-action-result').textContent =
        'Sign in and wait for the shared calendar to load.';
      return;
    }

    this.editing = event;
    const form = document.getElementById('calendar-event-form');
    form.elements.title.value = event.title || '';
    form.elements.date.value = event.date;
    form.elements.owner.value = event.owner || 'together';
    form.elements.category.value = event.category || 'date';
    form.elements.start.value = event.time || '';
    form.elements.end.value = event.endTime || '';
    form.elements.location.value = event.location || '';
    form.elements.notes.value = event.notes || '';
    form.elements.allDay.checked = event.isAllDay;
    form.elements.recurring.checked = event.isRecurring === true;
    document.getElementById('event-time-group').hidden = event.isAllDay;
    document.getElementById('event-form-result').textContent = '';
    document.getElementById('event-modal-title').textContent = event.version == null ? 'Add a Little Plan' : 'Edit Plan';
    document.getElementById('event-modal').showModal();
    form.elements.title.focus();
  },

  closeEventModal() {
    document.getElementById('event-modal').close();
    document.getElementById('calendar-event-form').reset();
    document.getElementById('calendar-event-fields').disabled = false;
    this.editing = null;
  },

  async saveModalEvent(form) {
    const original = this.editing;
    if (!original) return;
    const fields = form.elements;
    const event = {
      ...original, title: fields.title.value.trim(), date: fields.date.value,
      owner: fields.owner.value, category: fields.category.value,
      isAllDay: fields.allDay.checked, isRecurring: fields.recurring.checked,
      time: fields.start.value, endTime: fields.end.value,
      location: fields.location.value.trim(), notes: fields.notes.value.trim()
    };
    const result = document.getElementById('event-form-result');
    if (!event.title || (!event.isAllDay && event.endTime && (!event.time || event.endTime <= event.time))) {
      result.textContent = !event.title ? 'Enter a title.' : 'Enter a start time before the end time.';
      return;
    }
    const fieldset = document.getElementById('calendar-event-fields');
    fieldset.disabled = true;
    result.textContent = 'Saving…';
    const response = await CalendarStorage.change(original.version == null ? 'create' : 'edit', event);
    if (response.abandoned || this.editing !== original) return;
    fieldset.disabled = false;
    if (response.error) {
      result.textContent = response.error;
      return;
    }
    this.closeEventModal();
    this.jumpToDate(event.date);
    document.getElementById('calendar-action-result').textContent = 'Saved to the shared calendar.';
  },

  async deleteEvent(id) {
    const event = this.customEvents.find(event => event.id === id && event.version != null);
    if (!event || CalendarStorage.busy || !confirm('Delete this plan from the shared calendar?')) return;
    const response = await CalendarStorage.change('delete', event);
    if (!response.abandoned) {
      document.getElementById('calendar-action-result').textContent =
        response.error || 'Deleted from the shared calendar.';
    }
  },

  legacyRows(events) {
    if (!Array.isArray(events)) throw new Error('Invalid backup');
    const rows = [];
    for (const event of events) {
      if (!event || typeof event.title !== 'string' || !event.title.trim() ||
          !/^\d{4}-\d{2}-\d{2}$/.test(event.date) ||
          this.formatDate(this.parseDate(event.date)) !== event.date) throw new Error('Invalid legacy event');
      if (event.id === 'seed-back-usa-2027' && event.date === '2027-01-06' &&
          event.title === 'back to the USA ✈️' && event.notes === 'flying back home together.' &&
          event.category === 'trip' && event.isAllDay === true && !event.time && !event.endTime &&
          !event.isRecurring && !event.location) continue;
      const row = CalendarStorage.toRow({ ...event, title: event.title.trim(),
        isAllDay: event.isAllDay ?? !event.time, owner: event.owner || 'together' });
      rows.push(row);
    }
    return rows;
  },

  async importLegacy() {
    const generation = CalendarStorage.generation;
    const result = document.getElementById('calendar-import-result');
    const button = document.getElementById('calendar-import-button');
    const input = document.getElementById('calendar-import-file');
    button.disabled = true;
    try {
      const local = JSON.parse(localStorage.getItem(this.STORAGE_CUSTOM_EVENTS) || '[]');
      const file = input.files[0];
      const backup = file ? JSON.parse(await file.text()) : [];
      if (generation !== CalendarStorage.generation) return;
      const rows = [...this.legacyRows(local), ...this.legacyRows(backup)];
      const unique = [...new Map(rows.map(row => [JSON.stringify(row), row])).values()];
      if (!unique.length) {
        result.textContent = 'No legacy plans found to import.';
        return;
      }
      if (unique.length > 500) {
        result.textContent = 'This import exceeds 500 plans. Use smaller backups and keep the originals.';
        return;
      }
      if (!confirm(`Copy up to ${unique.length} legacy plans to the shared calendar for Emma and Dom?`)) return;
      result.textContent = 'Importing…';
      const response = await CalendarStorage.write(async () => {
        const { data, error } = await CalendarStorage.client.rpc('calendar_import_events', { events: unique });
        if (error) throw error;
        return data;
      });
      if (!response.abandoned) {
        result.textContent = response.error || `${response.value} legacy plans added. Previously imported copies were skipped.`;
      }
    } catch {
      if (generation === CalendarStorage.generation) {
        result.textContent = 'Could not read the legacy plans. Check the backup format and keep the original.';
      }
    } finally {
      button.disabled = false;
    }
  },

  // --------------------------------------------------------------------------
  // Navigation & Events Binding
  // --------------------------------------------------------------------------
  bindEvents() {
    document.getElementById('calendar-sign-out').addEventListener('click', async () => {
      const { error } = await CornerSync.client.auth.signOut({ scope: 'local' });
      if (error) document.getElementById('calendar-action-result').textContent = 'Could not sign out. Try again.';
    });
    document.getElementById('calendar-import-button').addEventListener('click', () => void this.importLegacy());

    // Prev / Next month
    document.getElementById('btn-prev-month')?.addEventListener('click', () => {
      this.currentMonth--;
      if (this.currentMonth < 0) {
        this.currentMonth = 11;
        this.currentYear--;
      }
      this.renderMonth();
    });

    document.getElementById('btn-next-month')?.addEventListener('click', () => {
      this.currentMonth++;
      if (this.currentMonth > 11) {
        this.currentMonth = 0;
        this.currentYear++;
      }
      this.renderMonth();
    });

    // Today button
    document.getElementById('btn-calendar-today')?.addEventListener('click', () => {
      const now = new Date();
      this.currentYear = now.getFullYear();
      this.currentMonth = now.getMonth();
      this.selectedDateStr = this.formatDate(now);
      this.renderMonth();
    });

    // Year select dropdown
    document.getElementById('calendar-year-select')?.addEventListener('change', (e) => {
      this.currentYear = parseInt(e.target.value, 10);
      this.renderMonth();
    });

    // Add plan button
    document.getElementById('btn-open-add-plan')?.addEventListener('click', () => {
      this.openAddModal();
    });

    const form = document.getElementById('calendar-event-form');
    const modal = document.getElementById('event-modal');
    form.addEventListener('submit', event => {
      event.preventDefault();
      void this.saveModalEvent(form);
    });
    document.getElementById('btn-cancel-event').addEventListener('click', () => this.closeEventModal());
    modal.addEventListener('cancel', event => {
      event.preventDefault();
      if (!CalendarStorage.busy) this.closeEventModal();
    });
    document.getElementById('event-allday-check').addEventListener('change', event => {
      document.getElementById('event-time-group').hidden = event.target.checked;
    });

    document.getElementById('btn-close-monthiversary')?.addEventListener('click', () => {
      this.closeMilestoneSurprise();
    });

    document.getElementById('monthiversary-modal')?.addEventListener('click', (event) => {
      if (event.target.id === 'monthiversary-modal') this.closeMilestoneSurprise();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !document.getElementById('monthiversary-modal')?.classList.contains('hidden')) {
        this.closeMilestoneSurprise();
      }
    });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  CalendarApp.init();
});
