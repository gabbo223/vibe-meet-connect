// Anonymous session id stored in sessionStorage (per-tab, ephemeral)
export type ChatPrefs = {
  gender: "male" | "female" | "other" | "any";
  lookingFor: "male" | "female" | "any";
  country: string;
  interests: string[];
  ageConfirmed: boolean;
};

const SESSION_KEY = "vc_session_id";
const PREFS_KEY = "vc_prefs";

export function getSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function getPrefs(): ChatPrefs | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(PREFS_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function savePrefs(p: ChatPrefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
}
