import { useEffect, useState, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { formatBytes, STORAGE_QUOTA_BYTES, fileIcon } from "@/lib/storage";
import { Card } from "@/components/ui/card";
import {
  Cloud, Files, Star, Clock, Lock, Share2, Upload, FolderPlus,
  ArrowRight, HardDrive, Activity as ActivityIcon, Image as ImageIcon,
  FileText, Music, Video, Archive, File as FileIcon, TrendingUp,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { motion } from "framer-motion";

type RecentFile = { id: string; name: string; mime_type: string | null; size: number; updated_at: string; current_version: number };
type ActivityRow = { id: string; action: string; target_type: string; created_at: string; metadata: Record<string, unknown> | null };

const TYPE_META: Record<string, { label: string; icon: typeof FileIcon; color: string; bg: string }> = {
  image:   { label: "Images",    icon: ImageIcon, color: "#ec4899", bg: "bg-pink-50 text-pink-600" },
  video:   { label: "Videos",    icon: Video,     color: "#8b5cf6", bg: "bg-violet-50 text-violet-600" },
  music:   { label: "Audio",     icon: Music,     color: "#f59e0b", bg: "bg-amber-50 text-amber-600" },
  pdf:     { label: "PDF",       icon: FileText,  color: "#ef4444", bg: "bg-rose-50 text-rose-600" },
  text:    { label: "Documents", icon: FileText,  color: "#3b82f6", bg: "bg-blue-50 text-blue-600" },
  archive: { label: "Archives",  icon: Archive,   color: "#10b981", bg: "bg-emerald-50 text-emerald-600" },
  file:    { label: "Other",     icon: FileIcon,  color: "#64748b", bg: "bg-slate-100 text-slate-600" },
};

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [stats, setStats] = useState({ files: 0, used: 0, starred: 0, shares: 0, vault: 0 });
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [breakdown, setBreakdown] = useState<{ key: string; size: number; count: number }[]>([]);
  const [displayName, setDisplayName] = useState("");

  useEffect(() => {
    if (!user) return;
    (async () => {
      const [allFiles, starred, shares, vault, profile, recentFiles, recentActivity] = await Promise.all([
        supabase.from("files").select("size,mime_type,name", { count: "exact" }).eq("owner_id", user.id).is("deleted_at", null),
        supabase.from("files").select("id", { count: "exact", head: true }).eq("owner_id", user.id).eq("starred", true).is("deleted_at", null),
        supabase.from("share_links").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
        supabase.from("files").select("id", { count: "exact", head: true }).eq("owner_id", user.id).eq("is_vault", true).is("deleted_at", null),
        supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
        supabase.from("files").select("id,name,mime_type,size,updated_at,current_version").eq("owner_id", user.id).is("deleted_at", null).eq("is_vault", false)
          .order("updated_at", { ascending: false }).limit(8),
        supabase.from("activity").select("id,action,target_type,created_at,metadata").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(6),
      ]);
      const rows = (allFiles.data ?? []) as { size: number; mime_type: string | null; name: string }[];
      const used = rows.reduce((a, f) => a + (f.size || 0), 0);
      const groups: Record<string, { size: number; count: number }> = {};
      rows.forEach((r) => {
        const k = fileIcon(r.mime_type, r.name);
        const g = groups[k] ?? { size: 0, count: 0 };
        g.size += r.size || 0; g.count += 1;
        groups[k] = g;
      });
      setBreakdown(Object.entries(groups).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.size - a.size));
      setStats({ files: allFiles.count ?? 0, used, starred: starred.count ?? 0, shares: shares.count ?? 0, vault: vault.count ?? 0 });
      setRecent(recentFiles.data ?? []);
      setActivity((recentActivity.data ?? []) as ActivityRow[]);
      setDisplayName(profile.data?.display_name ?? user.email?.split("@")[0] ?? "");
    })();
  }, [user]);

  const pct = Math.min(100, (stats.used / STORAGE_QUOTA_BYTES) * 100);
  const greet = (() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  })();
  const today = useMemo(() => new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), []);

  const tiles = [
    { icon: Files, label: "Files", value: stats.files, to: "/drive", accent: "from-sky-500/15 to-sky-500/5", text: "text-sky-700", ring: "ring-sky-200", trend: "All your files" },
    { icon: Star, label: "Starred", value: stats.starred, to: "/starred", accent: "from-amber-500/15 to-amber-500/5", text: "text-amber-700", ring: "ring-amber-200", trend: "Quick favorites" },
    { icon: Share2, label: "Shares", value: stats.shares, to: "/shared", accent: "from-emerald-500/15 to-emerald-500/5", text: "text-emerald-700", ring: "ring-emerald-200", trend: "Active links" },
    { icon: Lock, label: "Vault", value: stats.vault, to: "/vault", accent: "from-fuchsia-500/15 to-fuchsia-500/5", text: "text-fuchsia-700", ring: "ring-fuchsia-200", trend: "Encrypted" },
  ];

  const topType = breakdown[0];

  return (
    <div className="space-y-6">
      {/* Hero greeting */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl border border-border/70 p-6 md:p-7"
        style={{ boxShadow: "var(--shadow-elegant)" }}>
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-card to-fuchsia-500/5" />
        <div className="absolute -top-12 -right-12 w-64 h-64 rounded-full bg-gradient-to-br from-primary/20 to-fuchsia-500/10 blur-3xl" />
        <div className="relative flex items-end justify-between flex-wrap gap-4">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">{today}</div>
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
              {greet}, <span className="text-gradient">{displayName}</span> 👋
            </h1>
            <p className="text-muted-foreground mt-1.5">
              You have <span className="font-semibold text-foreground">{stats.files}</span> files using{" "}
              <span className="font-semibold text-foreground">{formatBytes(stats.used)}</span> of your storage.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => nav("/drive")} className="bg-card">
              <FolderPlus className="w-4 h-4 mr-2" />New folder
            </Button>
            <Button onClick={() => nav("/drive")} className="bg-gradient-primary text-primary-foreground shadow-glow">
              <Upload className="w-4 h-4 mr-2" />Upload
            </Button>
          </div>
        </div>
      </motion.div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map((t, i) => (
          <motion.button
            key={t.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            whileHover={{ y: -2 }}
            onClick={() => nav(t.to)}
            className="relative overflow-hidden text-left bg-card border border-border/70 rounded-xl p-4 transition-shadow"
            style={{ boxShadow: "var(--shadow-card)" }}
          >
            <div className={`absolute inset-0 bg-gradient-to-br ${t.accent} opacity-60`} />
            <div className="relative">
              <div className={`w-10 h-10 rounded-lg bg-card ring-1 ${t.ring} ${t.text} flex items-center justify-center shadow-soft`}>
                <t.icon className="w-5 h-5" />
              </div>
              <div className="font-display text-3xl font-bold mt-3 tabular-nums">{t.value}</div>
              <div className="text-[11px] text-muted-foreground uppercase tracking-wider mt-0.5">{t.label}</div>
              <div className="text-[10px] text-muted-foreground/70 mt-0.5">{t.trend}</div>
            </div>
          </motion.button>
        ))}
      </div>

      {/* Storage + Breakdown row */}
      <div className="grid lg:grid-cols-3 gap-4">
        {/* Storage hero */}
        <Card className="lg:col-span-2 relative overflow-hidden border-border/70 rounded-xl p-0" style={{ boxShadow: "var(--shadow-elegant)" }}>
          <div className="absolute inset-0 bg-gradient-to-br from-primary/8 via-transparent to-fuchsia-500/5" />
          <div className="relative p-6 grid md:grid-cols-[1fr_auto] gap-6 items-center">
            <div className="space-y-4 min-w-0">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-primary flex items-center justify-center shadow-glow">
                  <HardDrive className="w-6 h-6 text-primary-foreground" />
                </div>
                <div className="min-w-0">
                  <div className="font-display font-semibold text-lg">Storage overview</div>
                  <div className="text-sm text-muted-foreground">
                    <span className="font-mono font-semibold text-foreground">{formatBytes(stats.used)}</span>
                    <span className="mx-1.5 opacity-50">/</span>
                    <span className="font-mono">{formatBytes(STORAGE_QUOTA_BYTES)}</span>
                  </div>
                </div>
              </div>
              {/* Segmented bar */}
              <div className="space-y-2">
                <div className="h-3 rounded-full bg-muted/80 overflow-hidden flex">
                  {breakdown.map((b) => {
                    const w = (b.size / STORAGE_QUOTA_BYTES) * 100;
                    if (w < 0.1) return null;
                    return (
                      <div key={b.key} className="h-full transition-all"
                        style={{ width: `${w}%`, background: TYPE_META[b.key]?.color || "#94a3b8" }}
                        title={`${TYPE_META[b.key]?.label}: ${formatBytes(b.size)}`} />
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">{formatBytes(STORAGE_QUOTA_BYTES - stats.used)} remaining</span>
                  <span className="font-mono font-semibold text-foreground">{pct.toFixed(1)}%</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" onClick={() => nav("/drive")} className="bg-gradient-primary text-primary-foreground shadow-glow">
                  <Upload className="w-4 h-4 mr-1.5" />Upload files
                </Button>
                <Button size="sm" variant="outline" onClick={() => nav("/vault")}>
                  <Lock className="w-4 h-4 mr-1.5" />Open Vault
                </Button>
              </div>
            </div>
            {/* Big % donut */}
            <div className="hidden md:flex items-center justify-center">
              <div className="relative w-36 h-36">
                <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                  <circle cx="60" cy="60" r="52" stroke="hsl(var(--muted))" strokeWidth="10" fill="none" />
                  <circle
                    cx="60" cy="60" r="52" fill="none"
                    stroke="url(#g1)" strokeWidth="10" strokeLinecap="round"
                    strokeDasharray={`${(pct / 100) * 326.7} 326.7`}
                  />
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="hsl(234 84% 55%)" />
                      <stop offset="100%" stopColor="hsl(258 80% 62%)" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="font-display text-2xl font-bold text-gradient leading-none">{pct.toFixed(0)}%</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">used</div>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* File-type breakdown */}
        <Card className="border-border/70 rounded-xl p-5" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="font-display font-semibold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />Breakdown
              </div>
              {topType && (
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  Most used: <span className="font-semibold text-foreground">{TYPE_META[topType.key]?.label}</span>
                </div>
              )}
            </div>
          </div>
          {breakdown.length === 0 ? (
            <div className="text-xs text-muted-foreground py-8 text-center">No files yet.</div>
          ) : (
            <div className="space-y-2.5">
              {breakdown.slice(0, 5).map((b) => {
                const meta = TYPE_META[b.key] ?? TYPE_META.file;
                const w = stats.used > 0 ? (b.size / stats.used) * 100 : 0;
                const Icon = meta.icon;
                return (
                  <div key={b.key}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-1.5">
                        <div className={`w-5 h-5 rounded-md ${meta.bg} flex items-center justify-center`}>
                          <Icon className="w-3 h-3" />
                        </div>
                        <span className="font-medium">{meta.label}</span>
                        <span className="text-muted-foreground">· {b.count}</span>
                      </div>
                      <span className="font-mono text-muted-foreground">{formatBytes(b.size)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${w}%`, background: meta.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Recent + Activity */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                <Clock className="w-5 h-5 text-muted-foreground" />Recent files
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">Your most recently updated items</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => nav("/recent")}>View all <ArrowRight className="w-4 h-4 ml-1" /></Button>
          </div>
          {recent.length === 0 ? (
            <Card className="dotted-bg p-12 text-center text-muted-foreground rounded-xl border-border/80">
              <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-card ring-1 ring-border flex items-center justify-center shadow-soft">
                <Cloud className="w-6 h-6 opacity-50" />
              </div>
              <p className="font-medium text-foreground">No files yet</p>
              <p className="text-sm mt-1">Upload something to see it here.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {recent.slice(0, 6).map((f, i) => (
                <motion.div
                  key={f.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  whileHover={{ y: -2 }}
                  onClick={() => nav("/drive")}
                  className="bg-card border border-border/70 rounded-xl p-3.5 cursor-pointer transition-shadow"
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="w-10 h-10 rounded-xl bg-muted/60 ring-1 ring-border flex items-center justify-center mb-2.5">
                    <FileTypeIcon mime={f.mime_type} name={f.name} className="w-5 h-5" />
                  </div>
                  <div className="font-medium text-[13px] truncate">{f.name}</div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono">{formatBytes(f.size)}</span>
                    <span className="opacity-50">·</span>
                    <span className="font-mono">v{f.current_version}</span>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        {/* Activity feed */}
        <Card className="border-border/70 rounded-xl p-5 h-fit" style={{ boxShadow: "var(--shadow-card)" }}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-semibold flex items-center gap-2">
              <ActivityIcon className="w-4 h-4 text-primary" />Activity
            </h3>
            <Button variant="ghost" size="sm" onClick={() => nav("/activity")}>All</Button>
          </div>
          {activity.length === 0 ? (
            <div className="text-xs text-muted-foreground py-6 text-center">No activity yet.</div>
          ) : (
            <ol className="space-y-3">
              {activity.map((a) => {
                const name = (a.metadata as { name?: string } | null)?.name;
                const t = new Date(a.created_at);
                const ago = relativeTime(t);
                return (
                  <li key={a.id} className="flex gap-2.5 text-xs">
                    <div className="w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground truncate">
                        {a.action.replace(/_/g, " ")}{name ? <span className="text-muted-foreground"> · {name}</span> : null}
                      </div>
                      <div className="text-muted-foreground">{ago}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

function relativeTime(d: Date): string {
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString();
}
