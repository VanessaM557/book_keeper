/**
 * Book Keeper (Spinda's Bookshelf App)
 * Clean-slate IndexedDB storage, hardware-accelerated BarcodeDetector + ZXing fallback,
 * BookScouter v4 ISBN lookup, Book Detail screen (description, star rating, local notes, edit text & cover),
 * multi-shelf membership per book with shared ratings & notes across shelves,
 * selective shelf-scope updates for edited metadata/covers, custom Capybara & shelf prop PNG illustrations,
 * ~2-second launch splash, and PWA Service Worker.
 */

// ============================================================================
// 1. CONSTANTS & STORAGE CONFIG (NO DEFAULT BOOKS OR SHELVES)
// ============================================================================
const DB_NAME = "BookKeeperDB_Clean";
const DB_VERSION = 2;
const STORE_SHELVES = "shelves";
const STORE_PREFS = "prefs";
const PREFS_KEY = "book_keeper_prefs_v2";
const SPLASH_DURATION_MS = 2000;
const BOOKSCOUTER_SEARCH_URL = "https://api.bookscouter.com/v4/search/new";

const DEFAULT_PREFS = {
  lastUsedShelf: "",
  soundEnabled: true,
  vibrateEnabled: true,
};

// ============================================================================
// 2. INDEXEDDB STORAGE REPOSITORY (SHELVES + PREFERENCES BACKUP)
// ============================================================================
class ShelfRepository {
  constructor() {
    this.dbPromise = this.#open();
  }

  #open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_SHELVES)) {
          db.createObjectStore(STORE_SHELVES, { keyPath: "category" });
        }
        if (!db.objectStoreNames.contains(STORE_PREFS)) {
          db.createObjectStore(STORE_PREFS, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async getAllShelves() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readonly");
      const req = tx.objectStore(STORE_SHELVES).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async saveShelf(record) {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readwrite");
      const req = tx.objectStore(STORE_SHELVES).put({
        category: record.category,
        books: record.books || [],
        updatedAt: record.updatedAt ?? Date.now(),
      });
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteShelf(category) {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readwrite");
      const req = tx.objectStore(STORE_SHELVES).delete(category);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getPrefs() {
    const db = await this.dbPromise;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PREFS, "readonly");
      const req = tx.objectStore(STORE_PREFS).get("user_prefs");
      req.onsuccess = () => resolve(req.result?.value || null);
      req.onerror = () => resolve(null);
    });
  }

  async savePrefs(prefs) {
    const db = await this.dbPromise;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PREFS, "readwrite");
      tx.objectStore(STORE_PREFS).put({ id: "user_prefs", value: { ...prefs } });
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  }

  async clearAll() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readwrite");
      const req = tx.objectStore(STORE_SHELVES).clear();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

// ============================================================================
// 3. ILLUSTRATION FACTORY (CUSTOM PNGs + COZY SVG PROPS)
// ============================================================================
const Artwork = {
  star(className) {
    return `<svg class="plaque-star ${className}" viewBox="0 0 24 24">
      <path d="M12 1 L15 9 L23 12 L15 15 L12 23 L9 15 L1 12 L9 9 Z" fill="#F6C84C" stroke="#2B211D" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`;
  },

  ratingStar(filled) {
    const fill = filled ? "#FFD23F" : "none";
    const stroke = filled ? "#FFD23F" : "#D6B79E";
    return `<svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
      <path d="M12 2.2 L14.9 8.2 L21.5 9.1 L16.7 13.8 L17.9 20.4 L12 17.2 L6.1 20.4 L7.3 13.8 L2.5 9.1 L9.1 8.2 Z"
        fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>
    </svg>`;
  },

  bookStack() {
    return `<img src="./books.png" alt="Books on shelf" class="shelf-prop-img shelf-prop-books" />`;
  },

  sleepyCapybara() {
    return `<img src="./sleepyCapy.png" alt="Sleepy Capybara" class="capy-art capy-sleeping" />`;
  },

  pottedFlower() {
    return `<img src="./plant.png" alt="Potted Plant" class="shelf-prop-img shelf-prop-plant" />`;
  },

  bearPouch() {
    return `<img src="./pencilCase.png" alt="Bear Pencil Case" class="shelf-prop-img shelf-prop-pencil-case" />`;
  },

  peekingCapybara() {
    return `<img src="./peekingCapy.png" alt="Peeking Capybara" class="capy-art capy-peeking" />`;
  },

  moneyCapybara() {
    return `<img src="./moneyCapy.png" alt="Money Capybara" class="capy-art capy-money" />`;
  },

  coolCapybara() {
    return `<img src="./coolCapy.png" alt="Cool Capybara saying cool find!" class="capy-art capy-cool" style="width:auto;max-width:310px;max-height:280px;height:265px;object-fit:contain;display:block;margin:2px auto;" />`;
  },

  blueBookFallback() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 108">
      <rect x="8" y="6" width="64" height="96" rx="6" fill="#2E86DE" stroke="#1B2631" stroke-width="2.5"/>
      <rect x="12" y="8" width="56" height="8" rx="2" fill="#FFFFFF" stroke="#1B2631" stroke-width="2"/>
      <rect x="8" y="14" width="64" height="88" rx="6" fill="#3498DB" stroke="#1B2631" stroke-width="2.5"/>
      <line x1="17" y1="14" x2="17" y2="102" stroke="#1B2631" stroke-width="2"/>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  },
};

// ============================================================================
// 4. IMAGE & BOOKSCOUTER ISBN UTILITIES
// ============================================================================
function normalizeIsbn(raw) {
  return String(raw || "").replace(/[^0-9Xx]/g, "").toUpperCase();
}

function isLikelyIsbn(raw) {
  const cleaned = normalizeIsbn(raw);
  return /^(97[89])?\d{9}[\dX]$/.test(cleaned);
}

function cleanBookScouterImageUrl(rawUrl) {
  if (!rawUrl) return "";
  return String(rawUrl)
    .replace(/\._[A-Z]{2}\d+_/g, "")
    .trim();
}

function stripHtmlToText(html = "") {
  return String(html)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compressCoverFile(file, maxWidth = 480, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function parseBookScouterMember(item, requestedIsbn) {
  if (!item || typeof item !== "object") return null;

  const cleanRequested = normalizeIsbn(requestedIsbn);
  const isbn10 = normalizeIsbn(item.isbn10);
  const isbn13 = normalizeIsbn(item.isbn13);

  // Strict ISBN match: only accept items whose ISBN-10 or ISBN-13 matches the query
  if (cleanRequested && isbn10 !== cleanRequested && isbn13 !== cleanRequested) {
    return null;
  }

  const authorList =
    Array.isArray(item.author) && item.author.length > 0
      ? item.author
      : Array.isArray(item.authors)
        ? item.authors.map((a) => a?.name).filter(Boolean)
        : [];

  return {
    title: String(item.title || "").trim() || `Book (${cleanRequested || isbn13 || isbn10})`,
    author: authorList.length > 0 ? authorList.join(", ") : "Unknown Author",
    image: cleanBookScouterImageUrl(item.image || ""),
    isbn10,
    isbn13,
    description: stripHtmlToText(item.description || ""),
    rating: 0,
    notes: "",
  };
}

async function lookupBookByIsbn(rawIsbn) {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isLikelyIsbn(isbn)) {
    throw new Error("Please enter a valid ISBN-10 or ISBN-13.");
  }

  const endpoints = [
    `/api/isbn/${encodeURIComponent(isbn)}`,
    `${BOOKSCOUTER_SEARCH_URL}?term=${encodeURIComponent(isbn)}&itemsPerPage=10&page=1`,
  ];

  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint);
      if (!res.ok) {
        lastError = new Error(`BookScouter lookup failed (${res.status}).`);
        continue;
      }

      const payload = await res.json();
      const members = Array.isArray(payload?.["hydra:member"])
        ? payload["hydra:member"]
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.books)
            ? payload.books
            : [];

      for (const rawItem of members) {
        const parsed = parseBookScouterMember(rawItem, isbn);
        if (parsed) return parsed;
      }

      return {
        title: `Book (${isbn})`,
        author: "Unknown Author",
        image: "",
        isbn10: isbn.length === 10 ? isbn : "",
        isbn13: isbn.length === 13 ? isbn : isbn,
        description: "",
        rating: 0,
        notes: "",
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("Unable to fetch book details.");
}

// ============================================================================
// 5. MAIN CONTROLLER & DYNAMIC UI RENDERER
// ============================================================================
class BookKeeperApp {
  constructor() {
    this.repo = new ShelfRepository();
    this.shelves = new Map();
    this.prefs = { ...DEFAULT_PREFS };
    this.state = {
      screen: "library",
      activeShelf: "",
      librarySort: "default",
      shelfSearch: "",
      shelfSort: "default",
      shelfEditMode: false,
      isCameraActive: false,
      codeReader: null,
      activeStream: null,
      scanRafId: null,
      manualCoverDataUrl: "",
      detailEditCoverDataUrl: "",
      activeBook: null,
      detailShelfCategory: "",
      detailBookIndex: -1,
      checklistSearch: "",
      settingsSection: null, // null = 3-option menu; "shelves" | "prefs" | "data"
    };
  }

