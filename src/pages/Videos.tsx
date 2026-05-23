import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Upload, Play, Trash2, Star, MoreHorizontal, Link2, Grid3x3, List as ListIcon,
  Loader2, Share2, Download, Volume2, Calendar, HardDrive, Clock, Settings, FolderPlus, ChevronRight, Folder
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { formatBytes } from "@/lib/storage";
import { motion, AnimatePresence } from "framer-motion";
import { Textarea } from "@/components/ui/textarea";
import VideoStatsPanel from "@/components/files/VideoStatsPanel";

type Video = {
  id: string;
  title: string;
  description: string;
  size: number;
  duration: number | null;
  storage_path: string | null;
  youtube_url: string | null;
  thumbnail_url: string | null;
  is_youtube: boolean;
  starred: boolean;
  created_at: string;
  updated_at: string;
  mime_type: string | null;
};

type Folder = {
  id: string;
  name: string;
  parent_id: string | null;
  color: string | null;
  starred: boolean;
};

const formatDuration = (seconds: number | null) => {
  if (!seconds) return "0:00";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const getYoutubeEmbedUrl = (url: string) => {
  try {
    const urlObj = new URL(url);
    let videoId = "";

    // Handle youtube.com/watch?v=ID
    if (urlObj.hostname.includes("youtube.com")) {
      videoId = urlObj.searchParams.get("v") || "";
    }
    // Handle youtu.be/ID
    else if (urlObj.hostname.includes("youtu.be")) {
      videoId = urlObj.pathname.slice(1).split("?")[0];
    }

    if (!videoId) return url; // Return original URL if we can't extract ID

    return `https://www.youtube.com/embed/${videoId}`;
  } catch {
    return url; // Return original URL if parsing fails
  }
};

export default function Videos() {
  const { user } = useAuth();
  const nav = useNavigate();
  const params = useParams<{ folderId?: string }>();
  const folderId = params.folderId ?? null;

  const [videos, setVideos] = useState<Video[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [crumbs, setCrumbs] = useState<{ id: string | null; name: string }[]>([{ id: null, name: "Videos" }]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dragActive, setDragActive] = useState(false);
  const dragCounter = useRef(0);

  // Dialogs
  const [uploadDialog, setUploadDialog] = useState(false);
  const [youtubeDialog, setYoutubeDialog] = useState(false);
  const [folderDialog, setFolderDialog] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<Video | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  // Form states
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeTitle, setYoutubeTitle] = useState("");
  const [youtubeDesc, setYoutubeDesc] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load videos and folders
  const loadVideos = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    // Load videos for current folder
    let videoQ = supabase
      .from("videos" as any)
      .select("*")
      .eq("owner_id", user.id)
      .is("deleted_at", null);

    if (folderId) {
      videoQ = videoQ.eq("folder_id", folderId);
    } else {
      videoQ = videoQ.is("folder_id", null);
    }

    const { data: videoData, error: videoError } = await videoQ.order("created_at", { ascending: false });

    if (videoError) {
      console.error("Error loading videos:", videoError);
      toast.error("Failed to load videos");
    } else {
      setVideos((videoData as any) || []);
    }

    // Load folders for current folder — only video-section folders
    let folderQ = supabase
      .from("folders")
      .select("*")
      .eq("owner_id", user.id)
      .eq("color", "videos-section")
      .is("deleted_at", null);

    if (folderId) {
      folderQ = folderQ.eq("parent_id", folderId);
    } else {
      folderQ = folderQ.is("parent_id", null);
    }

    const { data: folderData } = await folderQ.order("name");
    setFolders(folderData || []);

    // Load breadcrumbs
    const crumb: { id: string | null; name: string }[] = [{ id: null, name: "Videos" }];
    if (folderId) {
      let cur: string | null = folderId;
      const chain: Folder[] = [];
      while (cur) {
        const { data } = await supabase.from("folders").select("*").eq("id", cur).maybeSingle();
        if (!data) break;
        chain.unshift(data as Folder);
        cur = data.parent_id;
      }
      crumb.push(...chain.map(f => ({ id: f.id, name: f.name })));
    }
    setCrumbs(crumb);

    setLoading(false);
  }, [user, folderId]);

  useEffect(() => {
    loadVideos();
  }, [loadVideos]);

  // Create folder
  const createFolder = async () => {
    if (!user || !newFolderName.trim()) {
      toast.error("Please enter a folder name");
      return;
    }

    const { error } = await supabase.from("folders").insert({
      owner_id: user.id,
      parent_id: folderId,
      name: newFolderName,
      color: "videos-section", // marker: belongs to Videos only, not Drive
    });

    if (error) {
      toast.error("Failed to create folder");
    } else {
      toast.success("Folder created!");
      setNewFolderName("");
      setFolderDialog(false);
      loadVideos();
    }
  };

  // YouTube link handler
  const handleYoutubeAdd = async () => {
    if (!user || !youtubeUrl.trim()) {
      toast.error("Please enter a YouTube URL");
      return;
    }

    // Extract video ID from URL
    let videoId = "";
    try {
      const url = new URL(youtubeUrl);
      videoId = url.searchParams.get("v") || url.pathname.split("/").pop() || "";
      if (!videoId) throw new Error("Invalid YouTube URL");
    } catch {
      toast.error("Please enter a valid YouTube URL");
      return;
    }

    const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/0.jpg`;

    const { error } = await supabase.from("videos" as any).insert({
      owner_id: user.id,
      folder_id: folderId,
      title: youtubeTitle || "Untitled Video",
      description: youtubeDesc,
      youtube_url: youtubeUrl,
      thumbnail_url: thumbnailUrl,
      is_youtube: true,
      size: 0,
    });

    if (error) {
      toast.error("Failed to save YouTube video");
    } else {
      toast.success("YouTube video added!");
      setYoutubeUrl("");
      setYoutubeTitle("");
      setYoutubeDesc("");
      setYoutubeDialog(false);
      loadVideos();
    }
  };

  // Upload handler
  const handleUpload = async (files: FileList) => {
    if (!user) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith("video/")) {
        toast.error(`${file.name} is not a video file`);
        continue;
      }

      setUploading(true);
      setUploadProgress(0);

      // RLS policy requires path to start with user.id
      const storagePath = `${user.id}/videos/${Date.now()}_${file.name}`;

      try {
        // Upload file to storage
        setUploadProgress(30); // Show progress starting
        const { error: uploadError } = await supabase.storage
          .from("user-files")
          .upload(storagePath, file, {
            cacheControl: "3600",
            upsert: false,
          });
        setUploadProgress(80); // Upload done, saving metadata...

        if (uploadError) throw uploadError;

        // Add video metadata
        const { error: dbError } = await supabase.from("videos" as any).insert({
          owner_id: user.id,
          folder_id: folderId,
          title: file.name.replace(/\.[^/.]+$/, ""),
          storage_path: storagePath,
          mime_type: file.type,
          size: file.size,
          is_youtube: false,
          thumbnail_url: null, // Could generate from video later
        });

        if (dbError) throw dbError;

        setUploadProgress(100);
        toast.success(`${file.name} uploaded!`);
        loadVideos();
      } catch (error) {
        console.error("Upload error:", error);
        toast.error(`Failed to upload ${file.name}`);
      }
    }

    setUploading(false);
    setUploadProgress(0);
    setUploadDialog(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      dragCounter.current++;
      setDragActive(true);
    } else if (e.type === "dragleave") {
      dragCounter.current--;
      if (dragCounter.current === 0) setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return;
    setDragActive(false);
    dragCounter.current = 0;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleUpload(e.dataTransfer.files);
    } else {
      const textData = e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("text/uri-list");
      if (textData) {
        const url = textData.trim();
        if (url.includes("youtube.com") || url.includes("youtu.be")) {
          setYoutubeUrl(url);
          setYoutubeDialog(true);
        }
      }
    }
  };

  const toggleStar = async (video: Video) => {
    const { error } = await supabase
      .from("videos" as any)
      .update({ starred: !video.starred })
      .eq("id", video.id);

    if (error) {
      toast.error("Failed to update video");
    } else {
      setVideos(videos.map(v => v.id === video.id ? { ...v, starred: !v.starred } : v));
    }
  };

  const deleteVideo = async (videoId: string) => {
    const { error } = await supabase
      .from("videos" as any)
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", videoId);

    if (error) {
      toast.error("Failed to delete video");
    } else {
      toast.success("Video deleted");
      setFolders(folders.filter(f => f.id !== videoId)); // This line had a bug in original code too, it should be setVideos
      setVideos(videos.filter(v => v.id !== videoId));
    }
  };

  const deleteFolder = async (targetFolderId: string) => {
    const { error } = await supabase
      .from("folders")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", targetFolderId);

    if (error) {
      toast.error("Failed to delete folder");
    } else {
      toast.success("Folder deleted");
      setFolders(folders.filter(f => f.id !== targetFolderId));
    }
  };

  const handleFolderDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return;

    // Check for internal video drag
    const videoId = e.dataTransfer.getData("videoId");
    if (videoId) {
      const { error } = await supabase
        .from("videos" as any)
        .update({ folder_id: targetFolderId })
        .eq("id", videoId);

      if (error) {
        toast.error("Failed to move video");
      } else {
        toast.success("Video moved successfully");
        loadVideos();
      }
      return;
    }

    // Check for external URL drop (e.g. dragging from browser address bar)
    const textData = e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("text/uri-list");
    if (textData) {
      const url = textData.trim();
      if (url.includes("youtube.com") || url.includes("youtu.be")) {
        let yVideoId = "";
        try {
          const urlObj = new URL(url);
          yVideoId = urlObj.searchParams.get("v") || urlObj.pathname.split("/").pop() || "";
          if (!yVideoId) throw new Error();
        } catch {
          toast.error("Invalid YouTube URL dropped");
          return;
        }

        const thumbnailUrl = `https://img.youtube.com/vi/${yVideoId}/0.jpg`;
        const { error } = await supabase.from("videos" as any).insert({
          owner_id: user.id,
          folder_id: targetFolderId,
          title: "Added via Drop",
          youtube_url: url,
          thumbnail_url: thumbnailUrl,
          is_youtube: true,
          size: 0,
        });

        if (error) {
          toast.error("Failed to save YouTube link to folder");
        } else {
          toast.success("YouTube link added to folder!");
          loadVideos();
        }
      }
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-background via-background to-accent/5">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Stats Panel */}
        <VideoStatsPanel />

        {/* Breadcrumbs */}
        {crumbs.length > 1 && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 flex items-center gap-2 text-sm"
          >
            {crumbs.map((crumb, idx) => (
              <div key={crumb.id || "root"} className="flex items-center gap-2">
                {idx > 0 && <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                <button
                  onClick={() => {
                    if (crumb.id) {
                      nav(`/videos/folder/${crumb.id}`);
                    } else {
                      nav("/videos");
                    }
                  }}
                  className="text-primary hover:underline font-medium"
                >
                  {crumb.name}
                </button>
              </div>
            ))}
          </motion.div>
        )}

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-4xl font-bold tracking-tight mb-2">Video Gallery</h1>
              <p className="text-muted-foreground">Upload videos or save YouTube links to your personal library</p>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => setView(view === "grid" ? "list" : "grid")}
                variant="outline"
                size="icon"
              >
                {view === "grid" ? <ListIcon className="w-4 h-4" /> : <Grid3x3 className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-3 flex-wrap">
            <Button
              onClick={() => setUploadDialog(true)}
              className="gap-2 bg-gradient-primary hover:bg-gradient-primary/90 text-primary-foreground"
            >
              <Upload className="w-4 h-4" /> Upload Video
            </Button>
            <Button
              onClick={() => setYoutubeDialog(true)}
              variant="outline"
              className="gap-2"
            >
              <Link2 className="w-4 h-4" /> Add YouTube Link
            </Button>
            <Button
              onClick={() => setFolderDialog(true)}
              variant="outline"
              className="gap-2"
            >
              <FolderPlus className="w-4 h-4" /> Create Folder
            </Button>
          </div>
        </motion.div>

        {/* Videos Grid/List */}
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : videos.length === 0 && folders.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-24"
          >
            <Volume2 className="w-16 h-16 text-muted-foreground/30 mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">No videos yet</h3>
            <p className="text-muted-foreground mb-6">Upload a video, create a folder or add a YouTube link to get started</p>
            <div className="flex gap-3 justify-center">
              <Button onClick={() => setUploadDialog(true)} className="gap-2">
                <Upload className="w-4 h-4" /> Upload Video
              </Button>
              <Button onClick={() => setFolderDialog(true)} variant="outline" className="gap-2">
                <FolderPlus className="w-4 h-4" /> Create Folder
              </Button>
            </div>
          </motion.div>
        ) : (
          <AnimatePresence>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className={view === "grid" 
                ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
                : "space-y-3"
              }
            >
              {/* Folders */}
              {folders.map((folder, idx) => (
                <motion.div
                  key={folder.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  onClick={() => nav(`/videos/folder/${folder.id}`)}
                  className={view === "grid"
                    ? "group relative overflow-hidden rounded-xl border border-border/40 bg-card hover:border-primary/50 transition-all duration-300 hover:shadow-lg p-6 flex flex-col items-center justify-center min-h-40 hover:bg-accent/5 cursor-pointer"
                    : "flex items-center gap-4 p-4 rounded-lg border border-border/40 bg-card hover:bg-accent/5 transition-all text-left group relative cursor-pointer"
                  }
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => handleFolderDrop(e, folder.id)}
                >
                  <Folder className="w-12 h-12 text-primary/60" />
                  <h3 className="font-semibold text-sm text-center">{folder.name}</h3>

                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-all z-10"
                       onClick={(e) => {
                         e.stopPropagation();
                         if (confirm('Are you sure you want to delete this folder?')) {
                           deleteFolder(folder.id);
                         }
                       }}>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 hover:text-destructive">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </motion.div>
              ))}

              {/* Videos */}
              {videos.map((video, idx) => (
                <motion.div
                  key={video.id}
                  draggable
                  onDragStart={(e) => {
                    (e as unknown as React.DragEvent).dataTransfer.setData("videoId", video.id);
                  }}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className={view === "grid" 
                    ? "group relative overflow-hidden rounded-xl border border-border/40 bg-card hover:border-primary/50 transition-all duration-300 hover:shadow-lg cursor-grab active:cursor-grabbing"
                    : "flex items-center gap-4 p-4 rounded-lg border border-border/40 bg-card hover:bg-accent/5 transition-all cursor-grab active:cursor-grabbing"
                  }
                >
                  {/* Thumbnail */}
                  <div className={view === "grid" ? "relative w-full aspect-video bg-black" : "relative w-32 h-20 bg-black rounded-lg shrink-0"}>
                    {video.thumbnail_url ? (
                      <img
                        src={video.thumbnail_url}
                        alt={video.title}
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/20 to-accent/20">
                        <Play className="w-12 h-12 text-white/40" />
                      </div>
                    )}
                    
                    {/* Play button overlay */}
                    <button
                      onClick={() => setPlayingVideo(video)}
                      className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-all"
                    >
                      <Play className="w-12 h-12 text-white fill-white opacity-0 group-hover:opacity-100 transition-all transform group-hover:scale-110" />
                    </button>

                    {/* Duration badge */}
                    {video.duration && (
                      <Badge variant="secondary" className="absolute bottom-2 right-2 bg-black/70 text-white border-0">
                        {formatDuration(video.duration)}
                      </Badge>
                    )}

                    {/* YouTube badge */}
                    {video.is_youtube && (
                      <Badge variant="secondary" className="absolute top-2 left-2 bg-red-600/90 text-white border-0">
                        YouTube
                      </Badge>
                    )}
                  </div>

                  {/* Info */}
                  <div className={view === "grid" ? "p-4 w-full" : "flex-1 min-w-0"}>
                    <h3 className="font-semibold truncate hover:text-primary transition-colors cursor-pointer"
                      onClick={() => setPlayingVideo(video)}>
                      {video.title}
                    </h3>
                    {video.description && (
                      <p className={`text-sm text-muted-foreground ${view === "list" ? "truncate" : "line-clamp-2 mt-1"}`}>
                        {video.description}
                      </p>
                    )}
                    <div className={`flex gap-2 text-xs text-muted-foreground mt-2 ${view === "list" ? "hidden" : ""}`}>
                      {!video.is_youtube && video.size > 0 && (
                        <span className="flex items-center gap-1">
                          <HardDrive className="w-3 h-3" /> {formatBytes(video.size)}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {new Date(video.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className={`flex gap-1 ${view === "list" ? "" : "absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-all"}`}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleStar(video)}
                      className="h-8 w-8 p-0"
                    >
                      <Star className={`w-4 h-4 ${video.starred ? "fill-warning text-warning" : ""}`} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => deleteVideo(video.id)}
                      className="h-8 w-8 p-0 hover:text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      {/* Upload Dialog */}
      <Dialog open={uploadDialog} onOpenChange={setUploadDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Upload Video</DialogTitle>
            <DialogDescription>Upload video files from your computer</DialogDescription>
          </DialogHeader>

          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            className={`relative rounded-xl border-2 border-dashed p-12 text-center transition-all ${
              dragActive ? "border-primary bg-primary/10" : "border-border/40 hover:border-primary/50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*"
              onChange={(e) => e.target.files && handleUpload(e.target.files)}
              className="hidden"
            />

            <div className="flex flex-col items-center gap-4">
              {uploading && uploadProgress > 0 ? (
                <>
                  <Loader2 className="w-12 h-12 animate-spin text-primary" />
                  <div className="space-y-2 w-full">
                    <p className="font-semibold">{uploadProgress}%</p>
                    <Progress value={uploadProgress} className="w-full" />
                  </div>
                </>
              ) : (
                <>
                  <Upload className="w-12 h-12 text-primary/60" />
                  <div>
                    <p className="font-semibold">Drag videos here to upload</p>
                    <p className="text-sm text-muted-foreground">or click the button below</p>
                  </div>
                  <Button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    Select Files
                  </Button>
                </>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadDialog(false)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Folder Dialog */}
      <Dialog open={folderDialog} onOpenChange={setFolderDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Folder</DialogTitle>
            <DialogDescription>Create a new folder to organize your videos</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Folder Name</Label>
              <Input
                placeholder="My Videos"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createFolder()}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFolderDialog(false)}>
              Cancel
            </Button>
            <Button onClick={createFolder}>
              Create Folder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* YouTube Dialog */}
      <Dialog open={youtubeDialog} onOpenChange={setYoutubeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add YouTube Video</DialogTitle>
            <DialogDescription>Save a YouTube video link to your library</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>YouTube URL</Label>
              <Input
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Title (optional)</Label>
              <Input
                placeholder="Video title"
                value={youtubeTitle}
                onChange={(e) => setYoutubeTitle(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Description (optional)</Label>
              <Textarea
                placeholder="Add notes about this video..."
                value={youtubeDesc}
                onChange={(e) => setYoutubeDesc(e.target.value)}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setYoutubeDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleYoutubeAdd}>
              Add Video
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Video Player Dialog */}
      <Dialog open={!!playingVideo} onOpenChange={(open) => !open && setPlayingVideo(null)}>
        <DialogContent className="max-w-4xl" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{playingVideo?.title}</DialogTitle>
          </DialogHeader>

          {playingVideo && (
            <div className="space-y-4">
              {/* Player */}
              <div className="w-full bg-black rounded-lg overflow-hidden">
                {playingVideo.is_youtube && playingVideo.youtube_url ? (
                  <iframe
                    width="100%"
                    height="400"
                    src={getYoutubeEmbedUrl(playingVideo.youtube_url)}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full"
                  />
                ) : playingVideo.storage_path ? (
                  <video
                    controls
                    className="w-full h-96 bg-black"
                    src={`${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/user-files/${playingVideo.storage_path}`}
                  />
                ) : (
                  <div className="w-full h-96 flex items-center justify-center bg-gradient-to-br from-primary/20 to-accent/20">
                    <Play className="w-16 h-16 text-white/40" />
                  </div>
                )}
              </div>

              {/* Info */}
              {playingVideo.description && (
                <div className="p-4 rounded-lg bg-accent/5 border border-border/40">
                  <p className="text-sm text-muted-foreground">{playingVideo.description}</p>
                </div>
              )}

              {/* Metadata */}
              <div className="grid grid-cols-2 gap-4 text-sm">
                {!playingVideo.is_youtube && playingVideo.size > 0 && (
                  <div>
                    <p className="text-muted-foreground">File Size</p>
                    <p className="font-semibold">{formatBytes(playingVideo.size)}</p>
                  </div>
                )}
                <div>
                  <p className="text-muted-foreground">Added</p>
                  <p className="font-semibold">{new Date(playingVideo.created_at).toLocaleDateString()}</p>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
