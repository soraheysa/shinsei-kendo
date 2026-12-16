/**
 * Google Drive (Sò, 2026-12-16): reviewed Creative entries are archived to a folder on the owner's own Drive.
 * Uses an OAuth refresh token from the owner's Google account (a service account has no storage on a personal
 * Drive). Scope drive.file: the app only sees the folders and files it made itself. Off when the env vars are unset.
 *
 * Env: GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN (server only),
 * optional GOOGLE_DRIVE_ROOT_FOLDER (folder name, default "Shinsei Creative entries").
 */
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink";
const FOLDER = "application/vnd.google-apps.folder";

export const driveConfigured = () =>
  Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET && process.env.GOOGLE_DRIVE_REFRESH_TOKEN);

let tok: { value: string; exp: number } | null = null;
async function accessToken(): Promise<string> {
  if (tok && tok.exp > Date.now() + 60_000) return tok.value;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_DRIVE_CLIENT_ID!, client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_DRIVE_REFRESH_TOKEN!, grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google sign-in failed (${j.error_description ?? j.error ?? res.status}). Reconnect Google Drive.`);
  tok = { value: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return tok.value;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init, headers: { Authorization: `Bearer ${await accessToken()}`, ...(init.headers ?? {}) }, cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google Drive error ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return (await res.json()) as T;
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const folders = new Map<string, string>();
/** Find (or make) a folder by name under a parent ("root" = My Drive). Cached per server instance. */
async function folder(name: string, parent: string): Promise<string> {
  const key = `${parent}/${name}`;
  const hit = folders.get(key);
  if (hit) return hit;
  const found = await api<{ files: { id: string }[] }>(
    `/files?fields=files(id)&pageSize=1&q=${encodeURIComponent(`mimeType='${FOLDER}' and name='${q(name)}' and '${parent}' in parents and trashed=false`)}`,
  );
  const id = found.files[0]?.id
    ?? (await api<{ id: string }>("/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id;
  folders.set(key, id);
  return id;
}

/** The archive's top folder. Found by name anywhere the app can see, so Sò may move it inside another folder. */
async function rootFolder(): Promise<string> {
  const name = process.env.GOOGLE_DRIVE_ROOT_FOLDER || "Shinsei Creative entries";
  const hit = folders.get(`*/${name}`);
  if (hit) return hit;
  const found = await api<{ files: { id: string }[] }>(
    `/files?fields=files(id)&pageSize=1&q=${encodeURIComponent(`mimeType='${FOLDER}' and name='${q(name)}' and trashed=false`)}`,
  );
  const id = found.files[0]?.id ?? (await folder(name, "root"));
  folders.set(`*/${name}`, id);
  return id;
}

export type DriveFile = { id: string; link: string | null };

/** Upload one file into root/…subfolders. */
export async function driveUpload(subfolders: string[], name: string, mime: string, bytes: Uint8Array | Blob): Promise<DriveFile> {
  let parent = await rootFolder();
  for (const s of subfolders) parent = await folder(s, parent);
  const boundary = `shinsei${Date.now().toString(36)}`;
  const meta = JSON.stringify({ name, parents: [parent] });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
    bytes instanceof Blob ? bytes : new Uint8Array(bytes),
    `\r\n--${boundary}--`,
  ]);
  const j = await api<{ id: string; webViewLink?: string }>(UPLOAD, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  return { id: j.id, link: j.webViewLink ?? null };
}

/** Download a file the app put on Drive (for the in-app preview of archived entries). */
export async function driveDownload(id: string): Promise<Response> {
  const res = await fetch(`${API}/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${await accessToken()}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Google Drive error ${res.status}`);
  return res;
}
