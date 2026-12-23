# User guide

## First run

1. Start `LVT.exe`.
2. Press **Add folder** and pick the folder that contains your lesson videos.
   The folder is added to the library and an `lvt_data` folder is created inside it the first time something is saved.
3. Click the course card to open it.

## Watching

- Click a lesson in the right-hand list.
- The player resumes from where you stopped.
- A lesson is marked watched automatically near the end, or press **Mark watched**.
- Use the speed selector for 0.5x-2x.
- **Reset** clears the progress of the current lesson (with undo).

## Notes

Open the **Notes** tab on the right:

- Write a note and press **Save note** (or `Ctrl+Enter`).
- Formatting: `**bold**`, `*italic*`, `` `code` ``, `- list`, `#tag`, `[12:34]` timestamp.
- The time chip inserts the current video time.
- Switch between **This lesson** and **All lessons**.
- Filter by tag or search text.
- `★` pins a note, `✎` edits it, `✕` deletes it.
- **Export** downloads the visible notes as Markdown.
- Drafts are saved automatically, so switching lessons does not lose text.

## Lesson note

Under the player you can keep one short note per lesson. It is saved as a note and is shown under the lesson title in the list, the continue card and the player. Press the pencil icon to edit it; clearing it deletes it.

## Library

- Right-click a course card: open, reveal in Explorer, remove from library.
- Drag a card onto another to reorder the library.
- Removing a course never deletes your files.

## Keyboard

| Key | Action |
|---|---|
| `Space` / `K` | Play / pause |
| `←` `→` | Seek 5 s (with `Shift`: 30 s) |
| `J` / `L` | Seek 10 s |
| `↑` / `↓` | Volume |
| `M` | Mute |
| `F` | Fullscreen |
| `0`-`9` | Jump to 0-90 % |
| `N` / `P` | Next / previous lesson |
| `E` | Mark watched |
| `B` | Bookmark |
| `T` | New note at the current moment |
| `Ctrl+B` / `Ctrl+I` | Bold / italic in the note editor |
| `Ctrl+Enter` | Save note |
| `[` / `]` | Speed down / up |
| `/` | Search lessons |
| `Backspace` | Back to library |
| `?` | Shortcut sheet |
| `Esc` | Close an overlay |

## Backup

- Settings (gear) -> **Export progress & notes**, or **Import backup**.
- The backup includes progress, notes and lesson titles for the current course.

## Where data lives

```
<course folder>\lvt_data\   progress, notes, titles, thumbnails
data\library.json           list of courses (next to LVT.exe)
```

## Troubleshooting

- **Video does not play**: the format may be unsupported by WebView2. `H.264 + AAC` in MP4 is safest.
- **No thumbnails / no video at all**: install `ffmpeg` and make sure it is on `PATH`.
- **Port in use**: the app automatically tries the next port from 4318.
- **Folder missing**: the course path is stored; connect the drive again or remove the course from the library.
