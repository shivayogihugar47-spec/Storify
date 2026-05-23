import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Lock, Upload, Download, Trash2, Loader2, ShieldCheck, ShieldAlert,
  Eye, EyeOff, Search, KeyRound, Timer, Sparkles, Image as ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  deriveVaultKey, encryptBlob, decryptBlob, downloadFile,
  formatBytes, logActivity, STORAGE_BUCKET,
  createVaultVerifier, verifyVaultPassphrase,
} from "@/lib/storage";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { motion, AnimatePresence } from "framer-motion";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";

type VaultFile = { id: string; name: string; size: number; mime_type: string | null; storage_path: string; updated_at: string };

const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes idle

function passStrength(p: string): { score: number; label: string; color: string } {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  const labels = ["Too short", "Weak", "Fair", "Good", "Strong", "Excellent"];
  const colors = ["bg-rose-400", "bg-rose-400", "bg-amber-400", "bg-yellow-400", "bg-emerald-400", "bg-emerald-500"];
  return { score: s, label: labels[s], color: colors[s] };
}

export default function Vault() {
  const { user } = useAuth();
  const [verifier, setVerifier] = useState<string | null | undefined>(undefined); // undefined=loading
  const [mode, setMode] = useState<"setup" | "unlock">("unlock");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [query, setQuery] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [changeOpen, setChangeOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load verifier on mount
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.from("profiles").select("vault_verifier").eq("id", user.id).maybeSingle();
      const v = (data as { vault_verifier?: string | null } | null)?.vault_verifier ?? null;
      setVerifier(v);
      setMode(v ? "unlock" : "setup");
    })();
  }, [user]);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("files").select("id,name,size,mime_type,storage_path,updated_at")
      .eq("owner_id", user.id).eq("is_vault", true).is("deleted_at", null).order("updated_at", { ascending: false });
    setFiles((data ?? []) as VaultFile[]);
  }, [user]);
  useEffect(() => { if (key) load(); }, [key, load]);

  // Auto-lock on idle
  const resetIdleTimer = useCallback(() => {
    if (lockTimer.current) clearTimeout(lockTimer.current);
    if (!key) return;
    lockTimer.current = setTimeout(() => {
      setKey(null); setPreviews({});
      toast.info("Vault auto-locked after inactivity");
    }, AUTO_LOCK_MS);
  }, [key]);
  useEffect(() => {
    if (!key) return;
    resetIdleTimer();
    const events = ["mousemove", "keydown", "click", "scroll"];
    events.forEach((e) => window.addEventListener(e, resetIdleTimer));
    return () => {
      events.forEach((e) => window.removeEventListener(e, resetIdleTimer));
      if (lockTimer.current) clearTimeout(lockTimer.current);
    };
  }, [key, resetIdleTimer]);

  const strength = useMemo(() => passStrength(pass), [pass]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (pass.length < 8) { toast.error("Use at least 8 characters"); return; }
    if (pass !== pass2) { toast.error("Passphrases don't match"); return; }
    setBusy(true);
    try {
      const k = await deriveVaultKey(pass, user.id);
      const v = await createVaultVerifier(k);
      const { error } = await supabase.from("profiles").update({ vault_verifier: v } as never).eq("id", user.id);
      if (error) throw error;
      setVerifier(v); setKey(k); setPass(""); setPass2("");
      await logActivity("vault_create", "vault", null, {});
      toast.success("Vault created and unlocked");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !verifier) return;
    setBusy(true);
    try {
      const k = await deriveVaultKey(pass, user.id);
      const ok = await verifyVaultPassphrase(k, verifier);
      if (!ok) {
        setAttempts((a) => a + 1);
        toast.error("Wrong passphrase");
        setBusy(false);
        return;
      }
      setKey(k); setPass(""); setAttempts(0);
      await logActivity("vault_unlock", "vault", null, {});
      toast.success("Vault unlocked");
    } catch { toast.error("Failed to verify"); }
    setBusy(false);
  };

  const upload = async (fl: FileList) => {
    if (!user || !key) return;
    for (const f of Array.from(fl)) {
      try {
        toast.info(`Encrypting ${f.name}…`);
        const buf = await f.arrayBuffer();
        const encrypted = await encryptBlob(key, buf);
        const path = `${user.id}/vault/${crypto.randomUUID()}.enc`;
        const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, encrypted, {
          contentType: "application/octet-stream",
        });
        if (error) throw error;
        const { data: ins } = await supabase.from("files").insert({
          owner_id: user.id, name: f.name, mime_type: f.type || null,
          size: encrypted.size, storage_path: path, is_vault: true,
        } as never).select().single();
        await logActivity("vault_upload", "file", (ins as { id: string }).id, { name: f.name });
        toast.success(`Encrypted & uploaded ${f.name}`);
      } catch (e) { toast.error((e as Error).message); }
    }
    load();
  };

  const decryptDownload = async (vf: VaultFile) => {
    if (!key) return;
    try {
      const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(vf.storage_path);
      if (error || !data) throw error;
      const buf = await decryptBlob(key, data);
      downloadFile(new Blob([buf], { type: vf.mime_type || "application/octet-stream" }), vf.name);
      toast.success("Decrypted");
    } catch { toast.error("Decryption failed"); }
  };

  const previewImage = async (vf: VaultFile) => {
    if (!key || previews[vf.id]) return;
    try {
      const { data } = await supabase.storage.from(STORAGE_BUCKET).download(vf.storage_path);
      if (!data) return;
      const buf = await decryptBlob(key, data);
      const url = URL.createObjectURL(new Blob([buf], { type: vf.mime_type || "image/*" }));
      setPreviews((p) => ({ ...p, [vf.id]: url }));
    } catch { toast.error("Preview failed"); }
  };

  const remove = async (vf: VaultFile) => {
    if (!confirm(`Delete "${vf.name}" from vault permanently?`)) return;
    await supabase.storage.from(STORAGE_BUCKET).remove([vf.storage_path]);
    await supabase.from("files").delete().eq("id", vf.id);
    if (previews[vf.id]) URL.revokeObjectURL(previews[vf.id]);
    setPreviews((p) => { const c = { ...p }; delete c[vf.id]; return c; });
    toast.success("Deleted"); load();
  };

  const filtered = useMemo(
    () => files.filter((f) => f.name.toLowerCase().includes(query.toLowerCase())),
    [files, query],
  );
  const totalSize = useMemo(() => files.reduce((a, f) => a + f.size, 0), [files]);

  // === Locked / setup screens ===
  if (verifier === undefined) {
    return <div className="flex justify-center pt-24"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>;
  }

  if (!key) {
    const isSetup = mode === "setup";
    return (
      <div className="max-w-md mx-auto pt-10">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="relative overflow-hidden border-border/70 p-0" style={{ boxShadow: "var(--shadow-elegant)" }}>
            <div className="absolute inset-0 bg-gradient-to-br from-fuchsia-500/10 via-primary/5 to-transparent" />
            <div className="relative p-8 space-y-5">
              <div className="flex flex-col items-center text-center gap-3">
                <motion.div
                  animate={{ rotate: isSetup ? [0, -6, 6, 0] : 0 }}
                  transition={{ duration: 0.6 }}
                  className="w-16 h-16 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-primary flex items-center justify-center shadow-glow"
                >
                  {isSetup ? <Sparkles className="w-8 h-8 text-white" /> : <Lock className="w-8 h-8 text-white" />}
                </motion.div>
                <div>
                  <h1 className="font-display text-2xl font-bold">{isSetup ? "Create your Vault" : "Unlock Vault"}</h1>
                  <p className="text-sm text-muted-foreground mt-1.5">
                    {isSetup
                      ? "Choose a strong passphrase. It encrypts your files locally and is never sent to our servers."
                      : "Enter your passphrase to decrypt your private files."}
                  </p>
                </div>
              </div>

              <form onSubmit={isSetup ? handleSetup : handleUnlock} className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Passphrase</Label>
                  <div className="relative">
                    <Input
                      type={showPass ? "text" : "password"}
                      value={pass}
                      onChange={(e) => setPass(e.target.value)}
                      placeholder={isSetup ? "At least 8 characters" : "Enter passphrase"}
                      autoFocus
                      className="pr-10"
                    />
                    <button type="button" onClick={() => setShowPass((s) => !s)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1">
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {isSetup && pass.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden flex gap-0.5">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <div key={i} className={`flex-1 rounded-full transition-colors ${i < strength.score ? strength.color : "bg-muted"}`} />
                        ))}
                      </div>
                      <div className="text-[11px] text-muted-foreground">Strength: <span className="font-semibold text-foreground">{strength.label}</span></div>
                    </div>
                  )}
                </div>

                {isSetup && (
                  <div className="space-y-1.5">
                    <Label>Confirm passphrase</Label>
                    <Input
                      type={showPass ? "text" : "password"}
                      value={pass2}
                      onChange={(e) => setPass2(e.target.value)}
                      placeholder="Re-enter the same passphrase"
                    />
                  </div>
                )}

                {!isSetup && attempts >= 3 && (
                  <div className="flex items-start gap-2 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-lg p-2.5">
                    <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>Multiple wrong attempts. If you forgot your passphrase, your vault files are unrecoverable — you can reset it from Settings.</span>
                  </div>
                )}

                <Button type="submit" className="w-full bg-gradient-to-r from-primary to-fuchsia-600 text-white shadow-glow" disabled={busy}>
                  {busy
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : isSetup
                      ? <><Sparkles className="w-4 h-4 mr-2" />Create vault</>
                      : <><ShieldCheck className="w-4 h-4 mr-2" />Unlock</>}
                </Button>
              </form>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60">
                <div className="text-center">
                  <ShieldCheck className="w-4 h-4 mx-auto text-emerald-500" />
                  <div className="text-[10px] text-muted-foreground mt-1">AES-GCM 256</div>
                </div>
                <div className="text-center">
                  <KeyRound className="w-4 h-4 mx-auto text-primary" />
                  <div className="text-[10px] text-muted-foreground mt-1">PBKDF2 200k</div>
                </div>
                <div className="text-center">
                  <Timer className="w-4 h-4 mx-auto text-fuchsia-500" />
                  <div className="text-[10px] text-muted-foreground mt-1">Auto-lock 5m</div>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground text-center">
                ⚠️ Your passphrase is the only key. We can't recover it for you.
              </p>
            </div>
          </Card>
        </motion.div>
      </div>
    );
  }

  // === Unlocked vault ===
  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-lg border border-border/70 p-5"
        style={{ boxShadow: "var(--shadow-elegant)" }}>
        <div className="absolute inset-0 bg-gradient-to-br from-fuchsia-500/10 via-primary/5 to-transparent" />
        <div className="relative flex justify-between items-center flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-primary flex items-center justify-center shadow-glow">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold flex items-center gap-2">
                Vault
                <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">unlocked</span>
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                {files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalSize)} · auto-lock in 5m idle
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={() => setChangeOpen(true)}>
              <KeyRound className="w-4 h-4 mr-1.5" />Change passphrase
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setKey(null); setPreviews({}); }}>
              <Lock className="w-4 h-4 mr-1.5" />Lock
            </Button>
            <Button size="sm" onClick={() => fileInput.current?.click()} className="bg-gradient-to-r from-primary to-fuchsia-600 text-white shadow-glow">
              <Upload className="w-4 h-4 mr-1.5" />Encrypt & upload
            </Button>
            <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} />
          </div>
        </div>
      </motion.div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your vault…" className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="dotted-bg p-12 text-center text-muted-foreground rounded-lg border-border/80">
          <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-card ring-1 ring-border flex items-center justify-center shadow-soft">
            <Lock className="w-6 h-6 opacity-50" />
          </div>
          <p className="font-medium text-foreground">{query ? "No matches" : "Vault is empty"}</p>
          <p className="text-sm mt-1">{query ? "Try a different search." : "Upload files to encrypt them with AES-GCM 256."}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <AnimatePresence>
            {filtered.map((f, i) => {
              const isImage = (f.mime_type ?? "").startsWith("image/");
              return (
                <motion.div
                  key={f.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: i * 0.02 }}
                  whileHover={{ y: -2 }}
                  className="group relative bg-card border border-border/70 rounded-xl p-3 transition-shadow"
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="aspect-video rounded-lg bg-gradient-to-br from-fuchsia-500/5 to-primary/5 border border-border/50 flex items-center justify-center overflow-hidden mb-3 relative">
                    {previews[f.id] ? (
                      <img src={previews[f.id]} alt={f.name} className="w-full h-full object-cover" />
                    ) : (
                      <>
                        <FileTypeIcon mime={f.mime_type} name={f.name} className="w-10 h-10 opacity-70" />
                        <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-fuchsia-500/10 border border-fuchsia-500/30 text-[9px] font-mono text-fuchsia-700 uppercase tracking-wider">
                          🔒 enc
                        </div>
                        {isImage && (
                          <button
                            onClick={() => previewImage(f)}
                            className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"
                          >
                            <span className="text-white text-xs flex items-center gap-1 bg-black/40 backdrop-blur px-2 py-1 rounded-full">
                              <ImageIcon className="w-3 h-3" />Preview
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm truncate">{f.name}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">{formatBytes(f.size)}</div>
                    </div>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => decryptDownload(f)} title="Decrypt & download">
                        <Download className="w-4 h-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-rose-500 hover:text-rose-600" onClick={() => remove(f)} title="Delete">
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <ChangePassphraseDialog
        open={changeOpen}
        onOpenChange={setChangeOpen}
        oldKey={key}
        files={files}
        onChanged={(newKey) => { setKey(newKey); load(); }}
      />
    </div>
  );
}

// === Change passphrase dialog: re-encrypts all vault files with new key ===
function ChangePassphraseDialog({
  open, onOpenChange, oldKey, files, onChanged,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  oldKey: CryptoKey;
  files: VaultFile[];
  onChanged: (k: CryptoKey) => void;
}) {
  const { user } = useAuth();
  const [oldPass, setOldPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newPass2, setNewPass2] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const strength = passStrength(newPass);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (newPass.length < 8) { toast.error("New passphrase needs 8+ chars"); return; }
    if (newPass !== newPass2) { toast.error("New passphrases don't match"); return; }
    setBusy(true);
    try {
      // verify old
      const verifyKey = await deriveVaultKey(oldPass, user.id);
      const { data: prof } = await supabase.from("profiles").select("vault_verifier").eq("id", user.id).maybeSingle();
      const ver = (prof as { vault_verifier?: string | null } | null)?.vault_verifier;
      if (!ver || !(await verifyVaultPassphrase(verifyKey, ver))) {
        toast.error("Current passphrase is wrong"); setBusy(false); return;
      }
      // derive new
      const newKey = await deriveVaultKey(newPass, user.id);
      // re-encrypt each file
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const { data: blob, error: dlErr } = await supabase.storage.from(STORAGE_BUCKET).download(f.storage_path);
        if (dlErr || !blob) throw dlErr ?? new Error("download failed");
        const plain = await decryptBlob(oldKey, blob);
        const reEnc = await encryptBlob(newKey, plain);
        const { error: upErr } = await supabase.storage.from(STORAGE_BUCKET).upload(f.storage_path, reEnc, {
          contentType: "application/octet-stream", upsert: true,
        });
        if (upErr) throw upErr;
        await supabase.from("files").update({ size: reEnc.size } as never).eq("id", f.id);
        setProgress(Math.round(((i + 1) / Math.max(1, files.length)) * 100));
      }
      // update verifier
      const newVer = await createVaultVerifier(newKey);
      await supabase.from("profiles").update({ vault_verifier: newVer } as never).eq("id", user.id);
      await logActivity("vault_passphrase_change", "vault", null, { files: files.length });
      toast.success("Passphrase changed and all files re-encrypted");
      onChanged(newKey);
      onOpenChange(false);
      setOldPass(""); setNewPass(""); setNewPass2(""); setProgress(0);
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5" />Change passphrase</DialogTitle>
          <DialogDescription>
            All {files.length} file{files.length === 1 ? "" : "s"} will be decrypted and re-encrypted with the new passphrase.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Current passphrase</Label>
            <Input type="password" value={oldPass} onChange={(e) => setOldPass(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label>New passphrase</Label>
            <Input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
            {newPass.length > 0 && (
              <div className="h-1.5 bg-muted rounded-full flex gap-0.5 mt-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={`flex-1 rounded-full ${i < strength.score ? strength.color : "bg-muted"}`} />
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Confirm new passphrase</Label>
            <Input type="password" value={newPass2} onChange={(e) => setNewPass2(e.target.value)} />
          </div>
          {busy && (
            <div className="text-xs text-muted-foreground">
              Re-encrypting… {progress}%
              <div className="h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-primary to-fuchsia-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" className="bg-gradient-to-r from-primary to-fuchsia-600 text-white" disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Change passphrase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
