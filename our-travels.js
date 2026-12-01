// Travel journal with a browser-local copy and optional authenticated sync.
const TravelApp = {
  STORAGE_KEY: 'chapter_one_travels_v1',
  GEOCODER_URL: 'https://photon.komoot.io/api/',
  places: [],
  destinations: [],
  mapFilter: 'all',
  searchResults: [],
  selectedLocation: null,
  dataLoadError: false,

  seedPlaces: [
    { place: 'Madrid', country: 'Spain', query: 'Madrid, Spain', visitedBy: ['emma', 'dom'], sharedTrip: true },
    { place: 'Galicia', country: 'Spain', query: 'Galicia, Spain', regional: true, visitedBy: ['emma'] },
    { place: 'Asturias', country: 'Spain', query: 'Asturias, Spain', regional: true, visitedBy: ['emma'] },
    { place: 'La Rioja', country: 'Spain', query: 'La Rioja, Spain', regional: true, visitedBy: ['emma'] },
    { place: 'Zaragoza', country: 'Spain', query: 'Zaragoza, Spain', visitedBy: ['emma'] },
    { place: 'Alicante', country: 'Spain', query: 'Alicante, Spain', visitedBy: ['emma'] },
    { place: 'Castellón', country: 'Spain', query: 'Castellón, Spain', visitedBy: ['emma'] },
    { place: 'Valencia', country: 'Spain', query: 'Valencia, Spain', visitedBy: ['emma'] },
    { place: 'Murcia', country: 'Spain', query: 'Murcia, Spain', visitedBy: ['emma'] },
    { place: 'Tarragona', country: 'Spain', query: 'Tarragona, Spain', visitedBy: ['emma'] },
    { place: 'Barcelona', country: 'Spain', query: 'Barcelona, Spain', visitedBy: ['emma'] },
    { place: 'Gran Canaria', country: 'Spain', query: 'Gran Canaria, Spain', regional: true, visitedBy: ['emma'] },
    { place: 'Tenerife', country: 'Spain', query: 'Tenerife, Spain', regional: true, visitedBy: ['emma'] },
    { place: 'Portugal', country: 'Portugal', query: 'Portugal', regional: true, visitedBy: ['emma'] },
    { place: 'London', country: 'United Kingdom', query: 'London, United Kingdom', visitedBy: ['emma'] },
    { place: 'Venice', country: 'Italy', query: 'Venice, Italy', visitedBy: ['emma'] },
    { place: 'Rome', country: 'Italy', query: 'Rome, Italy', visitedBy: ['emma'] },
    { place: 'Milan', country: 'Italy', query: 'Milan, Italy', visitedBy: ['emma'] },
    { place: 'Naples', country: 'Italy', query: 'Naples, Italy', visitedBy: ['emma'] },
    { place: 'Florida', country: 'United States', query: 'Florida, United States', regional: true, visitedBy: ['emma', 'dom'], sharedTrip: true },
    { place: 'Naples', country: 'United States', query: 'Naples, Florida, United States', coordinates: [26.142, -81.795], visitedBy: ['emma', 'dom'], sharedTrip: true },
    { place: 'Alabama', country: 'United States', query: 'Alabama, United States', regional: true, visitedBy: ['emma'] },
    { place: 'Nashville', country: 'United States', query: 'Nashville, Tennessee, United States', visitedBy: ['emma'] },
    { place: 'Pittsburgh', country: 'United States', query: 'Pittsburgh, Pennsylvania, United States', visitedBy: ['emma', 'dom'], sharedTrip: true },
    { place: 'Saint Petersburg', country: 'Russia', query: 'Saint Petersburg, Russia', visitedBy: ['dom'] }
  ],

  init() {
    this.loadData();
    this.initMap();
    this.bindEvents();
    this.renderAll();
    TravelStorage.init(this);
  },

  makeId(prefix) {
    const uuid = globalThis.crypto?.randomUUID?.();
    return `${prefix}-${uuid || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`}`;
  },

  escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[char]);
  },

  loadData() {
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      if (saved === null) {
        this.places = this.makeSeedPlaces();
        this.destinations = [];
        this.saveData();
        return;
      }

      const data = JSON.parse(saved);
      if (!data || !Array.isArray(data.places) || !Array.isArray(data.destinations)) {
        throw new Error('Travel data has an unexpected format.');
      }
      this.places = data.places;
      this.destinations = data.destinations;
      const starter = new Map(this.makeSeedPlaces().map(place => [place.id, place]));
      if (data.schemaVersion !== 2 && !this.places.some(place => this.isNaplesFlorida(place))) {
        this.places = [...this.places, starter.get('seed-naples-united-states')];
      }
      this.places = this.correctConfirmedOwnership(this.places).map(place => {
        const seed = starter.get(place.id);
        if (this.hasCoordinates(place) || !seed || seed.query !== place.query ||
            seed.place !== place.place || seed.country !== place.country) return place;
        return { ...place, latitude: seed.latitude, longitude: seed.longitude };
      });
      if (this.places.length !== data.places.length || this.places.some((place, index) => place !== data.places[index])) {
        try {
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify({ ...data, schemaVersion: 2, places: this.places }));
        } catch (error) {
          console.error('Unable to persist the travel migration:', error);
        }
      }
    } catch (error) {
      console.error('Unable to load travel data:', error);
      this.dataLoadError = true;
      this.setStatus('Could not read saved travel data. Your saved data has not been replaced.', true);
      this.places = [];
      this.destinations = [];
    }
  },

  isNaplesFlorida(place) {
    const name = String(place?.place || '').replace(/[()]/g, ' ').trim();
    if (!/^naples(?:[\s,]+(?:florida|fl)(?:[\s,]+(?:usa|us|united states))?)?$/i.test(name) ||
        this.countryKey(place.country, place.countryCode) !== 'us') return false;
    return /\b(?:florida|fl)\b/i.test([name, place.query].join(' ')) ||
      (this.hasCoordinates(place) && place.latitude >= 26 && place.latitude <= 26.4 &&
        place.longitude >= -82 && place.longitude <= -81.5);
  },

  correctConfirmedOwnership(places) {
    const naples = places.filter(place => this.isNaplesFlorida(place));
    const selectedNaples = naples.find(place => place.sharedTrip) || naples[0];
    const confirmed = {
      'seed-madrid-spain': ['Madrid', 'es'],
      'seed-pittsburgh-united-states': ['Pittsburgh', 'us'],
      'seed-florida-united-states': ['Florida', 'us']
    };
    return places.map(place => {
      if (/^(?:naples|napoli)$/i.test(place.place?.trim()) &&
          this.countryKey(place.country, place.countryCode) === 'it' &&
          (this.getVisitorValue(place) !== 'emma' || place.individualVisitedBy?.includes('dom'))) {
        return { ...place, ...this.getVisitorMode('emma'),
          ...(place.individualVisitedBy ? { individualVisitedBy: place.individualVisitedBy.filter(person => person === 'emma') } : {}) };
      }
      const location = confirmed[place.id];
      const matches = place === selectedNaples || (location && place.place === location[0] &&
        this.countryKey(place.country, place.countryCode) === location[1]);
      if (!matches || place.sharedTrip || (place !== selectedNaples && place.ownershipVersion === 3)) return place;
      return {
        ...place, ...this.getVisitorMode('together'),
        individualVisitedBy: [...new Set([...(place.individualVisitedBy || []), ...(place.visitedBy || [])])],
        ownershipVersion: 3
      };
    });
  },

  makeSeedPlaces() {
    const grouped = new Map();
    for (const seed of this.seedPlaces) {
      const key = `${seed.place.toLocaleLowerCase()}|${seed.country.toLocaleLowerCase()}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.visitedBy = [...new Set([...existing.visitedBy, ...seed.visitedBy])];
        continue;
      }
      grouped.set(key, {
        id: `seed-${key.replace(/[^a-z0-9]+/g, '-')}`,
        place: seed.place,
        country: seed.country,
        query: seed.query,
        latitude: (seed.coordinates || TravelCoordinates[seed.place])[0],
        longitude: (seed.coordinates || TravelCoordinates[seed.place])[1],
        locationType: seed.regional ? 'region' : '',
        isRegional: Boolean(seed.regional),
        visitedBy: [...seed.visitedBy],
        visitMode: seed.sharedTrip ? 'together' : seed.visitedBy.length > 1 ? 'separately' : 'individual',
        sharedTrip: Boolean(seed.sharedTrip),
        ...(seed.sharedTrip ? {
          individualVisitedBy: seed.coordinates ? [] : [...seed.visitedBy],
          ownershipVersion: 3
        } : {}),
        date: '',
        notes: '',
        photoUrl: '',
        isSeed: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
    return [...grouped.values()];
  },

  async saveChange(collection, record, deleted = false) {
    if (TravelStorage.active) {
      const saved = await TravelStorage.write(collection, record, deleted);
      if (!saved && collection === 'places') this.setStatus('Could not save the map change. Try again.', true);
      return saved;
    }
    if (this.dataLoadError) return false;
    const previous = this[collection];
    this.applyChange(collection, record, deleted);
    if (this.saveData()) return true;
    this[collection] = previous;
    this.renderAll();
    this.setStatus('Could not save changes on this device. Check available browser storage.', true);
    return false;
  },

  applyChange(collection, record, deleted) {
    const found = this[collection].some(item => item.id === record.id);
    if (deleted) this[collection] = this[collection].filter(item => item.id !== record.id);
    else if (found) this[collection] = this[collection].map(item => item.id === record.id ? record : item);
    else this[collection] = [...this[collection], record];
  },

  saveData() {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
        schemaVersion: 2,
        places: this.places,
        destinations: this.destinations
      }));
      this.renderAll();
      return true;
    } catch (error) {
      console.error('Unable to save travel data:', error);
      this.renderAll();
      this.setStatus('Could not save changes on this device. Check available browser storage.', true);
      return false;
    }
  },

  setStatus(message, isError = false) {
    const status = document.getElementById('travel-map-status');
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('error', isError);
  },

  initMap() {
    TravelMap.init(this);
  },

  async geocode(query) {
    const url = new URL(this.GEOCODER_URL);
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '6');
    url.searchParams.set('lang', 'en');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/geo+json' } });
      if (!response.ok) {
        const error = new Error(`Place search failed (${response.status}).`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      if (!Array.isArray(data.features)) throw new Error('The place search returned an invalid response.');
      return data.features.filter(feature =>
        Array.isArray(feature.geometry?.coordinates) &&
        Number.isFinite(feature.geometry.coordinates[0]) &&
        Number.isFinite(feature.geometry.coordinates[1])
      );
    } finally {
      clearTimeout(timeout);
    }
  },

  hasCoordinates(place) {
    return Number.isFinite(place.latitude) && place.latitude >= -90 && place.latitude <= 90 &&
      Number.isFinite(place.longitude) && place.longitude >= -180 && place.longitude <= 180;
  },

  getVisitorMode(value) {
    if (value === 'emma') return { visitedBy: ['emma'], sharedTrip: false, visitMode: 'individual' };
    if (value === 'dom') return { visitedBy: ['dom'], sharedTrip: false, visitMode: 'individual' };
    if (value === 'separately') return { visitedBy: ['emma', 'dom'], sharedTrip: false, visitMode: 'separately' };
    if (value === 'together') return { visitedBy: ['emma', 'dom'], sharedTrip: true, visitMode: 'together' };
    return null;
  },

  getVisitorValue(place) {
    if (place.sharedTrip) return 'together';
    if (place.visitedBy?.length > 1) return 'separately';
    return place.visitedBy?.[0] || '';
  },

  getVisitorLabel(place) {
    if (place.sharedTrip) return 'Together';
    if (place.visitedBy?.length > 1) return 'Dom & Emma · visited separately';
    return place.visitedBy?.[0] === 'emma' ? 'Emma' : 'Dom';
  },

  getPlaceName(place) {
    return this.isNaplesFlorida(place) ? 'Naples, Florida' : place.place;
  },

  getPlaceLabel(place) {
    return this.isNaplesFlorida(place) ? 'Naples, Florida, United States' : place.place + ', ' + place.country;
  },

  getMarkerKind(place) {
    if (place.sharedTrip) return 'together';
    if (place.visitedBy?.includes('emma') && place.visitedBy?.includes('dom')) return 'separate';
    return place.visitedBy?.includes('emma') ? 'emma' : 'dom';
  },

  passesFilter(place) {
    if (this.mapFilter === 'all') return true;
    if (this.mapFilter === 'together') return Boolean(place.sharedTrip);
    return place.visitedBy?.includes(this.mapFilter) || Boolean(place.sharedTrip);
  },

  mapDestinations() {
    const groups = [];
    for (const record of this.places) {
      const group = groups.find(records => records.some(place => this.sameLocation(place, record)));
      if (group) group.push(record);
      else groups.push([record]);
    }
    return groups.map(records => {
      const shared = records.find(place => place.sharedTrip);
      const primary = shared || records.find(place => this.hasCoordinates(place)) || records[0];
      const located = this.hasCoordinates(primary) ? primary : records.find(place => this.hasCoordinates(place));
      return {
        ...primary,
        latitude: located?.latitude ?? primary.latitude,
        longitude: located?.longitude ?? primary.longitude,
        visitedBy: [...new Set(records.flatMap(place => place.visitedBy || []))],
        sharedTrip: Boolean(shared),
        otherVisits: records.filter(place => place !== primary)
      };
    });
  },

  renderAll() {
    this.renderMap();
    this.renderStats();
    this.renderDestinations();
  },

  renderStats() {
    const counts = this.countryCounts(this.places);
    const denominator = 195;
    document.getElementById('travel-total').textContent = this.mapDestinations().length + ' destinations';
    document.getElementById('travel-stats').innerHTML = [
      ['emma', 'Emma'], ['dom', 'Dom'], ['together', 'Together'], ['combined', 'Combined']
    ].map(([key, name]) => {
      const count = counts[key];
      const share = (count / denominator * 100).toFixed(1);
      return '<article class="travel-stat ' + key + '"><h3>' + name + '</h3><p><strong>' +
        count + '</strong> of ' + denominator + ' countries</p><meter min="0" max="195" value="' +
        count + '" aria-label="' + name + ' countries visited"></meter><span>' + share + '%</span></article>';
    }).join('');
  },

  countryCounts(places) {
    const countries = { emma: new Set(), dom: new Set(), together: new Set(), combined: new Set() };
    for (const place of places) {
      const country = this.countryKey(place.country, place.countryCode);
      if (!country) continue;
      for (const key of ['emma', 'dom']) {
        if (place.sharedTrip || place.visitedBy?.includes(key)) countries[key].add(country);
      }
      if (place.sharedTrip) countries.together.add(country);
      countries.combined.add(country);
    }
    return Object.fromEntries(Object.entries(countries).map(([key, values]) => [key, values.size]));
  },

  countryKey(country, code) {
    const normalize = value => String(value || '').trim().toLowerCase();
    const aliases = {
      'united states of america': 'us', usa: 'us', uk: 'gb', 'great britain': 'gb',
      'russian federation': 'ru', 'czech republic': 'cz', turkey: 'tr',
      'viet nam': 'vn', 'republic of korea': 'kr',
      'vatican city': 'va', 'palestinian territories': 'ps', 'state of palestine': 'ps'
    };
    const name = normalize(country);
    if (!this.countryNames) {
      // 193 UN members plus the two observer states.
      const codes = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW';
      const names = new Intl.DisplayNames(['en'], { type: 'region' });
      this.countryNames = new Map(codes.split(' ').flatMap(iso => [
        [normalize(iso), normalize(iso)], [normalize(names.of(iso)), normalize(iso)]
      ]));
    }
    return code ? this.countryNames.get(normalize(code)) : aliases[name] || this.countryNames.get(name);
  },

  renderMap() {
    const picker = document.getElementById('map-place-picker');
    const selected = picker.value;
    const filtered = this.mapDestinations().filter(place => this.passesFilter(place));
    picker.replaceChildren(new Option('Choose a place', ''), ...filtered.map(place =>
      new Option(this.getPlaceLabel(place) + ' · ' + this.getVisitorLabel(place), place.id)));
    picker.disabled = !filtered.length;
    picker.value = filtered.some(place => place.id === selected) ? selected : '';
    this.showMapDetails(filtered.filter(place => place.id === picker.value));
    TravelMap.drawMarkers();
    const missing = filtered.filter(place => !this.hasCoordinates(place)).length;
    if (!this.dataLoadError) this.setStatus(missing
      ? missing + ' saved places need coordinates. You can edit them from the list.'
      : filtered.length + ' destinations shown · Nearby pins are grouped.');
  },

  selectPlace(id) {
    const place = this.mapDestinations().find(item => this.passesFilter(item) &&
      (item.id === id || item.otherVisits.some(visit => visit.id === id)));
    document.getElementById('map-place-picker').value = place?.id || '';
    this.showMapDetails(place ? [place] : []);
    if (place) TravelMap.focus(place);
  },

  showMapDetails(places) {
    const details = document.getElementById('map-details');
    details.innerHTML = places.length ? places.map(place => this.getPopupHtml(place)).join('') :
      'Choose a map marker or a visited place.';
    TravelStorage.loadPhotos(details);
  },

  getPopupHtml(place) {
    const visitorText = this.escapeHtml(this.getVisitorLabel(place));
    const regionText = place.isRegional ? '<p class="travel-popup-region">Regional area · approximate map center</p>' : '';
    const dateText = place.date ? `<p>${this.escapeHtml(place.date)}</p>` : '';
    const notesText = place.notes ? `<p>${this.escapeHtml(place.notes)}</p>` : '';
    const photo = this.photoMarkup(place, 'Photo from ' + place.place);
    const id = this.escapeHtml(place.id);
    const individualHistory = place.sharedTrip && place.individualVisitedBy?.length
      ? '<p>Individual visits also recorded for ' +
        place.individualVisitedBy.map(person => person === 'emma' ? 'Emma' : 'Dom').join(' and ') + '.</p>' : '';
    const otherVisits = place.otherVisits?.length
      ? `<details><summary>Other visit records (${place.otherVisits.length})</summary>${place.otherVisits.map(visit => this.getPopupHtml(visit)).join('')}</details>` : '';
    return `<div class="travel-map-popup">
      <h3>${this.escapeHtml(this.getPlaceName(place))}</h3>
      <p>${this.escapeHtml(this.isNaplesFlorida(place) ? 'United States' : place.country)}</p>
      ${regionText}
      <p class="traveler-tag ${this.getMarkerKind(place)}">${visitorText}</p>
      ${dateText}${notesText}${photo}${individualHistory}
      <button type="button" data-travel-edit="${id}">Edit place</button>
      <button type="button" data-travel-delete="${id}">Delete place</button>
      ${otherVisits}
    </div>`;
  },

  safePhotoUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  },

  photoMarkup(record, alt, className = '') {
    const attributes = `class="${className}" alt="${this.escapeHtml(alt)}" loading="lazy" referrerpolicy="no-referrer"`;
    if (record.privatePhotoPath && TravelStorage.active) {
      return `<img ${attributes} data-private-photo="${this.escapeHtml(record.privatePhotoPath)}" hidden>`;
    }
    const photo = this.safePhotoUrl(record.photoUrl);
    return photo ? `<img ${attributes} src="${this.escapeHtml(photo)}">` : '';
  },

  validPrivatePhotoPath(value) {
    return /^travels\/(?:[\w-]+\/)*[\w-]+\.(?:webp|jpe?g|png|avif)$/i.test(value);
  },

  openPlaceModal(placeId = '', prefillQuery = '', wishlist = null) {
    this.searchToken = Symbol();
    const form = document.getElementById('place-form');
    const modal = document.getElementById('place-modal');
    const place = this.places.find(item => item.id === placeId);
    this.selectedLocation = place ? {
      name: place.place, country: place.country, countryCode: place.countryCode, latitude: place.latitude, longitude: place.longitude,
      locationType: place.locationType || '', isRegional: Boolean(place.isRegional),
      geocoder: place.geocoder || '', geocoderId: place.geocoderId || '', query: place.query || `${place.place}, ${place.country}`
    } : null;
    document.getElementById('place-modal-title').textContent = place ? 'Edit a place' : 'A place we’ve been';
    document.getElementById('place-id').value = place?.id || '';
    document.getElementById('place-search').value = place
      ? `${place.place}, ${place.country}`
      : prefillQuery;
    document.getElementById('place-visitors').value = place ? this.getVisitorValue(place) : '';
    document.getElementById('place-date').value = place?.date || '';
    document.getElementById('place-photo').value = place?.photoUrl || wishlist?.photoUrl || '';
    document.getElementById('place-private-photo').value = place?.privatePhotoPath || wishlist?.privatePhotoPath || '';
    document.getElementById('place-notes').value = place?.notes || wishlist?.notes || '';
    document.getElementById('place-form-error').textContent = '';
    document.getElementById('geocode-results').innerHTML = '';
    this.renderSelectedLocation();
    modal.showModal();

    if (!place && prefillQuery) void this.searchPlaces(prefillQuery);
    form.querySelector('input[type="search"]')?.focus();
  },

  renderSelectedLocation() {
    const summary = document.getElementById('selected-location-summary');
    if (!summary) return;
    if (!this.selectedLocation) {
      summary.classList.add('hidden');
      summary.textContent = '';
      return;
    }
    const regional = this.selectedLocation.isRegional ? ' · regional / approximate position' : '';
    summary.textContent = `Selected: ${this.selectedLocation.name}, ${this.selectedLocation.country}${regional}`;
    summary.classList.remove('hidden');
  },

  async searchPlaces(query) {
    const resultsEl = document.getElementById('geocode-results');
    const errorEl = document.getElementById('place-form-error');
    const searchTerm = query.trim();
    if (!searchTerm) {
      errorEl.textContent = 'Enter a city, region, or country to search.';
      return;
    }
    errorEl.textContent = '';
    resultsEl.innerHTML = '<p class="travel-field-hint">Searching Photon for matching map locations…</p>';
    const token = this.searchToken = Symbol();
    try {
      const results = await this.geocode(searchTerm);
      if (this.searchToken !== token) return;
      this.searchResults = results;
      if (!this.searchResults.length) {
        resultsEl.innerHTML = '<p class="travel-field-hint">No matching locations found. Try adding a country or region to the search.</p>';
        return;
      }
      resultsEl.innerHTML = this.searchResults.map((feature, index) => {
        const properties = feature.properties || {};
        const detail = [...new Set([properties.county, properties.state, properties.country].filter(Boolean))].join(', ');
        return `<button type="button" class="geocode-result" data-geocode-result="${index}">
          <strong>${this.escapeHtml(properties.name || searchTerm)}</strong>
          <span>${this.escapeHtml(detail || properties.type || 'Geocoded location')}</span>
        </button>`;
      }).join('');
    } catch (error) {
      if (this.searchToken !== token) return;
      console.error('Place search error:', error);
      resultsEl.innerHTML = '<p class="travel-form-error">Place search is unavailable right now. Check your connection and try again.</p>';
    }
  },

  chooseGeocodeResult(index) {
    const feature = this.searchResults[index];
    if (!feature) return;
    const properties = feature.properties || {};
    const [longitude, latitude] = feature.geometry.coordinates;
    const name = properties.name || document.getElementById('place-search').value.trim();
    const locationType = properties.type || properties.osm_value || '';
    const country = properties.country || (locationType === 'country' ? name : '');
    this.selectedLocation = {
      name,
      country,
      countryCode: properties.countrycode || '',
      latitude,
      longitude,
      locationType,
      isRegional: ['state', 'county', 'region', 'country', 'island'].includes(locationType),
      query: document.getElementById('place-search').value.trim(),
      geocoder: 'Photon'
    };
    if (properties.osm_type && properties.osm_id) {
      this.selectedLocation.geocoderId = properties.osm_type + properties.osm_id;
    }
    this.renderSelectedLocation();
    document.querySelectorAll('.geocode-result').forEach((button, buttonIndex) => {
      button.setAttribute('aria-pressed', String(buttonIndex === index));
    });
  },

  async savePlace(event) {
    event.preventDefault();
    const errorEl = document.getElementById('place-form-error');
    const placeId = document.getElementById('place-id').value;
    const placeName = document.getElementById('place-search').value.trim();
    const visitor = this.getVisitorMode(document.getElementById('place-visitors').value);
    if (!this.selectedLocation || !this.hasCoordinates(this.selectedLocation)) {
      errorEl.textContent = 'Choose a geocoding result before saving this map pin.';
      return;
    }
    if (!this.selectedLocation.country) {
      errorEl.textContent = 'Choose a location result that includes its country.';
      return;
    }
    if (!visitor) {
      errorEl.textContent = 'Choose who visited. “Together” is only for a trip you shared.';
      return;
    }

    const existing = this.places.find(place => place.id === placeId);
    if (placeId && !existing) {
      errorEl.textContent = 'This place was removed. Close the editor and choose another place.';
      return;
    }
    const place = {
      ...existing,
      id: existing?.id || this.makeId('place'),
      place: this.selectedLocation.name || placeName,
      country: this.selectedLocation.country,
      countryCode: this.selectedLocation.countryCode || '',
      query: this.selectedLocation.query,
      latitude: this.selectedLocation.latitude,
      longitude: this.selectedLocation.longitude,
      locationType: this.selectedLocation.locationType || '',
      isRegional: Boolean(this.selectedLocation.isRegional),
      geocoder: this.selectedLocation.geocoder || '',
      geocoderId: this.selectedLocation.geocoderId || '',
      ...visitor,
      ownershipVersion: 3,
      date: document.getElementById('place-date').value,
      photoUrl: document.getElementById('place-photo').value.trim(),
      privatePhotoPath: document.getElementById('place-private-photo').value.trim(),
      notes: document.getElementById('place-notes').value.trim(),
      isSeed: existing?.isSeed || false,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (place.photoUrl && !this.safePhotoUrl(place.photoUrl)) {
      errorEl.textContent = 'Use an HTTP or HTTPS link for a public photograph.';
      return;
    }
    if (place.privatePhotoPath && !this.validPrivatePhotoPath(place.privatePhotoPath)) {
      errorEl.textContent = 'Use a private bucket path such as travels/example.webp.';
      return;
    }
    if (this.places.some(other => other.id !== place.id && this.sameLocation(other, place) &&
        (Boolean(other.sharedTrip) === place.sharedTrip) &&
        (place.sharedTrip || other.visitedBy?.some(person => place.visitedBy.includes(person))))) {
      errorEl.textContent = 'This location is already saved for that traveler or trip type. Edit the existing pin.';
      return;
    }
    if (!await this.saveChange('places', place)) {
      errorEl.textContent = 'The place could not be saved.';
      return;
    }
    this.closeModal('place-modal');
    this.selectPlace(place.id);
  },

  sameLocation(first, second) {
    if (this.isNaplesFlorida(first) && this.isNaplesFlorida(second)) return true;
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const key = place => this.countryKey(place.country, place.countryCode) || normalize(place.country);
    if (key(first) !== key(second)) return false;
    if (first.geocoderId && first.geocoderId === second.geocoderId) return true;
    const sameName = normalize(first.place) === normalize(second.place);
    if (!this.hasCoordinates(first) || !this.hasCoordinates(second)) return sameName;
    const distance = Math.hypot(first.latitude - second.latitude, first.longitude - second.longitude);
    return distance < 0.002 || (sameName && (first.isRegional || second.isRegional || distance < 0.08));
  },

  deletePlace(placeId) {
    const place = this.places.find(item => item.id === placeId);
    if (!place || !confirm('Remove ' + place.place + ', ' + place.country + ' from our map?')) return;
    void this.saveChange('places', place, true);
  },

  renderDestinations() {
    const list = document.getElementById('destination-list');
    if (!list) return;
    const future = this.destinations.filter(destination => destination.status !== 'visited')
      .sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high'));
    const visited = this.destinations.filter(destination => destination.status === 'visited');
    const labels = { dreaming: 'Dreaming of', planning: 'Planning', visited: "We've been!" };
    const card = destination => `
      <article class="destination-item">
        ${this.photoMarkup(destination, '', 'wishlist-photo')}
        <div class="destination-item-heading">
          <div>
            <h3 class="destination-title">${this.escapeHtml(destination.name)}</h3>
            ${destination.country ? `<p class="destination-country">${this.escapeHtml(destination.country)}</p>` : ''}
            ${destination.priority === 'high' ? '<span class="wishlist-priority">High on our list</span>' : ''}
            <span class="destination-status ${this.escapeHtml(destination.status)}">${labels[destination.status] || 'Dreaming of'}</span>
          </div>
          <select class="destination-status-select" data-destination-status="${this.escapeHtml(destination.id)}" aria-label="Update status for ${this.escapeHtml(destination.name)}">
            <option value="dreaming" ${destination.status === 'dreaming' ? 'selected' : ''}>Dreaming of</option>
            <option value="planning" ${destination.status === 'planning' ? 'selected' : ''}>Planning</option>
            <option value="visited" ${destination.status === 'visited' ? 'selected' : ''}>We've been!</option>
          </select>
        </div>
        ${destination.notes ? `<p class="destination-note">${this.escapeHtml(destination.notes)}</p>` : ''}
        <div class="travel-card-actions">
          ${destination.status === 'visited' ? `<button type="button" data-destination-map="${this.escapeHtml(destination.id)}">add to map</button>` : ''}
          <button type="button" data-destination-edit="${this.escapeHtml(destination.id)}">edit</button>
          <button type="button" data-destination-delete="${this.escapeHtml(destination.id)}">delete</button>
        </div>
      </article>
    `;
    const visitedOpen = list.querySelector('details')?.open;
    list.innerHTML = future.map(card).join('') || '<p class="travel-empty-state">No future destinations saved yet.</p>';
    if (visited.length) list.innerHTML += `<details class="travel-visited-wishlist" ${visitedOpen ? 'open' : ''}><summary>Previously on the wishlist (${visited.length})</summary><div class="destination-list">${visited.map(card).join('')}</div></details>`;
    TravelStorage.loadPhotos(list);
  },

  async changeDestinationStatus(destinationId, status) {
    const destination = this.destinations.find(item => item.id === destinationId);
    if (!destination || !['dreaming', 'planning', 'visited'].includes(status)) return;
    const justVisited = status === 'visited' && destination.status !== 'visited';
    const saved = await this.saveChange('destinations', { ...destination, status, updatedAt: new Date().toISOString() });
    if (!saved) this.renderDestinations();
    if (saved && justVisited) this.offerMapAdd(destination);
  },

  offerMapAdd(destination) {
    if (!confirm('Add ' + destination.name + ' to the visited map? You’ll choose who went there next.')) return;
    this.openPlaceModal('', [destination.name, destination.country].filter(Boolean).join(', '), destination);
  },

  openDestinationEdit(destinationId = '') {
    const destination = this.destinations.find(item => item.id === destinationId);
    document.getElementById('destination-modal-title').textContent = destination ? 'Edit destination' : 'Add a destination';
    for (const [field, value] of Object.entries({
      id: destination?.id, name: destination?.name, country: destination?.country,
      note: destination?.notes, status: destination?.status || 'dreaming',
      priority: destination?.priority || 'normal', photo: destination?.photoUrl,
      'private-photo': destination?.privatePhotoPath
    })) document.getElementById('destination-edit-' + field).value = value || '';
    document.getElementById('destination-form-error').textContent = '';
    document.getElementById('destination-modal').showModal();
  },

  async saveDestinationEdit(event) {
    event.preventDefault();
    const value = field => document.getElementById('destination-edit-' + field).value.trim();
    const existing = this.destinations.find(item => item.id === value('id'));
    const error = document.getElementById('destination-form-error');
    if (value('id') && !existing) {
      error.textContent = 'This idea was removed. Close the editor and choose another idea.';
      return;
    }
    const now = new Date().toISOString();
    const destination = {
      ...existing, id: existing?.id || this.makeId('destination'), name: value('name'),
      country: value('country'), notes: value('note'), status: value('status'),
      priority: value('priority'), photoUrl: value('photo'), privatePhotoPath: value('private-photo'),
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    if (!destination.name) {
      error.textContent = 'Please add a destination name.';
      return;
    }
    if (destination.photoUrl && !this.safePhotoUrl(destination.photoUrl)) {
      error.textContent = 'Use an HTTP or HTTPS link for a public photograph.';
      return;
    }
    if (destination.privatePhotoPath && !this.validPrivatePhotoPath(destination.privatePhotoPath)) {
      error.textContent = 'Use a private bucket path such as travels/example.webp.';
      return;
    }
    if (!await this.saveChange('destinations', destination)) {
      error.textContent = 'The wishlist idea could not be saved.';
      return;
    }
    this.closeModal('destination-modal');
    if (destination.status === 'visited' && existing?.status !== 'visited') this.offerMapAdd(destination);
  },

  deleteDestination(destinationId) {
    const destination = this.destinations.find(item => item.id === destinationId);
    if (!destination || !confirm('Remove ' + destination.name + ' from our travel list?')) return;
    void this.saveChange('destinations', destination, true);
  },

  closeModal(id) {
    document.getElementById(id)?.close();
  },

  bindEvents() {
    document.getElementById('btn-add-place').addEventListener('click', () => this.openPlaceModal());
    document.getElementById('btn-search-place').addEventListener('click', () => {
      void this.searchPlaces(document.getElementById('place-search').value);
    });
    document.getElementById('place-search').addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void this.searchPlaces(event.currentTarget.value);
      }
    });
    document.getElementById('place-search').addEventListener('input', event => {
      this.searchToken = Symbol();
      document.getElementById('geocode-results').replaceChildren();
      if (!this.selectedLocation) return;
      const current = event.currentTarget.value.trim();
      const selectedLabel = `${this.selectedLocation.name}, ${this.selectedLocation.country}`;
      if (current !== selectedLabel && current !== this.selectedLocation.query) {
        this.selectedLocation = null;
        this.renderSelectedLocation();
      }
    });
    document.getElementById('place-form').addEventListener('submit', event => this.savePlace(event));
    document.getElementById('destination-edit-form').addEventListener('submit', event => this.saveDestinationEdit(event));
    document.getElementById('btn-add-destination').addEventListener('click', () => this.openDestinationEdit());

    document.querySelectorAll('[data-close-modal]').forEach(button => {
      button.addEventListener('click', () => this.closeModal(button.dataset.closeModal));
    });
    document.querySelectorAll('.travel-modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', event => {
        if (event.target === overlay) this.closeModal(overlay.id);
      });
    });

    document.querySelectorAll('[data-map-filter]').forEach(button => {
      button.addEventListener('click', () => {
        this.mapFilter = button.dataset.mapFilter;
        document.querySelectorAll('[data-map-filter]').forEach(filter => {
          filter.classList.toggle('active', filter === button);
          filter.setAttribute('aria-pressed', String(filter === button));
        });
        this.renderMap();
      });
    });

    document.getElementById('geocode-results').addEventListener('click', event => {
      const button = event.target.closest('[data-geocode-result]');
      if (button) this.chooseGeocodeResult(Number(button.dataset.geocodeResult));
    });

    document.getElementById('map-place-picker').addEventListener('change', event => {
      this.selectPlace(event.target.value);
    });

    document.getElementById('destination-list').addEventListener('click', event => {
      const edit = event.target.closest('[data-destination-edit]');
      const remove = event.target.closest('[data-destination-delete]');
      const map = event.target.closest('[data-destination-map]');
      if (edit) this.openDestinationEdit(edit.dataset.destinationEdit);
      if (remove) this.deleteDestination(remove.dataset.destinationDelete);
      if (map) {
        const destination = this.destinations.find(item => item.id === map.dataset.destinationMap);
        if (destination) this.offerMapAdd(destination);
      }
    });

    document.getElementById('destination-list').addEventListener('change', event => {
      const select = event.target.closest('[data-destination-status]');
      if (select) this.changeDestinationStatus(select.dataset.destinationStatus, select.value);
    });

    document.addEventListener('click', event => {
      const select = event.target.closest('[data-map-select]');
      if (select) this.selectPlace(select.dataset.mapSelect);
      const edit = event.target.closest('[data-travel-edit]');
      if (edit) this.openPlaceModal(edit.dataset.travelEdit);
      const remove = event.target.closest('[data-travel-delete]');
      if (remove) this.deletePlace(remove.dataset.travelDelete);
    });
  }
};

document.addEventListener('DOMContentLoaded', () => TravelApp.init());
