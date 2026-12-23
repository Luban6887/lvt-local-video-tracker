# LVT - Local Video Tracker

A fast, fully offline desktop app for studying local video courses - built as a native Windows app in Rust with an embedded HTML/CSS/JS interface (WebView2).

It turns any folder of lesson videos into a structured course with progress tracking, rich notes, tags and a YouTube-style layout. No account, no cloud, no internet at runtime.

## Features

- **Course library** - add any folder of videos; grid of courses with per-course progress, notes count and last-watched time.
- **Lesson player** - resume where you left off, completion tracking, watched/unwatched, reset with undo, speed control, keyboard shortcuts.
- **Rich notes** - markdown-style notes (`**bold**`, `*italic*`, `` `code` ``, `- lists`), `#tags`, tag filters, search, pin, edit, per-lesson and all-lessons views, Markdown export.
- **Draft autosave** - notes survive switching lessons.
- **Lesson metadata** - rename a lesson, one editable lesson note per video shown under the title everywhere.
- **Thumbnails** - generated locally with ffmpeg and cached.
- **Keyboard first** - `Space/K` play, arrows seek, `J/L`, `N/P`, `E` watched, `B` bookmark, `T` note, `[ ]` speed, `/` search, `?` shortcut sheet, `Backspace` back.
- **Folder tools** - right-click context menu (open, reveal in Explorer, remove), drag to reorder, native folder picker.
- **Backup** - export / import progress, notes and titles per course.

## Architecture

```
native/
  Cargo.toml
  src/
    main.rs      native window (tao + wry / WebView2)
    server.rs    local HTTP server in Rust (API, media streaming, thumbnails)
  ui/
    index.html   embedded UI
    style.css
    app.js
```

The Rust binary starts a tiny HTTP server on `127.0.0.1` and opens a native WebView2 window pointing at it. The UI is embedded into the executable at compile time, so the result is a single portable `.exe` (~1 MB).

## Data layout

```
LVT.exe
data/library.json          app-level list of course folders

<course folder>/
  lessons...
  lvt_data/
    progress.json
    notes.json
    titles.json
    thumbs/
```

Study data lives with the course folder, so moving a folder keeps everything.

## Build

Requires Rust (MSVC toolchain) and WebView2 runtime (preinstalled on Windows 10/11).

```
cargo build --release --manifest-path native/Cargo.toml
```

The executable is `native/target/release/lvt.exe`. Video playback and thumbnails use the system `ffmpeg`/`ffprobe`.

## Run

Double-click `LVT.exe`, or:

```
cargo run --manifest-path native/Cargo.toml
```
