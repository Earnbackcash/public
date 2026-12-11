/* ==========================================================================
   SECTION 1: STATE, STORAGE & DOM REFERENCES
   Linked with: localStorage ("backcash_state_v1", "ebc_saved_v1", "ebc_recent_v1")
   ========================================================================== */
const STORAGE_KEY = "backcash_state_v1";
const SAVED_KEY = "ebc_saved_v1";
const RECENT_KEY = "ebc_recent_v1";
const BATCH_SIZE = 12;

const DEFAULT_DATA = {
  theme: "light"
};

let appData = loadAppData();

const state = {
  category: "All",
  query: "",
  sortBy: "featured",
  freeDeliveryOnly: false,
  visibleLimit: BATCH_SIZE
};

const el = {
  html: document.documentElement,
  themeToggle: document.getElementById("themeToggle"),
  logoLink: document.getElementById("logoLink"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  searchGoBtn: document.getElementById("searchGoBtn"),
  categoryStrip: document.getElementById("categoryStrip"),
  recentViewedSection: document.getElementById("recentViewedSection"),
  feedContainer: document.getElementById("feedContainer"),
  cookieBar: document.getElementById("cookieBar"),
  cookieEssentialBtn: document.getElementById("cookieEssentialBtn"),
  cookieAcceptBtn: document.getElementById("cookieAcceptBtn")
};

function loadAppData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_DATA, ...JSON.parse(raw) } : { ...DEFAULT_DATA };
  } catch {
    return { ...DEFAULT_DATA };
  }
}

function saveAppData() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch (_) {}
}

function formatGBP(num) {
  return "£" + Number(num || 0).toFixed(2);
}

