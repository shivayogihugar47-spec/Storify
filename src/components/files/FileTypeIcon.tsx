import { FileText, FileImage, FileVideo, FileAudio, FileArchive, File as FileIcon, FileType } from "lucide-react";
import { fileIcon } from "@/lib/storage";

const map: Record<string, React.ElementType> = {
  image: FileImage, video: FileVideo, music: FileAudio,
  pdf: FileType, text: FileText, archive: FileArchive, file: FileIcon,
};

const colorMap: Record<string, string> = {
  image: "text-emerald-600",
  video: "text-rose-600",
  music: "text-fuchsia-600",
  pdf: "text-orange-600",
  text: "text-sky-600",
  archive: "text-amber-600",
  file: "text-muted-foreground",
};

// Soft gradient backgrounds tuned per file type — matches the icon color
const tintMap: Record<string, string> = {
  image: "bg-gradient-to-br from-emerald-50 to-emerald-100/60 ring-emerald-200/50",
  video: "bg-gradient-to-br from-rose-50 to-rose-100/60 ring-rose-200/50",
  music: "bg-gradient-to-br from-fuchsia-50 to-fuchsia-100/60 ring-fuchsia-200/50",
  pdf: "bg-gradient-to-br from-orange-50 to-orange-100/60 ring-orange-200/50",
  text: "bg-gradient-to-br from-sky-50 to-sky-100/60 ring-sky-200/50",
  archive: "bg-gradient-to-br from-amber-50 to-amber-100/60 ring-amber-200/50",
  file: "bg-gradient-to-br from-muted to-muted/40 ring-border",
};

export function FileTypeIcon({ mime, name, className = "w-5 h-5" }: { mime?: string | null; name?: string; className?: string }) {
  const t = fileIcon(mime, name);
  const Cmp = map[t] ?? FileIcon;
  return <Cmp className={`${className} ${colorMap[t]}`} strokeWidth={1.75} />;
}

export function fileTint(mime?: string | null, name?: string): string {
  const t = fileIcon(mime, name);
  return tintMap[t] ?? tintMap.file;
}

export function fileKind(mime?: string | null, name?: string): string {
  return fileIcon(mime, name);
}
