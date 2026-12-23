# Architecture

LVT is a single Rust executable that combines a native window and a small local web server.

```
┌───────────────────────────────────────────────┐
│ lvt.exe                                       │
│                                               │
│  main.rs  ── tao event loop ── wry window      │
│                 (WebView2)                    │
│                    │ http://127.0.0.1:4318    │
│                    ▼                          │
│  server.rs ── TcpListener ── thread per conn   │
│     │                                         │
│     ├── static UI (embedded with include_str!) │
│     ├── /api/*   JSON over files in lvt_data   │
│     ├── /media   video with HTTP Range         │
│     └── /thumb   ffmpeg frame → cached JPEG    │
└───────────────────────────────────────────────┘
```

## Layers

| Layer | File | Responsibility |
|---|---|---|
| Window | `src/main.rs` | Creates the tao window + wry WebView2, resolves the data root, draws the app icon |
| HTTP | `src/server.rs` | Request parsing, routing, static files, JSON API, media streaming |
| UI | `ui/` | Single page app: library, course view, player, notes |

## Data flow

1. The UI calls the JSON API with `fetch`.
2. The server reads and writes JSON files with an in-process mutex around every read-modify-write, so concurrent requests cannot lose updates.
3. Writes are atomic: write `*.json.tmp`, then rename.
4. Course data lives in `<course>/lvt_data/`; app config in `data/library.json` next to the executable.

## Concurrency

- One thread accepts connections, one thread per connection.
- Long operations (folder scan, thumbnail extraction) run inside their connection thread.
- Shared state is limited to the library file and the per-file write lock.

## Security

- Server binds to `127.0.0.1` only.
- Every path is checked to stay inside its base folder (case-insensitive on Windows).
- Mutating routes require `Content-Type: application/json` and reject foreign `Origin` headers (CSRF guard).
- The UI never injects user text as HTML: lesson names, notes and tags are set with `textContent`.

## Media streaming

`/media` implements HTTP Range (206) with open-ended, suffix and bounded ranges, falls back to a full 200 response for unsupported Range syntax, and returns 416 only for unsatisfiable ranges. Streams are piped in 64 KB chunks and the file handle is released when the connection closes.

## Thumbnails

`/thumb` extracts a frame with ffmpeg (`-ss 15`, fallback `0`), scales it to 320 px wide, caches it as JPEG in `lvt_data/thumbs/`, and serves it with a one-day cache header.