function escapeHTML(str) {
  return String(str || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

/* ==========================================================================
   SECTION 2: THEME CONTROLLER & TWO-TIER SMART HEADROOM HEADER
   ========================================================================== */
function applyTheme(theme) {
  appData.theme = theme === "dark" ? "dark" : "light";
  el.html.setAttribute("data-theme", appData.theme);
  if (el.themeToggle) {
    el.themeToggle.title = appData.theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode";
  }
  saveAppData();
}

function initHeadroomHeader() {
  const header = document.getElementById("siteHeader");
  const tier1 = document.getElementById("ebcHeaderTop");
  if (!header || !tier1) return;

  const updateTier1Height = () => {
    header.style.setProperty("--tier1-h", tier1.offsetHeight + "px");
  };
  updateTier1Height();
  window.addEventListener("resize", updateTier1Height, { passive: true });

  let lastY = window.scrollY || 0;
  const DELTA = 8;

  window.addEventListener("scroll", () => {
    const y = window.scrollY || 0;
    const diff = y - lastY;

    if (y <= 12) {
      header.classList.remove("tier1-collapsed", "header-hidden");
      lastY = y;
      return;
    }

    if (Math.abs(diff) < DELTA) return;

    if (diff > 0 && y > 60) {
      // Scrolling down: hide both Tier 1 and Tier 2
      header.classList.add("tier1-collapsed", "header-hidden");
    } else if (diff < 0) {
      // Scrolling up mid-page: keep Tier 1 hidden, reveal only Tier 2
      header.classList.add("tier1-collapsed");
      header.classList.remove("header-hidden");
    }

    lastY = y;
  }, { passive: true });
}

function initAnimatedSearchPlaceholder() {
  if (!el.searchInput) return;
  const prompts = [
    "Search Sony headphones, TVs...",
    "Search cordless drills, tools...",
    "Search coffee machines, air fryers...",
    "Search Dyson, Shark, Apple...",
    "Search UK stores or EAN codes..."
  ];
  let idx = 0;

  setInterval(() => {
    if (document.activeElement === el.searchInput || el.searchInput.value.trim()) return;
    idx = (idx + 1) % prompts.length;
    el.searchInput.setAttribute("placeholder", prompts[idx]);
  }, 3000);
}

/* ==========================================================================
   SECTION 3: SAVED DEALS & RECENTLY VIEWED HELPERS
   ========================================================================== */
function getSavedList() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function isProductSaved(id) {
  return getSavedList().some(entry => String(entry.id) === String(id));
}

function toggleSavedProduct(prod) {
  if (!prod) return;
  const list = getSavedList();
  const idx = list.findIndex(entry => String(entry.id) === String(prod.id));
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    const offers = getSortedOffers(prod);
    const minPrice = offers.length ? Number(offers[0].price) : 0;
    list.unshift({
      id: prod.id,
      savedPrice: minPrice,
      savedAt: Date.now()
    });
  }
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch (_) {}
  window.dispatchEvent(new Event("ebc-saved-updated"));
}

function isProductViewed(id) {
  try {
    const cur = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return cur.some(x => String(x) === String(id));
  } catch {
    return false;
  }
}

function removeRecentlyViewed(id) {
  try {
    const next = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter(x => String(x) !== String(id));
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch (_) {}
}


function recordRecentlyViewed(id) {
  if (!id) return;
  try {
    const cur = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter(x => String(x) !== String(id));
    cur.unshift(String(id));
    localStorage.setItem(RECENT_KEY, JSON.stringify(cur.slice(0, 6)));
  } catch (_) {}
}

function renderRecentlyViewed() {
  if (!el.recentViewedSection) return;
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (_) {}
  const items = ids
    .map(id => CATALOG.find(p => String(p.id) === String(id) && p.type === "product"))
    .filter(Boolean)
    .slice(0, 4);

  if (items.length < 2) {
    el.recentViewedSection.classList.add("hidden");
    el.recentViewedSection.innerHTML = "";
    return;
  }

  const cardsHtml = items.map(prod => {
    const best = getBestOffer(prod);
    const thumb = prod.imageUrl
      ? `<img src="${escapeHTML(prod.imageUrl)}" alt="${escapeHTML(prod.title)}" loading="lazy" />`
      : `<span>${escapeHTML(prod.icon || "📦")}</span>`;
    return `
      <a href="product.html?id=${encodeURIComponent(prod.id)}" class="ebc-recent-pill">
        <div class="ebc-recent-thumb">${thumb}</div>
        <div class="ebc-recent-meta">
          <span class="ebc-recent-title">${escapeHTML(prod.title)}</span>
          <span class="ebc-recent-price">${best ? formatGBP(best.price) : "Compare"}</span>
        </div>
      </a>
    `;
  }).join("");

  el.recentViewedSection.classList.remove("hidden");
  el.recentViewedSection.innerHTML = `
    <div class="ebc-recent-head">
      <span>Recently Viewed</span>
      <button type="button" class="ebc-recent-clear" id="clearRecentBtn">Clear</button>
    </div>
    <div class="ebc-recent-row">${cardsHtml}</div>
  `;
}/* ==========================================================================
   SECTION 4: CATEGORY STRIP, SIGNATURE PRODUCT CARDS & 12-CARD BATCH FEED
   ========================================================================== */
const CATEGORY_ICONS = {
  "All": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg>',
  "Beauty": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path></svg>',
  "Books, Music & Film": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>',
  "DIY, Garden & Tools": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>',
  "Fashion": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>',
  "Gaming & Consoles": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="12" x2="10" y2="12"></line><line x1="8" y1="10" x2="8" y2="14"></line><rect x="2" y="6" width="20" height="12" rx="4"></rect></svg>',
  "Health & Pharmacy": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"></path><rect x="3" y="3" width="18" height="18" rx="4"></rect></svg>',
  "Home & Kitchen": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
  "Sports & Outdoors": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>',
  "Tech & Audio": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"></path><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"></path></svg>'
};

function getCategoryIcon(cat) {
  return CATEGORY_ICONS[cat] || CATEGORY_ICONS["All"];
}

function updateMobileCatButton() {
  const iconSlot = document.getElementById("catDropIcon");
  const btn = document.getElementById("catDropBtn");
  if (iconSlot) iconSlot.innerHTML = getCategoryIcon(state.category);
  if (btn) {
    const label = state.category === "All" ? "All Deals" : state.category;
    btn.title = "Category: " + label;
    btn.setAttribute("aria-label", "Category: " + label);
  }
}

function renderCategories() {
  if (!el.categoryStrip) return;
  const pinned = ["All", "Black Friday"];
  const hasItems = cat => {
    if (cat === "All") return CATALOG.length > 0;
    return CATALOG.some(i => i.category === cat);
  };

  const activeCats = CATEGORIES.filter(hasItems);
  const pinnedList = pinned.filter(p => activeCats.includes(p));
  const alphaList = activeCats
    .filter(c => !pinned.includes(c))
    .sort((a, b) => a.localeCompare(b, "en-GB"));

  el.categoryStrip.innerHTML = [...pinnedList, ...alphaList].map(cat => {
    const label = cat === "All" ? "All Deals" : escapeHTML(cat);
    const svg = getCategoryIcon(cat);
    return `
      <button type="button" class="ebc-sub-link ${state.category === cat ? "active" : ""}" data-cat="${escapeHTML(cat)}" style="display:inline-flex;align-items:center;gap:7px;">
        <span class="cat-svg-icon" aria-hidden="true" style="display:inline-flex;align-items:center;flex-shrink:0;">${svg}</span>
        <span>${label}</span>
      </button>
    `;
  }).join("");

  updateMobileCatButton();

  const activeTab = el.categoryStrip.querySelector(".ebc-sub-link.active");
  if (activeTab) {
    el.categoryStrip.scrollLeft = activeTab.offsetLeft - (el.categoryStrip.clientWidth / 2) + (activeTab.offsetWidth / 2);
  }
}

function getSortedOffers(item) {
  if (item.type !== "product") return item.offers || [];
  return [...item.offers].sort((a, b) => Number(a.price) - Number(b.price));
}

function getBestOffer(item) {
  return getSortedOffers(item)[0] || null;
}

function extractProductFeatures(item) {
  if (Array.isArray(item.features) && item.features.length) {
    return item.features.slice(0, 4).map(f => String(f).trim()).filter(Boolean);
  }
  if (item.specs && typeof item.specs === "object") {
    const vals = Object.values(item.specs).map(v => String(v).trim()).filter(v => v && v.length <= 24);
    if (vals.length) return vals.slice(0, 4);
  }
  return [item.subCategory, item.category, item.warranty ? item.warranty : "UK Warranty"].filter(Boolean).slice(0, 4);
}

function formatDeliveryShort(deliveryStr) {
  const s = String(deliveryStr ? deliveryStr : "").trim();
  if (!s || /free/i.test(s)) return "+ Free delivery";
  const m = s.match(/(£\d+(?:\.\d{1,2})?)/);
  return m ? `+ ${m[1]} delivery` : `+ ${s}`;
}

function buildSignatureCardHTML(item, spotlightTag) {
  const isProduct = item.type === "product";
  const offers = getSortedOffers(item);
  const best = offers[0] ? offers[0] : null;
  const lowPrice = best ? Number(best.price) : null;
  const highPrice = offers.length > 1 ? Number(offers[offers.length - 1].price) : 0;
  const rrp = Number(item.rrp) ? Number(item.rrp) : 0;
  const refPrice = rrp > lowPrice ? rrp : (highPrice > lowPrice ? highPrice : 0);
  const saveAmt = (lowPrice !== null && refPrice > lowPrice) ? Math.round(refPrice - lowPrice) : 0;

  const retailerCount = offers.length;
  const retailerLabel = isProduct
    ? `${retailerCount} UK ${retailerCount === 1 ? "Retailer" : "Retailers"}`
    : "Official UK Partner";

  const spotlightHTML = spotlightTag === "Sponsored"
    ? `<span class="ebc-sig-spotlight-pill is-sponsored">Sponsored</span>`
    : "";

  const savePillHTML = saveAmt >= 2 ? `<span class="ebc-sig-save-pill">Save £${saveAmt}</span>` : "";
  const shareIconSVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>`;

  const saved = isProductSaved(item.id);
  const deptSVG = getCategoryIcon(item.category).replace(/width="16" height="16"/g, 'width="26" height="26"');
  const stageSubText = [item.subCategory, item.sku ? item.sku : item.mpn].filter(Boolean).join(" • ") || (item.category ? item.category : "UK Price Comparison");
  const fallbackStageHTML = `<div class="ebc-noimg-wrap"><div class="ebc-noimg-badge">${deptSVG}</div><span class="ebc-noimg-sub">${escapeHTML(stageSubText)}</span></div>`;
  const mediaHTML = item.imageUrl
    ? `<img src="${escapeHTML(item.imageUrl)}" alt="${escapeHTML(item.title)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><div class="ebc-noimg-wrap" style="display:none;"><div class="ebc-noimg-badge">${deptSVG}</div><span class="ebc-noimg-sub">${escapeHTML(stageSubText)}</span></div>`
    : fallbackStageHTML;


  const rawFeatures = extractProductFeatures(item).slice(0, 3);
  const tagsHTML = rawFeatures.length
    ? `<div class="ebc-sig-tags">${rawFeatures.map(f => `<span class="ebc-sig-tag">${escapeHTML(f)}</span>`).join("")}</div>`
    : "";


  const priceText = lowPrice !== null ? formatGBP(lowPrice) : "View Offer";
  const delivText = best ? formatDeliveryShort(best.delivery) : "+ UK Delivery";
  const bestShopName = best ? (best.retailer ? best.retailer : best.store) : (item.brand ? item.brand : "UK Retailer");
  const brandLabel = item.brand ? item.brand : (item.category ? item.category : "UK Deal");
  const viewedBadgeHTML = isProductViewed(item.id)
    ? `<span class="ebc-viewed-badge">Viewed <button type="button" class="ebc-viewed-dismiss" data-unview-id="${escapeHTML(item.id)}" aria-label="Clear viewed badge" title="Clear viewed badge">✕</button></span>`
    : "";



  return `
    <article class="ebc-sig-card item-card" data-id="${escapeHTML(item.id)}">
      <div class="ebc-sig-top">
        <div class="ebc-sig-top-left">
          <span class="ebc-sig-retailers">${escapeHTML(retailerLabel)}</span>
          ${spotlightHTML}
        </div>
        <div class="ebc-sig-top-right">
          ${savePillHTML}
          <button type="button" class="ebc-sig-share-btn" data-share-id="${escapeHTML(item.id)}" aria-label="Share deal" title="Share deal">${shareIconSVG}</button>
        </div>
      </div>

      <div class="ebc-sig-stage-wrap">
        ${viewedBadgeHTML}
        <div class="ebc-sig-stage">${mediaHTML}</div>
        <button type="button" class="ebc-sig-heart-btn ${saved ? "saved" : ""}" data-save-id="${escapeHTML(item.id)}" aria-label="${saved ? "Remove from saved deals" : "Save deal"}" title="${saved ? "Saved" : "Save deal"}">${saved ? "♥" : "♡"}</button>
      </div>


      <div class="ebc-sig-body">
        <div class="ebc-sig-brand">${escapeHTML(brandLabel)}</div>
        <h3 class="ebc-sig-title">${escapeHTML(item.title)}</h3>
        ${tagsHTML}
        <div class="ebc-sig-price-row">
          <div class="ebc-sig-price-stack">
            <span class="ebc-sig-price">${priceText}</span>
            <span class="ebc-sig-delivery">${escapeHTML(delivText)}</span>
          </div>
          <span class="ebc-sig-compare-pill">Compare <img src="icon-192.png" alt="" class="ebc-sig-compare-logo" /></span>
        </div>
      </div>

      <div class="ebc-sig-bottom-strip">Best at ${escapeHTML(bestShopName)}</div>
    </article>
  `;
}

function sortDepartmentItems(items) {
  const scoreItem = item => {
    const prices = (item.offers ? item.offers : []).map(o => Number(o.price)).filter(v => v > 0);
    if (!prices.length) return 0;
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    const spread = high > low ? ((high - low) / high) * 100 : 0;
    return spread + (prices.length * 4) + (item.trending ? 10 : 0);
  };
  return [...items].sort((a, b) => {
    if (a.sponsored && !b.sponsored) return -1;
    if (!a.sponsored && b.sponsored) return 1;
    return scoreItem(b) - scoreItem(a);
  });
}

function getTrendingWinners() {
  const byCat = {};
  CATALOG.filter(i => i.type === "product" && Array.isArray(i.offers) && i.offers.length).forEach(item => {
    const sorted = sortDepartmentItems([item]);
    if (!byCat[item.category]) {
      const catAll = sortDepartmentItems(CATALOG.filter(x => x.type === "product" && x.category === item.category));
      if (catAll.length) byCat[item.category] = catAll[0];
    }
  });
  return Object.keys(byCat).sort((a, b) => a.localeCompare(b, "en-GB")).map(cat => byCat[cat]);
}

function renderFeed() {
  if (!el.feedContainer) return;
  syncURLState();
  const q = state.query.trim().toLowerCase();
  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wordStartRe = q ? new RegExp("(?:^|\\s|[^a-z0-9])" + escapedQ, "i") : null;

  const matchesQuery = item => {
    if (!wordStartRe) return true;
    const haystack = [item.title, item.brand, item.category, item.subCategory, item.sku, item.mpn, item.ean].filter(Boolean).join(" ");
    return wordStartRe.test(haystack);
  };

  const productsOnly = CATALOG.filter(i => i.type === "product");
  const isFiltered = state.category !== "All" || q.length > 0;

  if (!isFiltered) {
    updateStructuredData(productsOnly);
    const activeCats = CATEGORIES.filter(c => c !== "All" && c !== "Trending" && productsOnly.some(i => i.category === c)).sort((a, b) => a.localeCompare(b, "en-GB"));

    el.feedContainer.innerHTML = activeCats.map(cat => {
      const catItems = sortDepartmentItems(productsOnly.filter(i => i.category === cat));
      const topFour = catItems.slice(0, 4);
      const cardsHTML = topFour.map((item, idx) => {
        const tag = (idx === 0 && item.sponsored) ? "Sponsored" : "";
        return buildSignatureCardHTML(item, tag);
      }).join("");

      const viewAllBtn = catItems.length > 4
        ? `<button type="button" class="ebc-dept-view-all" data-view-cat="${escapeHTML(cat)}">View all ${catItems.length} →</button>`
        : `<span class="sec-sub">${catItems.length} ${catItems.length === 1 ? "deal" : "deals"}</span>`;

      return `
        <section class="carousel-section">
          <div class="section-head" data-view-cat="${escapeHTML(cat)}" title="View all ${escapeHTML(cat)} deals">
            <h2>${escapeHTML(cat)}</h2>
            ${viewAllBtn}
          </div>
          <div class="ebc-dept-shelf-grid">${cardsHTML}</div>
        </section>
      `;

    }).join("");
    return;
  }

const filtered = productsOnly.filter(item => {
  const catMatch = state.category === "All" || item.category === state.category;
  return catMatch && matchesQuery(item);
});


  updateStructuredData(filtered);

  if (!filtered.length) {
    el.feedContainer.innerHTML = `
      <div class="empty-state">
        <h3>No matching UK deals found</h3>
        <p>Try searching another product name, brand, or EAN barcode, or reset your filters.</p>
        <button type="button" class="primary-btn" id="resetFiltersBtn">Reset Filters</button>
      </div>
    `;
    const resetBtn = document.getElementById("resetFiltersBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.category = "All";
        state.query = "";
        state.visibleLimit = BATCH_SIZE;
        if (el.searchInput) el.searchInput.value = "";
        if (el.clearSearchBtn) el.clearSearchBtn.classList.add("hidden");
        renderCategories();
        renderFeed();
      });
    }
    return;
  }

  const heading = q ? `Search Results for "${state.query.trim()}"` : `${state.category} Deals`;
  const itemsToShow = filtered.slice(0, state.visibleLimit);
  const remainingCount = Math.max(0, filtered.length - itemsToShow.length);
  const cardsHTML = itemsToShow.map((item, idx) => {
const tag = (idx === 0 && !q && item.sponsored) ? "Sponsored" : "";
    return buildSignatureCardHTML(item, tag);
  }).join("");

  const loadMoreHTML = remainingCount > 0
    ? `<div style="text-align:center;margin-top:22px;"><button type="button" class="primary-btn" id="loadMoreDealsBtn" style="padding:12px 26px;font-weight:800;">Load More Deals (${remainingCount} remaining)</button></div>`
    : "";

  el.feedContainer.innerHTML = `
    <section class="carousel-section">
      <div class="section-head">
        <h2>${escapeHTML(heading)}</h2>
        <span class="sec-sub">Showing ${itemsToShow.length} of ${filtered.length}</span>
      </div>
      <div class="bento-grid ebc-sig-grid">${cardsHTML}</div>
      ${loadMoreHTML}
    </section>
  `;
}


