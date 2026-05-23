# Video Storage Feature Guide

## Overview
The new Video Gallery section allows you to create a personal video library by uploading videos or saving YouTube links. All videos are beautifully organized and can be viewed directly in the app.

## Features

### 📤 Upload Videos
- **Drag & Drop**: Simply drag video files to upload
- **Multiple Uploads**: Upload multiple videos at once
- **Progress Tracking**: See upload progress in real-time
- **Supported Formats**: MP4, WebM, Ogg, MKV, and other standard video formats

### 🔗 YouTube Integration
- **Save Links**: Add YouTube videos to your library using video URLs
- **Metadata**: Automatically fetches video thumbnails
- **Descriptions**: Add custom notes about YouTube videos
- **No Storage**: YouTube links don't consume your storage quota

### 🎬 Video Player
- **Built-in Player**: Watch videos directly in the app
- **YouTube Support**: Play YouTube videos embedded
- **Video Controls**: Standard playback controls (play, pause, volume, etc.)
- **Fullscreen Mode**: Watch in fullscreen for better experience

### 📊 Statistics Dashboard
The dashboard shows:
- **Total Videos**: Total number of videos in your library
- **Uploaded vs YouTube**: Breakdown of uploaded files vs saved links
- **Total Duration**: Combined playback time of all videos
- **Storage Used**: Total storage space used by uploaded videos

### 🌟 Video Management
- **Star Videos**: Mark important videos as favorites
- **Delete Videos**: Remove videos from your library
- **View Toggle**: Switch between Grid and List views
- **Auto Sorting**: Latest videos appear first

## How to Use

### Uploading a Video
1. Click the **"Upload Video"** button
2. Either:
   - Drag video files into the upload area
   - Click "Select Files" and choose videos
3. Wait for upload to complete
4. Your video appears in the gallery

### Saving a YouTube Video
1. Click **"Add YouTube Link"** button
2. Paste the YouTube URL (e.g., `https://www.youtube.com/watch?v=...`)
3. Optionally add a title and description
4. Click "Add Video"
5. The video thumbnail appears immediately

### Watching a Video
1. Click the play button on any video thumbnail
2. The video player opens in a modal
3. Use standard video controls to play/pause
4. Close when done

### Organizing Videos
- **Grid View**: Better for visual browsing
- **List View**: Better for reading details
- **Favorites**: Star videos to mark them as important
- **Sorting**: Automatically sorted by newest first

## Database Schema

### Videos Table
```sql
CREATE TABLE public.videos (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL,
  folder_id UUID, -- for future folder organization
  title TEXT NOT NULL,
  description TEXT,
  mime_type TEXT, -- e.g., "video/mp4"
  size BIGINT, -- file size in bytes
  duration INT, -- video length in seconds
  storage_path TEXT, -- path in storage bucket (for uploaded files)
  youtube_url TEXT, -- full YouTube URL (for YouTube links)
  thumbnail_url TEXT, -- thumbnail image URL
  is_youtube BOOLEAN, -- true if YouTube link, false if uploaded
  starred BOOLEAN,
  deleted_at TIMESTAMPTZ, -- soft delete
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

### Video Access Table
```sql
CREATE TABLE public.video_access (
  id UUID PRIMARY KEY,
  video_id UUID NOT NULL,
  owner_id UUID NOT NULL,
  accessed_at TIMESTAMPTZ
);
```

## Storage Limits
- **Storage Quota**: 5GB total per user
- **YouTube Videos**: Don't count toward quota
- **Uploaded Videos**: Count toward quota

## Technical Details

### File Upload Process
1. Video is uploaded to Supabase Storage (`user-files` bucket)
2. File path is stored: `videos/{user_id}/{timestamp}_{filename}`
3. Metadata is saved to the `videos` table
4. Progress is tracked and displayed to user

### YouTube Integration
1. Extract video ID from YouTube URL
2. Fetch thumbnail from `https://img.youtube.com/vi/{videoId}/0.jpg`
3. Store full URL for later playback
4. Embed video using YouTube iframe player

### Security
- Row Level Security (RLS) ensures users can only access their own videos
- Videos are stored in user-specific directories
- No public access without explicit sharing (future feature)

## Future Enhancements
- 📁 Video Collections/Folders
- 🔗 Video Sharing with expiry dates
- 🏷️ Tags and categories
- 📈 View analytics and statistics
- ✂️ Video trimming and editing
- 📝 Video transcripts and subtitles
- 🔍 Full-text search across videos

## Troubleshooting

### Upload Fails
- Check file size (ensure it's not too large)
- Verify video format is supported
- Check storage quota
- Try uploading to the app directly

### YouTube Link Won't Work
- Ensure URL is a valid YouTube link
- Try copying from YouTube's share button
- Check that video is public (not private)

### Video Won't Play
- For uploaded videos: Check file format support
- For YouTube: Ensure video is not region-blocked
- Try refreshing the page

## Tips for Best Experience
1. ✨ Use Grid view for visual browsing
2. ⭐ Star your favorite videos for quick access
3. 📝 Add descriptions to YouTube links for better organization
4. 🎯 Upload videos in common formats (MP4, WebM)
5. 💾 Keep an eye on storage quota for large video collections

---

**Enjoy your personal video library! 🎬**
