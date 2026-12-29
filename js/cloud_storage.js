/**
 * Free Online Cloud Storage & Offline-First Sync Engine
 * Pre-connected to dedicated free Supabase project (fnmqnwarwggcmxdxodku)
 * using modern publishable key (sb_publishable_...) + Vault Sync Passkey RLS
 * + 1GB loci-media Storage bucket, plus GitHub Gist & IndexedDB support.
 */

const IDB_NAME = "MemoryPalaceLociDB";
const IDB_STORE = "app_state";
const STATE_KEY = "palace_training_v1";
const CFG_KEY = "mp_cloud_config_v2";

export const DEFAULT_SUPABASE_URL = "https://fnmqnwarwggcmxdxodku.supabase.co";
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_JxFcIF3wHmqeuFkJAOGRrw_7GGBI-JC";

function randomHex(bytes = 8) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }
}

export async function idbSet(key, value) {
  try {
    const db = await openIDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

export class CloudStorageManager {
  constructor(onStatusChange = () => {}) {
    this.onStatusChange = onStatusChange;
    this.config = this.loadConfig();
    this.syncTimer = null;
    this.status = this.config.provider !== "local" ? "ready" : "local";
  }

  loadConfig() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.supabaseSyncKey) return parsed;
      }
    } catch {}
    const fresh = {
      provider: "supabase", // Pre-connected to user's dedicated free Supabase project!
      autoSync: true,
      githubToken: "",
      gistId: "",
      supabaseUrl: DEFAULT_SUPABASE_URL,
      supabaseAnonKey: DEFAULT_SUPABASE_PUBLISHABLE_KEY,
      supabaseProfileId: `athlete_${randomHex(4)}`,
      supabaseSyncKey: `mp_vault_${randomHex(10)}`,
      supabaseBucket: "loci-media",
      lastSyncedAt: null,
    };
    localStorage.setItem(CFG_KEY, JSON.stringify(fresh));
    return fresh;
  }

  saveConfig(partial) {
    this.config = { ...this.config, ...partial };
    localStorage.setItem(CFG_KEY, JSON.stringify(this.config));
    this.emitStatus(this.config.provider === "local" ? "local" : "ready", "Configuration saved");
  }

  emitStatus(state, message) {
    this.status = state;
    this.onStatusChange({
      state,
      provider: this.config.provider,
      lastSyncedAt: this.config.lastSyncedAt,
      message,
    });
  }

  async loadState(defaultStateFactory) {
    if (this.config.provider !== "local") {
      try {
        this.emitStatus("syncing", "Loading from Supabase Cloud...");
        const remote = await this.pullFromCloud();
        if (remote && remote.version) {
          await idbSet(STATE_KEY, remote);
          this.emitStatus("synced", "Supabase Cloud Synced");
          return remote;
        }
      } catch (err) {
        console.warn("Cloud pull fallback to IndexedDB:", err);
        this.emitStatus("warning", `Offline cache active (${err.message})`);
      }
    }
    const cached = await idbGet(STATE_KEY);
    if (cached && cached.version) {
      if (this.config.provider === "supabase") {
        // Seed initial state up to cloud non-blockingly
        this.pushToCloud(cached).catch(() => {});
      }
      return cached;
    }
    const fresh = defaultStateFactory();
    await idbSet(STATE_KEY, fresh);
    if (this.config.provider === "supabase") {
      this.pushToCloud(fresh).catch(() => {});
    }
    return fresh;
  }

  async saveState(state) {
    state.updatedAt = new Date().toISOString();
    await idbSet(STATE_KEY, state);

    if (this.config.provider !== "local" && this.config.autoSync) {
      clearTimeout(this.syncTimer);
      this.emitStatus("syncing", "Syncing to Supabase...");
      this.syncTimer = setTimeout(() => {
        this.pushToCloud(state).catch((err) => {
          this.emitStatus("error", `Cloud sync error: ${err.message}`);
        });
      }, 900);
    }
  }

  async pushToCloud(state) {
    this.emitStatus("syncing", "Syncing to online storage...");
    if (this.config.provider === "gist") {
      await this.pushGitHubGist(state);
    } else if (this.config.provider === "supabase") {
      await this.pushSupabase(state);
    } else {
      throw new Error("Select Supabase or GitHub Gist cloud provider first.");
    }
    const now = new Date().toISOString();
    this.config.lastSyncedAt = now;
    localStorage.setItem(CFG_KEY, JSON.stringify(this.config));
    this.emitStatus("synced", `Synced online at ${new Date(now).toLocaleTimeString()}`);
  }

  async pullFromCloud() {
    if (this.config.provider === "gist") {
      return await this.pullGitHubGist();
    } else if (this.config.provider === "supabase") {
      return await this.pullSupabase();
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // PROVIDER 1: SUPABASE FREE TIER (Publishable Key + Vault Key Scoped RLS)
  // ---------------------------------------------------------------------------
  buildSupabaseHeaders(extra = {}) {
    const key = (this.config.supabaseAnonKey || DEFAULT_SUPABASE_PUBLISHABLE_KEY).trim();
    const profileId = (this.config.supabaseProfileId || "default_athlete").trim();
    const syncKey = (this.config.supabaseSyncKey || "").trim();
    const headers = {
      apikey: key,
      "x-profile-id": profileId,
      "x-sync-key": syncKey,
      ...extra,
    };
    // Only send Authorization: Bearer for legacy eyJ... JWT keys, never for sb_publishable_
    if (key.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  async pushSupabase(state) {
    const baseUrl = (this.config.supabaseUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, "");
    const profileId = (this.config.supabaseProfileId || "default_athlete").trim();
    const syncKey = (this.config.supabaseSyncKey || "").trim();
    if (!baseUrl) throw new Error("Supabase Project URL required.");
    if (syncKey.length < 8) throw new Error("Vault Sync Key must be at least 8 characters.");

    const syncKeyHash = await sha256Hex(syncKey);

    const res = await fetch(`${baseUrl}/rest/v1/memory_palace_states?on_conflict=id`, {
      method: "POST",
      headers: this.buildSupabaseHeaders({
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      }),
      body: JSON.stringify({
        id: profileId,
        sync_key_hash: syncKeyHash,
        payload: state,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase HTTP ${res.status}: ${txt.slice(0, 140)}`);
    }
  }

  async pullSupabase() {
    const baseUrl = (this.config.supabaseUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, "");
    const profileId = (this.config.supabaseProfileId || "default_athlete").trim();
    if (!baseUrl) return null;

    const res = await fetch(
      `${baseUrl}/rest/v1/memory_palace_states?id=eq.${encodeURIComponent(profileId)}&select=payload`,
      {
        headers: this.buildSupabaseHeaders(),
      }
    );
    if (!res.ok) throw new Error(`Supabase fetch HTTP ${res.status}`);
    const rows = await res.json();
    return rows && rows[0] ? rows[0].payload : null;
  }

  // ---------------------------------------------------------------------------
  // PROVIDER 2: GITHUB GIST (Free Private Cloud JSON Storage)
  // ---------------------------------------------------------------------------
  async pushGitHubGist(state) {
    const token = (this.config.githubToken || "").trim();
    if (!token) throw new Error("GitHub Personal Access Token required for Gist storage.");

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    };
    const payload = {
      description: "3D Memory Palace & Method of Loci Training Cloud State",
      public: false,
      files: {
        "memory_palace_loci_state.json": {
          content: JSON.stringify(state, null, 2),
        },
      },
    };

    let url = "https://api.github.com/gists";
    let method = "POST";
    if (this.config.gistId) {
      url = `https://api.github.com/gists/${this.config.gistId.trim()}`;
      method = "PATCH";
    }

    const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`GitHub Gist HTTP ${res.status}: ${txt.slice(0, 120)}`);
    }
    const data = await res.json();
    if (data.id && data.id !== this.config.gistId) {
      this.config.gistId = data.id;
      localStorage.setItem(CFG_KEY, JSON.stringify(this.config));
    }
    return data;
  }

  async pullGitHubGist() {
    const token = (this.config.githubToken || "").trim();
    const gistId = (this.config.gistId || "").trim();
    if (!gistId) return null;
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
    if (!res.ok) throw new Error(`GitHub Gist fetch failed (${res.status})`);
    const data = await res.json();
    const file = data.files && data.files["memory_palace_loci_state.json"];
    if (!file || !file.content) return null;
    return JSON.parse(file.content);
  }

  async uploadMnemonicImage(file) {
    const baseUrl = (this.config.supabaseUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/$/, "");
    const bucket = (this.config.supabaseBucket || "loci-media").trim();
    const profileId = (this.config.supabaseProfileId || "default_athlete").trim();

    if (this.config.provider === "supabase" && baseUrl) {
      const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const objectPath = `${profileId}/${safeName}`;
      const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: this.buildSupabaseHeaders({
          "Content-Type": file.type || "image/png",
        }),
        body: file,
      });
      if (res.ok) {
        return `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
      }
    }

    // Fallback compact WebP data URL
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 220;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/webp", 0.78));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  exportJSONBackup(state) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `memory-palace-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

export const SUPABASE_SQL_SNIPPET = `-- Provisioned automatically on project fnmqnwarwggcmxdxodku (eu-west-1):
-- Table: public.memory_palace_states (Vault-key SHA-256 RLS enabled)
-- Buckets: palace-models (3D Blender .glb CDN) & loci-media (3D image billboards)`;