/* ==========================================================================
   SECTION 5: URL SYNC, EVENTS, SAVED DEALS POPOVER & SEO SCHEMA
   ========================================================================== */
function toCatSlug(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function readURLState() {
  const params = new URLSearchParams(window.location.search);
  const cat = params.get("cat");
  const q = params.get("q");
  const itemId = params.get("item");

  if (itemId) {
    window.location.replace("product.html?id=" + encodeURIComponent(itemId));
    return;
  }
  if (cat) {
    const clean = cat.trim().toLowerCase();
    const matched = CATEGORIES.find(c => c.toLowerCase() === clean || toCatSlug(c) === toCatSlug(clean));
    if (matched) state.category = matched;
  }
  if (q) state.query = q;
}

function syncURLState() {
  if (location.protocol !== "file:") {
    const params = new URLSearchParams();
    if (state.category && state.category !== "All") params.set("cat", toCatSlug(state.category));
    if (state.query && state.query.trim()) params.set("q", state.query.trim());
    const newUrl = params.toString() ? `${location.pathname}?${params.toString()}` : location.pathname;
    history.replaceState(null, "", newUrl);
  }


  let robotsEl = document.querySelector('meta[name="robots"]');
  if (!robotsEl) {
    robotsEl = document.createElement("meta");
    robotsEl.name = "robots";
    document.head.appendChild(robotsEl);
  }

  if (state.query && state.query.trim()) {
    document.title = `${state.query.trim()} UK Deals & Price Comparison | EARNBACKCASH`;
    robotsEl.content = "noindex, follow";
    return;
  }
  if (state.category && state.category !== "All") {
    document.title = `${state.category} UK Deals & Price Comparison | EARNBACKCASH`;
    robotsEl.content = "index, follow";
    return;
  }
  document.title = "EARNBACKCASH — Compare UK Retail Prices Side-by-Side";
  robotsEl.content = "index, follow";
}

function initCookieBanner() {
  if (el.cookieBar && !localStorage.getItem("backcash_cookie_consent")) {
    el.cookieBar.classList.remove("hidden");
  }
}

function bindEvents() {
  if (el.themeToggle) {
    el.themeToggle.addEventListener("click", () => {
      applyTheme(appData.theme === "light" ? "dark" : "light");
    });
  }

  if (el.logoLink) {
    el.logoLink.addEventListener("click", e => {
      e.preventDefault();
      state.category = "All";
      state.query = "";
      state.visibleLimit = BATCH_SIZE;
      if (el.searchInput) el.searchInput.value = "";
      if (el.clearSearchBtn) el.clearSearchBtn.classList.add("hidden");
      renderCategories();
      renderFeed();
    });
  }

  if (el.searchInput) {
    el.searchInput.addEventListener("input", () => {
      state.query = el.searchInput.value;
      state.visibleLimit = BATCH_SIZE;
      if (el.clearSearchBtn) el.clearSearchBtn.classList.toggle("hidden", !state.query);
      renderFeed();
    });
  }

  if (el.searchGoBtn) {
    el.searchGoBtn.addEventListener("click", () => {
      state.query = el.searchInput ? el.searchInput.value : "";
      state.visibleLimit = BATCH_SIZE;
      if (el.clearSearchBtn) el.clearSearchBtn.classList.toggle("hidden", !state.query);
      renderFeed();
    });
  }

  if (el.clearSearchBtn) {
    el.clearSearchBtn.addEventListener("click", () => {
      state.query = "";
      if (el.searchInput) el.searchInput.value = "";
      state.visibleLimit = BATCH_SIZE;
      el.clearSearchBtn.classList.add("hidden");
      renderFeed();
    });
  }

  if (el.categoryStrip) {
    el.categoryStrip.addEventListener("click", e => {
      const pill = e.target.closest(".ebc-sub-link");
      if (!pill || !pill.dataset.cat) return;
      state.category = pill.dataset.cat;
      state.visibleLimit = BATCH_SIZE;
      renderCategories();
      renderFeed();
    });
  }

  const indexSearchForm = document.getElementById("indexSearchForm");
  if (indexSearchForm) {
    indexSearchForm.addEventListener("submit", e => {
      e.preventDefault();
      state.query = el.searchInput ? el.searchInput.value : "";
      state.visibleLimit = BATCH_SIZE;
      if (el.clearSearchBtn) el.clearSearchBtn.classList.toggle("hidden", !state.query);
      renderFeed();
    });
  }

  const modeBtn = document.getElementById("modeDropdownBtn");
  const modeMenu = document.getElementById("modeDropdownMenu");
  if (modeBtn && modeMenu) {
    modeBtn.addEventListener("click", e => {
      e.stopPropagation();
      if (el.categoryStrip) el.categoryStrip.classList.remove("mobile-cat-open");
      const catBtn = document.getElementById("catDropBtn");
      if (catBtn) catBtn.setAttribute("aria-expanded", "false");
      const willOpen = modeMenu.classList.contains("hidden");
      modeMenu.classList.toggle("hidden", !willOpen);
      modeBtn.setAttribute("aria-expanded", String(willOpen));
    });
  }

  const catDropBtn = document.getElementById("catDropBtn");
  if (catDropBtn && el.categoryStrip) {
    catDropBtn.addEventListener("click", e => {
      e.stopPropagation();
      if (modeMenu) modeMenu.classList.add("hidden");
      if (modeBtn) modeBtn.setAttribute("aria-expanded", "false");
      const willOpen = !el.categoryStrip.classList.contains("mobile-cat-open");
      el.categoryStrip.classList.toggle("mobile-cat-open", willOpen);
      catDropBtn.setAttribute("aria-expanded", String(willOpen));
    });

    el.categoryStrip.addEventListener("click", () => {
      el.categoryStrip.classList.remove("mobile-cat-open");
      catDropBtn.setAttribute("aria-expanded", "false");
      updateMobileCatButton();
    });
  }

  if (el.recentViewedSection) {
    el.recentViewedSection.addEventListener("click", e => {
      if (e.target.id === "clearRecentBtn") {
        try { localStorage.removeItem(RECENT_KEY); } catch (_) {}
        renderRecentlyViewed();
        return;
      }
      const link = e.target.closest(".ebc-recent-pill");
      if (link) {
        const u = new URL(link.href, location.href);
        recordRecentlyViewed(u.searchParams.get("id"));
      }
    });
  }

  const idxSavedPop = document.getElementById("idxSavedPopover");
  const idxSavedBackdrop = document.getElementById("idxSavedBackdrop");
  const headerSavedBtn = document.getElementById("headerSavedBtn");

  function syncIdxSavedUI() {
    let rawSaved = [];
    try { rawSaved = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch (_) {}
    const saved = rawSaved.filter(entry => CATALOG.some(p => String(p.id) === String(entry.id)));
    if (saved.length !== rawSaved.length) {
      try { localStorage.setItem(SAVED_KEY, JSON.stringify(saved)); } catch (_) {}
    }

    document.querySelectorAll(".ebc-sig-heart-btn[data-save-id]").forEach(btn => {
      const id = btn.getAttribute("data-save-id");
      const active = saved.some(s => String(s.id) === String(id));
      btn.classList.toggle("saved", active);
      btn.textContent = active ? "♥" : "♡";
      btn.setAttribute("aria-label", active ? "Remove from saved deals" : "Save deal");
    });

    if (!idxSavedPop) return;

    let dropCount = 0;
    const rowsHtml = saved.map(entry => {
      const prod = CATALOG.find(p => String(p.id) === String(entry.id));
      if (!prod) return "";
      const curMin = (prod.offers || []).reduce((m, o) => Math.min(m, Number(o.price) || Infinity), Infinity);
      const savedP = Number(entry.savedPrice) || 0;
      const dropped = isFinite(curMin) && savedP > 0 && Math.round(curMin * 100) < Math.round(savedP * 100);
      const risen = isFinite(curMin) && savedP > 0 && Math.round(curMin * 100) > Math.round(savedP * 100);
      const isNewDrop = dropped && (!entry.alertDismissed || (entry.dismissedPrice && Math.round(curMin * 100) < Math.round(Number(entry.dismissedPrice) * 100)));
      if (isNewDrop) dropCount++;

      const statusPill = dropped
        ? ` <span style="background:#16a34a;color:#fff;padding:1px 6px;border-radius:999px;font-weight:700;font-size:0.68rem;">↓ £${(savedP - curMin).toFixed(2)} drop!</span>`
        : risen
          ? ` <span style="background:#dc2626;color:#fff;padding:1px 6px;border-radius:999px;font-weight:700;font-size:0.68rem;">↑ £${(curMin - savedP).toFixed(2)} up</span>`
          : "";
      const iconHtml = prod.imageUrl ? `<img src="${escapeHTML(prod.imageUrl)}" alt="">` : `<span>${escapeHTML(prod.icon || "🛍️")}</span>`;
      return `<div class="saved-pop-row">
        <a href="product.html?id=${encodeURIComponent(prod.id)}" style="display:flex;align-items:center;gap:9px;min-width:0;flex:1;text-decoration:none;color:inherit;">
          <div class="saved-pop-icon">${iconHtml}</div>
          <div style="min-width:0;">
            <div style="font-size:0.8rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(prod.title)}</div>
            <div style="font-size:0.74rem;color:var(--text-secondary);"><strong style="color:#16a34a;">${isFinite(curMin) ? "£" + curMin.toFixed(2) + "*" : "View"}</strong>${statusPill}</div>
          </div>
        </a>
        <button type="button" data-remove-id="${escapeHTML(prod.id)}" style="border:none;background:transparent;color:var(--text-secondary);cursor:pointer;font-size:0.85rem;padding:4px 6px;" aria-label="Remove">✕</button>
      </div>`;
    }).join("");

    if (headerSavedBtn) {
      headerSavedBtn.innerHTML = dropCount > 0
        ? `<span>${saved.length}🔔</span>`
        : `<span class="pdp-heart-red">♥</span><span>${saved.length}</span>`;
      headerSavedBtn.classList.toggle("has-drop", dropCount > 0);
    }

    const clearAlertsBtn = dropCount > 0
      ? `<button type="button" id="idxClearAlertsBtn" style="border:1px solid #fca5a5;background:#fef2f2;color:#991b1b;font-size:0.72rem;font-weight:800;padding:2px 8px;border-radius:999px;cursor:pointer;">Clear 🔔</button>`
      : "";

    idxSavedPop.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;"><strong style="font-size:0.88rem;">Saved UK Deals (${saved.length})</strong><div style="display:flex;align-items:center;gap:6px;">${clearAlertsBtn}<button type="button" id="idxCloseSavedPop" style="border:none;background:transparent;color:var(--text-secondary);cursor:pointer;font-weight:700;">✕</button></div></div>${rowsHtml || `<p style="font-size:0.8rem;color:var(--text-secondary);margin:4px 0;">Tap ♡ on any deal card to save &amp; track UK price drops.</p>`}`;
  }

  function toggleIdxSavedPop(forceOpen) {
    if (!idxSavedPop) return;
    if (forceOpen === false && document.activeElement && !idxSavedPop.contains(document.activeElement) && document.activeElement.id !== "idxCloseSavedPop") {
      // Only allow closing via the X button inside the modal
    }
    const willOpen = typeof forceOpen === "boolean" ? forceOpen : idxSavedPop.classList.contains("hidden");
    idxSavedPop.classList.toggle("hidden", !willOpen);
    if (idxSavedBackdrop) {
      idxSavedBackdrop.classList.toggle("hidden", !willOpen);
      idxSavedBackdrop.style.pointerEvents = willOpen ? "auto" : "none";
    }
    document.documentElement.style.overflow = willOpen ? "hidden" : "";
    document.body.style.overflow = willOpen ? "hidden" : "";
  }



  if (headerSavedBtn) headerSavedBtn.addEventListener("click", () => toggleIdxSavedPop());
  if (idxSavedPop) {
    idxSavedPop.addEventListener("click", e => {
      if (e.target.id === "idxCloseSavedPop") { toggleIdxSavedPop(false); return; }
      if (e.target.id === "idxClearAlertsBtn") {
        try {
          const cur = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]").map(entry => {
            const prod = CATALOG.find(p => String(p.id) === String(entry.id));
            const curMin = prod ? (prod.offers || []).reduce((m, o) => Math.min(m, Number(o.price) || Infinity), Infinity) : Infinity;
            return { ...entry, alertDismissed: true, dismissedPrice: isFinite(curMin) ? curMin : entry.savedPrice };
          });
          localStorage.setItem(SAVED_KEY, JSON.stringify(cur));
        } catch (_) {}
        syncIdxSavedUI();
        return;
      }
      const rm = e.target.closest("[data-remove-id]");
      if (rm) {
        const rmId = rm.getAttribute("data-remove-id");
        try {
          const next = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]").filter(s => String(s.id) !== String(rmId));
          localStorage.setItem(SAVED_KEY, JSON.stringify(next));
        } catch (_) {}
        syncIdxSavedUI();
      }
    });
  }

  window.addEventListener("ebc-saved-updated", syncIdxSavedUI);
