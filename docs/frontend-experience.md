# Frontend experience and design system

RamaMeTube's frontend is designed as a calm, personal video workspace rather than a generic admin console. The visual system should feel warm, focused and responsive while keeping media controls and navigation predictable.

## Visual foundations

The source tokens live in `src/styles/themes.css`:

- `--bg`: application canvas.
- `--surface` and `--surface-raised`: cards, menus and dialogs.
- `--surface-soft`: selected and low-emphasis surfaces.
- `--text` and `--muted`: primary and secondary text.
- `--accent`, `--accent-strong`, and `--accent-soft`: brand actions, focus states and selected navigation.
- `--border`, `--focus`, `--success`, `--warning`, and `--danger`: state and accessibility tokens.
- `--shadow-soft`, `--shadow-card`, and the radius variables: depth and shape.

Add or adjust tokens before introducing one-off colours. Both explicit Light/Dark preferences and the System preference must continue to work. Avoid using accent colour for long body copy or large areas of text.

The stylesheet order in `src/main.tsx` is intentional: theme tokens first, reusable base and desktop layout next, then `styles/polish.css` and `styles/player-polish.css` as the final visual layers. When changing layout primitives, check the desktop, tablet and mobile breakpoints.

## Experience patterns

### Navigation and quick actions

The desktop sidebar groups Workspace, Manage and Personalise destinations. On narrow screens, the bottom navigation takes over. Keep both routes in sync when adding a primary destination.

