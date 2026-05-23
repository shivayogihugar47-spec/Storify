import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Cloud, Loader2, Lock, History, Share2, Tag } from "lucide-react";
import { toast } from "sonner";
import { motion } from "framer-motion";

export default function Auth() {
  const { user, loading, signIn, signUp } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) return null;
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    setBusy(true);
    const { error } = mode === "login"
      ? await signIn(email, password)
      : await signUp(email, password, name);
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success(mode === "login" ? "Welcome back!" : "Account created!");
    nav("/");
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-aurora opacity-90" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-primary flex items-center justify-center shadow-glow">
              <Cloud className="w-6 h-6 text-primary-foreground" />
            </div>
            <div className="font-display font-bold text-2xl">Vault</div>
          </div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
          className="relative space-y-8"
        >
          <h1 className="font-display text-5xl xl:text-6xl font-bold leading-[1.05] tracking-tight">
            Your files,<br /><span className="text-gradient">your rules.</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-md">
            A private cloud built for you. Encrypted, versioned, and shareable on your terms.
          </p>
          <div className="grid grid-cols-2 gap-4 max-w-md">
            {[
              { icon: Lock,    label: "End-to-end Vault" },
              { icon: History, label: "File versioning" },
              { icon: Share2,  label: "Expiring links" },
              { icon: Tag,     label: "Smart tags" },
            ].map((f) => (
              <div key={f.label} className="glass rounded-xl p-3 flex items-center gap-2.5">
                <f.icon className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">{f.label}</span>
              </div>
            ))}
          </div>
        </motion.div>
        <div className="relative text-xs text-muted-foreground">© Vault — Personal Cloud Storage</div>
      </div>

      <div className="flex items-center justify-center p-6 lg:p-12">
        <Card className="glass w-full max-w-md p-8 space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-primary flex items-center justify-center shadow-glow">
              <Cloud className="w-5 h-5 text-primary-foreground" />
            </div>
            <div className="font-display font-bold text-xl">Vault</div>
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold">
              {mode === "login" ? "Welcome back" : "Create your vault"}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {mode === "login" ? "Sign in to access your files." : "Sign up — it takes 10 seconds."}
            </p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Display name</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
            </div>
            <Button type="submit" className="w-full bg-gradient-primary hover:opacity-90 shadow-glow" disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : (mode === "login" ? "Sign in" : "Create account")}
            </Button>
          </form>
          <div className="text-center text-sm text-muted-foreground">
            {mode === "login" ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "signup" : "login")}
              className="text-primary hover:underline font-medium"
            >
              {mode === "login" ? "Sign up" : "Sign in"}
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
