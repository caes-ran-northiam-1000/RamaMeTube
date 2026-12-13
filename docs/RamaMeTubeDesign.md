# RamaMETube Design Document

**RamaMETube** is a personal video browsing experience with a YouTube-like interface. It replaces the file browser with a visual library. There are no channels, subscriptions, or subscriber counts. Users log in, upload their own videos to a private space on a server, and stream them from any device. Each video has a Canvas panel for notes, memos, journal entries, and photo cards.

---

## Table of Contents

1. [Concept and Principles](#1-concept-and-principles)
2. [Branding](#2-branding)
3. [System Architecture](#3-system-architecture)
4. [Screens](#4-screens)
5. [Canvas Panel](#5-canvas-panel)
6. [Server Storage Layout](#6-server-storage-layout)
7. [Login-to-Playback Flow](#7-login-to-playback-flow)
8. [Core API](#8-core-api)
9. [Efficiency](#9-efficiency)
10. [Security](#10-security)
11. [Library Features](#11-library-features)
12. [Cross-Device Sync](#12-cross-device-sync)
13. [Player Features](#13-player-features)
14. [Sharing](#14-sharing)
15. [Account, Devices and Storage](#15-account-devices-and-storage)
16. [Offline and Mobile](#16-offline-and-mobile)
17. [Reliability and Operations](#17-reliability-and-operations)
18. [Suggested Tech Stack](#18-suggested-tech-stack)
19. [Polish and Accessibility](#19-polish-and-accessibility)
20. [Build Roadmap](#20-build-roadmap)
21. [Documentation Structure](#21-documentation-structure)
22. [Implementation Status](#22-implementation-status)
23. [Current Focus](#23-current-focus)

---

## 1. Concept and Principles

- **Personal, not social:** no channels, no subscribers. It is your own library.
- **Visual browsing:** a YouTube-style grid with thumbnails, durations, and progress bars instead of a file explorer.
- **Server-hosted:** videos live on the server in each user's private storage. Nothing needs to be carried around.
- **Anywhere access:** log in from a browser, phone, or tablet and the server streams your videos efficiently.
- **Shuffle-friendly:** a random (shuffle) feed to rediscover your own videos.
- **Canvas:** every video can have attached notes, memos, journal entries, and photo cards, optionally pinned to timestamps.
- **Your data is yours:** full export and delete options.

Replaced channel-style metadata with personal-library metadata: folder paths, file size, resolution, watch progress, favorites, and watch later.

---

## 2. Branding

**Logo with play button**

```
   ____________________________
  |  ________                  |
  | |  ▶     |  RamaMETube     |
  | |________|                 |
  |____________________________|
```

**Big block banner**

```
 ____                          __  __ _____ _____     _
|  _ \ __ _ _ __ ___   __ _   |  \/  | ____|_   _|   | |__   ___
| |_) / _` | '_ ` _ \ / _` |  | |\/| |  _|   | |_   _| '_ \ / _ \
|  _ < (_| | | | | | | (_| |  | |  | | |___  | | |_| | |_) |  __/
|_| \_\__,_|_| |_| |_|\__,_|  |_|  |_|_____| |_|\__,_|_.__/ \___|
```

**Splash**

```
  .---------.
  |  ▶ ▶ ▶  |   R a m a M E T u b e
  '---------'   your videos, your way
```

---

## 3. System Architecture

```
   CLIENTS (any device, anywhere)
  +-----------+  +-----------+  +-----------+
  |  Browser  |  |  Phone    |  |  Tablet   |
  +-----+-----+  +-----+-----+  +-----+-----+
        |              |              |
        +--------------+--------------+
                       | HTTPS (TLS)
                       v
              +-------------------+
              |   API GATEWAY /   |   rate limit, auth check
              |   LOAD BALANCER   |
              +--------+----------+
                       |
        +--------------+---------------+
        v              v               v
  +-----------+  +-------------+  +-------------+
  |   AUTH    |  |  VIDEO API  |  |  CANVAS API |
  |  service  |  |  upload /   |  |  notes,     |
  |  (login,  |  |  stream /   |  |  memos,     |
  |  tokens)  |  |  shuffle    |  |  journal    |
  +-----+-----+  +------+------+  +------+------+
        |               |                |
        v               v                v
  +-----------+  +-------------+  +-------------+
  | USERS DB  |  | OBJECT      |  | METADATA DB |
  | (hashed   |  | STORAGE     |  | (titles,    |
  | passwords)|  | per-user    |  | tags, notes,|
  +-----------+  | folders     |  | watch state)|
                 +------+------+  +-------------+
                        |
                 +------+------+
                 | TRANSCODER  |  makes 360p/720p/1080p,
                 | + THUMBNAIL |  thumbnails, previews
                 | WORKER      |
                 +-------------+
```

---

## 4. Screens

### 4.1 Login

```
+------------------------------------------+
|                                          |
|              [▶] RamaMETube              |
|          your videos, anywhere           |
|                                          |
|   Email:     [ rama@example.com      ]   |
|   Password:  [ ••••••••••            ]   |
|                                          |
|   [x] Keep me signed in                  |
|                                          |
|   [          Log in            ]         |
|                                          |
|   New here?  Create account              |
|   Forgot password?                       |
+------------------------------------------+
```

### 4.2 Home (Shuffle Feed)

```
+------------------------------------------------------------+
| [▶] RamaMETube   [ Search... ]  [⬆ Upload]    (👤 Rama ▾)  |
+------------------------------------------------------------+
| Mode: ( Shuffle )  Recent  Favorites  Unwatched  Folders   |
|                                              [🔀 Reshuffle] |
+------------------------------------------------------------+
|  +----------+  +----------+  +----------+  +----------+    |
|  |    ▶     |  |    ▶     |  |    ▶     |  |    ▶     |    |
|  |     3:08 |  |    45:20 |  |     8:15 |  |  1:02:11 |    |
|  +----------+  +----------+  +----------+  +----------+    |
|  Birthday      Lecture 4     Cooking       Family Dinner   |
|                                                            |
|  +----------+  +----------+  +----------+  +----------+    |
|  |    ▶     |  |    ▶     |  |    ▶     |  |    ▶     |    |
|  +----------+  +----------+  +----------+  +----------+    |
|                                                            |
|  (scroll down loads the next 20 random videos)             |
+------------------------------------------------------------+
```

### 4.3 Library Grid (replaces the file browser)

```
+------------------------------------------------------------------+
| [▶] RamaMETube      [ Search my videos...        ] [🔍]   [⚙]    |
+------------------------------------------------------------------+
| ☰ | All | Recent | Favorites | Folders | Watch Later             |
+------------------------------------------------------------------+
|                                                                  |
|  +-------------+   +-------------+   +-------------+             |
|  |             |   |             |   |             |             |
|  |      ▶      |   |      ▶      |   |      ▶      |             |
|  |        12:34|   |         3:08|   |        1:02:11|           |
|  +-------------+   +-------------+   +-------------+             |
|  Goa Trip 2024     Birthday Party    Family Dinner               |
|  Added 2 days ago  Added 1 week ago  Added 3 weeks ago           |
|                                                                  |
|  +-------------+   +-------------+   +-------------+             |
|  |      ▶      |   |      ▶      |   |      ▶      |             |
|  |        45:20|   |         8:15|   |         5:47|             |
|  +-------------+   +-------------+   +-------------+             |
|  Lecture Notes     Cooking Clips     Hiking Day                  |
|  [▓▓▓▓░░░░] 50%    New               [▓▓░░░░░░] 25%              |
+------------------------------------------------------------------+
```

### 4.4 Folder-Aware Sidebar Layout

```
+----------------+-----------------------------------------------+
| ▶ RamaMETube   | [ Search...                              ] 🔍 |
+----------------+-----------------------------------------------+
| 🏠 Home        |  Continue watching                            |
| 🕒 Recent      |  [▶ Lecture 50%] [▶ Hiking 25%] [▶ Movie 80%] |
| ★ Favorites    |                                               |
| ⏱ Watch Later  |  All videos                                   |
|                |  [▶ ] [▶ ] [▶ ] [▶ ]                          |
| COLLECTIONS    |  [▶ ] [▶ ] [▶ ] [▶ ]                          |
|  📁 Trips      |                                               |
|  📁 Family     |                                               |
|  📁 Learning   |                                               |
+----------------+-----------------------------------------------+
```

### 4.5 Upload Page

```
+------------------------------------------------------------+
| [▶] RamaMETube   [ Search... ]  [⬆ Upload]    (👤 Rama ▾)  |
+------------------------------------------------------------+
|  Upload videos                                             |
|  +------------------------------------------------------+  |
|  |                                                      |  |
|  |        Drag & drop videos here, or [ Browse ]        |  |
|  |                                                      |  |
|  +------------------------------------------------------+  |
|                                                            |
|  Goa_Trip.mp4       1.2 GB  [▓▓▓▓▓▓▓▓░░] 80%  ⏸ ✕         |
|  Birthday.mov     640 MB  [▓▓▓░░░░░░░] 30%  ⏸ ✕           |
|  Lecture.mkv      2.1 GB  Queued                           |
|                                                            |
|  Resumable: if your connection drops, it continues         |
|  from the last uploaded chunk.                             |
|                                                            |
|  After upload:  Processing... → Thumbnail ✔ → 720p ✔       |
|  Storage used:  [▓▓▓▓░░░░░░░░] 12.4 GB of 50 GB           |
+------------------------------------------------------------+
```

### 4.6 Player Page

```
+------------------------------------------------------+  +--------------+
|                                                      |  | Up next      |
|                                                      |  | ------------ |
|                         ▶                            |  | [▶] Clip 1   |
|                                                      |  |     4:12     |
|                                                      |  | [▶] Clip 2   |
|  ▶  ────●─────────────────────  12:34 / 45:20  ⛶    |  |     9:30     |
|        ▲ ▲     ▲                (note markers)       |  | [▶] Clip 3   |
+------------------------------------------------------+  |     2:45     |
 Goa Trip 2024                                            +--------------+
 📁 /Videos/Trips  ·  1.2 GB  ·  1080p
 [★ Favorite]  [+ Watch Later]  [✎ Rename]  [🗑 Remove]
+---------------------------------------------------------------------+
| ✦ CANVAS  (see section 5)                                           |
+---------------------------------------------------------------------+
```

### 4.7 Mobile Layout

```
+------------------------+
| ▶ RamaMETube   🔍  ⚙   |
+------------------------+
| All|Recent|Fav|Folders |
+------------------------+
| +--------------------+ |
| |         ▶          | |
| |             12:34  | |
| +--------------------+ |
| Goa Trip 2024          |
| 2 days ago · 1.2 GB    |
|                        |
| +--------------------+ |
| |         ▶          | |
| |              3:08  | |
| +--------------------+ |
| Birthday Party         |
+------------------------+
| 🏠   🕒   ★   📁       |
+------------------------+
```

---

## 5. Canvas Panel

A panel below the video description where users create artefacts (notes, memos, journal entries, photo cards, and more) attached to the video.

### 5.1 Canvas Layout

```
+---------------------------------------------------------------------+
| ✦ CANVAS                    [ + Note ] [ + Memo ] [ + Journal ]     |
|                             [ + Photo Card ] [ + Checklist ] [ ⋯ ]  |
+---------------------------------------------------------------------+
| Tabs: [ All ] [ Notes ] [ Memos ] [ Journal ] [ Photos ]   🔍 ⊞ ☰   |
+---------------------------------------------------------------------+
|                                                                     |
|  +----------------+  +----------------+  +----------------------+   |
|  | 📝 NOTE        |  | 📌 MEMO        |  | 📔 JOURNAL           |   |
|  | ⏱ 02:15  [↗]   |  | Remind: share  |  | Dec 13, 2026         |   |
|  |                |  | with family    |  | "Felt so peaceful    |   |
|  | Sunset at      |  |                |  |  at the beach..."    |   |
|  | Palolem beach  |  | ☐ Upload clip  |  |                      |   |
|  |                |  | ☑ Pick music   |  | Mood: 😊             |   |
|  | #goa #sunset   |  |                |  | ⏱ 12:34  [↗]         |   |
|  +----------------+  +----------------+  +----------------------+   |
|                                                                     |
|  +----------------+  +----------------+  +----------------------+   |
|  | 🖼 PHOTO CARD  |  | 📝 NOTE        |  |                      |   |
|  | +------------+ |  | ⏱ 31:40  [↗]   |  |    +  Add new        |   |
|  | | [ image ]  | |  |                |  |    artefact          |   |
|  | +------------+ |  | Best street    |  |                      |   |
|  | "Beach day"    |  | food stop      |  |   (drag & drop       |   |
|  | ⏱ 08:02  [↗]   |  |                |  |    files here)       |   |
|  +----------------+  +----------------+  +----------------------+   |
|                                                                     |
+---------------------------------------------------------------------+
```

### 5.2 Quick-Add Note Editor

```
+---------------------------------------------------+
| 📝 New Note                              [ ✕ ]    |
+---------------------------------------------------+
| Title: [ Sunset at Palolem beach              ]   |
|                                                   |
| ⏱ Attach to moment: [ 12:34 ]  [ Use current ]    |
|                                                   |
| B  I  U  •  ☐  🔗  🖼  😊                         |
| +-----------------------------------------------+ |
| | Write here...                                 | |
| |                                               | |
| +-----------------------------------------------+ |
| Tags: [ #goa ] [ #sunset ] [ + ]                  |
| Color: (●) (●) (●) (●)        [ Cancel ] [ Save ] |
+---------------------------------------------------+
```

### 5.3 Photo Card Creator

```
+---------------------------------------------------+
| 🖼 New Photo Card                         [ ✕ ]   |
+---------------------------------------------------+
| Source: (●) Capture frame at 12:34                |
|         ( ) Upload image                          |
|                                                   |
|   +-------------------------------------------+   |
|   |                                           |   |
|   |            [ frame preview ]              |   |
|   |                                           |   |
|   +-------------------------------------------+   |
|   Caption: [ Beach day                      ]     |
|   Frame:   [Polaroid] [Film] [Plain] [Postcard]   |
|                                                   |
|   [ Cancel ]                  [ Save to canvas ]  |
+---------------------------------------------------+
```

### 5.4 Canvas Behavior

- Every artefact can carry a timestamp. Clicking `[↗]` seeks the player to that moment.
- Note markers (▲) appear on the progress bar so you can see where notes sit.
- Artefact types: **Note**, **Memo** (checklists and reminders), **Journal** (dated, with mood), **Photo Card** (captured frame or uploaded image), plus room under `⋯` for voice note, link, or sketch.
- Cards can be dragged to rearrange, filtered by tab, and searched.
- Canvas extras: export a video's notes as PDF or Markdown, and a "journal timeline" view across all videos.

---

## 6. Server Storage Layout

Each user gets a unique, private storage location.

```
/storage
  └── users
       ├── u_7f3a91/              <- Rama (unique, private ID)
       │    ├── videos/
       │    │    ├── v_001/
       │    │    │    ├── original.mp4
       │    │    │    ├── 360p/  (chunks + playlist)
       │    │    │    ├── 720p/
       │    │    │    ├── 1080p/
       │    │    │    ├── thumb.jpg
       │    │    │    └── preview.webm   (hover preview)
       │    │    └── v_002/ ...
       │    ├── canvas/
       │    │    ├── notes.json
       │    │    ├── journal.json
       │    │    └── photocards/  (captured frames, uploads)
       │    └── meta.json
       └── u_c92e04/              <- another user, fully isolated
```

---

## 7. Login-to-Playback Flow

```
 Client                         Server
   |   POST /login (email,pw)     |
   |----------------------------->|  verify hash
   |   token (access + refresh)   |
   |<-----------------------------|
   |                              |
   |   GET /feed?mode=shuffle     |  token -> user_id -> only that
   |----------------------------->|  user's library is queried
   |   20 video cards + thumbs    |
   |<-----------------------------|
   |                              |
   |   GET /stream/v_001 (Range)  |  signed, short-lived URL
   |----------------------------->|
   |   first chunks (fast start)  |
   |<-----------------------------|
   |   next chunks as you watch   |  adaptive quality
   |<-----------------------------|
```

---

## 8. Core API

```
POST  /auth/register          create account + user storage folder
POST  /auth/login             returns access + refresh tokens
POST  /auth/logout

POST  /videos/upload/init     start a chunked upload
PUT   /videos/upload/{id}     send one chunk (resumable)
POST  /videos/upload/{id}/done

GET   /feed?mode=shuffle&seed=8431&page=1   random but stable paging
GET   /videos/{id}/stream     HLS playlist or byte-range stream
GET   /videos/{id}/thumb

GET/POST/PUT/DELETE  /videos/{id}/canvas    notes, memos, journal, photo cards
```

---

## 9. Efficiency

- **Chunked, resumable uploads:** large files survive dropped connections.
- **Transcoding to multiple qualities (HLS):** the client picks 360p on mobile data and 1080p on Wi-Fi, switching automatically.
- **Range requests:** playback starts after the first few seconds of data, and seeking jumps straight to that part of the file.
- **Thumbnails and hover previews:** the feed loads small images, not videos.
- **Seeded shuffle with pagination:** the server shuffles with a seed, so "random" stays consistent while scrolling, with no repeats or skips. Reshuffle picks a new seed.
- **Lazy loading and caching:** only visible cards load, and a CDN or cache serves popular chunks faster.

---

## 10. Security

- Passwords hashed with argon2 or bcrypt, never stored in plain text.
- Every request is checked against the token's user ID, so users can only access their own folder.
- Stream URLs are signed and expire quickly, so links can't be shared or guessed.
- HTTPS everywhere, plus optional storage encryption at rest.
- Optional TOTP two-factor authentication.
- Virus and format validation on upload, with per-user quotas and rate limits.

---

## 11. Library Features

```
+------------------------------------------------------------+
| Library tools                                              |
+------------------------------------------------------------+
| 🔎 Search covers: titles, tags, notes, journal text,       |
|    and auto-generated transcripts ("find where I said X")  |
| 🏷 Auto-tags: date, location (EXIF/GPS), duration, faces*  |
| 📚 Collections: manual playlists + smart ones              |
|    e.g. "Unwatched > 10 min", "Trips 2024"                 |
| ♻ Duplicate finder: same file uploaded twice (hash check)  |
| 🗑 Trash: deleted items kept 30 days, then purged           |
+------------------------------------------------------------+
  * optional, off by default for privacy
```

---

## 12. Cross-Device Sync

```
 Phone: watching Goa Trip at 12:34
        |  progress saved every 10s to server
        v
 Laptop: Home shows  "Continue watching: Goa Trip 12:34 [▶ Resume]"
```

Watch progress, favorites, watch later, and canvas notes all live on the server, so every device sees the same state.

---

## 13. Player Features

```
 ▶ ──────●─────────  12:34 / 45:20   1x ▾  CC  ⚙  ⧉  ⛶
                                     |    |   |  |
                    speed 0.5-2x ----+    |   |  +-- picture-in-picture
                    subtitles/captions ---+   +----- quality: Auto/360/720/1080
```

- Keyboard shortcuts: space, J/K/L, arrows, M, F.
- Double-tap to skip on mobile.
- Loop-section tool for studying lectures.
- Note markers on the progress bar.

---

## 14. Sharing

Private sharing is optional and off by default.

```
+--------------------------------------------+
| Share "Goa Trip 2024"                      |
+--------------------------------------------+
| Link:  https://ramame.tube/s/x8Kq2...      |
| Expires:  ( ) 1 day (●) 7 days ( ) Never   |
| Password: [ ••••••     ] (optional)        |
| Allow download: [ ]    Include notes: [ ]  |
| [ Copy link ]              [ Revoke ]      |
+--------------------------------------------+
```

---

## 15. Account, Devices and Storage

```
+--------------------------------------------------+
| Settings                                         |
+--------------------------------------------------+
| Profile | Security | Storage | Playback | Theme  |
+--------------------------------------------------+
| SECURITY                                         |
|  Two-factor auth ........ [ON]                   |
|  Signed-in devices:                              |
|   • Chrome / Windows  (this device)              |
|   • iPhone            last seen 2h ago  [Sign out]|
|   [ Sign out everywhere ]                        |
|                                                  |
| STORAGE                                          |
|  [▓▓▓▓▓░░░░░░░] 12.4 / 50 GB                     |
|  Originals 9.1 GB | Transcodes 3.0 GB | Canvas 0.3 GB|
|  [ Delete transcodes to free space ]             |
|  [ Export everything (zip) ]  [ Delete account ] |
+--------------------------------------------------+
```

Users should always be able to take their data out (export) and remove it (delete account).

---

## 16. Offline and Mobile

- PWA install, so it works like an app from the home screen.
- "Download for offline" per video on the phone, with a storage limit setting.
- Upload from the phone's camera roll, with optional auto-backup on Wi-Fi only.

---

## 17. Reliability and Operations

```
 Uploads --> Queue --> Transcoder workers (scale up/down)
                          |
 Object storage --> daily backup --> second region/disk
 Monitoring: upload failures, transcode time, disk usage, errors
 Per-user quotas + rate limits, virus/format validation on upload
```

---

## 18. Suggested Tech Stack

```
Frontend : React or Svelte + hls.js (PWA)
Backend  : Node (NestJS/Express) or Python (FastAPI)
Auth     : JWT access + refresh tokens, argon2, optional TOTP 2FA
Storage  : S3-compatible (MinIO for self-hosting) + CDN
Database : PostgreSQL (users, metadata, canvas) + Redis (cache, queue)
Video    : FFmpeg workers -> HLS (360p/720p/1080p) + thumbnails
Deploy   : Docker Compose to start, Kubernetes if it grows
```

---

## 19. Polish and Accessibility

- Dark and light themes, plus a "theater" mode that dims everything except the player.
- Accessibility: captions, keyboard navigation, screen-reader labels, high contrast.
- Empty states and onboarding ("Upload your first video").

---

## 20. Build Roadmap

```
Phase 1 (MVP)    : register/login, chunked upload, HLS playback,
                   grid + shuffle feed, thumbnails
Phase 2          : canvas (notes, memos, journal, photo cards),
                   resume across devices, search, collections
Phase 3          : sharing links, 2FA, device management, trash,
                   storage manager, export
Phase 4          : PWA/offline, camera-roll backup, transcripts,
                   smart collections, duplicate finder
```

**Top three most valuable additions:** resume across devices, search across notes and transcripts, and export and delete-my-data. Together they make RamaMETube feel like a personal archive rather than just a video host.

---

## 21. Documentation Structure

This design document is the high-level conceptual reference. For detailed implementation documentation, see:

- **Phase 1: Local Development** - Architecture, API spec, database schema, and UI mockups for building and testing locally
- **Phase 2: Future Deployment** - Production deployment guide and security considerations

Both phases are organized in the `docs/` folder.

## 22. Implementation Status

Many of the items mentioned in "Open Questions and Next Steps" have been addressed:

- **"Randomly" interpretation:** Confirmed as seeded shuffle feed with stable pagination (see architecture.md)
- **Platform:** Web-first with PWA support for mobile/desktop
- **Hosting:** Docker Compose for local development, with paths to cloud object storage for production
- **Database schema:** Complete PostgreSQL schema with all tables and relationships (see database-schema.md)
- **Full API spec:** Complete OpenAPI specification with all endpoints (see api-spec.yaml)
- **Clickable HTML mockup:** Interactive mockup with login, upload, shuffle feed, and canvas (see mockups/index.html)

## 23. Current Focus

The project is currently focused on **local development and testing** on a single machine. Use `make env` and `make dev` to start the full stack locally. Production deployment details are documented in the future-deployment section for when you're ready to host it.