Quick Actions is opened with **Command/Control + K** or **/** outside a text field. It supports text filtering, arrow-key navigation, Enter to select and Escape to close. Add new global actions to `components/layout/CommandPalette.tsx` rather than adding unrelated global key handlers.

### Home

Home prioritises the personal library, Continue Watching, and a clear discovery mode. Keep empty, offline, loading and failure states useful. Do not make the decorative hero art a dependency for navigation or core actions.

### Search

Search spans titles, tags, notes, journal entries and transcripts. Search scopes must remain addressable in the URL. Recent searches are optional conveniences: the page should remain usable when history is disabled or unavailable.

### Library

The library has both grid and compact list views. Both views should preserve the same folder selection, loading, error, empty and pagination behavior. Do not add a client-only sort or filter that appears authoritative if the API does not support it.

### Playback

The player prefers HLS.js where supported and falls back to native HLS playback where available. Fatal network and decoder faults have a bounded recovery budget; a restored network connection triggers a reconnect attempt. Autoplay denial is a recoverable notice, not a stream failure. The player also publishes track metadata, play/pause, seeking and position to the operating-system Media Session API when the browser supports it. Media-session handlers must remain stable during ordinary playback-time updates and be cleared when the active video changes or the player unmounts.

Keep the player keyboard shortcuts discoverable and consistent: **Space/K** toggles playback, **Left/Right** seeks five seconds, **J/L** seeks ten seconds, **M** toggles mute and **F** requests fullscreen. Keep focusable controls available even when system media controls are supported.

### Upload

The upload queue must retain its recovery semantics. Browser-local IndexedDB is best-effort storage and not a cloud backup. Keep the reselect-original-file path visible when the browser cannot restore a stored file. Do not imply that the browser will keep a background upload running after a tab is closed.

## Interaction and accessibility

- Use semantic buttons for actions and links for navigation.
- Every icon-only control needs an accessible name; decorative icons should be hidden from assistive technology.
- Keep visible keyboard focus. Do not remove outlines without providing an equivalent.
- Respect `prefers-reduced-motion`; animation must never convey essential state by itself.
- Keep keyboard shortcuts away from text inputs, textareas, selects and contenteditable regions.
- Ensure dialogs have a name, use `aria-modal`, close on Escape and do not close when the user interacts inside the dialog.
- Use `role="status"` for non-urgent progress and `role="alert"` for actionable failures.
- On narrow screens, avoid horizontal scrolling, preserve touch-sized targets and keep the main action visible.

## Frontend validation

From `frontend/`:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Add regression tests for new navigation behavior, URL state, keyboard interactions, and any change to uploads or playback. For substantial layout changes, review at 1440px, 1024px, 768px and 390px widths in both Light and Dark modes.


## Personal recommendations

The home page includes a recommendation shelf backed by the private `GET /recommendations` endpoint. Suggestions use tags on the account's own favourite and watched videos as transparent interest signals; completed or previously watched videos are excluded. Accounts without enough signals receive a recent-items fallback. This is local, explainable ranking and does not send viewing history to a third-party recommendation service.


## Bulk library actions

Library multi-select supports up to 100 videos per operation. Updates are scoped to the signed-in user's live videos and applied in one database transaction. Available actions include favourite status, Watch later, folder movement and tag replacement. Bulk changes do not delete originals or bypass the trash workflow.


## Persistent playback queue

The Up Next queue is stored locally using the app's guarded local-storage adapter. Queue order survives page refreshes and app restarts on the same browser profile. Clearing site data or using a different browser/device clears that local queue; it is not synchronised to the server. Queue items continue to be consumed by the existing end-of-playback flow.


## Transcript chapters

The watch page can show suggested chapter stops generated from transcript timing. The current chaptering heuristic uses longer silences and long section intervals, with a short transcript excerpt as the label. It does not claim semantic understanding or modify the source transcript. Each suggestion is a direct seek action; transcript text search remains separately available.


## Metadata suggestions

The video editor can suggest tags from the same account's existing tag vocabulary. Ranking uses shared folder membership and overlapping title/description/filename terms; suggestions are optional and require an explicit click to add. No content is sent to an external AI service and no metadata is changed until the user saves the editor.


## Offline progress sync

The app shell is cached independently from private API responses and media streams. Playback updates queue locally by video and retain only the latest position. Multiple reconnect/manual sync triggers are coalesced into one in-flight pass; newer progress captured while a request is underway is not discarded. The shell displays queued updates and offers a manual retry while online. This does not make original video files available offline.


## Pale-blue navigation and input surfaces

The side navigation panel, top search field, full Search-page input surface and project-location address display use the shared `--panel-bg` token: `rgb(233, 243, 253)` (hex `#E9F3FD`). The panel text and border tokens remain dark/high-contrast and are intentionally consistent in both light and dark themes so this user-selected pale-blue surface is retained.


## Upload scheduling and priority

Uploads are scheduled in the order shown in the queue with at most two files uploading concurrently. Each file retains bounded chunk concurrency. Queued and paused files can be reordered to change which starts next; active uploads are not interrupted by reordering. Pause all and Resume available operate on all files whose original is available in the current browser session. Files missing from IndexedDB still require the original file to be reselected.


## Storage insight

Settings displays the quota total, original-video bytes, generated rendition bytes, and an "other / in progress" remainder derived from the account quota counter. It also shows remaining quota, the maximum size allowed for a single upload and a high-usage warning. Clearing generated files removes streaming renditions only; it does not remove original uploads.


## Account security activity

Settings lists account-scoped security events such as sign-ins, failed sign-ins, password changes, two-factor changes and device revocations. The API returns only an event identifier, action key and timestamp. It deliberately omits IP addresses, user-agent strings, session identifiers, tokens and the underlying audit metadata.


## System diagnostics

The authenticated `GET /system/diagnostics` endpoint reports status-only checks for API, database, Redis task broker, Celery worker and media storage. Network operations use short timeouts and failures are represented as unavailable rather than exposing internal exception messages. Settings can refresh the check on demand. This is an operational snapshot, not a monitoring replacement or a guarantee that a background task will finish.


## Pale-blue navigation and input surfaces

The desktop sidebar, top search bar, Search-page input, and Control Center project-path address display use the requested pale blue `rgb(233, 243, 253)` (`#E9F3FD`). Dark blue text and borders preserve legibility, and the active navigation accent remains distinct.
