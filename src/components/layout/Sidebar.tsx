import { NavLink, useLocation } from "react-router-dom";
import { Cloud, Folder, Star, Clock, Trash2, Share2, Lock, Activity, Settings, LogOut, Sparkles, Play } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatBytes, STORAGE_QUOTA_BYTES } from "@/lib/storage";
import { Progress } from "@/components/ui/progress";

const groups: { label: string; items: { to: string; label: string; icon: typeof Cloud }[] }[] = [
  {
    label: "Workspace",
    items: [
      { to: "/", label: "Dashboard", icon: Cloud },
      { to: "/drive", label: "My Drive", icon: Folder },
      { to: "/videos", label: "Videos", icon: Play },
    ],
  },
  {
    label: "Quick access",
    items: [
      { to: "/starred", label: "Starred", icon: Star },
      { to: "/recent", label: "Recent", icon: Clock },
      { to: "/shared", label: "Shared", icon: Share2 },
    ],
  },
  {
    label: "Secure",
    items: [
      { to: "/vault", label: "Vault", icon: Lock },
      { to: "/activity", label: "Activity", icon: Activity },
      { to: "/trash", label: "Trash", icon: Trash2 },
    ],
  },
];

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [used, setUsed] = useState(0);

  useEffect(() => {
    if (!user) return;
    supabase.from("files").select("size").eq("owner_id", user.id).is("deleted_at", null)
      .then(({ data }) => setUsed((data ?? []).reduce((a, f: { size: number }) => a + (f.size || 0), 0)));
  }, [user, location.pathname]);

  const pct = Math.min(100, (used / STORAGE_QUOTA_BYTES) * 100);
  const nearLimit = pct > 80;

  return (
    <aside className="h-full flex flex-col bg-sidebar border-r border-sidebar-border w-64 shrink-0">
      <div className="px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center">
            <Cloud className="w-4 h-4 text-primary" strokeWidth={2.25} />
          </div>
          <div>
            <div className="font-display font-bold text-base leading-none tracking-tight">Cloudsync</div>
            <div className="text-[10px] text-primary mt-1 font-semibold tracking-wide">Premium Drive</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-5">
        {groups.map((g) => (
          <div key={g.label} className="space-y-1">
            <div className="px-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {g.label}
            </div>
            {g.items.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === "/"}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all
                  ${isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-glow"
                    : "text-sidebar-foreground hover:bg-accent hover:text-accent-foreground"}`
                }
              >
                {({ isActive }) => (
                  <>
                    <l.icon className="w-4 h-4" strokeWidth={2} />
                    <span className="flex-1">{l.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-sidebar-border space-y-3">
        <div className="rounded-lg p-3 bg-gradient-primary text-primary-foreground shadow-glow overflow-hidden relative">
          <Sparkles className="w-4 h-4 mb-2" />
          <div className="font-display text-sm font-bold">Smart workspace</div>
          <div className="text-[11px] opacity-85 mt-1">Organize faster with premium tools.</div>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground font-medium">Storage</span>
            <span className={`font-mono ${nearLimit ? "text-warning font-semibold" : ""}`}>
              {pct.toFixed(0)}%
            </span>
          </div>
          <Progress value={pct} className="h-1.5" />
          <div className="text-[11px] text-muted-foreground font-mono">
            {formatBytes(used)} / {formatBytes(STORAGE_QUOTA_BYTES)}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <NavLink to="/settings" onClick={onNavigate} className="flex-1">
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2 h-9">
              <Settings className="w-4 h-4" /> Settings
            </Button>
          </NavLink>
          <Button variant="ghost" size="sm" onClick={() => signOut()} title="Sign out" className="h-9 w-9 p-0">
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
