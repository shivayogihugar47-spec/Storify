import { supabase } from "@/integrations/supabase/client";

export const STORAGE_BUCKET = "user-files";
export const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per user

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fileIcon(mime?: string | null, name?: string): string {
  const m = (mime || "").toLowerCase();
  const ext = (name?.split(".").pop() || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "music";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  if (m.startsWith("text/") || ["md","txt","log","json","csv","js","ts","tsx","jsx","py","html","css"].includes(ext)) return "text";
  if (["zip","rar","7z","tar","gz"].includes(ext)) return "archive";
  return "file";
}

export async function logActivity(
  action: string,
  target_type: string,
  target_id: string | null,
  metadata: Record<string, unknown> = {},
) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("activity").insert({
    owner_id: user.id,
    action,
    target_type,
    target_id: target_id ?? undefined,
    metadata: metadata as never,
  } as never);
}

export function randomToken(len = 24): string {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr).map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, len);
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ===== Vault encryption (AES-GCM with PBKDF2-derived key) =====
export async function deriveVaultKey(passphrase: string, userId: string): Promise<CryptoKey> {
  const salt = new TextEncoder().encode(`vault::${userId}`);
  const baseKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 200_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const VAULT_VERIFIER_TOKEN = "vault-verifier-ok-v1";

function b64encode(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ""; for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

export async function createVaultVerifier(key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, key, new TextEncoder().encode(VAULT_VERIFIER_TOKEN),
  );
  return JSON.stringify({ v: 1, iv: b64encode(iv), ct: b64encode(ct) });
}

export async function verifyVaultPassphrase(key: CryptoKey, verifier: string): Promise<boolean> {
  try {
    const { iv, ct } = JSON.parse(verifier) as { iv: string; ct: string };
    const ivBuf = b64decode(iv).buffer as ArrayBuffer;
    const ctBuf = b64decode(ct).buffer as ArrayBuffer;
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBuf }, key, ctBuf,
    );
    return new TextDecoder().decode(plain) === VAULT_VERIFIER_TOKEN;
  } catch { return false; }
}

export async function encryptBlob(key: CryptoKey, data: ArrayBuffer): Promise<Blob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  const out = new Uint8Array(iv.length + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), iv.length);
  return new Blob([out], { type: "application/octet-stream" });
}

export async function decryptBlob(key: CryptoKey, blob: Blob): Promise<ArrayBuffer> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const iv = buf.slice(0, 12);
  const ct = buf.slice(12);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
