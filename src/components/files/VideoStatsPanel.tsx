import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell,
} from "recharts";
import { Card } from "@/components/ui/card";
import { motion } from "framer-motion";
import { Play, Eye, Clock, TrendingUp } from "lucide-react";

type VideoStats = {
  total: number;
  uploaded: number;
  youtube: number;
  totalSize: number;
  totalDuration: number;
};

export default function VideoStatsPanel() {
  const { user } = useAuth();
  const [stats, setStats] = useState<VideoStats>({
    total: 0,
    uploaded: 0,
    youtube: 0,
    totalSize: 0,
    totalDuration: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadStats = async () => {
      if (!user) return;
      setLoading(true);

      try {
        const { data } = await supabase
          .from("videos")
          .select("*")
          .eq("owner_id", user.id)
          .is("deleted_at", null);

        if (data) {
          const uploaded = data.filter(v => !v.is_youtube).length;
          const youtube = data.filter(v => v.is_youtube).length;
          const totalSize = data.reduce((sum, v) => sum + (v.size || 0), 0);
          const totalDuration = data.reduce((sum, v) => sum + (v.duration || 0), 0);

          setStats({
            total: data.length,
            uploaded,
            youtube,
            totalSize,
            totalDuration,
          });
        }
      } catch (error) {
        console.error("Error loading stats:", error);
      } finally {
        setLoading(false);
      }
    };

    loadStats();
  }, [user]);

  const typeData = [
    { name: "Uploaded", value: stats.uploaded, fill: "#3b82f6" },
    { name: "YouTube", value: stats.youtube, fill: "#ef4444" },
  ];

  const COLORS = ["#3b82f6", "#ef4444"];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {/* Total Videos */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0 }}
      >
        <Card className="p-6 bg-gradient-to-br from-blue-50 to-blue-100/30 dark:from-blue-950/30 dark:to-blue-900/20 border-blue-200/50">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Total Videos</p>
              <p className="text-3xl font-bold mt-2">{stats.total}</p>
            </div>
            <Play className="w-10 h-10 text-blue-500/60" />
          </div>
        </Card>
      </motion.div>

      {/* Uploaded Videos */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <Card className="p-6 bg-gradient-to-br from-purple-50 to-purple-100/30 dark:from-purple-950/30 dark:to-purple-900/20 border-purple-200/50">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Uploaded</p>
              <p className="text-3xl font-bold mt-2">{stats.uploaded}</p>
            </div>
            <TrendingUp className="w-10 h-10 text-purple-500/60" />
          </div>
        </Card>
      </motion.div>

      {/* YouTube Links */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <Card className="p-6 bg-gradient-to-br from-red-50 to-red-100/30 dark:from-red-950/30 dark:to-red-900/20 border-red-200/50">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">YouTube</p>
              <p className="text-3xl font-bold mt-2">{stats.youtube}</p>
            </div>
            <Eye className="w-10 h-10 text-red-500/60" />
          </div>
        </Card>
      </motion.div>

      {/* Total Duration */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
      >
        <Card className="p-6 bg-gradient-to-br from-amber-50 to-amber-100/30 dark:from-amber-950/30 dark:to-amber-900/20 border-amber-200/50">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-muted-foreground">Total Duration</p>
              <p className="text-3xl font-bold mt-2">
                {Math.floor(stats.totalDuration / 3600)}h
              </p>
            </div>
            <Clock className="w-10 h-10 text-amber-500/60" />
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
