import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppLayout from "@/components/layout/AppLayout";
import { Loader2 } from "lucide-react";

// Lazy-load every page so the initial bundle stays tiny → faster open & smoother nav
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Drive = lazy(() => import("./pages/Drive"));
const Vault = lazy(() => import("./pages/Vault"));
const Videos = lazy(() => import("./pages/Videos"));

const Activity = lazy(() => import("./pages/Activity"));
const Settings = lazy(() => import("./pages/Settings"));
const SharedView = lazy(() => import("./pages/SharedView"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Re-export named exports from SimplePages via lazy wrappers
const Starred = lazy(() => import("./pages/SimplePages").then(m => ({ default: m.Starred })));
const Recent = lazy(() => import("./pages/SimplePages").then(m => ({ default: m.Recent })));
const Trash = lazy(() => import("./pages/SimplePages").then(m => ({ default: m.Trash })));
const Shared = lazy(() => import("./pages/SimplePages").then(m => ({ default: m.Shared })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,           // keep data fresh for 30s → instant nav
      gcTime: 5 * 60_000,          // keep cache 5 min
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const PageFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <Loader2 className="w-6 h-6 animate-spin text-primary" />
  </div>
);

const Protected = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute>
    <AppLayout>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </AppLayout>
  </ProtectedRoute>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/auth" element={<Auth />} />
              <Route path="/share/:token" element={<SharedView />} />
              <Route path="/" element={<Protected><Dashboard /></Protected>} />
              <Route path="/drive" element={<Protected><Drive /></Protected>} />
              <Route path="/drive/folder/:folderId" element={<Protected><Drive /></Protected>} />
              <Route path="/videos" element={<Protected><Videos /></Protected>} />
              <Route path="/videos/folder/:folderId" element={<Protected><Videos /></Protected>} />
              <Route path="/starred" element={<Protected><Starred /></Protected>} />
              <Route path="/recent" element={<Protected><Recent /></Protected>} />
              <Route path="/trash" element={<Protected><Trash /></Protected>} />
              <Route path="/shared" element={<Protected><Shared /></Protected>} />
              <Route path="/vault" element={<Protected><Vault /></Protected>} />
              
              <Route path="/activity" element={<Protected><Activity /></Protected>} />
              <Route path="/settings" element={<Protected><Settings /></Protected>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
