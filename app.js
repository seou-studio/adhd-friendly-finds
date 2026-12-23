/* ADHD-Friendly Finds — client-side filter, search, sort.
   Reads data/tools.json. No backend, no tracking. */
(function () {
  'use strict';

  var NEEDS = [
    { value: 'task-initiation', label: 'Task initiation' },
    { value: 'time-blindness', label: 'Time blindness' },
    { value: 'working-memory', label: 'Working memory' },
    { value: 'routines', label: 'Routines & habits' },
    { value: 'focus', label: 'Focus & distraction' },
    { value: 'body-doubling', label: 'Body doubling' },
    { value: 'sensory-calm', label: 'Sensory calm' },
    { value: 'life-admin', label: 'Home & admin' }
  ];

  var FORMATS = [
    { value: 'printable', label: 'Printable PDF' },
    { value: 'app', label: 'App' },
    { value: 'web', label: 'Web tool' },
    { value: 'service', label: 'Service' },
    { value: 'extension', label: 'Browser extension' },
    { value: 'physical', label: 'Physical' }
  ];

  var PRICES = [
    { value: 'free', label: 'Free to use' },
    { value: 'under_10', label: 'Under $10' },
    { value: 'ten_to_30', label: '$10–$30' },
    { value: 'subscription', label: 'Subscription' },
    { value: 'one_time', label: 'One-time $30+' }
  ];

  var PLATFORMS = [
    { value: 'pdf', label: 'PDF' },
    { value: 'ios', label: 'iOS' },
    { value: 'android', label: 'Android' },
    { value: 'web', label: 'Web' },
    { value: 'mac', label: 'Mac' },
    { value: 'windows', label: 'Windows' },
    { value: 'chrome', label: 'Chrome' },
    { value: 'firefox', label: 'Firefox' }
  ];

  var BAND_LABEL = {
    free: 'Free',
    under_10: 'Under $10',
    ten_to_30: '$10–$30',
    subscription: 'Subscription',
    one_time: 'One-time $30+'
  };

  var state = {
    q: '',
    needs: [],
    formats: [],
    prices: [],
    platforms: [],
    sort: 'featured'
  };

  var DATA = null;
  var ITEMS = [];
  var EDITORIAL = [];
  var HOUSE = [];
  var FEATURED = [];

  var els = {};

  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function labelFor(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i].value === value) return list[i].label;
    return value;
  }

  function toggleIn(arr, value) {
    var idx = arr.indexOf(value);
    if (idx === -1) arr.push(value); else arr.splice(idx, 1);
  }

  /* ---------- state <-> URL ---------- */
  function readURL() {
    var p = new URLSearchParams(window.location.search);
    state.q = (p.get('q') || '').trim();
    state.needs = (p.get('need') || '').split(',').filter(Boolean);
    state.formats = (p.get('format') || '').split(',').filter(Boolean);
    state.prices = (p.get('price') || '').split(',').filter(Boolean);
    state.platforms = (p.get('platform') || '').split(',').filter(Boolean);
    var s = p.get('sort');
    if (s === 'featured' || s === 'newest' || s === 'az' || s === 'price') state.sort = s;
  }

  function writeURL() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.needs.length) p.set('need', state.needs.join(','));
    if (state.formats.length) p.set('format', state.formats.join(','));
    if (state.prices.length) p.set('price', state.prices.join(','));
    if (state.platforms.length) p.set('platform', state.platforms.join(','));
    if (state.sort !== 'featured') p.set('sort', state.sort);
    var qs = p.toString();
    var next = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    window.history.replaceState(null, '', next);
  }

  /* ---------- filtering ---------- */
  function matchesPrice(item, prices) {
    if (!prices.length) return true;
    var band = item.price && item.price.band;
    var freeTier = !!(item.price && item.price.free_tier === true);
    for (var i = 0; i < prices.length; i++) {
      var v = prices[i];
      if (v === 'free' && (band === 'free' || freeTier)) return true;
      if (v === 'budget' && (band === 'free' || band === 'under_10' || freeTier)) return true;
      if (v === 'under_10' && band === 'under_10') return true;
      if (v === 'ten_to_30' && band === 'ten_to_30') return true;
      if (v === 'subscription' && band === 'subscription') return true;
      if (v === 'one_time' && band === 'one_time') return true;
    }
    return false;
  }

  function matchesAny(list, selected) {
    if (!selected.length) return true;
    for (var i = 0; i < list.length; i++) if (selected.indexOf(list[i]) !== -1) return true;
    return false;
  }

  function searchIndex(item) {
    if (item._search != null) return item._search;
    var parts = [
      item.name, item.maker, item.tagline,
      labelFor(NEEDS, ''), item.needs.map(function (n) { return labelFor(NEEDS, n); }).join(' '),
      labelFor(FORMATS, item.format),
      (item.platforms || []).map(function (p) { return labelFor(PLATFORMS, p); }).join(' ')
    ];
    item._search = parts.join(' ').toLowerCase();
    return item._search;
  }

  function priceValue(item) {
    var band = item.price && item.price.band;
    if (band === 'free') return 0;
    var txt = (item.price && item.price.text) || '';
    var m = txt.match(/\$\s?([0-9]+(?:\.[0-9]+)?)/);
    if (m) {
      var n = parseFloat(m[1]);
      return isNaN(n) ? 9999 : n;
    }
    return 9998; // free tier, price shown in app: sort near the top but after free
  }

  function getFiltered() {
    var q = state.q.toLowerCase().trim();
    var terms = q ? q.split(/\s+/) : [];
    var out = EDITORIAL.filter(function (item) {
      if (terms.length) {
        var hay = searchIndex(item);
        for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) === -1) return false;
      }
      if (!matchesAny(item.needs || [], state.needs)) return false;
      if (state.formats.length && state.formats.indexOf(item.format) === -1) return false;
      if (!matchesPrice(item, state.prices)) return false;
      if (state.platforms.length && !matchesAny(item.platforms || [], state.platforms)) return false;
      return true;
    });

    var indexed = out.map(function (item, i) { return { item: item, i: EDITORIAL.indexOf(item) }; });

    if (state.sort === 'az') {
      indexed.sort(function (a, b) { return a.item.name.localeCompare(b.item.name, 'en'); });
    } else if (state.sort === 'newest') {
      indexed.sort(function (a, b) {
        var d = String(b.item.added || '').localeCompare(String(a.item.added || ''));
        return d !== 0 ? d : a.item.name.localeCompare(b.item.name, 'en');
      });
    } else if (state.sort === 'price') {
      indexed.sort(function (a, b) {
        var d = priceValue(a.item) - priceValue(b.item);
        return d !== 0 ? d : a.item.name.localeCompare(b.item.name, 'en');
      });
    } else {
      // editor's order: paid placements first (if any), then original order
      var rank = { spotlight: 0, featured: 1, house: 2, free: 3 };
      indexed.sort(function (a, b) {
        var ra = rank[a.item.tier] != null ? rank[a.item.tier] : 3;
        var rb = rank[b.item.tier] != null ? rank[b.item.tier] : 3;
        return ra !== rb ? ra - rb : a.i - b.i;
      });
    }
    return indexed.map(function (x) { return x.item; });
  }

  /* ---------- card rendering ---------- */
  function badgeHTML(item) {
    var out = [];
    if (item.tier === 'spotlight') out.push('<span class="badge badge-spotlight">Spotlight (paid placement)</span>');
    else if (item.tier === 'featured') out.push('<span class="badge badge-featured">Featured (paid placement)</span>');
    if (item.tier === 'house') out.push('<span class="badge badge-house">House pick · Our own product</span>');
    if (item.affiliate && item.affiliate.active_on_link) out.push('<span class="badge badge-affiliate">Affiliate link</span>');
    return out.join('');
  }

  function cardHTML(item, opts) {
    opts = opts || {};
    var needs = (item.needs || []).map(function (n) {
      return '<button type="button" class="tag-btn" data-need-tag="' + esc(n) + '" title="Filter by ' + esc(labelFor(NEEDS, n)) + '">' + esc(labelFor(NEEDS, n)) + '</button>';
    }).join('');

    var platforms = (item.platforms || []).map(function (p) { return labelFor(PLATFORMS, p); }).join(', ');
    var metaParts = ['<span class="meta-format">' + esc(labelFor(FORMATS, item.format)) + '</span>'];
    if (platforms) metaParts.push('<span class="meta-dot">·</span><span>' + esc(platforms) + '</span>');

    var notes = [];
    if (item.disclosure) {
      notes.push('<p class="card-note card-note-disclosure"><strong>' + esc(item.disclosure) + '</strong></p>');
    }
    if (item.affiliate && !item.affiliate.active_on_link) {
      var comm = item.affiliate.commission ? ' ' + item.affiliate.commission : '';
      notes.push('<p class="card-note"><strong>Affiliate program available</strong> (' + esc(item.affiliate.status) + ').' + esc(comm) + ' Our link is a plain link — we earn no commission unless the card says Affiliate link.</p>');
    }
    if (item.affiliate && item.affiliate.active_on_link) {
      notes.push('<p class="card-note"><strong>Affiliate link</strong> — we may earn a commission if you buy through this link. It never changes our listing or ranking.</p>');
    }

    var isHouse = item.tier === 'house';
    var isAff = !!(item.affiliate && item.affiliate.active_on_link);
    var rel = isAff ? 'sponsored noopener' : 'noopener';
    var btnLabel = isHouse ? 'View on Gumroad →' : (item.format === 'printable' ? 'View printable →' : 'Visit site →');
    var cardClass = 'card' + (isHouse ? ' card-house' : '') + (item.paid_placement ? ' card-paid' : '');

    var verifiedTxt = item.last_checked ? 'Verified ' + esc(item.last_checked) : 'Not yet re-checked';
    var verifiedTitle = 'Link and price were opened and checked on this date. It is not a quality rating.';

    return '' +
      '<article class="' + cardClass + '" data-id="' + esc(item.id) + '">' +
        '<div class="card-top">' +
          '<h3 class="card-name"><a href="' + esc(item.url) + '" target="_blank" rel="' + rel + '">' + esc(item.name) + '</a></h3>' +
          '<div class="card-badges">' + badgeHTML(item) + '</div>' +
        '</div>' +
        '<p class="card-maker">by ' + esc(item.maker) + '</p>' +
        '<p class="card-tagline">' + esc(item.tagline) + '</p>' +
        '<div class="card-needs">' + needs + '</div>' +
        '<div class="card-meta">' + metaParts.join('') + '</div>' +
        '<p class="card-price"><strong>' + esc(BAND_LABEL[item.price.band] || 'Price') + ':</strong> ' + esc(item.price.text) + '</p>' +
        (notes.length ? '<div class="card-notes">' + notes.join('') + '</div>' : '') +
        '<div class="card-footer">' +
          '<span class="verified" title="' + esc(verifiedTitle) + '">' + verifiedTxt + '</span>' +
          '<a class="btn ' + (isHouse ? 'btn-secondary' : 'btn-primary') + ' btn-card" href="' + esc(item.url) + '" target="_blank" rel="' + rel + '">' + btnLabel + '</a>' +
        '</div>' +
      '</article>';
  }

  /* ---------- chips ---------- */
  function buildChips(container, list, stateKey, dataGroup) {
    container.innerHTML = list.map(function (opt) {
      return '<button type="button" class="chip" data-group="' + dataGroup + '" data-value="' + esc(opt.value) + '" aria-pressed="false">' + esc(opt.label) + '</button>';
    }).join('');
  }

  function syncChips() {
    document.querySelectorAll('#needChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.needs.indexOf(b.dataset.value) !== -1));
    });
    document.querySelectorAll('#formatChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.formats.indexOf(b.dataset.value) !== -1));
    });
    document.querySelectorAll('#priceChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.prices.indexOf(b.dataset.value) !== -1));
    });
    document.querySelectorAll('#platformChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(state.platforms.indexOf(b.dataset.value) !== -1));
    });

    var quickMap = {
      'cannot-start': state.needs.indexOf('task-initiation') !== -1,
      'time-blindness': state.needs.indexOf('time-blindness') !== -1,
      'routines': state.needs.indexOf('routines') !== -1,
      'body-doubling': state.needs.indexOf('body-doubling') !== -1,
      'budget': state.prices.indexOf('budget') !== -1,
      'printable': state.formats.indexOf('printable') !== -1
    };
    document.querySelectorAll('#quickChips .quick').forEach(function (b) {
      b.setAttribute('aria-pressed', String(!!quickMap[b.dataset.quick]));
    });

    var count = state.needs.length + state.formats.length + state.prices.length + state.platforms.length;
    els.filterCount.hidden = count === 0;
    els.filterCount.textContent = count ? String(count) : '';
    els.resetFilters.hidden = count === 0 && !state.q;
  }

  /* ---------- render ---------- */
  function render() {
    syncChips();
    var list = getFiltered();

    els.resultLine.innerHTML = 'Showing <strong>' + list.length + '</strong> of <strong>' + EDITORIAL.length + '</strong> independent listings' +
      (HOUSE.length ? ' · <span class="result-house-note">' + HOUSE.length + ' house picks are shown above and kept out of this list</span>' : '') +
      (state.q ? ' · search: “' + esc(state.q) + '”' : '');

    els.cardGrid.innerHTML = list.map(function (item) { return cardHTML(item); }).join('');
    els.emptyState.hidden = list.length !== 0;

    els.search.value = state.q;
    els.searchClear.hidden = !state.q;
    els.sort.value = state.sort;

    writeURL();
  }

  function renderStaticStrips() {
    if (FEATURED.length) {
      els.featuredList.innerHTML = FEATURED.map(function (item) { return cardHTML(item); }).join('');
    } else {
      els.featuredList.innerHTML = '' +
        '<div class="featured-open">' +
          '<p><strong>Featured (paid placement) spots are open.</strong> $19 for 12 months — one labelled card here at the top. Payment never changes rankings or editorial review, and paying never removes or demotes another listing.</p>' +
          '<a class="btn btn-ghost btn-card" href="#submit">See Featured options →</a>' +
        '</div>';
    }
    els.featuredStrip.hidden = false;

    if (HOUSE.length) {
      els.houseList.innerHTML = HOUSE.map(function (item) { return cardHTML(item); }).join('');
      els.houseStrip.hidden = false;
    } else {
      els.houseStrip.hidden = true;
    }
  }

  function injectJSONLD() {
    try {
      var ld = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        'name': DATA.site,
        'description': DATA.tagline,
        'numberOfItems': ITEMS.length,
        'itemListElement': ITEMS.map(function (item, idx) {
          return {
            '@type': 'ListItem',
            'position': idx + 1,
            'name': item.name,
            'url': item.url,
            'description': item.tagline
          };
        })
      };
      var s = document.createElement('script');
      s.type = 'application/ld+json';
      s.textContent = JSON.stringify(ld);
      document.head.appendChild(s);
    } catch (e) { /* non-fatal */ }
  }

  /* ---------- events ---------- */
  function bindEvents() {
    var searchTimer = null;
    els.search.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.q = els.search.value.trim();
        render();
      }, 120);
    });
    els.searchForm.addEventListener('submit', function (e) {
      e.preventDefault();
      state.q = els.search.value.trim();
      render();
    });
    els.searchClear.addEventListener('click', function () {
      state.q = '';
      els.search.value = '';
      render();
      els.search.focus();
    });

    document.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip[data-group]');
      if (chip) {
        var g = chip.dataset.group;
        var v = chip.dataset.value;
        if (g === 'need') toggleIn(state.needs, v);
        else if (g === 'format') toggleIn(state.formats, v);
        else if (g === 'price') toggleIn(state.prices, v);
        else if (g === 'platform') toggleIn(state.platforms, v);
        render();
        return;
      }
      var quick = e.target.closest('.quick[data-quick]');
      if (quick) {
        var q = quick.dataset.quick;
        if (q === 'cannot-start') toggleIn(state.needs, 'task-initiation');
        else if (q === 'time-blindness') toggleIn(state.needs, 'time-blindness');
        else if (q === 'routines') toggleIn(state.needs, 'routines');
        else if (q === 'body-doubling') toggleIn(state.needs, 'body-doubling');
        else if (q === 'budget') toggleIn(state.prices, 'budget');
        else if (q === 'printable') toggleIn(state.formats, 'printable');
        render();
        return;
      }
      var tag = e.target.closest('[data-need-tag]');
      if (tag) {
        toggleIn(state.needs, tag.dataset.needTag);
        render();
      }
    });

    els.sort.addEventListener('change', function () {
      state.sort = els.sort.value;
      render();
    });

    els.resetFilters.addEventListener('click', function () {
      state.q = '';
      state.needs = [];
      state.formats = [];
      state.prices = [];
      state.platforms = [];
      state.sort = 'featured';
      render();
    });

    els.emptyBudget.addEventListener('click', function () {
      state.q = '';
      state.needs = [];
      state.formats = [];
      state.platforms = [];
      state.prices = ['budget'];
      render();
    });

    els.filterToggle.addEventListener('click', function () {
      var open = els.filterToggle.getAttribute('aria-expanded') === 'true';
      els.filterToggle.setAttribute('aria-expanded', String(!open));
      els.filterPanel.classList.toggle('is-open', !open);
    });
  }

  function setupMobileFilter() {
    var mobile = window.matchMedia('(max-width: 720px)').matches;
    if (mobile) {
      els.filterToggle.setAttribute('aria-expanded', 'false');
      els.filterPanel.classList.remove('is-open');
    } else {
      els.filterToggle.setAttribute('aria-expanded', 'true');
      els.filterPanel.classList.add('is-open');
    }
  }

  function cacheEls() {
    els = {
      search: $('search'),
      searchForm: $('searchForm'),
      searchClear: $('searchClear'),
      sort: $('sort'),
      filterToggle: $('filterToggle'),
      filterPanel: $('filterPanel'),
      filterCount: $('filterCount'),
      resetFilters: $('resetFilters'),
      resultLine: $('resultLine'),
      cardGrid: $('cardGrid'),
      emptyState: $('emptyState'),
      emptyBudget: $('emptyBudget'),
      featuredStrip: $('featuredStrip'),
      featuredList: $('featuredList'),
      houseStrip: $('houseStrip'),
      houseList: $('houseList'),
      heroMeta: $('heroMeta'),
      footerUpdated: $('footerUpdated'),
      disclosureText: $('disclosureText')
    };
  }

  function init(data) {
    DATA = data;
    ITEMS = data.items || [];
    EDITORIAL = ITEMS.filter(function (i) { return i.tier !== 'house' && !i.paid_placement; });
    HOUSE = ITEMS.filter(function (i) { return i.tier === 'house' && !i.paid_placement; });
    FEATURED = ITEMS.filter(function (i) { return i.tier === 'featured' || i.tier === 'spotlight'; });

    readURL();
    setupMobileFilter();

    buildChips($('needChips'), NEEDS, 'needs', 'need');
    buildChips($('formatChips'), FORMATS, 'formats', 'format');
    buildChips($('priceChips'), PRICES, 'prices', 'price');
    buildChips($('platformChips'), PLATFORMS, 'platforms', 'platform');

    renderStaticStrips();
    bindEvents();

    els.heroMeta.textContent = EDITORIAL.length + ' independent listings' +
      (HOUSE.length ? ' + ' + HOUSE.length + ' house picks' : '') +
      ' · prices & links checked ' + data.updated + ' · for informational purposes only, not medical advice';

    if (els.footerUpdated) els.footerUpdated.textContent = data.updated || data.updated;
    if (els.disclosureText && data.disclosure) {
      els.disclosureText.textContent = data.disclosure;
    }

    injectJSONLD();
    render();
  }

  function showLoadError() {
    els.heroMeta.textContent = 'Could not load the list. If you opened this file directly, preview it through a local server (see README).';
    els.resultLine.textContent = 'The tool list could not be loaded.';
    els.cardGrid.innerHTML = '<div class="empty-state"><h3>The list could not be loaded.</h3><p>Serve this folder with a static server (or deploy it) so <code>data/tools.json</code> can be read.</p></div>';
  }

  document.addEventListener('DOMContentLoaded', function () {
    cacheEls();
    fetch('data/tools.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(init)
      .catch(function (err) {
        console.error(err);
        showLoadError();
      });
  });
})();
