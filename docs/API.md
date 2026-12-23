# HTTP API

Base URL: `http://127.0.0.1:4318` (the port may increment if busy).

All JSON bodies are UTF-8. `POST` routes require `Content-Type: application/json`.

## Library

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/library` | - | `{ folders: [CourseCard] }` |
| POST | `/api/folders` | `{ path }` | library view |
| POST | `/api/folders/pick` | `{}` | `{ path }` from the native folder picker |
| POST | `/api/folders/order` | `{ folders: [path...] }` | library view in the new order |
| DELETE | `/api/folders` | `?folder=` | library view |
| POST | `/api/reveal` | `{ path }` | `{ ok, path }` - opens Explorer |

`CourseCard`:

```json
{ "path": "D:\\Courses\\PLC", "name": "PLC", "exists": true,
  "videoCount": 26, "done": 7, "pct": 27, "lastWatched": 1798040129573, "noteCount": 12 }
```

## Course

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/course` | `?folder=` | `{ folder, name, videos, progress, notes, titles }` |
| POST | `/api/scan` | `{ folder }` | `{ videos }` |

`video`:

```json
{ "id": "1. BC.mp4", "name": "1  BC", "ext": "mp4", "size": 146099535, "playable": true }
```

## Progress

| Method | Path | Body |
|---|---|---|
| POST | `/api/progress` | `{ folder, id, position, duration, completed }` |
| POST | `/api/progress/reset` | `{ folder, id }` |

## Notes

| Method | Path | Body / query |
|---|---|---|
| POST | `/api/notes` | `{ folder, videoId, time, text, kind }` |
| POST | `/api/notes/update` | `{ folder, id, text?, time?, pinned? }` |
| POST | `/api/lesson-note` | `{ folder, videoId, text, time }` - upserts one note per video |
| DELETE | `/api/notes` | `?folder=&id=` |

## Titles

| Method | Path | Body |
|---|---|---|
| POST | `/api/title` | `{ folder, id, title }` - empty title resets |

## Backup

| Method | Path | Body / query |
|---|---|---|
| GET | `/api/export` | `?folder=` - downloads `lvt-backup.json` |
| POST | `/api/import` | `{ folder, data }` |
| POST | `/api/open-data` | `{ folder }` - opens `lvt_data` in Explorer |

## Media

| Method | Path | Query |
|---|---|---|
| GET / HEAD | `/media` | `?folder=&file=` - supports `Range` |
| GET | `/thumb` | `?folder=&file=` - JPEG thumbnail |

## Errors

Errors are JSON: `{ "error": "message" }` with status `400`, `403`, `404`, `415` or `500`.
