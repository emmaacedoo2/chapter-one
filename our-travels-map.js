// Approximate geographic centers for starter records without saved coordinates.
const TravelCoordinates = {
  Madrid: [40.4168, -3.7038], Galicia: [42.575, -8.13], Asturias: [43.29, -5.99],
  'La Rioja': [42.29, -2.54], Zaragoza: [41.6488, -0.8891], Alicante: [38.3452, -0.481],
  'Castellón': [39.9864, -0.0513], Valencia: [39.4699, -0.3763], Murcia: [37.9922, -1.1307],
  Tarragona: [41.1189, 1.2445], Barcelona: [41.3874, 2.1686], 'Gran Canaria': [27.96, -15.60],
  Tenerife: [28.29, -16.57], Portugal: [39.55, -8.0], London: [51.5072, -0.1276],
  Venice: [45.4408, 12.3155], Rome: [41.9028, 12.4964], Milan: [45.4642, 9.19],
  Naples: [40.8518, 14.2681], Florida: [27.77, -81.69], Alabama: [32.80, -86.79],
  Nashville: [36.1627, -86.7816], Pittsburgh: [40.4406, -79.9959],
  'Saint Petersburg': [59.9343, 30.3351]
};

const TravelMap = {
  width: 1000,
  height: 500,

  init(app) {
    const container = document.getElementById('travel-map');
    if (!window.L || !window.d3?.geoEqualEarth || !window.topojson) {
      container.textContent = 'The atlas could not load. Use the visited-place list below.';
      document.getElementById('map-reset').hidden = true;
      return;
    }
    this.app = app;
    // D3 clips on the sphere before projecting. Leaflet navigates the resulting
    // plane so the SVG, markers and hit targets always share one projection.
    const sphere = { type: 'Sphere' };
    this.projection = d3.geoEqualEarth().fitSize([this.width, this.height], sphere);
    this.path = d3.geoPath(this.projection);
    this.bounds = L.latLngBounds([-this.height, 0], [0, this.width]);
    const map = this.map = L.map(container, {
      crs: L.CRS.Simple, minZoom: -4, maxZoom: 8, zoomSnap: 0.1, zoomDelta: 0.8,
      scrollWheelZoom: false, maxBoundsViscosity: 0.9,
      maxBounds: this.bounds.pad(0.25), attributionControl: true,
      zoomAnimation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    });
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/">Natural Earth</a>');
    this.markers = L.layerGroup().addTo(map);
    this.reset();
    this.drawAtlas();
    map.on('zoomend', () => {
      this.drawMarkers();
      this.updateDetail();
    });
    map.on('resize', () => {
      if (this.worldView) this.reset();
      this.drawMarkers();
    });
    map.on('dragstart zoomstart', () => { this.worldView = false; });
    map.on('popupopen', event => TravelStorage.loadPhotos(event.popup.getElement()));
    document.getElementById('map-reset').addEventListener('click', () => this.reset());
  },

  reset() {
    this.map.closePopup();
    this.map.fitBounds(this.bounds, { paddingTopLeft: [17, 48], paddingBottomRight: [17, 25], animate: false });
    this.worldView = true;
  },

  projectLocation(latitude, longitude) {
    const [x, y] = this.projection([longitude, latitude]);
    return L.latLng(-y, x);
  },

  async drawAtlas() {
    try {
      await this.drawOutline('110m');
      this.updateDetail();
      const oceans = [
        [0, -142, 'Pacific Ocean'], [0, -33, 'Atlantic Ocean'], [-26, 79, 'Indian Ocean']
      ];
      for (const [lat, lon, name] of oceans) {
        L.marker(this.projectLocation(lat, lon), {
          pane: 'shadowPane', interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'atlas-ocean-label', html: name, iconSize: [104, 16] })
        }).addTo(this.map);
      }
    } catch {
      document.getElementById('travel-map').classList.add('atlas-unavailable');
      document.getElementById('travel-map').setAttribute('aria-label', 'World map with destination markers. Geographic outlines could not load.');
    }
  },

  updateDetail() {
    const zoomed = this.map.getZoom() >= 1.6;
    this.map.getContainer().classList.toggle('atlas-zoomed', zoomed);
    if (!zoomed || !this.outline || this.detailRequested) return;
    this.detailRequested = true;
    void this.drawOutline('50m').catch(() => { this.detailRequested = false; });
  },

  outlinePaths(atlas) {
    return {
      land: this.path(topojson.feature(atlas, atlas.objects.land)),
      borders: this.path(topojson.mesh(atlas, atlas.objects.countries, (first, second) => first !== second))
    };
  },

  async drawOutline(scale) {
    const response = await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-' + scale + '.json');
    if (!response.ok) throw new Error('Basemap unavailable');
    const atlas = await response.json();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
    svg.setAttribute('aria-hidden', 'true');
    const paths = this.outlinePaths(atlas);
    for (const [name, data] of Object.entries(paths)) {
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.setAttribute('class', 'atlas-' + name);
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      path.setAttribute('d', data);
      svg.append(path);
    }
    const outline = L.svgOverlay(svg, this.bounds, { interactive: false }).addTo(this.map);
    this.outline?.remove();
    this.outline = outline;
  },

  drawMarkers() {
    if (!this.map) return;
    this.markers.clearLayers();
    const { app, map } = this;
    const clusters = [];
    for (const place of app.mapDestinations().filter(item => app.passesFilter(item) && app.hasCoordinates(item))) {
      const center = this.projectLocation(place.latitude, place.longitude);
      const point = map.project(center);
      const nearby = clusters.find(group => group.point.distanceTo(point) < 25);
      if (nearby) nearby.places.push(place);
      else clusters.push({ center, point, places: [place] });
    }

    for (const { center, places } of clusters) {
      const single = places.length === 1;
      const kinds = new Set(places.map(place => app.getMarkerKind(place)));
      const kind = kinds.size === 1 ? [...kinds][0] : 'mixed';
      const label = single ? app.getPlaceLabel(places[0]) : `${places.length} nearby destinations`;
      const marker = L.marker(center, {
        title: label, alt: label, riseOnHover: true,
        icon: L.divIcon({
          className: `atlas-marker ${kind} ${single ? '' : 'atlas-cluster'}`,
          html: `<span aria-hidden="true">${single ? '' : places.length}</span>`,
          iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -17]
        })
      }).addTo(this.markers);
      const tooltip = single ? label + ' · ' + app.getVisitorLabel(places[0]) : label;
      marker.getElement()?.setAttribute('aria-label', tooltip);
      marker.bindTooltip(app.escapeHtml(tooltip), { direction: 'top', offset: [0, -15], className: 'atlas-tooltip' });
      if (single) {
        marker.bindPopup(() => app.getPopupHtml(places[0]), { maxWidth: 250, maxHeight: 240 });
      } else {
        const menu = places.map(place => `<button type="button" data-map-select="${app.escapeHtml(place.id)}">${app.escapeHtml(app.getPlaceName(place))} <small>${app.escapeHtml(place.country)}</small></button>`).join('');
        marker.bindPopup(`<div class="atlas-cluster-menu"><strong>${label}</strong>${menu}</div>`, { maxHeight: 160 });
      }
    }
  },

  focus(place) {
    if (!this.map || !this.app.hasCoordinates(place)) return;
    this.map.closePopup();
    this.map.setView(this.projectLocation(place.latitude, place.longitude), Math.max(3.4, this.map.getZoom()), { animate: false });
  }
};