window.addEventListener("pageshow", e => {
  syncIdxSavedUI();
  if (e.persisted) renderFeed();
});

  window.addEventListener("storage", e => {
    if (e.key === SAVED_KEY) syncIdxSavedUI();
    if (e.key === RECENT_KEY) renderRecentlyViewed();
  });

  function updateIdxFabPos() {
    const topBtn = document.getElementById("idxTopFab");
    const sc = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (topBtn) {
      topBtn.classList.toggle("show", sc > 200);
      const ftr = document.querySelector(".site-footer");
      if (ftr) {
        const overlap = window.innerHeight - ftr.getBoundingClientRect().top;
        topBtn.style.bottom = (overlap > 0 ? overlap + 14 : 16) + "px";
      }
    }
  }
  window.addEventListener("scroll", updateIdxFabPos, { passive: true });
  window.addEventListener("resize", updateIdxFabPos, { passive: true });
  document.addEventListener("click", e => {
    if (e.target.closest("#idxTopFab")) window.scrollTo({ top: 0, behavior: "smooth" });
  });

      document.querySelectorAll(".carousel-section .section-head").forEach(h => {
      const rect = h.getBoundingClientRect();
      h.classList.toggle("is-stuck", rect.top <= 2 && rect.bottom > 0);
    });


  if (el.feedContainer) {
    el.feedContainer.addEventListener("click", async e => {


      
      const unviewBtn = e.target.closest("[data-unview-id]");
      if (unviewBtn) {
        e.stopPropagation();
        removeRecentlyViewed(unviewBtn.getAttribute("data-unview-id"));
        const badge = unviewBtn.closest(".ebc-viewed-badge");
        if (badge) badge.remove();
        return;
      }


      const viewCatBtn = e.target.closest("[data-view-cat]");
      if (viewCatBtn) {
        state.category = viewCatBtn.getAttribute("data-view-cat");
        state.visibleLimit = BATCH_SIZE;
        renderCategories();
        renderFeed();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }


      const loadMoreBtn = e.target.closest("#loadMoreDealsBtn");
      if (loadMoreBtn) {
        state.visibleLimit += BATCH_SIZE;
        renderFeed();
        syncIdxSavedUI();
        return;
      }

      const saveBtn = e.target.closest("[data-save-id]");
      if (saveBtn) {
        e.stopPropagation();
        const id = saveBtn.getAttribute("data-save-id");
        const prod = CATALOG.find(p => String(p.id) === String(id));
        toggleSavedProduct(prod);
        return;
      }

      const shareBtn = e.target.closest("[data-share-id]");
      if (shareBtn) {
        e.stopPropagation();
        const id = shareBtn.getAttribute("data-share-id");
        const prod = CATALOG.find(p => String(p.id) === String(id));
        const shareUrl = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}product.html?id=${encodeURIComponent(id)}`;
        if (navigator.share) {
          try { await navigator.share({ title: prod ? prod.title : "EARNBACKCASH UK Deal", url: shareUrl }); } catch (_) {}
        } else if (navigator.clipboard) {
          try {
            await navigator.clipboard.writeText(shareUrl);
            const orig = shareBtn.innerHTML;
            shareBtn.innerHTML = "✓";
            setTimeout(() => { shareBtn.innerHTML = orig; }, 1400);
          } catch (_) {}
        }
        return;
      }

      const compareBtn = e.target.closest(".ebc-sig-compare-pill");
      if (compareBtn) {
        const card = compareBtn.closest(".item-card");
        if (card && card.dataset.id) {
          recordRecentlyViewed(card.dataset.id);
          window.location.href = "product.html?id=" + encodeURIComponent(card.dataset.id);
        }
      }

    });
  }

  const acceptCookies = mode => {
    localStorage.setItem("backcash_cookie_consent", mode);
    if (el.cookieBar) el.cookieBar.classList.add("hidden");
  };
  if (el.cookieEssentialBtn) el.cookieEssentialBtn.addEventListener("click", () => acceptCookies("essential"));
  if (el.cookieAcceptBtn) el.cookieAcceptBtn.addEventListener("click", () => acceptCookies("all"));

  document.addEventListener("click", e => {
    const mMenu = document.getElementById("modeDropdownMenu");
    const mBtn = document.getElementById("modeDropdownBtn");
    if (mMenu && !mMenu.classList.contains("hidden") && !e.target.closest("#modeDropdownWrap")) {
      mMenu.classList.add("hidden");
      if (mBtn) mBtn.setAttribute("aria-expanded", "false");
    }
    if (el.categoryStrip && el.categoryStrip.classList.contains("mobile-cat-open") && !e.target.closest("#catDropWrap") && !e.target.closest("#categoryStrip")) {
      el.categoryStrip.classList.remove("mobile-cat-open");
      const cBtn = document.getElementById("catDropBtn");
      if (cBtn) cBtn.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", e => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === "INPUT" || tag === "TEXTAREA";
    if (e.key === "/" && !isTyping && el.searchInput) {
      e.preventDefault();
      el.searchInput.focus();
      el.searchInput.select();
    } else if (e.key === "Escape") {
      if (document.activeElement === el.searchInput && state.query) {
        state.query = "";
        el.searchInput.value = "";
        if (el.clearSearchBtn) el.clearSearchBtn.classList.add("hidden");
        renderFeed();
      }
      const mMenu = document.getElementById("modeDropdownMenu");
      if (mMenu) mMenu.classList.add("hidden");
      if (el.categoryStrip) el.categoryStrip.classList.remove("mobile-cat-open");
    }
  });

    const siteHeaderEl = document.getElementById("siteHeader");
  let lastScrollY = 0;
  window.addEventListener("scroll", () => {
    const sc = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (!siteHeaderEl) return;
    if (sc <= 12) {
      siteHeaderEl.classList.remove("is-header-hidden", "is-tier2-only");
    } else if (sc > 60 && sc > lastScrollY + 4) {
      siteHeaderEl.classList.add("is-header-hidden", "is-tier2-only");
    } else if (sc < lastScrollY - 4) {
      siteHeaderEl.classList.remove("is-header-hidden");
      siteHeaderEl.classList.add("is-tier2-only");
    }
    lastScrollY = sc;
  }, { passive: true });


  syncIdxSavedUI();
}

function updateStructuredData(visibleItems) {
  let scriptEl = document.getElementById("backcash-schema-ld");
  if (!scriptEl) {
    scriptEl = document.createElement("script");
    scriptEl.id = "backcash-schema-ld";
    scriptEl.type = "application/ld+json";
    document.head.appendChild(scriptEl);
  }
  const products = (visibleItems || []).filter(i => i.type === "product").slice(0, 12);
  const listSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": "EARNBACKCASH UK Retail Price Comparison",
    "itemListElement": products.map((p, idx) => {
      const prices = p.offers.map(o => Number(o.price)).filter(v => v > 0);
      return {
        "@type": "ListItem",
        "position": idx + 1,
        "url": `${location.origin}/product.html?id=${encodeURIComponent(p.id)}`,
        "item": {
          "@type": "Product",
          "name": p.title,
          "brand": { "@type": "Brand", "name": p.brand },
          ...(p.ean ? { "gtin13": p.ean } : {}),
          "offers": {
            "@type": "AggregateOffer",
            "priceCurrency": "GBP",
            "lowPrice": Math.min(...prices).toFixed(2),
            "highPrice": Math.max(...prices).toFixed(2),
            "offerCount": p.offers.length
          }
        }
      };
    })
  };
  scriptEl.textContent = JSON.stringify(listSchema);
}

function init() {
  readURLState();
  if (state.query && el.searchInput) {
    el.searchInput.value = state.query;
    if (el.clearSearchBtn) el.clearSearchBtn.classList.remove("hidden");
  }
  applyTheme(appData.theme);
  initAnimatedSearchPlaceholder();
  renderCategories();
  renderRecentlyViewed();
  renderFeed();
  initCookieBanner();
  bindEvents();
}

function handleFatalError(errMsg) { console.error("Fatal error:", errMsg); }
window.addEventListener("error", e => handleFatalError(e.message));
window.addEventListener("unhandledrejection", e => handleFatalError(e.reason));

try {
  if (typeof MAINTENANCE_MODE !== "undefined" && MAINTENANCE_MODE) {
    window.location.replace("maintenance.html");
  } else if (typeof CATALOG === "undefined" || !Array.isArray(CATALOG)) {
    handleFatalError("Catalog data failed to load");
  } else {
    init();
  }
} catch (err) {
  handleFatalError(err.message);
}