  async #loadPrefs() {
    let storedLocal = null;
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) storedLocal = JSON.parse(raw);
    } catch {
      // Ignore restricted localStorage
    }
    const storedDb = await this.repo.getPrefs();
    const merged = {
      ...DEFAULT_PREFS,
      ...(storedDb || {}),
      ...(storedLocal || {}),
    };
    delete merged.defaultShelf;
    return merged;
  }

  async #savePrefs() {
    const cleanPrefs = {
      lastUsedShelf: this.prefs.lastUsedShelf || "",
      soundEnabled: Boolean(this.prefs.soundEnabled),
      vibrateEnabled: Boolean(this.prefs.vibrateEnabled),
    };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(cleanPrefs));
    } catch {
      // Ignore restricted localStorage
    }
    await this.repo.savePrefs(cleanPrefs);
  }

  async #rememberShelf(category) {
    if (!category || !this.shelves.has(category)) return;
    this.prefs.lastUsedShelf = category;
    this.state.activeShelf = category;
    await this.#savePrefs();
  }

  #getPreferredShelf() {
    if (this.prefs.lastUsedShelf && this.shelves.has(this.prefs.lastUsedShelf)) {
      return this.prefs.lastUsedShelf;
    }
    if (this.state.activeShelf && this.shelves.has(this.state.activeShelf)) {
      return this.state.activeShelf;
    }
    return this.shelves.size > 0 ? [...this.shelves.keys()][0] : "";
  }

  #getMostRecentShelf() {
    if (this.prefs.lastUsedShelf && this.shelves.has(this.prefs.lastUsedShelf)) {
      return this.prefs.lastUsedShelf;
    }
    let latestCat = "";
    let latestTime = -1;
    for (const [cat, shelf] of this.shelves.entries()) {
      const ts = Number(shelf?.updatedAt || 0);
      if (ts > latestTime) {
        latestTime = ts;
        latestCat = cat;
      }
    }
    if (latestCat) return latestCat;
    return this.#getPreferredShelf();
  }

  #getOrderedChecklistCategories(ownedSet = new Set()) {
    const recentShelf = this.#getMostRecentShelf();
    const categories = [...this.shelves.keys()];
    return categories.sort((a, b) => {
      if (a === recentShelf && b !== recentShelf) return -1;
      if (b === recentShelf && a !== recentShelf) return 1;
      const aOwned = ownedSet.has(a);
      const bOwned = ownedSet.has(b);
      if (aOwned && !bOwned) return -1;
      if (bOwned && !aOwned) return 1;
      return 0;
    });
  }

  async init() {
    const [records, loadedPrefs] = await Promise.all([
      this.repo.getAllShelves(),
      this.#loadPrefs(),
    ]);
    this.prefs = loadedPrefs;
    this.#syncShelfMap(records);
    this.#ensureShelfSortOptions();
    this.#ensureBookDetailView();
    this.#ensurePhotoCaptureInputs();
    this.#ensureMultiShelfResultUi();
    this.#ensureSettingsThreeMenuUi();
    this.#mountStaticIllustrations();
    this.#bindEvents();
    this.renderAll();
  }

  #ensureShelfSortOptions() {
    const sortSelect = document.getElementById("shelf-sort-select");
    if (!sortSelect) return;

    const desired = [
      { value: "default", label: "Order Added" },
      { value: "title", label: "Title (A–Z)" },
      { value: "title-desc", label: "Title (Z–A)" },
      { value: "author", label: "Author (A–Z)" },
      { value: "author-desc", label: "Author (Z–A)" },
      { value: "isbn", label: "ISBN" },
    ];

    const existingValues = new Set([...sortSelect.options].map((o) => o.value));
    const missing = desired.filter((d) => !existingValues.has(d.value));
    if (missing.length > 0) {
      sortSelect.innerHTML = desired
        .map((opt) => `<option value="${opt.value}">${opt.label}</option>`)
        .join("");
      sortSelect.value = this.state.shelfSort || "default";
    }
  }

  #syncShelfMap(records) {
    this.shelves.clear();
    for (const rec of records) {
      this.shelves.set(rec.category, rec);
    }
    if (!this.shelves.has(this.state.activeShelf)) {
      this.state.activeShelf = this.#getPreferredShelf();
    }
  }

  #removeDefaultShelfControl(root) {
    const defSelect = root?.querySelector("#pref-default-shelf");
    if (!defSelect) return;

    const labelEl =
      root.querySelector('label[for="pref-default-shelf"]') ||
      (defSelect.previousElementSibling?.tagName === "LABEL" ? defSelect.previousElementSibling : null);

    if (labelEl) labelEl.remove();

    const rowWrapper = defSelect.parentElement;
    defSelect.remove();

    if (
      rowWrapper &&
      rowWrapper.children.length === 0 &&
      !rowWrapper.classList.contains("drawer-section") &&
      !rowWrapper.classList.contains("drawer-body")
    ) {
      rowWrapper.remove();
    }
  }

  #ensureSettingsThreeMenuUi() {
    const rightDrawerBody = document.querySelector("#right-drawer .drawer-body");
    if (!rightDrawerBody) return;

    this.#removeDefaultShelfControl(rightDrawerBody);

    let menuEl = document.getElementById("settings-three-menu");
    let subPanelEl = document.getElementById("settings-subpanel");
    let shelvesPanel = document.getElementById("settings-panel-shelves");
    let prefsPanel = document.getElementById("settings-panel-prefs");
    let dataPanel = document.getElementById("settings-panel-data");

    if (!menuEl || !subPanelEl) {
      menuEl = document.createElement("div");
      menuEl.id = "settings-three-menu";
      menuEl.className = "drawer-section";
      menuEl.style.gap = "10px";
      menuEl.innerHTML = `
        <button type="button" id="btn-settings-opt-shelves" class="outline-pill-btn full-width" style="height:44px;border-radius:12px;">
          Manage Shelves
        </button>
        <button type="button" id="btn-settings-opt-prefs" class="outline-pill-btn full-width" style="height:44px;border-radius:12px;">
          Scanner &amp; App Preferences
        </button>
        <button type="button" id="btn-settings-opt-data" class="outline-pill-btn full-width" style="height:44px;border-radius:12px;">
          Import/Export &amp; Data Clearing
        </button>
      `;

      subPanelEl = document.createElement("div");
      subPanelEl.id = "settings-subpanel";
      subPanelEl.className = "drawer-section is-hidden";
      subPanelEl.innerHTML = `
        <button type="button" id="btn-settings-back" class="outline-pill-btn" style="align-self:flex-start;margin-bottom:4px;">
          &larr; Settings Menu
        </button>
        <div id="settings-subpanel-content" class="drawer-section"></div>
      `;

      shelvesPanel = document.createElement("div");
      shelvesPanel.id = "settings-panel-shelves";
      shelvesPanel.className = "drawer-section";

      prefsPanel = document.createElement("div");
      prefsPanel.id = "settings-panel-prefs";
      prefsPanel.className = "drawer-section";

      dataPanel = document.createElement("div");
      dataPanel.id = "settings-panel-data";
      dataPanel.className = "drawer-section";

      const versionEl = rightDrawerBody.querySelector(".version-note");
      const subContent = subPanelEl.querySelector("#settings-subpanel-content");
      subContent.append(shelvesPanel, prefsPanel, dataPanel);

      rightDrawerBody.insertBefore(menuEl, versionEl || null);
      rightDrawerBody.insertBefore(subPanelEl, versionEl || null);

      document.getElementById("btn-settings-opt-shelves")?.addEventListener("click", () => {
        this.state.settingsSection = "shelves";
        this.renderSettingsThreeMenu();
      });
      document.getElementById("btn-settings-opt-prefs")?.addEventListener("click", () => {
        this.state.settingsSection = "prefs";
        this.renderSettingsThreeMenu();
      });
      document.getElementById("btn-settings-opt-data")?.addEventListener("click", () => {
        this.state.settingsSection = "data";
        this.renderSettingsThreeMenu();
      });
      document.getElementById("btn-settings-back")?.addEventListener("click", () => {
        this.state.settingsSection = null;
        this.renderSettingsThreeMenu();
      });
    }

    const moveNodeWithLabel = (node, targetPanel) => {
      if (!node || !targetPanel) return;
      const prev = node.previousElementSibling;
      if (
        prev &&
        prev.tagName === "LABEL" &&
        !targetPanel.contains(prev) &&
        !prev.contains(menuEl) &&
        !prev.contains(subPanelEl)
      ) {
        targetPanel.appendChild(prev);
      }
      targetPanel.appendChild(node);
    };

    const ensureSectionHeading = (targetPanel, headingText) => {
      if (!targetPanel) return;
      let heading = targetPanel.querySelector(".drawer-label[data-subpanel-heading]");
      if (!heading) {
        heading = document.createElement("div");
        heading.className = "drawer-label";
        heading.dataset.subpanelHeading = "true";
        heading.textContent = headingText;
        targetPanel.prepend(heading);
      }
    };

    ensureSectionHeading(shelvesPanel, "Manage Shelves");
    moveNodeWithLabel(document.getElementById("manage-shelves-list"), shelvesPanel);
    moveNodeWithLabel(document.getElementById("btn-settings-new-shelf"), shelvesPanel);

    ensureSectionHeading(prefsPanel, "Scanner & App Preferences");
    for (const toggleId of ["pref-sound-toggle", "pref-vibrate-toggle"]) {
      const toggleEl = document.getElementById(toggleId);
      if (!toggleEl) continue;
      const toggleRow =
        toggleEl.closest(".toggle-row, .pref-row, .checkbox-row, .pref-toggle") ||
        (toggleEl.parentElement?.tagName === "LABEL" ? toggleEl.parentElement : null);
      if (toggleRow) {
        prefsPanel.appendChild(toggleRow);
      } else {
        moveNodeWithLabel(toggleEl, prefsPanel);
      }
    }

    ensureSectionHeading(dataPanel, "Backup & Restore (JSON)");
    moveNodeWithLabel(document.getElementById("btn-export-full"), dataPanel);
    const exportSingleBtn = document.getElementById("btn-export-single");
    const exportSingleSelect = document.getElementById("export-single-shelf-select");
    if (exportSingleSelect && exportSingleBtn && exportSingleSelect.parentElement === exportSingleBtn.parentElement) {
      const pairRow = exportSingleBtn.parentElement;
      if (pairRow && pairRow !== rightDrawerBody && pairRow !== dataPanel && pairRow.children.length <= 3) {
        dataPanel.appendChild(pairRow);
      } else {
        dataPanel.append(exportSingleSelect, exportSingleBtn);
      }
    } else {
      moveNodeWithLabel(exportSingleSelect, dataPanel);
      moveNodeWithLabel(exportSingleBtn, dataPanel);
    }

    const importFileInput = document.getElementById("import-json-file");
    if (importFileInput) {
      const importTrigger =
        importFileInput.previousElementSibling?.tagName === "LABEL"
          ? importFileInput.previousElementSibling
          : rightDrawerBody.querySelector(`label[for="${importFileInput.id}"]`);
      if (importTrigger) dataPanel.appendChild(importTrigger);
      dataPanel.appendChild(importFileInput);
    }
    moveNodeWithLabel(document.getElementById("btn-clear-all-data"), dataPanel);

    for (const sec of [...rightDrawerBody.querySelectorAll(":scope > .drawer-section")]) {
      if (sec === menuEl || sec === subPanelEl) continue;
      const hasInteractive = sec.querySelector("button, input, select, #manage-shelves-list");
      if (!hasInteractive) {
        sec.remove();
      }
    }
  }

  renderSettingsThreeMenu() {
    this.#ensureSettingsThreeMenuUi();
    const menuEl = document.getElementById("settings-three-menu");
    const subPanelEl = document.getElementById("settings-subpanel");
    const shelvesPanel = document.getElementById("settings-panel-shelves");
    const prefsPanel = document.getElementById("settings-panel-prefs");
    const dataPanel = document.getElementById("settings-panel-data");

    if (!menuEl || !subPanelEl) return;

    const section = this.state.settingsSection;
    if (!section) {
      menuEl.classList.remove("is-hidden");
      subPanelEl.classList.add("is-hidden");
      return;
    }

    menuEl.classList.add("is-hidden");
    subPanelEl.classList.remove("is-hidden");
    shelvesPanel?.classList.toggle("is-hidden", section !== "shelves");
    prefsPanel?.classList.toggle("is-hidden", section !== "prefs");
    dataPanel?.classList.toggle("is-hidden", section !== "data");
  }

  #ensurePhotoCaptureInputs() {
    const camBtn = document.getElementById("btn-manual-camera");
    const camInput = document.getElementById("manual-cover-camera");
    const galBtn = document.getElementById("btn-manual-gallery");
    const manualFile = document.getElementById("manual-cover-file");

    if (camBtn && camInput && !camBtn.dataset.bound) {
      camBtn.dataset.bound = "true";
      camBtn.addEventListener("click", () => camInput.click());
    }

    if (galBtn && manualFile && !galBtn.dataset.bound) {
      galBtn.dataset.bound = "true";
      galBtn.addEventListener("click", () => manualFile.click());
    }
  }

  #ensureMultiShelfResultUi() {
    const existingBtn = document.getElementById("btn-toggle-existing-shelves");
    if (!existingBtn) return;

    existingBtn.textContent = "Add to shelf / shelves";

    const picker = document.getElementById("existing-shelf-picker");
    if (!picker) return;

    let searchInput = document.getElementById("multi-shelf-search");
    if (!searchInput) {
      searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.id = "multi-shelf-search";
      searchInput.className = "text-input multi-shelf-search";
      searchInput.placeholder = "Search shelves...";
      searchInput.autocomplete = "off";
      searchInput.style.marginBottom = "8px";
      picker.insertBefore(searchInput, picker.firstChild);

      searchInput.addEventListener("input", (e) => {
        this.state.checklistSearch = e.target.value;
        this.#filterMultiShelfChecklistRows();
      });
    }

    let checklist = document.getElementById("multi-shelf-checklist");
    if (!checklist) {
      checklist = document.createElement("div");
      checklist.id = "multi-shelf-checklist";
      checklist.className = "multi-shelf-checklist";
      checklist.style.maxHeight = "216px";
      checklist.style.overflowY = "auto";
      searchInput.insertAdjacentElement("afterend", checklist);
    } else {
      checklist.style.maxHeight = "216px";
      checklist.style.overflowY = "auto";
    }

    const selectEl = document.getElementById("existing-shelf-select");
    if (selectEl) {
      selectEl.classList.add("is-hidden");
    }

    const confirmBtn = document.getElementById("btn-confirm-existing-shelf");
    if (confirmBtn) {
      confirmBtn.textContent = "Save Shelves";
    }

    const ownedFlow = document.getElementById("result-flow-owned");
    if (ownedFlow && !document.getElementById("btn-manage-owned-shelves")) {
      const manageBtn = document.createElement("button");
      manageBtn.type = "button";
      manageBtn.id = "btn-manage-owned-shelves";
      manageBtn.className = "peach-large-btn";
      manageBtn.textContent = "Add to shelf / shelves";

      const viewBtn = document.getElementById("btn-view-in-shelf");
      if (viewBtn && viewBtn.parentNode === ownedFlow) {
        viewBtn.insertAdjacentElement("afterend", manageBtn);
      } else {
        ownedFlow.appendChild(manageBtn);
      }
    }
  }

  #filterMultiShelfChecklistRows() {
    const checklist = document.getElementById("multi-shelf-checklist");
    if (!checklist) return;
    const q = (this.state.checklistSearch || "").trim().toLowerCase();
    checklist.querySelectorAll(".multi-shelf-option").forEach((label) => {
      const name = (label.querySelector(".multi-shelf-name")?.textContent || "").toLowerCase();
      label.classList.toggle("is-hidden", Boolean(q) && !name.includes(q));
    });
  }

  #ensureBookDetailView() {
    if (document.getElementById("view-book-detail")) return;
    const host = document.querySelector("main") || document.getElementById("view-shelf")?.parentElement;
    if (!host) return;

    const section = document.createElement("section");
    section.id = "view-book-detail";
    section.className = "screen-view";
    section.innerHTML = `
      <div class="book-detail-container">
        <div id="detail-cover-slot" class="result-cover-slot"></div>
        <div class="book-detail-meta">
          <h3 id="detail-book-title" class="result-title">Book Title</h3>
          <p id="detail-book-author" class="result-detail">Author: Unknown</p>
          <p id="detail-book-isbn" class="result-detail">ISBN: —</p>
          <p id="detail-shelf-status" class="result-detail">Currently in "" shelf</p>
          <p id="detail-book-description" class="book-detail-description is-hidden"></p>
        </div>

        <div class="book-edit-section">
          <button type="button" id="btn-toggle-detail-edit" class="outline-pill-btn">Edit Book Info & Cover</button>
          <form id="detail-edit-form" class="book-edit-form is-hidden">
            <label class="book-notes-label" for="detail-edit-title">Title</label>
            <input type="text" id="detail-edit-title" class="text-input" required />

            <label class="book-notes-label" for="detail-edit-author">Author</label>
            <input type="text" id="detail-edit-author" class="text-input" />

            <label class="book-notes-label" for="detail-edit-isbn">ISBN</label>
            <input type="text" id="detail-edit-isbn" class="text-input" />

            <label class="book-notes-label" for="detail-edit-scope">Apply changes to</label>
            <select id="detail-edit-scope" class="select-input">
              <option value="current">Only this shelf</option>
              <option value="all-matching">All shelves with this book</option>
              <option value="selected">Select specific shelves...</option>
            </select>

            <div id="detail-edit-shelf-picker" class="multi-shelf-checklist is-hidden" style="margin-top:8px;max-height:216px;overflow-y:auto;"></div>

            <div class="cover-capture-actions" style="display:flex;gap:8px;margin:8px 0;">
              <button type="button" id="btn-detail-camera" class="outline-pill-btn">Use Camera</button>
              <button type="button" id="btn-detail-gallery" class="outline-pill-btn">Choose from Gallery</button>
            </div>
            <div id="detail-edit-preview-box" class="manual-preview is-hidden">
              <img id="detail-edit-preview-img" alt="Edited book cover preview" />
            </div>
            <input type="file" id="detail-cover-camera" accept="image/*" capture="environment" hidden />
            <input type="file" id="detail-cover-gallery" accept="image/*" hidden />

            <div style="display:flex;gap:8px;margin-top:8px;">
              <button type="submit" id="btn-save-book-edit" class="peach-large-btn">Save Book</button>
              <button type="button" id="btn-cancel-book-edit" class="outline-pill-btn">Cancel</button>
            </div>
          </form>
        </div>

        <div id="detail-star-rating" class="star-rating-row" role="radiogroup" aria-label="Personal Rating"></div>
        <div class="book-notes-section">
          <label for="detail-book-notes" class="book-notes-label">Notes:</label>
          <textarea
            id="detail-book-notes"
            class="book-notes-textarea"
            rows="5"
            placeholder="Write your thoughts, favorite quotes, or reading progress..."
          ></textarea>
          <div id="detail-save-indicator" class="detail-save-indicator">Saved locally</div>
        </div>
        <button type="button" id="btn-detail-back-shelf" class="peach-large-btn">return to shelf</button>
      </div>
    `;
    host.appendChild(section);

    document.getElementById("detail-edit-scope")?.addEventListener("change", () => {
      this.#renderDetailEditShelfPicker();
    });
  }

  #renderDetailEditShelfPicker() {
    const scopeEl = document.getElementById("detail-edit-scope");
    const picker = document.getElementById("detail-edit-shelf-picker");
    const shelf = this.shelves.get(this.state.detailShelfCategory);
    const book = shelf?.books?.[this.state.detailBookIndex];
    if (!scopeEl || !picker || !book) return;

    const isCustom = scopeEl.value === "selected";
    picker.classList.toggle("is-hidden", !isCustom);
    if (!isCustom) return;

    const matchingCats = new Set(this.findAllBookLocations(book).map((m) => m.category));
    matchingCats.add(this.state.detailShelfCategory);
    const orderedCats = this.#getOrderedChecklistCategories(matchingCats);

    picker.innerHTML = orderedCats
      .map(
        (cat) => `
        <label class="multi-shelf-option">
          <input type="checkbox" value="${this.#escapeAttr(cat)}" ${matchingCats.has(cat) ? "checked" : ""} />
          <span class="multi-shelf-name">${this.#escapeHtml(cat)}</span>
          ${matchingCats.has(cat) ? `<span class="multi-shelf-tag">Has book</span>` : ""}
        </label>
      `
      )
      .join("");
  }

  #mountStaticIllustrations() {
    const heroMascot = document.getElementById("shelf-hero-mascot");
    if (heroMascot) heroMascot.innerHTML = Artwork.sleepyCapybara();

    const peekingSlot = document.getElementById("peeking-capy-slot");
    if (peekingSlot) peekingSlot.innerHTML = Artwork.peekingCapybara();

    const cashSlot = document.getElementById("capy-cash-slot");
    if (cashSlot) cashSlot.innerHTML = Artwork.moneyCapybara();

    const coolSlot = document.getElementById("capy-cool-slot");
    if (coolSlot) {
      coolSlot.style.minHeight = "265px";
      coolSlot.style.padding = "6px 0 2px";
      coolSlot.innerHTML = Artwork.coolCapybara();
    }

    const barcodeEl = document.getElementById("barcode-placeholder");
    if (barcodeEl) {
      const widths = [3, 6, 2, 4, 8, 2, 5, 3, 7, 2, 4, 6, 2, 3, 7, 4, 2, 6, 3, 5, 2, 4, 7, 3, 5, 2, 6];
      barcodeEl.innerHTML = widths
        .map((w) => `<span class="barcode-bar" style="width:${w}px"></span>`)
        .join("");
    }
  }

  #bindEvents() {
    // Header & Drawers
    document.getElementById("header-title").addEventListener("click", () => this.navigate("library"));
    document.getElementById("btn-open-menu").addEventListener("click", () => this.openDrawer("left"));
    document.getElementById("btn-open-settings").addEventListener("click", () => this.openDrawer("right"));
    document.getElementById("btn-close-left-drawer").addEventListener("click", () => this.closeDrawers());
    document.getElementById("btn-close-right-drawer").addEventListener("click", () => this.closeDrawers());
    document.getElementById("drawer-backdrop").addEventListener("click", () => this.closeDrawers());

    // Library Sort & Create Shelf Triggers
    document.getElementById("library-sort-select")?.addEventListener("change", (e) => {
      this.state.librarySort = e.target.value;
      this.renderLibrary();
    });
    document.getElementById("btn-library-new-shelf").addEventListener("click", () => this.promptCreateShelf());
    document.getElementById("btn-drawer-new-shelf").addEventListener("click", () => {
      this.closeDrawers();
      this.promptCreateShelf();
    });
    document.getElementById("btn-settings-new-shelf").addEventListener("click", () => {
      this.closeDrawers();
      this.promptCreateShelf();
    });
    document.getElementById("btn-drawer-scanner").addEventListener("click", () => {
      this.closeDrawers();
      this.navigate("scan");
    });

    // Shelf Detail Controls
    const shelfSearch = document.getElementById("shelf-search-input");
    const clearShelfSearch = document.getElementById("btn-clear-shelf-search");
    shelfSearch.addEventListener("input", (e) => {
      this.state.shelfSearch = e.target.value;
      clearShelfSearch.classList.toggle("is-hidden", !this.state.shelfSearch);
      this.renderShelfDetail();
    });
    clearShelfSearch.addEventListener("click", () => {
      shelfSearch.value = "";
      this.state.shelfSearch = "";
      clearShelfSearch.classList.add("is-hidden");
      this.renderShelfDetail();
    });

    document.getElementById("shelf-sort-select").addEventListener("change", (e) => {
      this.state.shelfSort = e.target.value;
      this.renderShelfDetail();
    });

    document.getElementById("btn-toggle-shelf-edit").addEventListener("click", () => {
      this.state.shelfEditMode = !this.state.shelfEditMode;
      this.renderShelfDetail();
    });

    // Book Detail Screen: Edit Info & Cover, Local Notes Auto-Save & Return to Shelf
    document.getElementById("btn-toggle-detail-edit")?.addEventListener("click", () => {
      this.toggleDetailEditForm(true);
    });
    document.getElementById("btn-cancel-book-edit")?.addEventListener("click", () => {
      this.toggleDetailEditForm(false);
    });
    document.getElementById("btn-detail-camera")?.addEventListener("click", () => {
      document.getElementById("detail-cover-camera")?.click();
    });
    document.getElementById("btn-detail-gallery")?.addEventListener("click", () => {
      document.getElementById("detail-cover-gallery")?.click();
    });

    const handleDetailCoverChange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      this.state.detailEditCoverDataUrl = await compressCoverFile(file);
      const fallbackCover = Artwork.blueBookFallback();
      const previewBox = document.getElementById("detail-edit-preview-box");
      const previewImg = document.getElementById("detail-edit-preview-img");
      if (previewImg && previewBox) {
        previewImg.src = this.state.detailEditCoverDataUrl;
        previewBox.classList.remove("is-hidden");
      }
      const coverSlot = document.getElementById("detail-cover-slot");
      if (coverSlot) {
        coverSlot.innerHTML = `<img src="${this.#escapeAttr(this.state.detailEditCoverDataUrl)}" alt="Updated cover" onerror="this.src='${fallbackCover}'" />`;
      }
      this.showToast("New cover ready — tap Save Book to keep.");
    };

    document.getElementById("detail-cover-camera")?.addEventListener("change", handleDetailCoverChange);
    document.getElementById("detail-cover-gallery")?.addEventListener("change", handleDetailCoverChange);

    document.getElementById("detail-edit-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await this.saveEditedBookMetadata();
    });

    const notesTextarea = document.getElementById("detail-book-notes");
    if (notesTextarea) {
      notesTextarea.addEventListener("input", () => {
        const indicator = document.getElementById("detail-save-indicator");
        if (indicator) indicator.textContent = "Saving...";
        clearTimeout(this._notesSaveTimer);
        this._notesSaveTimer = setTimeout(() => this.saveActiveBookDetails(), 350);
      });
    }

    const backToShelfBtn = document.getElementById("btn-detail-back-shelf");
    if (backToShelfBtn) {
      backToShelfBtn.addEventListener("click", async () => {
        clearTimeout(this._notesSaveTimer);
        await this.saveActiveBookDetails();
        if (this.state.detailShelfCategory && this.shelves.has(this.state.detailShelfCategory)) {
          await this.#rememberShelf(this.state.detailShelfCategory);
          this.navigate("shelf");
        } else {
          this.navigate("library");
        }
      });
    }

    // Master Search in Left Drawer
    const masterSearch = document.getElementById("master-search-input");
    const clearMasterSearch = document.getElementById("btn-clear-master-search");
    masterSearch.addEventListener("input", (e) => {
      const q = e.target.value;
      clearMasterSearch.classList.toggle("is-hidden", !q);
      this.renderMasterSearch(q);
    });
    clearMasterSearch.addEventListener("click", () => {
      masterSearch.value = "";
      clearMasterSearch.classList.add("is-hidden");
      this.renderMasterSearch("");
    });

    // CapyScanner Camera Toggle
    document.getElementById("btn-toggle-camera").addEventListener("click", () => this.toggleCamera());

    // ISBN Lookup (x button visible by default)
    const lookupInput = document.getElementById("book-lookup-input");
    const clearLookupBtn = document.getElementById("btn-clear-lookup");
    clearLookupBtn.classList.remove("is-hidden");
    clearLookupBtn.addEventListener("click", () => {
      lookupInput.value = "";
      document.getElementById("title-search-results").classList.add("is-hidden");
      lookupInput.focus();
    });

    document.getElementById("quick-search-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleBookLookup(lookupInput.value);
    });

    // Manual Book Entry & Cover Compression (Gallery + Camera)
    const handleManualCoverFile = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      this.state.manualCoverDataUrl = await compressCoverFile(file);
      document.getElementById("manual-cover-preview-img").src = this.state.manualCoverDataUrl;
      document.getElementById("manual-cover-preview-box").classList.remove("is-hidden");
    };

    document.getElementById("manual-cover-file").addEventListener("change", handleManualCoverFile);
    document.getElementById("manual-cover-camera")?.addEventListener("change", handleManualCoverFile);

    document.getElementById("btn-clear-manual-cover").addEventListener("click", () => {
      this.state.manualCoverDataUrl = "";
      document.getElementById("manual-cover-file").value = "";
      const camEl = document.getElementById("manual-cover-camera");
      if (camEl) camEl.value = "";
      document.getElementById("manual-cover-preview-box").classList.add("is-hidden");
    });

    document.getElementById("manual-book-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const title = document.getElementById("manual-title").value.trim();
      if (!title) {
        this.showToast("Please enter a book title.");
        return;
      }
      const author = document.getElementById("manual-author").value.trim() || "Unknown Author";
      const rawIsbn = normalizeIsbn(document.getElementById("manual-isbn").value);
      const book = {
        title,
        author,
        image: this.state.manualCoverDataUrl,
        isbn10: rawIsbn.length === 10 ? rawIsbn : "",
        isbn13: rawIsbn.length === 13 ? rawIsbn : rawIsbn,
        description: "",
        rating: 0,
        notes: "",
      };
      e.target.reset();
      this.state.manualCoverDataUrl = "";
      document.getElementById("manual-cover-preview-box").classList.add("is-hidden");
      this.openBookResult(book);
    });

    // Result Screen Actions (Multi-Shelf Aware + Shared Rating & Notes)
    document.getElementById("btn-view-in-shelf").addEventListener("click", () => {
      const matches = this.findAllBookLocations(this.state.activeBook);
      if (matches.length === 0) return;
      const preferred =
        matches.find((m) => m.category === this.state.activeShelf) ||
        matches.find((m) => m.category === this.prefs.lastUsedShelf) ||
        matches[0];
      this.openShelfBookDetail(preferred.category, preferred.index);
    });

    document.getElementById("btn-manage-owned-shelves")?.addEventListener("click", () => {
      this.openMultiShelfAssignerForActiveBook();
    });

    document.getElementById("btn-remove-from-shelf").addEventListener("click", async () => {
      const matches = this.findAllBookLocations(this.state.activeBook);
      if (matches.length === 0) return;
      const bookTitle = this.state.activeBook.title;

      if (matches.length === 1) {
        const match = matches[0];
        const shelf = this.shelves.get(match.category);
        shelf.books.splice(match.index, 1);
        await this.repo.saveShelf(shelf);
        this.renderDrawers();

        this.openAlertModal(
          "Book Removed",
          `"${bookTitle}" has been removed from your "${match.category}" shelf.`,
          () => {
            this.navigate("scan");
          }
        );
        return;
      }

      const target =
        matches.find((m) => m.category === this.state.activeShelf) ||
        matches.find((m) => m.category === this.prefs.lastUsedShelf) ||
        matches[0];

      this.openConfirmModal(
        "Remove from Shelf",
        `Remove "${bookTitle}" from "${target.category}"? (It will stay on your other shelves, keeping its rating and notes.)`,
        async () => {
          const shelf = this.shelves.get(target.category);
          shelf.books.splice(target.index, 1);
          await this.repo.saveShelf(shelf);
          this.renderDrawers();
          this.renderResultScreen();
          this.showToast(`Removed from "${target.category}"`);
        }
      );
    });

    document.getElementById("btn-toggle-existing-shelves").addEventListener("click", () => {
      if (this.shelves.size === 0) {
        this.showToast("No shelves yet — tap 'add to new shelf' below!");
        return;
      }
      const picker = document.getElementById("existing-shelf-picker");
      const willShow = picker.classList.contains("is-hidden");
      if (willShow) {
        this.state.checklistSearch = "";
        const searchEl = document.getElementById("multi-shelf-search");
        if (searchEl) searchEl.value = "";
        this.renderMultiShelfChecklist();
      }
      picker.classList.toggle("is-hidden", !willShow);
    });

    document.getElementById("btn-confirm-existing-shelf").addEventListener("click", async () => {
      if (!this.state.activeBook) return;
      const checkedCategories = this.#getSelectedChecklistCategories();
      if (checkedCategories.length === 0) {
        this.showToast("Select at least one shelf.");
        return;
      }
      await this.setBookShelves(this.state.activeBook, checkedCategories, { allowRemoval: false });
    });

    document.getElementById("btn-add-to-new-shelf").addEventListener("click", () => {
      this.promptCreateShelf(async (newCategory) => {
        if (this.state.activeBook) {
          await this.addBookToShelf(newCategory, this.state.activeBook);
        }
      });
    });

    // Floating Camera Button: Return to CapyScanner & Auto-Start Camera
    document.getElementById("btn-return-scanner").addEventListener("click", () => {
      this.navigate("scan");
      this.startCamera();
    });

    // Settings Backup, Restore & Preferences
    document.getElementById("btn-export-full").addEventListener("click", () => this.exportJson(null));
    document.getElementById("btn-export-single").addEventListener("click", () => {
      const cat = document.getElementById("export-single-shelf-select").value;
      if (cat) this.exportJson(cat);
    });

    document.getElementById("import-json-file").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) this.importJsonFile(file);
      e.target.value = "";
    });

    document.getElementById("pref-sound-toggle").addEventListener("change", async (e) => {
      this.prefs.soundEnabled = e.target.checked;
      await this.#savePrefs();
    });

    document.getElementById("pref-vibrate-toggle").addEventListener("change", async (e) => {
      this.prefs.vibrateEnabled = e.target.checked;
      await this.#savePrefs();
    });

    document.getElementById("btn-clear-all-data").addEventListener("click", () => {
      this.openConfirmModal("Clear Local Data", "Delete all shelves and books stored in this browser?", async () => {
        await this.repo.clearAll();
        this.shelves.clear();
        this.state.activeShelf = "";
        this.prefs.lastUsedShelf = "";
        await this.#savePrefs();
        this.renderAll();
        this.closeDrawers();
        this.showToast("Local library cleared.");
      });
    });
  }

  // --------------------------------------------------------------------------
  // Navigation & Drawers
  // --------------------------------------------------------------------------
  async navigate(screen) {
    if (screen !== "scan" && this.state.isCameraActive) {
      this.stopCamera();
    }
    this.state.screen = screen;

    document.querySelectorAll(".screen-view").forEach((el) => el.classList.remove("is-active"));
    document.getElementById(`view-${screen}`)?.classList.add("is-active");

    if (screen === "library") this.renderLibrary();
    if (screen === "shelf") {
      if (!this.state.activeShelf || !this.shelves.has(this.state.activeShelf)) {
        this.state.activeShelf = this.#getPreferredShelf();
      }
      if (this.state.activeShelf) await this.#rememberShelf(this.state.activeShelf);
      this.renderShelfDetail();
    }
    if (screen === "result") this.renderResultScreen();
    if (screen === "book-detail") this.renderBookDetailScreen();

    this.renderBottomNav();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  openDrawer(side) {
    if (side === "right") {
      this.state.settingsSection = null;
    }
    this.renderDrawers();
    document.getElementById("drawer-backdrop").classList.remove("is-hidden");
    document.getElementById(`${side}-drawer`).classList.add("is-open");
  }

  closeDrawers() {
    document.getElementById("drawer-backdrop").classList.add("is-hidden");
    document.getElementById("left-drawer").classList.remove("is-open");
    document.getElementById("right-drawer").classList.remove("is-open");
  }

  // --------------------------------------------------------------------------
  // Dynamic Rendering Methods
  // --------------------------------------------------------------------------
  renderAll() {
    this.renderLibrary();
    this.renderShelfDetail();
    this.renderDrawers();
    this.renderBottomNav();
  }

  renderBottomNav() {
    const nav = document.getElementById("bottom-nav");
    const { screen, activeShelf } = this.state;

    if (screen === "result") {
      nav.classList.add("is-hidden");
      return;
    }
    nav.classList.remove("is-hidden");

    if (screen === "shelf" || screen === "book-detail") {
      nav.innerHTML = `
        <button type="button" class="bottom-nav-tab" data-nav="library">library</button>
        <button type="button" class="bottom-nav-tab" data-nav="scan">scan</button>
        <button type="button" class="bottom-nav-tab ${screen === "shelf" ? "is-active" : ""}" data-nav="shelf">shelf</button>
      `;
    } else {
      nav.innerHTML = `
        <button type="button" class="bottom-nav-tab ${screen === "scan" ? "is-active" : ""}" data-nav="scan">Scan</button>
        <button type="button" class="bottom-nav-tab ${screen === "library" ? "is-active" : ""}" data-nav="library">Library</button>
      `;
    }

    nav.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.nav === "shelf") {
          const targetCat = this.state.detailShelfCategory || activeShelf || this.#getPreferredShelf();
          if (this.shelves.has(targetCat)) {
            this.state.activeShelf = targetCat;
          } else if (this.shelves.size > 0) {
            this.state.activeShelf = [...this.shelves.keys()][0];
          }
        }
        this.navigate(btn.dataset.nav);
      });
    });
  }

  #getSortedShelfEntries() {
    const entries = [...this.shelves.entries()];
    if (this.state.librarySort === "name-asc") {
      entries.sort(([a], [b]) => a.localeCompare(b));
    } else if (this.state.librarySort === "name-desc") {
      entries.sort(([a], [b]) => b.localeCompare(a));
    } else if (this.state.librarySort === "count-desc") {
      entries.sort(([, shelfA], [, shelfB]) => (shelfB.books?.length || 0) - (shelfA.books?.length || 0));
    }
    return entries;
  }

  renderLibrary() {
    const container = document.getElementById("library-shelves-container");
    if (!container) return;

    const sortSelect = document.getElementById("library-sort-select");
    if (sortSelect && sortSelect.value !== this.state.librarySort) {
      sortSelect.value = this.state.librarySort;
    }

    const sortedEntries = this.#getSortedShelfEntries();

    if (sortedEntries.length === 0) {
      container.innerHTML = `
        <div class="empty-library-card">
          ${Artwork.sleepyCapybara()}
          <h3>Your Bookshelf is Empty</h3>
          <p>Tap the <strong>+</strong> button below to create your first shelf, or jump to <strong>Scan</strong> to look up a book.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = sortedEntries
      .map(([category], idx) => {
        let propsHtml = "";
        if (idx % 3 === 0) {
          propsHtml = `${Artwork.bookStack()}${Artwork.sleepyCapybara()}`;
        } else if (idx % 3 === 1) {
          propsHtml = `${Artwork.pottedFlower()}${Artwork.bookStack()}`;
        } else {
          propsHtml = `${Artwork.bookStack()}${Artwork.bearPouch()}`;
        }

        return `
          <article class="library-shelf-card" data-open-shelf="${this.#escapeAttr(category)}" style="cursor:pointer;touch-action:manipulation;">
            <div class="shelf-props-layer">${propsHtml}</div>
            <div class="plank-unit">
              <div class="plank-top"></div>
              <div class="plank-front"></div>
              <div class="plank-brackets">
                <div class="plank-bracket"></div>
                <div class="plank-bracket"></div>
              </div>
            </div>
            <div class="shelf-plaque">
              ${Artwork.star("plaque-star-tr")}
              <div class="shelf-plaque-inner">${this.#escapeHtml(category)}</div>
              ${Artwork.star("plaque-star-bl")}
            </div>
          </article>
        `;
      })
      .join("");

    const LONG_PRESS_MS = 580;

    container.querySelectorAll("[data-open-shelf]").forEach((card) => {
      const category = card.dataset.openShelf;
      let pressTimer = null;
      let suppressNextClick = false;
      let startX = 0;
      let startY = 0;

      const clearPressTimer = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };

      card.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        suppressNextClick = false;
        startX = e.clientX;
        startY = e.clientY;
        clearPressTimer();
        pressTimer = setTimeout(() => {
          suppressNextClick = true;
          if (this.prefs.vibrateEnabled && navigator.vibrate) {
            navigator.vibrate(40);
          }
          this.openShelfActionsModal(category);
        }, LONG_PRESS_MS);
      });

      card.addEventListener("pointermove", (e) => {
        if (!pressTimer) return;
        if (Math.abs(e.clientX - startX) > 14 || Math.abs(e.clientY - startY) > 14) {
          clearPressTimer();
        }
      });

      card.addEventListener("pointerup", clearPressTimer);
      card.addEventListener("pointercancel", clearPressTimer);

      card.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        clearPressTimer();
        suppressNextClick = true;
        this.openShelfActionsModal(category);
      });

      card.addEventListener("click", async () => {
        clearPressTimer();
        if (suppressNextClick) {
          suppressNextClick = false;
          return;
        }
        this.state.activeShelf = category;
        this.state.shelfEditMode = false;
        await this.navigate("shelf");
      });
    });
  }

  openShelfActionsModal(category) {
    const modal = document.getElementById("app-modal");
    const titleEl = document.getElementById("modal-title");
    const msgEl = document.getElementById("modal-message");
    const inputEl = document.getElementById("modal-input");
    const confirmBtn = document.getElementById("btn-modal-confirm");
    const cancelBtn = document.getElementById("btn-modal-cancel");
    const card = modal.querySelector(".modal-card");

    titleEl.textContent = `Shelf: "${category}"`;
    msgEl.textContent = "What would you like to do with this shelf?";
    msgEl.classList.remove("is-hidden");
    inputEl.classList.add("is-hidden");

    confirmBtn.classList.add("is-hidden");
    cancelBtn.classList.add("is-hidden");

    const actionsBox = document.createElement("div");
    actionsBox.className = "modal-actions-stacked";
    actionsBox.innerHTML = `
      <button type="button" id="btn-shelf-action-rename" class="peach-compact-btn full-width">Edit Name</button>
      <button type="button" id="btn-shelf-action-delete" class="danger-outline-btn full-width">Delete Shelf</button>
      <button type="button" id="btn-shelf-action-back" class="outline-pill-btn full-width">Go Back</button>
    `;
    card.appendChild(actionsBox);
    modal.classList.remove("is-hidden");

    const closeActionModal = () => {
      actionsBox.remove();
      confirmBtn.classList.remove("is-hidden");
      cancelBtn.classList.remove("is-hidden");
      modal.classList.add("is-hidden");
    };

    actionsBox.querySelector("#btn-shelf-action-rename").addEventListener("click", () => {
      closeActionModal();
      this.promptRenameShelf(category);
    });

    actionsBox.querySelector("#btn-shelf-action-delete").addEventListener("click", () => {
      closeActionModal();
      this.openConfirmModal(
        "Delete Shelf",
        `Delete "${category}" and all books inside it?`,
        () => this.deleteShelfByName(category)
      );
    });

    actionsBox.querySelector("#btn-shelf-action-back").addEventListener("click", () => {
      closeActionModal();
    });
  }

  async deleteShelfByName(cat) {
    await this.repo.deleteShelf(cat);
    this.shelves.delete(cat);
    if (this.prefs.lastUsedShelf === cat) this.prefs.lastUsedShelf = "";
    if (this.state.activeShelf === cat) {
      this.state.activeShelf = this.#getPreferredShelf();
    }
    await this.#savePrefs();
    this.renderAll();
    this.showToast(`Deleted "${cat}"`);
  }

  renderShelfDetail() {
    this.#ensureShelfSortOptions();

    let shelf = this.shelves.get(this.state.activeShelf);
    if (!shelf && this.shelves.size > 0) {
      const fallbackCat = this.#getPreferredShelf();
      if (fallbackCat && this.shelves.has(fallbackCat)) {
        this.state.activeShelf = fallbackCat;
        shelf = this.shelves.get(fallbackCat);
      }
    }
    if (!shelf) return;

    document.getElementById("shelf-detail-title").textContent = shelf.category;
    const sortSelect = document.getElementById("shelf-sort-select");
    if (sortSelect && sortSelect.value !== this.state.shelfSort) {
      sortSelect.value = this.state.shelfSort;
    }

    const editBtn = document.getElementById("btn-toggle-shelf-edit");
    editBtn.classList.toggle("is-active", this.state.shelfEditMode);
    editBtn.textContent = this.state.shelfEditMode ? "Done" : "Edit";

    let books = [...shelf.books];
    const query = this.state.shelfSearch.trim().toLowerCase();
    if (query) {
      books = books.filter(
        (b) =>
          b.title.toLowerCase().includes(query) ||
          b.author.toLowerCase().includes(query) ||
          b.isbn10.toLowerCase().includes(query) ||
          b.isbn13.toLowerCase().includes(query)
      );
    }

    if (this.state.shelfSort === "title") {
      books.sort((a, b) => a.title.localeCompare(b.title));
    } else if (this.state.shelfSort === "title-desc") {
      books.sort((a, b) => b.title.localeCompare(a.title));
    } else if (this.state.shelfSort === "author") {
      books.sort((a, b) => a.author.localeCompare(b.author));
    } else if (this.state.shelfSort === "author-desc") {
      books.sort((a, b) => b.author.localeCompare(a.author));
    } else if (this.state.shelfSort === "isbn") {
      books.sort((a, b) => (a.isbn13 || a.isbn10).localeCompare(b.isbn13 || b.isbn10));
    }

    const rowsContainer = document.getElementById("shelf-rows-container");
    const minRows = 3;
    const rowCount = Math.max(minRows, Math.ceil(books.length / 3));
    const fallbackCover = Artwork.blueBookFallback();

    let rowsHtml = "";
    for (let r = 0; r < rowCount; r++) {
      const slice = books.slice(r * 3, r * 3 + 3);
      const tilesHtml = slice
        .map((book) => {
          const originalIdx = shelf.books.indexOf(book);
          const coverSrc = book.image || fallbackCover;
          return `
            <div
              class="book-tile"
              data-book-idx="${originalIdx}"
              role="button"
              tabindex="0"
              style="cursor:pointer;touch-action:manipulation;min-width:0;display:flex;flex-direction:column;align-items:center;"
            >
              ${
                this.state.shelfEditMode
                  ? `<button type="button" class="book-delete-badge" data-del-idx="${originalIdx}" aria-label="Delete book">&times;</button>`
                  : ""
              }
              <img
                class="book-cover-img"
                src="${this.#escapeAttr(coverSrc)}"
                alt="${this.#escapeAttr(book.title)}"
                style="pointer-events:none;"
                onerror="this.src='${fallbackCover}'"
              />
              <span
                class="book-tile-caption"
                style="pointer-events:none;white-space:normal;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;text-overflow:clip;line-height:1.22;font-size:0.75rem;max-width:100%;word-break:break-word;text-align:center;"
              >${this.#escapeHtml(book.title)}</span>
            </div>
          `;
        })
        .join("");

      rowsHtml += `
        <div class="shelf-book-row">
          <div class="shelf-books-grid" style="gap:8px;padding-left:6px;padding-right:6px;">${tilesHtml}</div>
          <div class="plank-unit">
            <div class="plank-top"></div>
            <div class="plank-front"></div>
            <div class="plank-brackets">
              <div class="plank-bracket"></div>
              <div class="plank-bracket"></div>
            </div>
          </div>
        </div>
      `;
    }

    rowsContainer.innerHTML = rowsHtml;

    rowsContainer.querySelectorAll("[data-del-idx]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.delIdx);
        shelf.books.splice(idx, 1);
        await this.repo.saveShelf(shelf);
        this.renderShelfDetail();
        this.showToast("Book removed from shelf.");
      });
    });

    rowsContainer.querySelectorAll("[data-book-idx]").forEach((tile) => {
      const idx = Number(tile.dataset.bookIdx);
      let handledByPointer = false;

      tile.addEventListener("pointerup", (e) => {
        if (this.state.shelfEditMode) return;
        if (e.target.closest("[data-del-idx]")) return;
        if (e.button !== undefined && e.button !== 0) return;
        handledByPointer = true;
        setTimeout(() => {
          handledByPointer = false;
        }, 250);
        this.openShelfBookDetail(shelf.category, idx);
      });

      tile.addEventListener("click", (e) => {
        if (this.state.shelfEditMode) return;
        if (e.target.closest("[data-del-idx]")) return;
        if (handledByPointer) {
          handledByPointer = false;
          return;
        }
        this.openShelfBookDetail(shelf.category, idx);
      });

      tile.addEventListener("keydown", (e) => {
        if (this.state.shelfEditMode) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.openShelfBookDetail(shelf.category, idx);
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // Shelf Book Detail Screen (Description, Star Rating, Local Notes, Edit)
  // --------------------------------------------------------------------------
  async openShelfBookDetail(category, index) {
    const shelf = this.shelves.get(category);
    if (!shelf || !shelf.books[index]) return;

    await this.#rememberShelf(category);
    this.state.detailShelfCategory = category;
    this.state.detailBookIndex = index;
    const book = shelf.books[index];

    const shared = this.#getSharedBookEngagement(book);
    book.rating = shared.rating;
    book.notes = shared.notes;

    this.state.detailEditCoverDataUrl = book.image || "";
    this.toggleDetailEditForm(false);
    await this.navigate("book-detail");
  }

  toggleDetailEditForm(show) {
    const form = document.getElementById("detail-edit-form");
    const toggleBtn = document.getElementById("btn-toggle-detail-edit");
    const previewBox = document.getElementById("detail-edit-preview-box");
    const picker = document.getElementById("detail-edit-shelf-picker");
    const scopeEl = document.getElementById("detail-edit-scope");
    const shelf = this.shelves.get(this.state.detailShelfCategory);
    const book = shelf?.books?.[this.state.detailBookIndex];
    if (!form || !toggleBtn) return;

    form.classList.toggle("is-hidden", !show);
    toggleBtn.classList.toggle("is-hidden", show);
    if (previewBox && !show) {
      previewBox.classList.add("is-hidden");
    }
    if (picker && !show) {
      picker.classList.add("is-hidden");
    }

    if (show && book) {
      document.getElementById("detail-edit-title").value = book.title || "";
      document.getElementById("detail-edit-author").value = book.author || "";
      document.getElementById("detail-edit-isbn").value = book.isbn13 || book.isbn10 || "";
      this.state.detailEditCoverDataUrl = book.image || "";

      const matchingCount = this.findAllBookLocations(book).length;
      if (scopeEl) {
        scopeEl.value = matchingCount > 1 ? "all-matching" : "current";
      }
      this.#renderDetailEditShelfPicker();
    }
  }

  async saveEditedBookMetadata() {
    const currentCat = this.state.detailShelfCategory;
    const idx = this.state.detailBookIndex;
    const currentShelf = this.shelves.get(currentCat);
    const book = currentShelf?.books?.[idx];
    if (!currentShelf || !book) return;

    const newTitle = document.getElementById("detail-edit-title").value.trim();
    if (!newTitle) {
      this.showToast("Title cannot be empty.");
      return;
    }

    const newAuthor = document.getElementById("detail-edit-author").value.trim() || "Unknown Author";
    const cleanIsbn = normalizeIsbn(document.getElementById("detail-edit-isbn").value);
    const cleanImage = cleanBookScouterImageUrl(this.state.detailEditCoverDataUrl);
    const scope = document.getElementById("detail-edit-scope")?.value || "current";

    const originalSnapshot = { ...book };
    const updatedFields = {
      title: newTitle,
      author: newAuthor,
      isbn10: cleanIsbn.length === 10 ? cleanIsbn : cleanIsbn ? book.isbn10 : "",
      isbn13: cleanIsbn.length === 13 ? cleanIsbn : cleanIsbn,
      image: cleanImage,
    };

    let targetCategories;
    if (scope === "all-matching") {
      targetCategories = new Set(this.findAllBookLocations(originalSnapshot).map((m) => m.category));
      targetCategories.add(currentCat);
    } else if (scope === "selected") {
      const checked = [
        ...(document.getElementById("detail-edit-shelf-picker")?.querySelectorAll('input[type="checkbox"]:checked') || []),
      ].map((cb) => cb.value);
      if (checked.length === 0) {
        this.showToast("Select at least one shelf.");
        return;
      }
      targetCategories = new Set(checked);
    } else {
      targetCategories = new Set([currentCat]);
    }

    const modifiedShelves = new Set();

    for (const [category, shelf] of this.shelves.entries()) {
      const matchIdx = shelf.books.findIndex((item) => this.#bookMatchesItem(originalSnapshot, item));
      const shouldHave = targetCategories.has(category);

      if (matchIdx !== -1 && shouldHave) {
        Object.assign(shelf.books[matchIdx], updatedFields);
        shelf.updatedAt = Date.now();
        modifiedShelves.add(shelf);
      } else if (matchIdx === -1 && shouldHave) {
        shelf.books.push({
          ...this.#cloneBookRecord(originalSnapshot),
          ...updatedFields,
        });
        shelf.updatedAt = Date.now();
        modifiedShelves.add(shelf);
      }
    }

    await Promise.all([...modifiedShelves].map((s) => this.repo.saveShelf(s)));

    if (this.state.activeBook && this.#bookMatchesItem(originalSnapshot, this.state.activeBook)) {
      Object.assign(this.state.activeBook, updatedFields);
    }

    await this.#rememberShelf(currentCat);
    this.toggleDetailEditForm(false);
    this.renderBookDetailScreen();
    this.renderDrawers();
    this.showToast(
      targetCategories.size > 1
        ? `Updated across ${targetCategories.size} shelves!`
        : `Updated in "${currentCat}"!`
    );
  }

  renderBookDetailScreen() {
    const shelf = this.shelves.get(this.state.detailShelfCategory);
    const book = shelf?.books?.[this.state.detailBookIndex];
    if (!book) return;

    const shared = this.#getSharedBookEngagement(book);
    book.rating = shared.rating;
    book.notes = shared.notes;

    const fallbackCover = Artwork.blueBookFallback();
    const coverUrl = cleanBookScouterImageUrl(book.image) || fallbackCover;
    document.getElementById("detail-cover-slot").innerHTML = `
      <img src="${this.#escapeAttr(coverUrl)}" alt="${this.#escapeAttr(book.title)}" onerror="this.src='${fallbackCover}'" />
    `;
    document.getElementById("detail-book-title").textContent = book.title;
    document.getElementById("detail-book-author").textContent = `Author: ${book.author || "author"}`;
    document.getElementById("detail-book-isbn").textContent = `ISBN: ${book.isbn13 || book.isbn10 || "N/A"}`;

    const allMatches = this.findAllBookLocations(book);
    const shelfNames = allMatches.map((m) => m.category);
    document.getElementById("detail-shelf-status").textContent =
      shelfNames.length > 1
        ? `Viewing "${this.state.detailShelfCategory}" (also in: ${shelfNames.filter((c) => c !== this.state.detailShelfCategory).join(", ")})`
        : `Currently in "${this.state.detailShelfCategory}" shelf`;

    const descEl = document.getElementById("detail-book-description");
    const cleanDesc = stripHtmlToText(book.description || "");
    descEl.textContent = cleanDesc;
    descEl.classList.toggle("is-hidden", !cleanDesc);

    const notesEl = document.getElementById("detail-book-notes");
    notesEl.value = book.notes || "";

    const indicator = document.getElementById("detail-save-indicator");
    if (indicator) indicator.textContent = "Saved locally";

    this.renderDetailStars(Number(book.rating) || 0);
  }

  renderDetailStars(rating) {
    const row = document.getElementById("detail-star-rating");
    if (!row) return;

    row.innerHTML = [1, 2, 3, 4, 5]
      .map(
        (starVal) => `
        <button
          type="button"
          class="star-btn"
          data-star-val="${starVal}"
          aria-label="Rate ${starVal} out of 5 stars"
        >
          ${Artwork.ratingStar(starVal <= rating)}
        </button>
      `
      )
      .join("");

    row.querySelectorAll("[data-star-val]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const shelf = this.shelves.get(this.state.detailShelfCategory);
        const book = shelf?.books?.[this.state.detailBookIndex];
        if (!book) return;

        const clicked = Number(btn.dataset.starVal);
        const nextRating = book.rating === clicked ? 0 : clicked;
        book.rating = nextRating;
        this.renderDetailStars(nextRating);
        await this.saveActiveBookDetails();
      });
    });
  }

  async saveActiveBookDetails() {
    const shelf = this.shelves.get(this.state.detailShelfCategory);
    const book = shelf?.books?.[this.state.detailBookIndex];
    if (!shelf || !book) return;

    const notesEl = document.getElementById("detail-book-notes");
    const nextNotes = notesEl ? notesEl.value : book.notes || "";
    const nextRating = typeof book.rating === "number" ? book.rating : 0;

    book.notes = nextNotes;
    book.rating = nextRating;

    const changedShelves = this.#syncEngagementAcrossShelves(book, nextRating, nextNotes);
    if (!changedShelves.includes(shelf)) {
      changedShelves.push(shelf);
    }

    await Promise.all(
      changedShelves.map((s) => {
        s.updatedAt = Date.now();
        return this.repo.saveShelf(s);
      })
    );

    const indicator = document.getElementById("detail-save-indicator");
    if (indicator) indicator.textContent = "Saved locally";
  }

  renderMultiShelfChecklist(selectedOverride = null) {
    const checklist = document.getElementById("multi-shelf-checklist");
    if (!checklist) return;

    if (this.shelves.size === 0) {
      checklist.innerHTML = `<div class="multi-shelf-empty">No shelves created yet.</div>`;
      return;
    }

    const currentMatches = this.findAllBookLocations(this.state.activeBook);
    const ownedSet = new Set(currentMatches.map((m) => m.category));
    const recentShelf = this.#getMostRecentShelf();
    const categories = this.#getOrderedChecklistCategories(ownedSet);

    let selectedSet;
    if (selectedOverride instanceof Set) {
      selectedSet = new Set(selectedOverride);
    } else if (ownedSet.size > 0) {
      selectedSet = new Set(ownedSet);
    } else if (recentShelf && this.shelves.has(recentShelf)) {
      selectedSet = new Set([recentShelf]);
    } else {
      selectedSet = new Set();
    }

    checklist.innerHTML = categories
      .map((cat) => {
        const isChecked = selectedSet.has(cat);
        const alreadyOwned = ownedSet.has(cat);
        const isRecent = cat === recentShelf;
        const badgeHtml = alreadyOwned
          ? `<span class="multi-shelf-tag">${isRecent ? "Recent • In shelf" : "In shelf"}</span>`
          : isRecent
            ? `<span class="multi-shelf-tag">Recent</span>`
            : "";
        return `
          <label class="multi-shelf-option">
            <input type="checkbox" value="${this.#escapeAttr(cat)}" ${isChecked ? "checked" : ""} />
            <span class="multi-shelf-name">${this.#escapeHtml(cat)}</span>
            ${badgeHtml}
          </label>
        `;
      })
      .join("");

    this.#filterMultiShelfChecklistRows();
  }

  #getSelectedChecklistCategories() {
    const checklist = document.getElementById("multi-shelf-checklist");
    if (!checklist) return [];
    return [...checklist.querySelectorAll('input[type="checkbox"]:checked')].map((el) => el.value);
  }

  openMultiShelfAssignerForActiveBook() {
    if (!this.state.activeBook) return;
    if (this.shelves.size === 0) {
      this.showToast("Create a shelf first!");
      return;
    }

    const modal = document.getElementById("app-modal");
    const titleEl = document.getElementById("modal-title");
    const msgEl = document.getElementById("modal-message");
    const inputEl = document.getElementById("modal-input");
    const confirmBtn = document.getElementById("btn-modal-confirm");
    const cancelBtn = document.getElementById("btn-modal-cancel");
    const card = modal.querySelector(".modal-card");

    const ownedCategories = new Set(
      this.findAllBookLocations(this.state.activeBook).map((m) => m.category)
    );
    const recentShelf = this.#getMostRecentShelf();
    const orderedCategories = this.#getOrderedChecklistCategories(ownedCategories);

    titleEl.textContent = "Add to shelf / shelves";
    msgEl.textContent = `Check every shelf where "${this.state.activeBook.title}" belongs:`;
    msgEl.classList.remove("is-hidden");
    inputEl.classList.add("is-hidden");

    const pickerBox = document.createElement("div");
    pickerBox.innerHTML = `
      <input type="search" class="text-input multi-shelf-search" placeholder="Search shelves..." autocomplete="off" style="margin-bottom:8px;" />
      <div class="multi-shelf-checklist" style="max-height:216px;overflow-y:auto;">
        ${orderedCategories
          .map((cat) => {
            const isChecked =
              ownedCategories.size > 0 ? ownedCategories.has(cat) : cat === recentShelf;
            const alreadyOwned = ownedCategories.has(cat);
            const isRecent = cat === recentShelf;
            const badgeHtml = alreadyOwned
              ? `<span class="multi-shelf-tag">${isRecent ? "Recent • In shelf" : "In shelf"}</span>`
              : isRecent
                ? `<span class="multi-shelf-tag">Recent</span>`
                : "";
            return `
              <label class="multi-shelf-option">
                <input type="checkbox" value="${this.#escapeAttr(cat)}" ${isChecked ? "checked" : ""} />
                <span class="multi-shelf-name">${this.#escapeHtml(cat)}</span>
                ${badgeHtml}
              </label>
            `;
          })
          .join("")}
      </div>
    `;

    const modalSearch = pickerBox.querySelector("input[type='search']");
    const modalList = pickerBox.querySelector(".multi-shelf-checklist");
    modalSearch.addEventListener("input", () => {
      const q = modalSearch.value.trim().toLowerCase();
      modalList.querySelectorAll(".multi-shelf-option").forEach((opt) => {
        const name = (opt.querySelector(".multi-shelf-name")?.textContent || "").toLowerCase();
        opt.classList.toggle("is-hidden", Boolean(q) && !name.includes(q));
      });
    });

    card.insertBefore(pickerBox, card.querySelector(".modal-actions"));
    modal.classList.remove("is-hidden");

    const cleanup = () => {
      pickerBox.remove();
      modal.classList.add("is-hidden");
      confirmBtn.removeEventListener("click", handleConfirm);
      cancelBtn.removeEventListener("click", cleanup);
    };

    const handleConfirm = async () => {
      const selected = [...modalList.querySelectorAll('input[type="checkbox"]:checked')].map(
        (cb) => cb.value
      );
      cleanup();
      await this.setBookShelves(this.state.activeBook, selected, { allowRemoval: true });
    };

    confirmBtn.addEventListener("click", handleConfirm);
    cancelBtn.addEventListener("click", cleanup);
  }

  renderResultScreen() {
    const book = this.state.activeBook;
    if (!book) return;

    const fallbackCover = Artwork.blueBookFallback();
    const coverUrl = cleanBookScouterImageUrl(book.image) || fallbackCover;
    document.getElementById("result-cover-slot").innerHTML = `
      <img src="${this.#escapeAttr(coverUrl)}" alt="${this.#escapeAttr(book.title)}" onerror="this.src='${fallbackCover}'" />
    `;
    document.getElementById("result-book-title").textContent = book.title;
    document.getElementById("result-book-author").textContent = `Author: ${book.author || "author"}`;
    document.getElementById("result-book-isbn").textContent = `ISBN: ${book.isbn13 || book.isbn10 || "N/A"}`;

    const matches = this.findAllBookLocations(book);
    const statusEl = document.getElementById("result-owned-status");
    const flowOwned = document.getElementById("result-flow-owned");
    const flowNew = document.getElementById("result-flow-new");

    if (matches.length > 0) {
      const shelfListText = matches.map((m) => `"${m.category}"`).join(", ");
      statusEl.textContent =
        matches.length === 1
          ? `Currently in ${shelfListText} shelf`
          : `Currently in shelves: ${shelfListText}`;
      statusEl.classList.remove("is-hidden");
      flowOwned.classList.remove("is-hidden");
      flowNew.classList.add("is-hidden");
    } else {
      statusEl.classList.add("is-hidden");
      flowOwned.classList.add("is-hidden");
      flowNew.classList.remove("is-hidden");
      document.getElementById("existing-shelf-picker").classList.add("is-hidden");
      this.state.checklistSearch = "";
      const searchEl = document.getElementById("multi-shelf-search");
      if (searchEl) searchEl.value = "";
      this.renderMultiShelfChecklist();
    }
  }

  renderDrawers() {
    const categories = [...this.shelves.keys()];

    const jumpList = document.getElementById("quick-shelf-jump-list");
    jumpList.innerHTML =
      categories.length === 0
        ? `<div class="quick-shelf-item">No shelves created yet</div>`
        : categories
            .map((cat) => {
              const count = this.shelves.get(cat).books.length;
              return `
                <div class="quick-shelf-item" data-jump-shelf="${this.#escapeAttr(cat)}">
                  <span>${this.#escapeHtml(cat)}</span>
                  <span class="count-badge">${count}</span>
                </div>
              `;
            })
            .join("");

    jumpList.querySelectorAll("[data-jump-shelf]").forEach((item) => {
      item.addEventListener("click", async () => {
        await this.#rememberShelf(item.dataset.jumpShelf);
        this.closeDrawers();
        this.navigate("shelf");
      });
    });

    const optionsHtml =
      categories.length === 0
        ? `<option value="">No shelves yet</option>`
        : categories.map((cat) => `<option value="${this.#escapeAttr(cat)}">${this.#escapeHtml(cat)}</option>`).join("");

    document.getElementById("export-single-shelf-select").innerHTML = optionsHtml;

    document.getElementById("pref-sound-toggle").checked = Boolean(this.prefs.soundEnabled);
    document.getElementById("pref-vibrate-toggle").checked = Boolean(this.prefs.vibrateEnabled);

    const manageList = document.getElementById("manage-shelves-list");
    manageList.innerHTML =
      categories.length === 0
        ? `<div class="manage-shelf-item">No shelves to manage</div>`
        : categories
            .map(
              (cat) => `
              <div class="manage-shelf-item">
                <span>${this.#escapeHtml(cat)} (${this.shelves.get(cat).books.length})</span>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="outline-pill-btn" data-rename-shelf="${this.#escapeAttr(cat)}">Rename</button>
                  <button type="button" class="danger-outline-btn" style="padding:0 10px;" data-delete-shelf="${this.#escapeAttr(cat)}">&times;</button>
                </div>
              </div>
            `
            )
            .join("");

    manageList.querySelectorAll("[data-rename-shelf]").forEach((btn) => {
      btn.addEventListener("click", () => this.promptRenameShelf(btn.dataset.renameShelf));
    });

    manageList.querySelectorAll("[data-delete-shelf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = btn.dataset.deleteShelf;
        this.openConfirmModal("Delete Shelf", `Delete "${cat}" and all books inside it?`, () =>
          this.deleteShelfByName(cat)
        );
      });
    });

    this.renderSettingsThreeMenu();
  }

  renderMasterSearch(query) {
    const container = document.getElementById("master-search-results");
    const q = query.trim().toLowerCase();
    if (!q) {
      container.innerHTML = "";
      return;
    }

    const matches = [];
    for (const [category, shelf] of this.shelves.entries()) {
      shelf.books.forEach((book, index) => {
        if (
          book.title.toLowerCase().includes(q) ||
          book.author.toLowerCase().includes(q) ||
          book.isbn10.toLowerCase().includes(q) ||
          book.isbn13.toLowerCase().includes(q)
        ) {
          matches.push({ category, index, book });
        }
      });
    }

    if (matches.length === 0) {
      container.innerHTML = `<div class="master-result-item">No matching books found.</div>`;
      return;
    }

    container.innerHTML = matches
      .slice(0, 15)
      .map(
        ({ category, book }, i) => `
        <div class="master-result-item" data-master-idx="${i}" style="cursor:pointer;">
          <div>
            <div>${this.#escapeHtml(book.title)}</div>
            <small style="color:#a9655a;">in "${this.#escapeHtml(category)}"</small>
          </div>
        </div>
      `
      )
      .join("");

    container.querySelectorAll("[data-master-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        const { category, index } = matches[Number(el.dataset.masterIdx)];
        this.closeDrawers();
        this.openShelfBookDetail(category, index);
      });
    });
  }

  // --------------------------------------------------------------------------
  // Camera Functions (Native BarcodeDetector + ZXing Fallback + Safe Restart)
  // --------------------------------------------------------------------------
  async toggleCamera() {
    if (this.state.isCameraActive) {
      this.stopCamera();
    } else {
      await this.startCamera();
    }
  }

  async startCamera() {
    this.stopCamera();

    const btnCamToggle = document.getElementById("btn-toggle-camera");
    const cameraPlaceholder = document.getElementById("cameraPlaceholder");
    const videoEl = document.getElementById("videoFeed");
    const scannerBox = document.getElementById("scanner-box");

    if (btnCamToggle) {
      btnCamToggle.innerText = "stop camera";
      btnCamToggle.classList.add("is-stop");
    }
    if (cameraPlaceholder) cameraPlaceholder.classList.add("is-hidden");
    this.state.isCameraActive = true;

    let guideLine = document.getElementById("scan-guide-line");
    if (!guideLine && scannerBox) {
      guideLine = document.createElement("div");
      guideLine.id = "scan-guide-line";
      guideLine.style.cssText =
        "position:absolute;left:8%;right:8%;top:50%;height:2px;background:rgba(227,179,141,0.9);box-shadow:0 0 8px #E3B38D;pointer-events:none;z-index:3;";
      scannerBox.appendChild(guideLine);
    }
    if (guideLine) guideLine.classList.remove("is-hidden");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      this.state.activeStream = stream;
      videoEl.srcObject = stream;
      videoEl.setAttribute("playsinline", "true");
      await videoEl.play();

      const track = stream.getVideoTracks()[0];
      if (track?.getCapabilities && track?.applyConstraints) {
        const caps = track.getCapabilities();
        const advanced = [];
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
          advanced.push({ focusMode: "continuous" });
        }
        if (caps.zoom && caps.zoom.max >= 1.5) {
          advanced.push({ zoom: Math.min(caps.zoom.max, 1.5) });
        }
        if (advanced.length > 0) {
          await track.applyConstraints({ advanced }).catch(() => {});
        }
      }

      const onBarcodeDetected = (rawText) => {
        const scannedCode = normalizeIsbn(rawText);
        if (isLikelyIsbn(scannedCode)) {
          this.triggerScanFeedback();
          this.stopCamera();
          const lookupInput = document.getElementById("book-lookup-input");
          if (lookupInput) lookupInput.value = scannedCode;
          this.handleBookLookup(scannedCode);
          return true;
        }
        return false;
      };

      // 1. Fast Hardware-Accelerated Native BarcodeDetector
      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e"],
        });

        const scanLoop = async () => {
          if (!this.state.isCameraActive || !this.state.activeStream) return;
          try {
            if (videoEl.readyState >= 2) {
              const barcodes = await detector.detect(videoEl);
              for (const code of barcodes) {
                if (onBarcodeDetected(code.rawValue)) return;
              }
            }
          } catch {
            // Ignore transient frame errors
          }
          this.state.scanRafId = requestAnimationFrame(scanLoop);
        };
        this.state.scanRafId = requestAnimationFrame(scanLoop);
        return;
      }

      // 2. Fallback to ZXing for browsers without native BarcodeDetector
      if (!window.ZXing?.BrowserMultiFormatReader) {
        this.showToast("Barcode scanner unavailable. Enter ISBN below.");
        this.stopCamera();
        return;
      }

      const hints = new Map();
      hints.set(window.ZXing.DecodeHintType.POSSIBLE_FORMATS, [
        window.ZXing.BarcodeFormat.EAN_13,
        window.ZXing.BarcodeFormat.EAN_8,
        window.ZXing.BarcodeFormat.UPC_A,
        window.ZXing.BarcodeFormat.UPC_E,
      ]);
      hints.set(window.ZXing.DecodeHintType.TRY_HARDER, true);

      this.state.codeReader = new window.ZXing.BrowserMultiFormatReader(hints, 150);
      this.state.codeReader.decodeFromVideoElementContinuously(videoEl, (result) => {
        if (result) onBarcodeDetected(result.text);
      });
    } catch (err) {
      const msg =
        err?.name === "NotAllowedError"
          ? "Camera permission denied in browser settings."
          : `Camera error: ${err?.message || "unable to start camera"}`;
      this.showToast(msg);
      this.stopCamera();
    }
  }

  stopCamera() {
    if (this.state.scanRafId) {
      cancelAnimationFrame(this.state.scanRafId);
      this.state.scanRafId = null;
    }

    if (this.state.activeStream) {
      this.state.activeStream.getTracks().forEach((t) => t.stop());
      this.state.activeStream = null;
    }

    const videoEl = document.getElementById("videoFeed");
    if (videoEl) {
      videoEl.pause();
      videoEl.srcObject = null;
    }

    if (this.state.codeReader) {
      try {
        this.state.codeReader.reset();
      } catch {
        // Ignore ZXing internal reset error after stream stop
      }
      this.state.codeReader = null;
    }

    this.state.isCameraActive = false;

    const guideLine = document.getElementById("scan-guide-line");
    if (guideLine) guideLine.classList.add("is-hidden");

    const cameraPlaceholder = document.getElementById("cameraPlaceholder");
    const btnCamToggle = document.getElementById("btn-toggle-camera");
    if (cameraPlaceholder) cameraPlaceholder.classList.remove("is-hidden");
    if (btnCamToggle) {
      btnCamToggle.innerText = "turn on camera";
      btnCamToggle.classList.remove("is-stop");
    }
  }

  triggerScanFeedback() {
    if (this.prefs.vibrateEnabled && navigator.vibrate) {
      navigator.vibrate(200);
    }
    if (this.prefs.soundEnabled) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
      } catch {
        // Ignore audio policy restrictions
      }
    }
  }

  // --------------------------------------------------------------------------
  // BookScouter ISBN Lookup Handler (ISBN Strictly Matched by ISBN)
  // --------------------------------------------------------------------------
  async handleBookLookup(rawQuery) {
    const query = String(rawQuery || "").trim();
    if (!query) {
      this.showToast("Enter a valid ISBN-10 or ISBN-13.");
      return;
    }

    const resultsBox = document.getElementById("title-search-results");
    resultsBox?.classList.add("is-hidden");

    if (!isLikelyIsbn(query)) {
      this.showToast("Please enter a valid ISBN-10 or ISBN-13.");
      return;
    }

    const cleanIsbn = normalizeIsbn(query);
    this.showToast(`Looking up ISBN ${cleanIsbn}...`);

    try {
      const book = await lookupBookByIsbn(cleanIsbn);
      this.openBookResult(book);
    } catch (err) {
      this.showToast(err?.message || "ISBN lookup failed.");
    }
  }

  // --------------------------------------------------------------------------
  // Shelf & Book Mutations (Multi-Shelf Aware + Shared Rating & Notes)
  // --------------------------------------------------------------------------
  #bookMatchesItem(book, item) {
    if (!book || !item) return false;
    const targetCodes = new Set(
      [normalizeIsbn(book.isbn13), normalizeIsbn(book.isbn10)].filter(Boolean)
    );
    if (targetCodes.size > 0) {
      const item13 = normalizeIsbn(item.isbn13);
      const item10 = normalizeIsbn(item.isbn10);
      return (item13 && targetCodes.has(item13)) || (item10 && targetCodes.has(item10));
    }
    return (
      String(item.title || "").trim().toLowerCase() === String(book.title || "").trim().toLowerCase() &&
      String(item.author || "").trim().toLowerCase() === String(book.author || "").trim().toLowerCase()
    );
  }

  #getSharedBookEngagement(book) {
    let rating = typeof book?.rating === "number" ? book.rating : 0;
    let notes = typeof book?.notes === "string" ? book.notes : "";

    for (const shelf of this.shelves.values()) {
      for (const item of shelf.books || []) {
        if (!this.#bookMatchesItem(book, item)) continue;
        if (typeof item.rating === "number" && item.rating > 0) {
          rating = item.rating;
        }
        if (typeof item.notes === "string" && item.notes.trim().length > 0) {
          notes = item.notes;
        }
      }
    }

    return { rating, notes };
  }

  #syncEngagementAcrossShelves(book, rating, notes) {
    const updatedShelves = [];
    for (const shelf of this.shelves.values()) {
      let shelfTouched = false;
      for (const item of shelf.books || []) {
        if (this.#bookMatchesItem(book, item)) {
          item.rating = rating;
          item.notes = notes;
          shelfTouched = true;
        }
      }
      if (shelfTouched) {
        updatedShelves.push(shelf);
      }
    }
    return updatedShelves;
  }

  findBookInShelf(category, book) {
    const shelf = this.shelves.get(category);
    if (!shelf || !Array.isArray(shelf.books)) return null;
    const index = shelf.books.findIndex((item) => this.#bookMatchesItem(book, item));
    return index !== -1 ? { category, index, book: shelf.books[index] } : null;
  }

  findAllBookLocations(book) {
    if (!book) return [];
    const locations = [];
    for (const [category, shelf] of this.shelves.entries()) {
      const index = shelf.books.findIndex((item) => this.#bookMatchesItem(book, item));
      if (index !== -1) {
        locations.push({ category, index });
      }
    }
    return locations;
  }

  findBookLocation(book) {
    const all = this.findAllBookLocations(book);
    return all[0] || null;
  }

  #cloneBookRecord(book) {
    const shared = this.#getSharedBookEngagement(book);
    return {
      ...book,
      image: cleanBookScouterImageUrl(book.image || ""),
      description: stripHtmlToText(book.description || ""),
      rating: shared.rating || (typeof book.rating === "number" ? book.rating : 0),
      notes: shared.notes || (typeof book.notes === "string" ? book.notes : ""),
    };
  }

  openBookResult(book) {
    this.state.activeBook = book;
    this.navigate("result");
  }

  async addBookToShelf(category, book) {
    let shelf = this.shelves.get(category);
    if (!shelf) {
      shelf = { category, books: [], updatedAt: Date.now() };
      this.shelves.set(category, shelf);
    }
    if (!this.findBookInShelf(category, book)) {
      shelf.books.push(this.#cloneBookRecord(book));
    }
    shelf.updatedAt = Date.now();
    await this.repo.saveShelf(shelf);
    await this.#rememberShelf(category);
    this.renderDrawers();

    this.openAlertModal(
      "Book Added!",
      `"${book.title}" has been added to your "${category}" shelf.`,
      () => {
        this.navigate("scan");
      }
    );
  }

  async setBookShelves(book, targetCategories, { allowRemoval = false } = {}) {
    if (!book) return;
    const targetSet = new Set(targetCategories);
    const modifiedShelves = [];
    const addedTo = [];

    for (const [category, shelf] of this.shelves.entries()) {
      const existingIdx = shelf.books.findIndex((item) => this.#bookMatchesItem(book, item));
      const shouldBeInShelf = targetSet.has(category);

      if (shouldBeInShelf && existingIdx === -1) {
        shelf.books.push(this.#cloneBookRecord(book));
        shelf.updatedAt = Date.now();
        modifiedShelves.push(shelf);
        addedTo.push(category);
      } else if (!shouldBeInShelf && existingIdx !== -1 && allowRemoval) {
        shelf.books.splice(existingIdx, 1);
        shelf.updatedAt = Date.now();
        modifiedShelves.push(shelf);
      }
    }

    await Promise.all(modifiedShelves.map((s) => this.repo.saveShelf(s)));
    if (addedTo.length > 0) {
      await this.#rememberShelf(addedTo[addedTo.length - 1]);
    }
    this.renderDrawers();

    if (allowRemoval) {
      this.renderResultScreen();
      this.showToast(`Updated shelves for "${book.title}"`);
      return;
    }

    const summary =
      addedTo.length > 0
        ? `"${book.title}" is now on: ${addedTo.map((c) => `"${c}"`).join(", ")}.`
        : `"${book.title}" is already on your selected shelf / shelves.`;

    this.openAlertModal("Shelves Updated!", summary, () => {
      this.navigate("scan");
    });
  }

  promptCreateShelf(onCreated) {
    this.openInputModal("Create New Shelf", "Enter category name (e.g., Manga, Sci-Fi):", "", async (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      if (this.shelves.has(trimmed)) {
        this.showToast(`Shelf "${trimmed}" already exists.`);
        return;
      }
      const record = { category: trimmed, books: [], updatedAt: Date.now() };
      this.shelves.set(trimmed, record);
      this.renderAll();
      await this.repo.saveShelf(record);
      await this.#rememberShelf(trimmed);
      this.renderDrawers();
      this.showToast(`Created "${trimmed}" shelf!`);
      if (onCreated) await onCreated(trimmed);
    });
  }

  promptRenameShelf(oldCategory) {
    this.openInputModal("Rename Shelf", `Rename "${oldCategory}" to:`, oldCategory, async (newName) => {
      const trimmed = newName.trim();
      if (!trimmed || trimmed === oldCategory) return;
      if (this.shelves.has(trimmed)) {
        this.showToast(`Shelf "${trimmed}" already exists.`);
        return;
      }
      const existing = this.shelves.get(oldCategory);
      const updated = { category: trimmed, books: existing.books, updatedAt: Date.now() };
      this.shelves.delete(oldCategory);
      this.shelves.set(trimmed, updated);
      if (this.state.activeShelf === oldCategory) {
        this.state.activeShelf = trimmed;
      }
      this.renderAll();

      await this.repo.deleteShelf(oldCategory);
      await this.repo.saveShelf(updated);
      if (this.prefs.lastUsedShelf === oldCategory) {
        this.prefs.lastUsedShelf = trimmed;
        await this.#savePrefs();
      }
      this.showToast(`Renamed to "${trimmed}"`);
    });
  }

  // --------------------------------------------------------------------------
  // JSON Backup & Restore
  // --------------------------------------------------------------------------
  exportJson(singleCategory) {
    const payload = {};
    if (singleCategory && this.shelves.has(singleCategory)) {
      payload[singleCategory] = this.shelves.get(singleCategory).books;
    } else {
      for (const [cat, shelf] of this.shelves.entries()) {
        payload[cat] = shelf.books;
      }
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = singleCategory ? `book-keeper-${singleCategory}.json` : "book-keeper-library.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async importJsonFile(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON");

      for (const [category, books] of Object.entries(parsed)) {
        if (!Array.isArray(books)) continue;
        const existing = this.shelves.get(category) || { category, books: [], updatedAt: Date.now() };
        const seenKeys = new Set(
          existing.books.map((b) => normalizeIsbn(b.isbn13 || b.isbn10) || b.title.toLowerCase())
        );

        for (const rawBook of books) {
          if (!rawBook?.title) continue;
          const key = normalizeIsbn(rawBook.isbn13 || rawBook.isbn10) || rawBook.title.toLowerCase();
          if (!seenKeys.has(key)) {
            existing.books.push({
              title: String(rawBook.title),
              author: String(rawBook.author || "Unknown Author"),
              image: cleanBookScouterImageUrl(String(rawBook.image || "")),
              isbn10: normalizeIsbn(rawBook.isbn10 || ""),
              isbn13: normalizeIsbn(rawBook.isbn13 || ""),
              description: stripHtmlToText(String(rawBook.description || "")),
              rating: typeof rawBook.rating === "number" ? rawBook.rating : 0,
              notes: String(rawBook.notes || ""),
            });
            seenKeys.add(key);
          }
        }

        await this.repo.saveShelf(existing);
        this.shelves.set(category, existing);
      }

      this.renderAll();
      this.showToast("Collection merged successfully!");
    } catch {
      this.showToast("Could not import JSON file.");
    }
  }

  // --------------------------------------------------------------------------
  // Modals, Toast & Escaping Helpers
  // --------------------------------------------------------------------------
  openInputModal(title, message, initialValue, onConfirm) {
    const modal = document.getElementById("app-modal");
    const msgEl = document.getElementById("modal-message");
    const inputEl = document.getElementById("modal-input");
    const confirmBtn = document.getElementById("btn-modal-confirm");
    const cancelBtn = document.getElementById("btn-modal-cancel");

    document.getElementById("modal-title").textContent = title;
    msgEl.textContent = message;
    msgEl.classList.remove("is-hidden");
    inputEl.value = initialValue;
    inputEl.classList.remove("is-hidden");
    modal.classList.remove("is-hidden");
    inputEl.focus();

    const cleanup = () => {
      modal.classList.add("is-hidden");
      confirmBtn.removeEventListener("click", handleConfirm);
      cancelBtn.removeEventListener("click", cleanup);
      inputEl.removeEventListener("keydown", handleKeydown);
    };

    const handleConfirm = async () => {
      const val = inputEl.value;
      cleanup();
      await onConfirm(val);
    };

    const handleKeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleConfirm();
      } else if (e.key === "Escape") {
        cleanup();
      }
    };

    confirmBtn.addEventListener("click", handleConfirm);
    cancelBtn.addEventListener("click", cleanup);
    inputEl.addEventListener("keydown", handleKeydown);
  }

  openConfirmModal(title, message, onConfirm) {
    const modal = document.getElementById("app-modal");
    const msgEl = document.getElementById("modal-message");
    const inputEl = document.getElementById("modal-input");
    const confirmBtn = document.getElementById("btn-modal-confirm");
    const cancelBtn = document.getElementById("btn-modal-cancel");

    document.getElementById("modal-title").textContent = title;
    msgEl.textContent = message;
    msgEl.classList.remove("is-hidden");
    inputEl.classList.add("is-hidden");
    modal.classList.remove("is-hidden");

    const cleanup = () => {
      modal.classList.add("is-hidden");
      confirmBtn.removeEventListener("click", handleConfirm);
      cancelBtn.removeEventListener("click", cleanup);
    };

    const handleConfirm = async () => {
      cleanup();
      await onConfirm();
    };

    confirmBtn.addEventListener("click", handleConfirm);
    cancelBtn.addEventListener("click", cleanup);
  }

  openAlertModal(title, message, onOkay) {
    const modal = document.getElementById("app-modal");
    const msgEl = document.getElementById("modal-message");
    const inputEl = document.getElementById("modal-input");
    const confirmBtn = document.getElementById("btn-modal-confirm");
    const cancelBtn = document.getElementById("btn-modal-cancel");

    document.getElementById("modal-title").textContent = title;
    msgEl.textContent = message;
    msgEl.classList.remove("is-hidden");
    inputEl.classList.add("is-hidden");
    cancelBtn.classList.add("is-hidden");
    confirmBtn.textContent = "Okay";
    modal.classList.remove("is-hidden");

    const handleOkay = async () => {
      modal.classList.add("is-hidden");
      cancelBtn.classList.remove("is-hidden");
      confirmBtn.textContent = "Confirm";
      confirmBtn.removeEventListener("click", handleOkay);
      if (onOkay) await onOkay();
    };

    confirmBtn.addEventListener("click", handleOkay);
  }

  showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  #escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  #escapeAttr(str) {
    return this.#escapeHtml(str).replaceAll("'", "&#39;");
  }
}

// Bootstrap Application, ~2-Second Launch Splash & Register PWA Service Worker
window.addEventListener("DOMContentLoaded", () => {
  const splash = document.getElementById("launch-splash");
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  const dismissSplash = () => {
    if (!splash || splash.classList.contains("is-fading")) return;
    splash.classList.add("is-fading");
    if (themeMeta) themeMeta.setAttribute("content", "#E3B38D");
    setTimeout(() => splash.remove(), 300);
  };

  if (splash) {
    setTimeout(dismissSplash, SPLASH_DURATION_MS);
  }

  const app = new BookKeeperApp();
  app.init();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
});
