/**
 * Book Keeper (Spinda's Bookshelf App)
 * Clean-slate IndexedDB storage, 1080p continuous-autofocus ZXing barcode scanner,
 * unified Title + ISBN Search, custom Capybara PNG illustrations, and PWA Service Worker registration.
 */

// ============================================================================
// 1. CONSTANTS & STORAGE CONFIG (NO DEFAULT BOOKS OR SHELVES)
// ============================================================================
const DB_NAME = "BookKeeperDB_Clean";
const DB_VERSION = 1;
const STORE_SHELVES = "shelves";
const PREFS_KEY = "book_keeper_prefs_v2";

const DEFAULT_PREFS = {
  defaultShelf: "",
  soundEnabled: true,
  vibrateEnabled: true,
};

// ============================================================================
// 2. INDEXEDDB STORAGE REPOSITORY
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
      tx.objectStore(STORE_SHELVES).put({
        category: record.category,
        books: record.books || [],
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteShelf(category) {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readwrite");
      tx.objectStore(STORE_SHELVES).delete(category);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async clearAll() {
    const db = await this.dbPromise;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SHELVES, "readwrite");
      tx.objectStore(STORE_SHELVES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

// ============================================================================
// 3. ILLUSTRATION FACTORY (CUSTOM CAPYBARA PNGs + COZY SVG PROPS)
// ============================================================================
const Artwork = {
  star(className) {
    return `<svg class="plaque-star ${className}" viewBox="0 0 24 24">
      <path d="M12 1 L15 9 L23 12 L15 15 L12 23 L9 15 L1 12 L9 9 Z" fill="#F6C84C" stroke="#2B211D" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`;
  },

  bookStack() {
    const spines = [
      { w: 12, h: 52, c: "#2E2E30" },
      { w: 13, h: 50, c: "#898E88" },
      { w: 13, h: 53, c: "#D8CDBB" },
      { w: 14, h: 60, c: "#967458" },
      { w: 12, h: 58, c: "#DF846E" },
      { w: 13, h: 55, c: "#F1E6D6" },
      { w: 13, h: 48, c: "#2B2D2F" },
      { w: 12, h: 49, c: "#99938B" },
      { w: 13, h: 51, c: "#7B6B56" },
      { w: 13, h: 53, c: "#E4B596" },
    ];
    return `<svg viewBox="0 0 144 66" width="136" height="62">
      ${spines
        .map((s, idx) => {
          const x = 4 + idx * 13.5;
          const y = 64 - s.h;
          const rot = idx === spines.length - 1 ? ` transform="rotate(-6 ${x} 64)"` : "";
          return `<rect x="${x}" y="${y}" width="${s.w}" height="${s.h}" rx="2" fill="${s.c}" stroke="#2B211D" stroke-width="1.5"${rot}/>`;
        })
        .join("")}
    </svg>`;
  },

  sleepyCapybara() {
    return `<img src="./sleepyCapy.png" alt="Sleepy Capybara" class="capy-art capy-sleeping" />`;
  },

  pottedFlower() {
    return `<svg viewBox="0 0 90 110" width="84" height="102">
      <path d="M45 64 L45 34" stroke="#4D7C47" stroke-width="4" stroke-linecap="round"/>
      <path d="M45 54 Q26 44 20 54 Q30 62 45 56" fill="#6E9E58" stroke="#2B211D" stroke-width="1.8"/>
      <path d="M45 52 Q64 42 70 52 Q60 60 45 54" fill="#6E9E58" stroke="#2B211D" stroke-width="1.8"/>
      <circle cx="45" cy="24" r="14" fill="#F5A623" stroke="#2B211D" stroke-width="1.8"/>
      <circle cx="45" cy="24" r="5" fill="#7A4424"/>
      <polygon points="26,64 64,64 58,104 32,104" fill="#D47448" stroke="#2B211D" stroke-width="2"/>
      <rect x="23" y="60" width="44" height="8" rx="3" fill="#E38457" stroke="#2B211D" stroke-width="2"/>
    </svg>`;
  },

  bearPouch() {
    return `<svg viewBox="0 0 120 84" width="110" height="76">
      <polygon points="78,24 108,10 112,20 84,32" fill="#F2B5C8" stroke="#2B211D" stroke-width="1.8"/>
      <rect x="14" y="26" width="90" height="48" rx="18" fill="#FAF2E4" stroke="#2B211D" stroke-width="2"/>
      <circle cx="58" cy="52" r="14" fill="#DFB68C" stroke="#2B211D" stroke-width="1.6"/>
      <circle cx="47" cy="41" r="4.5" fill="#DFB68C"