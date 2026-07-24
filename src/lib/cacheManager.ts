export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt?: number;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export const cacheManager = {
  async get<T>(key: string): Promise<T | null> {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`cache_${key}`);
      if (!raw) return null;
      const entry: CacheEntry<T> = JSON.parse(raw);
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        localStorage.removeItem(`cache_${key}`);
        return null;
      }
      return entry.data;
    } catch (e) {
      console.warn(`Web Cache read error for key ${key}:`, e);
      return null;
    }
  },

  async set<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const entry: CacheEntry<T> = {
        data,
        timestamp: Date.now(),
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : undefined,
      };
      localStorage.setItem(`cache_${key}`, JSON.stringify(entry));
    } catch (e) {
      console.warn(`Web Cache write error for key ${key}:`, e);
    }
  },

  async remove(key: string): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(`cache_${key}`);
    } catch (e) {
      console.warn(`Web Cache remove error for key ${key}:`, e);
    }
  },

  async clearPrefix(prefix: string): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const keysToDel: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`cache_${prefix}`)) {
          keysToDel.push(k);
        }
      }
      keysToDel.forEach(k => localStorage.removeItem(k));
    } catch (e) {
      console.warn(`Web Cache clearPrefix error for ${prefix}:`, e);
    }
  }
};

export default cacheManager;
