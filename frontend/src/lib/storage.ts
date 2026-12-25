const PREFIX = "code-engine:";

export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },

  // Storage can be full or blocked, the app still works without it
  set(key: string, value: string) {
    try {
      localStorage.setItem(PREFIX + key, value);
    } catch {}
  },
};
