import { ReactNode, useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import { Bell, Menu, Search, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

export default function AppLayout({ children }: { children: ReactNode }) {
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const { user } = useAuth();
  const [initials, setInitials] = useState("");

  useEffect(() => {
    if (!user) return;
    const name = user.email || "";
    setInitials(name.slice(0, 2).toUpperCase());
  }, [user]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim()) nav(`/drive?q=${encodeURIComponent(q.trim())}`);
  };

  // Cmd/Ctrl+K focuses search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="min-h-screen flex bg-background">
      <div className="hidden md:block">
        <Sidebar />
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 flex items-center gap-3 px-4 md:px-6 bg-background/90 backdrop-blur-md sticky top-0 z-30">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden">
                <Menu className="w-5 h-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-64">
              <Sidebar />
            </SheetContent>
          </Sheet>
          <form onSubmit={onSearch} className="flex-1 max-w-xl mx-auto">
            <div className="relative group">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="global-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search in Cloudsync"
                className="pl-9 pr-16 bg-card border-0 h-10 rounded-full shadow-soft focus-visible:ring-primary/30"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5 pointer-events-none">
                <kbd>⌘</kbd><kbd>K</kbd>
              </div>
            </div>
          </form>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full bg-card shadow-soft" onClick={() => nav("/settings")}>
              <Settings className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full bg-card shadow-soft relative">
              <Bell className="w-4 h-4" />
              <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-primary" />
            </Button>
            <button
              onClick={() => nav("/settings")}
              className="w-10 h-10 rounded-full bg-gradient-primary text-primary-foreground text-xs font-bold flex items-center justify-center shadow-glow"
              title={user?.email ?? ""}
            >
              {initials}
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
