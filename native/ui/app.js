'use strict';

const $ = (id) => document.getElementById(id);

/* ---------- elements ---------- */
const libraryView = $('libraryView');
const courseView = $('courseView');
const folderGrid = $('folderGrid');
const libraryEmpty = $('libraryEmpty');
const addFolderBtn = $('addFolderBtn');

const backBtn = $('backBtn');
const courseNameEl = $('courseName');
const coursePathEl = $('coursePath');
const overallRing = $('overallRing');
const overallPctEl = $('overallPct');
const overallLabelEl = $('overallLabel');
const overallSubEl = $('overallSub');
const searchEl = $('search');
const scanBtn = $('scanBtn');
const exportBtn = $('exportBtn');
const importBtn = $('importBtn');
const importFile = $('importFile');
const helpBtn = $('helpBtn');

const videoEl = $('video');
const playlistEl = $('playlist');
const filtersEl = $('filters');
const countAllEl = $('countAll');
const continueCard = $('continueCard');
const continueName = $('continueName');
const continueComment = $('continueComment');
const continueBar = $('continueBar');
const continueMeta = $('continueMeta');
const playerShell = $('playerShell');
const playerEmpty = $('playerEmpty');
const playerTop = $('playerTop');
const playerTitleEl = $('playerTitle');
const playerCommentEl = $('playerComment');
const volBadge = $('volBadge');
const nextOverlay = $('nextOverlay');
const nextNameEl = $('nextName');
const nextCommentEl = $('nextComment');
const nextPlayBtn = $('nextPlay');

const lessonTitleEl = $('lessonTitle');
const lessonCommentEl = $('lessonComment');
const renameBtn = $('renameBtn');
const lessonMetaEl = $('lessonMeta');
const speedEl = $('speed');
const markBtn = $('markBtn');
const resetBtn = $('resetBtn');

const noteScopeEl = $('noteScope');
const notesSearchEl = $('notesSearch');
const exportNotesBtn = $('exportNotesBtn');
const tagFiltersEl = $('tagFilters');
const noteForm = $('noteForm');
const noteInput = $('noteInput');
const noteAddBtn = $('noteAdd');
const insertTimeBtn = $('insertTimeBtn');
const noteEditingEl = $('noteEditing');
const cancelEditBtn = $('cancelEditBtn');
const notesListEl = $('notesList');
const mdToolbar = document.querySelector('.md-toolbar');
const sideTabsEl = $('sideTabs');
const videosPane = $('videosPane');
const notesPane = $('notesPane');
const sideVideoCountEl = $('sideVideoCount');
const sideNoteCountEl = $('sideNoteCount');
const settingsBtn = $('settingsBtn');
const settingsMenu = $('settingsMenu');
const openDataBtn = $('openDataBtn');
const commentForm = $('commentForm');
const commentInput = $('commentInput');
const commentView = $('commentView');
const commentTextEl = $('commentText');
const commentMetaEl = $('commentMeta');
const editCommentBtn = $('editCommentBtn');
const commentCountEl = $('commentCount');

const toastEl = $('toast');
const folderModal = $('folderModal');
const folderPathInput = $('folderPathInput');
const folderError = $('folderError');
const browseFolderBtn = $('browseFolderBtn');
const confirmFolderBtn = $('confirmFolderBtn');
const helpModal = $('helpModal');

/* ---------- state ---------- */
const state = {
  folders: [],
  course: null,
  currentId: null,
  filter: 'all',
  query: '',
  noteScope: 'lesson',
  noteQuery: '',
  tagFilter: null,
  editingNoteId: null,
  editingTime: null,
  pendingNoteTime: null,
  manualUnmark: new Set(),
  suppressed: new Set(),
};

let lastSave = 0;
let saveChain = Promise.resolve();
let nextTimer = null;
let nextTarget = null;
let toastTimer = null;
let volTimer = null;

/* ---------- helpers ---------- */
function fmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function parseTs(text) {
  const parts = String(text).split(':').map((n) => parseInt(n, 10) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function mb(bytes) {
  return `${Math.max(1, Math.round((Number(bytes) || 0) / 1048576))} MB`;
}

function relTime(ts) {
  if (!ts) return 'never watched';
  const diff = Date.now() - ts;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
  return new Date(ts).toLocaleDateString();
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

function toast(message, action) {
  toastEl.textContent = '';
  const span = document.createElement('span');
  span.textContent = message;
  toastEl.append(span);
  if (action) {
    const btn = document.createElement('button');
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      toastEl.hidden = true;
      action.run();
    });
    toastEl.append(btn);
  }
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, action ? 6500 : 3200);
}

function progressOf(id) {
  return (state.course && state.course.progress[id]) || {};
}

function pctOf(id) {
  const p = progressOf(id);
  if (p.completed) return 100;
  if (p.duration) return Math.max(0, Math.min(100, ((p.position || 0) / p.duration) * 100));
  return 0;
}

function showView(view) {
  libraryView.hidden = view !== 'library';
  courseView.hidden = view !== 'course';
  const el = view === 'library' ? libraryView : courseView;
  el.classList.remove('view-enter');
  void el.offsetWidth;
  el.classList.add('view-enter');
}

function displayName(v) {
  if (!v) return '';
  const custom = state.course && state.course.titles ? state.course.titles[v.id] : null;
  return custom || v.name;
}

function displayNameForId(id) {
  const v = state.course && state.course.videos.find((x) => x.id === id);
  return v ? displayName(v) : id;
}

function showSide(name) {
  sideTabsEl.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.side === name));
  videosPane.hidden = name !== 'videos';
  notesPane.hidden = name !== 'notes';
}

/* ---------- library ---------- */
async function openLibrary() {
  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();
  state.course = null;
  state.currentId = null;
  try {
    const data = await api('/api/library');
    state.folders = data.folders;
    renderLibrary();
    showView('library');
  } catch (err) {
    toast(`Library failed: ${err.message}`);
  }
}

function renderLibrary() {
  folderGrid.textContent = '';
  libraryEmpty.hidden = state.folders.length > 0;
  folderGrid.hidden = state.folders.length === 0;

  for (const f of state.folders) {
    const card = document.createElement('div');
    card.className = `folder-card${f.exists ? '' : ' missing'}`;
    card.tabIndex = 0;
    card.dataset.path = f.path;
    card.draggable = true;
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', f.path);
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-over');
      const from = e.dataTransfer.getData('text/plain');
      if (from && from !== f.path) reorderFolders(from, f.path);
    });

    const top = document.createElement('div');
    top.className = 'folder-card-top';
    const icon = document.createElement('span');
    icon.className = 'folder-icon';
    icon.textContent = '▶';
    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = f.name;
    const p = document.createElement('small');
    p.textContent = f.path;
    info.append(name, p);
    const remove = document.createElement('button');
    remove.className = 'folder-remove';
    remove.title = 'Remove from library';
    remove.textContent = '✕';
    remove.addEventListener('click', (e) => {
      e.stopPropagation();
      removeFolder(f);
    });
    top.append(icon, info, remove);

    const bar = document.createElement('div');
    bar.className = 'folder-bar';
    const fill = document.createElement('i');
    fill.style.width = `${f.pct}%`;
    bar.append(fill);

    const stats = document.createElement('div');
    stats.className = 'folder-stats';
    const strong = document.createElement('strong');
    strong.textContent = f.exists ? `${f.videoCount} lessons` : 'folder missing';
    const dot = document.createElement('span');
    dot.textContent = '·';
    const d = document.createElement('span');
    d.textContent = f.exists ? `${f.done} done · ${f.noteCount || 0} notes` : 'move it back or remove it';
    stats.append(strong, dot, d);

    const foot = document.createElement('div');
    foot.className = 'folder-foot';
    const last = document.createElement('span');
    last.textContent = f.exists ? relTime(f.lastWatched) : 'not available';
    const pct = document.createElement('span');
    pct.className = 'folder-pct';
    pct.textContent = f.exists ? `${f.pct}%` : '—';
    foot.append(last, pct);

    card.append(top, bar, stats, foot);
    card.addEventListener('click', () => {
      if (!f.exists) return toast('This folder no longer exists');
      openCourse(f.path);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && f.exists) openCourse(f.path);
    });
    folderGrid.append(card);
  }
}

async function removeFolder(f) {
  if (!window.confirm(`Remove "${f.name}" from the library?\nYour files are not deleted.`)) return;
  try {
    const data = await api(`/api/folders?folder=${encodeURIComponent(f.path)}`, { method: 'DELETE' });
    state.folders = data.folders;
    renderLibrary();
    toast('Folder removed');
  } catch (err) {
    toast(err.message);
  }
}

async function reorderFolders(fromPath, toPath) {
  const list = state.folders.map((f) => f.path);
  const from = list.indexOf(fromPath);
  const to = list.indexOf(toPath);
  if (from < 0 || to < 0) return;
  list.splice(to, 0, list.splice(from, 1)[0]);
  try {
    const data = await api('/api/folders/order', { method: 'POST', body: { folders: list } });
    state.folders = data.folders;
    renderLibrary();
    toast('Order saved');
  } catch (err) {
    toast(err.message);
  }
}

let ctxMenu = null;
function closeCtxMenu() {
  if (ctxMenu) {
    ctxMenu.remove();
    ctxMenu = null;
  }
}

function openFolderMenu(x, y, f) {
  closeCtxMenu();
  ctxMenu = document.createElement('div');
  ctxMenu.className = 'ctx-menu';
  ctxMenu.style.left = `${x}px`;
  ctxMenu.style.top = `${y}px`;
  const item = (label, fn, danger) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (danger) b.className = 'danger';
    b.addEventListener('click', () => {
      closeCtxMenu();
      fn();
    });
    ctxMenu.append(b);
  };
  item('Open course', () => (f.exists ? openCourse(f.path) : toast('Folder missing')));
  item('Reveal in Explorer', () =>
    api('/api/reveal', { method: 'POST', body: { path: f.path } }).catch((e) => toast(e.message))
  );
  item('Remove from library', () => removeFolder(f), true);
  document.body.append(ctxMenu);
  const onKey = (ev) => {
    if (ev.key === 'Escape') {
      closeCtxMenu();
      document.removeEventListener('keydown', onKey);
    }
  };
  document.addEventListener('keydown', onKey);
  const onDown = (ev) => {
    if (!ctxMenu || !ctxMenu.contains(ev.target)) {
      closeCtxMenu();
      document.removeEventListener('mousedown', onDown);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', onDown), 0);
}

folderGrid.addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.folder-card');
  if (!card) return;
  const f = state.folders.find((x) => x.path === card.dataset.path);
  if (!f) return;
  e.preventDefault();
  openFolderMenu(e.clientX, e.clientY, f);
});
document.addEventListener('scroll', closeCtxMenu, true);

function openFolderModal() {
  folderError.textContent = '';
  folderPathInput.value = '';
  folderModal.hidden = false;
  setTimeout(() => folderPathInput.focus(), 30);
}

async function pickFolder() {
  try {
    browseFolderBtn.disabled = true;
    const res = await api('/api/folders/pick', { method: 'POST', body: {} });
    if (res.path) {
      folderPathInput.value = res.path;
      folderError.textContent = '';
    }
  } catch (err) {
    folderError.textContent = err.message;
  } finally {
    browseFolderBtn.disabled = false;
  }
}

async function addFolder() {
  const p = folderPathInput.value.trim();
  if (!p) {
    folderError.textContent = 'Enter or browse a folder first';
    return;
  }
  try {
    confirmFolderBtn.disabled = true;
    const data = await api('/api/folders', { method: 'POST', body: { path: p } });
    state.folders = data.folders;
    folderModal.hidden = true;
    renderLibrary();
    toast('Folder added');
  } catch (err) {
    folderError.textContent = err.message;
  } finally {
    confirmFolderBtn.disabled = false;
  }
}

/* ---------- course ---------- */
async function openCourse(folder) {
  try {
    const data = await api(`/api/course?folder=${encodeURIComponent(folder)}`);
    state.course = data;
    state.currentId = null;
    state.query = '';
    state.filter = 'all';
    state.noteScope = 'lesson';
    state.noteQuery = '';
    state.tagFilter = null;
    state.editingNoteId = null;
    state.pendingNoteTime = null;
    state.manualUnmark.clear();
    state.suppressed.clear();
    lastSave = 0;
    searchEl.value = '';
    notesSearchEl.value = '';
    noteInput.value = '';
    resetEditor();
    document.querySelectorAll('.chip[data-filter]').forEach((c) => c.classList.toggle('active', c.dataset.filter === 'all'));
    document.querySelectorAll('#noteScope .tab').forEach((t) => t.classList.toggle('active', t.dataset.scope === 'lesson'));
    showSide('videos');
    courseNameEl.textContent = data.name;
    coursePathEl.textContent = data.folder;
    showView('course');
    renderCourse();
    const last = lastWatched();
    if (last) selectVideo(last.v.id, false);
    else if (data.videos.length) selectVideo(data.videos[0].id, false);
  } catch (err) {
    toast(`Could not open course: ${err.message}`);
  }
}

function renderCourse() {
  countAllEl.textContent = state.course.videos.length;
  renderList();
  renderOverall();
  renderContinue();
  renderLesson();
  renderNotes();
  renderComments();
}

function filteredVideos() {
  const q = state.query.trim().toLowerCase();
  return state.course.videos.filter((v) => {
    const p = progressOf(v.id);
    if (state.filter === 'done' && !p.completed) return false;
    if (state.filter === 'progress' && !(p.position > 0 && !p.completed)) return false;
    if (q && !`${v.name} ${v.id}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderList() {
  playlistEl.textContent = '';
  if (!state.course) return;
  if (sideVideoCountEl) sideVideoCountEl.textContent = state.course.videos.length;
  const items = filteredVideos();
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty-list';
    if (!state.course.videos.length) {
      const s = document.createElement('strong');
      s.textContent = 'No videos found';
      li.append(s, document.createTextNode('Press Scan, or check the folder path.'));
    } else {
      li.textContent = 'Nothing matches this filter.';
    }
    playlistEl.append(li);
    return;
  }

  items.forEach((v) => {
    const p = progressOf(v.id);
    const li = document.createElement('li');
    li.className = `lesson${v.id === state.currentId ? ' active' : ''}${p.completed ? ' done' : ''}`;
    li.dataset.id = v.id;
    li.tabIndex = 0;
    li.title = v.name;

    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    const ph = document.createElement('span');
    ph.className = 'thumb-ph';
    ph.textContent = '▶';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.src = `/thumb?folder=${encodeURIComponent(state.course.folder)}&file=${encodeURIComponent(v.id)}`;
    img.addEventListener('error', () => {
      img.remove();
      thumb.classList.add('no-thumb');
    });
    thumb.append(ph, img);
    if (p.duration) {
      const dur = document.createElement('span');
      dur.className = 'thumb-dur';
      dur.textContent = fmt(p.duration);
      thumb.append(dur);
    }
    const tbar = document.createElement('span');
    tbar.className = 'thumb-bar';
    const tfill = document.createElement('i');
    tfill.style.width = `${pctOf(v.id)}%`;
    tbar.append(tfill);
    thumb.append(tbar);
    if (p.completed) {
      const done = document.createElement('span');
      done.className = 'thumb-done';
      done.textContent = '✓';
      thumb.append(done);
    }

    const body = document.createElement('div');
    body.className = 'lesson-body';
    const name = document.createElement('div');
    name.className = 'lesson-name';
    name.textContent = displayName(v);
    const sub = document.createElement('div');
    sub.className = 'lesson-sub';
    fillSub(sub, v);
    body.append(name);
    const note = lessonNoteFor(v.id);
    if (note) {
      const c = document.createElement('div');
      c.className = 'lesson-comment';
      c.textContent = note.text;
      body.append(c);
    }
    body.append(sub);

    li.append(thumb, body);
    playlistEl.append(li);
  });
}

function rowSub(v) {
  const p = progressOf(v.id);
  if (p.completed) return 'Watched';
  if (p.duration) return `${Math.round(pctOf(v.id))}% · ${fmt(Math.max(0, p.duration - (p.position || 0)))} left`;
  return `${mb(v.size)} · not started`;
}

function fillSub(el, v) {
  el.textContent = rowSub(v);
  if (!v.playable) {
    const warn = document.createElement('span');
    warn.className = 'badge-warn';
    warn.textContent = 'maybe unsupported';
    el.append(document.createTextNode(' '), warn);
  }
}

function updateRow(id) {
  const li = playlistEl.querySelector(`.lesson[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  const v = state.course.videos.find((x) => x.id === id);
  const p = progressOf(id);
  li.classList.toggle('done', !!p.completed);
  li.classList.toggle('active', id === state.currentId);
  const fill = li.querySelector('.thumb-bar i');
  if (fill) fill.style.width = `${pctOf(id)}%`;
  const sub = li.querySelector('.lesson-sub');
  if (sub && v) fillSub(sub, v);
  const note = lessonNoteFor(id);
  let cm = li.querySelector('.lesson-comment');
  if (note) {
    if (!cm) {
      cm = document.createElement('div');
      cm.className = 'lesson-comment';
      if (sub) sub.before(cm);
      else li.querySelector('.lesson-body').append(cm);
    }
    cm.textContent = note.text;
  } else if (cm) {
    cm.remove();
  }
  const thumb = li.querySelector('.thumb');
  if (thumb) {
    let done = thumb.querySelector('.thumb-done');
    if (p.completed && !done) {
      done = document.createElement('span');
      done.className = 'thumb-done';
      done.textContent = '✓';
      thumb.append(done);
    } else if (!p.completed && done) {
      done.remove();
    }
    let dur = thumb.querySelector('.thumb-dur');
    if (p.duration) {
      if (!dur) {
        dur = document.createElement('span');
        dur.className = 'thumb-dur';
        thumb.append(dur);
      }
      dur.textContent = fmt(p.duration);
    }
  }
}

function overallStats() {
  if (!state.course) return { pct: 0, done: 0, total: 0, watched: 0 };
  let sum = 0;
  let done = 0;
  let watched = 0;
  state.course.videos.forEach((v) => {
    const p = progressOf(v.id);
    sum += pctOf(v.id);
    if (p.completed) {
      done += 1;
      watched += p.duration || 0;
    } else {
      watched += p.position || 0;
    }
  });
  return {
    pct: state.course.videos.length ? Math.round(sum / state.course.videos.length) : 0,
    done,
    total: state.course.videos.length,
    watched,
  };
}

function renderOverall() {
  const s = overallStats();
  overallRing.style.setProperty('--p', s.pct);
  overallPctEl.textContent = `${s.pct}%`;
  overallLabelEl.textContent = `${s.done} / ${s.total} done`;
  overallSubEl.textContent = s.watched ? `${(s.watched / 3600).toFixed(1)}h watched` : 'Start your first lesson';
}

function lastWatched() {
  if (!state.course) return null;
  return state.course.videos
    .map((v) => ({ v, p: progressOf(v.id) }))
    .filter((x) => x.p && x.p.position > 3 && !x.p.completed)
    .sort((a, b) => (b.p.updatedAt || 0) - (a.p.updatedAt || 0))[0];
}

function renderContinue() {
  const item = lastWatched();
  if (!item) {
    continueCard.hidden = true;
    return;
  }
  continueCard.hidden = false;
  continueName.textContent = displayName(item.v);
  const note = lessonNoteFor(item.v.id);
  continueComment.hidden = !note;
  continueComment.textContent = note ? note.text : '';
  continueBar.style.width = `${pctOf(item.v.id)}%`;
  const left = item.p.duration ? fmt(Math.max(0, item.p.duration - item.p.position)) : '';
  continueMeta.textContent = `${Math.round(pctOf(item.v.id))}%${left ? ` · ${left} left` : ''} · resume`;
}

function renderLesson() {
  const v = state.course && state.course.videos.find((x) => x.id === state.currentId);
  if (!v) {
    lessonTitleEl.textContent = 'No lesson selected';
    lessonMetaEl.textContent = 'Choose a video to start tracking';
    markBtn.disabled = true;
    resetBtn.disabled = true;
    markBtn.classList.remove('done');
    markBtn.querySelector('span').textContent = 'Mark watched';
    lessonCommentEl.hidden = true;
    renameBtn.disabled = true;
    playerCommentEl.hidden = true;
    playerTop.hidden = true;
    return;
  }
  const p = progressOf(v.id);
  lessonTitleEl.textContent = displayName(v);
  const note = lessonNoteFor(v.id);
  lessonCommentEl.hidden = !note;
  lessonCommentEl.textContent = note ? note.text : '';
  renameBtn.disabled = false;
  const bits = [v.ext.toUpperCase(), mb(v.size)];
  if (p.duration) bits.push(fmt(p.duration));
  if (p.position && !p.completed) bits.push(`at ${fmt(p.position)}`);
  if (p.completed) bits.push('watched');
  if (!v.playable) bits.push('browser may not support this format');
  lessonMetaEl.textContent = bits.join(' · ');
  markBtn.disabled = false;
  resetBtn.disabled = false;
  markBtn.classList.toggle('done', !!p.completed);
  markBtn.querySelector('span').textContent = p.completed ? 'Watched' : 'Mark watched';
  playerTitleEl.textContent = displayName(v);
  playerCommentEl.hidden = !note;
  playerCommentEl.textContent = note ? note.text : '';
  playerTop.hidden = false;
}

/* ---------- rich notes ---------- */
const INLINE_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|#[\w-]+|\[\d{1,2}:\d{2}(?::\d{2})?\])/g;

function appendInline(parent, text) {
  let last = 0;
  for (const m of String(text).matchAll(INLINE_RE)) {
    if (m.index > last) parent.append(document.createTextNode(text.slice(last, m.index)));
    const tok = m[0];
    if (tok.startsWith('**')) {
      const el = document.createElement('strong');
      el.textContent = tok.slice(2, -2);
      parent.append(el);
    } else if (tok.startsWith('`')) {
      const el = document.createElement('code');
      el.textContent = tok.slice(1, -1);
      parent.append(el);
    } else if (tok.startsWith('#')) {
      const el = document.createElement('span');
      el.className = 'tag';
      el.textContent = tok;
      parent.append(el);
    } else if (tok.startsWith('[')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ts-link';
      btn.textContent = tok.slice(1, -1);
      btn.title = 'Jump to this moment';
      btn.addEventListener('click', () => seekTo(parseTs(tok.slice(1, -1))));
      parent.append(btn);
    } else {
      const el = document.createElement('em');
      el.textContent = tok.slice(1, -1);
      parent.append(el);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}

function renderNoteBody(container, text) {
  container.textContent = '';
  let list = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      list = null;
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!list) {
        list = document.createElement('ul');
        list.className = 'note-bullets';
        container.append(list);
      }
      const li = document.createElement('li');
      appendInline(li, bullet[1]);
      list.append(li);
      continue;
    }
    list = null;
    const p = document.createElement('p');
    appendInline(p, line);
    container.append(p);
  }
}

function noteTags(note) {
  return [...new Set([...String(note.text || '').matchAll(/#([\w-]+)/g)].map((m) => `#${m[1]}`))];
}

function allNotes() {
  return state.course ? Object.values(state.course.notes) : [];
}

function visibleNotes() {
  const q = state.noteQuery.trim().toLowerCase();
  const videoName = (id) => displayNameForId(id);
  return allNotes().filter((n) => {
    if (state.noteScope === 'lesson' && n.videoId !== state.currentId) return false;
    if (state.tagFilter && !noteTags(n).includes(state.tagFilter)) return false;
    if (q) {
      const hay = `${n.text} ${videoName(n.videoId)} ${noteTags(n).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortNotes(notes) {
  const order = (id) => state.course.videos.findIndex((v) => v.id === id);
  return notes.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    if (a.videoId !== b.videoId && state.noteScope === 'course') return order(a.videoId) - order(b.videoId);
    return a.time - b.time || a.createdAt - b.createdAt;
  });
}

function renderNotes() {
  if (!state.course) return;
  notesListEl.textContent = '';

  const tags = new Set();
  allNotes().forEach((n) => noteTags(n).forEach((t) => tags.add(t)));
  tagFiltersEl.textContent = '';
  if (tags.size) {
    const all = document.createElement('button');
    all.className = `tag-pill${state.tagFilter === null ? ' active' : ''}`;
    all.textContent = 'All tags';
    all.addEventListener('click', () => { state.tagFilter = null; renderNotes(); });
    tagFiltersEl.append(all);
    for (const tag of [...tags].sort()) {
      const b = document.createElement('button');
      b.className = `tag-pill${state.tagFilter === tag ? ' active' : ''}`;
      b.textContent = tag;
      b.addEventListener('click', () => {
        state.tagFilter = state.tagFilter === tag ? null : tag;
        renderNotes();
      });
      tagFiltersEl.append(b);
    }
  }

  const notes = sortNotes(visibleNotes());
  if (sideNoteCountEl) sideNoteCountEl.textContent = notes.length;
  if (!notes.length) {
    const li = document.createElement('li');
    li.className = 'notes-empty';
    li.textContent = state.noteQuery || state.tagFilter
      ? 'No notes match this filter.'
      : state.noteScope === 'course'
        ? 'No notes in this course yet.'
        : 'No notes for this lesson yet. Press T while watching or write above.';
    notesListEl.append(li);
    return;
  }

  for (const n of notes) {
    const li = document.createElement('li');
    li.className = `note${n.kind === 'bookmark' ? ' boom' : ''}${n.pinned ? ' pinned' : ''}`;
    li.dataset.id = n.id;

    const head = document.createElement('div');
    head.className = 'note-head';

    const time = document.createElement('button');
    time.type = 'button';
    time.className = 'note-time';
    time.textContent = fmt(n.time);
    time.title = `Jump to ${fmt(n.time)}`;
    time.addEventListener('click', () => seekTo(n.time));
    head.append(time);

    if (state.noteScope === 'course') {
      const vn = document.createElement('button');
      vn.type = 'button';
      vn.className = 'note-video';
      const v = state.course.videos.find((x) => x.id === n.videoId);
      vn.textContent = v ? displayName(v) : n.videoId;
      vn.addEventListener('click', () => {
        selectVideo(n.videoId);
        seekTo(n.time);
      });
      head.append(vn);
    }

    for (const tag of noteTags(n)) {
      const t = document.createElement('span');
      t.className = 'tag';
      t.textContent = tag;
      head.append(t);
    }

    if (n.kind === 'lesson') {
      const b = document.createElement('span');
      b.className = 'note-kind';
      b.textContent = 'lesson note';
      head.append(b);
    }

    const spacer = document.createElement('span');
    spacer.className = 'toolbar-spacer';
    head.append(spacer);

    const actions = document.createElement('div');
    actions.className = 'note-actions';

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = `note-act${n.pinned ? ' on' : ''}`;
    pin.title = n.pinned ? 'Unpin' : 'Pin to top';
    pin.textContent = '★';
    pin.addEventListener('click', () => togglePin(n));
    actions.append(pin);

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'note-act';
    edit.title = 'Edit note';
    edit.textContent = '✎';
    edit.addEventListener('click', () => startEditNote(n));
    actions.append(edit);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'note-act del';
    del.title = 'Delete note';
    del.textContent = '✕';
    del.addEventListener('click', () => deleteNote(n.id));
    actions.append(del);

    head.append(actions);

    const body = document.createElement('div');
    body.className = 'note-body';
    renderNoteBody(body, n.text);

    li.append(head, body);
    notesListEl.append(li);
  }
}

async function saveNote() {
  if (!state.currentId && !state.editingNoteId) {
    toast('Select a lesson first');
    return;
  }
  const text = noteInput.value.trim();
  if (!text) {
    noteInput.focus();
    return;
  }
  try {
    let savedId = null;
    if (state.editingNoteId) {
      const res = await api('/api/notes/update', {
        method: 'POST',
        body: { folder: state.course.folder, id: state.editingNoteId, text, pinned: state.course.notes[state.editingNoteId]?.pinned },
      });
      state.course.notes[res.note.id] = res.note;
      savedId = res.note.id;
      toast('Note updated');
    } else {
      const time = state.pendingNoteTime !== null ? state.pendingNoteTime : videoEl.currentTime || 0;
      const res = await api('/api/notes', {
        method: 'POST',
        body: { folder: state.course.folder, videoId: state.currentId, time, text, kind: 'note' },
      });
      state.course.notes[res.note.id] = res.note;
      savedId = res.note.id;
      toast('Note saved');
    }
    noteInput.value = '';
    resetEditor();
    localStorage.removeItem(`lvt.draft.${state.course.folder}.${savedId || state.currentId}`);
    renderNotes();
    renderComments();
    if (savedId) {
      const el = notesListEl.querySelector(`.note[data-id="${CSS.escape(savedId)}"]`);
      if (el) {
        el.classList.add('new');
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  } catch (err) {
    toast(err.message);
  }
}

function resetEditor() {
  state.editingNoteId = null;
  state.editingTime = null;
  state.pendingNoteTime = null;
  noteEditingEl.textContent = '';
  cancelEditBtn.hidden = true;
  noteAddBtn.textContent = 'Save note';
  noteInput.value = '';
  updateTimeChip();
}

function startEditNote(n) {
  showSide('notes');
  state.editingNoteId = n.id;
  state.editingTime = n.time;
  noteInput.value = n.text;
  noteEditingEl.textContent = `Editing note · ${fmt(n.time)}`;
  cancelEditBtn.hidden = false;
  noteAddBtn.textContent = 'Update note';
  noteInput.focus();
  noteInput.setSelectionRange(noteInput.value.length, noteInput.value.length);
  updateTimeChip();
}

async function togglePin(n) {
  try {
    const res = await api('/api/notes/update', {
      method: 'POST',
      body: { folder: state.course.folder, id: n.id, pinned: !n.pinned },
    });
    state.course.notes[n.id] = res.note;
    renderNotes();
    renderComments();
  } catch (err) {
    toast(err.message);
  }
}

async function deleteNote(id) {
  const backup = state.course.notes[id];
  delete state.course.notes[id];
  if (state.editingNoteId === id) resetEditor();
  renderNotes();
  renderComments();
  try {
    await api(`/api/notes?folder=${encodeURIComponent(state.course.folder)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    if (backup) state.course.notes[id] = backup;
    renderNotes();
    toast('Could not delete note');
  }
}

async function addBookmark() {
  if (!state.currentId) return;
  const time = videoEl.currentTime || 0;
  try {
    const res = await api('/api/notes', {
      method: 'POST',
      body: { folder: state.course.folder, videoId: state.currentId, time, text: 'Bookmark', kind: 'bookmark' },
    });
    state.course.notes[res.note.id] = res.note;
    renderNotes();
    toast(`Bookmark at ${fmt(time)}`);
  } catch (err) {
    toast(err.message);
  }
}

function exportNotesMarkdown() {
  const notes = sortNotes(visibleNotes());
  if (!notes.length) {
    toast('No notes to export');
    return;
  }
  const lines = [`# Notes · ${state.course.name}`, ''];
  let lastVideo = null;
  for (const n of notes) {
    if (n.videoId !== lastVideo) {
      lastVideo = n.videoId;
      const v = state.course.videos.find((x) => x.id === n.videoId);
      lines.push(`## ${v ? displayName(v) : n.videoId}`, '');
    }
    lines.push(`### ${fmt(n.time)}${n.kind === 'bookmark' ? ' (bookmark)' : ''}${n.pinned ? ' ★' : ''}`);
    lines.push(n.text, '');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${state.course.name.replace(/[^\w-]+/g, '_')}-notes.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Notes exported');
}

/* ---------- lesson note (one per video, stored as a note) ---------- */
function lessonNoteFor(id) {
  if (!state.course || !id) return null;
  return Object.values(state.course.notes).find((n) => n.videoId === id && n.kind === 'lesson') || null;
}

function renderComments() {
  const note = lessonNoteFor(state.currentId);
  commentView.hidden = !note;
  commentForm.hidden = !!note;
  commentCountEl.textContent = note ? 'saved' : '';
  if (note) {
    commentTextEl.textContent = note.text;
    commentMetaEl.textContent = `saved ${relTime(note.updatedAt || note.createdAt)}`;
  } else {
    commentInput.value = '';
  }
  if (state.currentId) {
    updateRow(state.currentId);
    renderLesson();
  }
}

/* ---------- editor toolbar ---------- */
function wrapSelection(before, after = before) {
  const start = noteInput.selectionStart;
  const end = noteInput.selectionEnd;
  const value = noteInput.value;
  noteInput.value = value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end);
  noteInput.focus();
  noteInput.selectionStart = start + before.length;
  noteInput.selectionEnd = end + before.length;
}

function prefixLines(prefix) {
  const start = noteInput.selectionStart;
  const end = noteInput.selectionEnd;
  const value = noteInput.value;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const block = value.slice(lineStart, end);
  const replaced = block.split('\n').map((l) => (l.startsWith(prefix) ? l : prefix + l)).join('\n');
  noteInput.value = value.slice(0, lineStart) + replaced + value.slice(end);
  noteInput.focus();
  noteInput.selectionStart = lineStart;
  noteInput.selectionEnd = lineStart + replaced.length;
}

function insertTimestamp() {
  const t = state.editingNoteId && state.editingTime !== null ? state.editingTime : videoEl.currentTime || 0;
  const stamp = `[${fmt(t)}] `;
  const start = noteInput.selectionStart;
  const end = noteInput.selectionEnd;
  noteInput.value = noteInput.value.slice(0, start) + stamp + noteInput.value.slice(end);
  noteInput.focus();
  noteInput.selectionStart = noteInput.selectionEnd = start + stamp.length;
}

function updateTimeChip() {
  const t = state.editingNoteId && state.editingTime !== null ? state.editingTime : state.pendingNoteTime !== null ? state.pendingNoteTime : videoEl.currentTime || 0;
  insertTimeBtn.textContent = fmt(t);
}

/* ---------- playback ---------- */
function selectVideo(id, autoplay = true) {
  const item = state.course && state.course.videos.find((v) => v.id === id);
  if (!item) return;
  if (state.currentId === id) {
    if (!autoplay) return;
    if (videoEl.ended) {
      videoEl.currentTime = 0;
      videoEl.play().catch(() => {});
    } else if (videoEl.paused) {
      videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
    }
    return;
  }
  saveProgress(true);
  cancelNext();
  const prevId = state.currentId;
  state.currentId = id;
  state.suppressed.delete(id);
  state.pendingNoteTime = null;
  resetEditor();
  noteInput.value = localStorage.getItem(`lvt.draft.${state.course.folder}.${id}`) || '';
  videoEl.src = `/media?folder=${encodeURIComponent(state.course.folder)}&file=${encodeURIComponent(id)}`;
  videoEl.load();
  playerEmpty.hidden = true;
  if (prevId) updateRow(prevId);
  updateRow(id);
  renderLesson();
  renderNotes();
  renderComments();
  renderContinue();
  updateTimeChip();
  if (autoplay) videoEl.play().catch(() => {});
}

function buildProgressPayload() {
  if (!state.currentId || !videoEl.duration || !isFinite(videoEl.duration)) return null;
  const id = state.currentId;
  const prev = progressOf(id);
  return {
    folder: state.course.folder,
    id,
    position: videoEl.currentTime,
    duration: videoEl.duration,
    completed: prev.completed === true || (!state.manualUnmark.has(id) && videoEl.currentTime >= videoEl.duration * 0.95),
  };
}

async function saveProgress(force = false) {
  const payload = buildProgressPayload();
  if (!payload || state.suppressed.has(payload.id)) return;
  const now = Date.now();
  if (!force && now - lastSave < 4500) return;
  lastSave = now;
  state.course.progress[payload.id] = { ...progressOf(payload.id), ...payload, updatedAt: now };
  updateRow(payload.id);
  renderOverall();
  renderContinue();
  saveChain = saveChain
    .then(() => api('/api/progress', { method: 'POST', body: payload }))
    .catch(() => {});
  await saveChain;
}

function seekBy(delta) {
  if (!videoEl.duration) return;
  videoEl.currentTime = Math.min(videoEl.duration, Math.max(0, videoEl.currentTime + delta));
}

function seekTo(t) {
  if (!videoEl.duration) return;
  videoEl.currentTime = Math.min(videoEl.duration, Math.max(0, t));
  videoEl.play().catch(() => {});
}

function togglePlay() {
  if (!state.currentId) {
    const first = state.course && state.course.videos[0];
    if (first) selectVideo(first.id);
    return;
  }
  if (videoEl.paused) videoEl.play().catch(() => {});
  else videoEl.pause();
}

function setVolume(value) {
  videoEl.volume = Math.max(0, Math.min(1, value));
  volBadge.textContent = videoEl.muted ? 'Muted' : `${Math.round(videoEl.volume * 100)}%`;
  volBadge.hidden = false;
  clearTimeout(volTimer);
  volTimer = setTimeout(() => { volBadge.hidden = true; }, 900);
}

function setSpeed(value) {
  const speed = Math.max(0.5, Math.min(2, Math.round(value * 100) / 100));
  videoEl.playbackRate = speed;
  const option = [...speedEl.options].find((o) => Number(o.value) === speed);
  if (option) speedEl.value = option.value;
  toast(`${speed}× speed`);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else playerShell.requestFullscreen().catch(() => {});
}

function startRename() {
  if (!state.currentId || document.querySelector('.title-input')) return;
  const v = state.course.videos.find((x) => x.id === state.currentId);
  if (!v) return;
  const input = document.createElement('input');
  input.className = 'title-input';
  input.value = displayName(v);
  input.maxLength = 200;
  input.spellcheck = false;
  lessonTitleEl.hidden = true;
  lessonTitleEl.after(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async (save) => {
    if (done || !input.isConnected) return;
    done = true;
    const value = input.value.trim();
    input.remove();
    lessonTitleEl.hidden = false;
    if (!save) return;
    try {
      const res = await api('/api/title', { method: 'POST', body: { folder: state.course.folder, id: v.id, title: value } });
      if (res.title) state.course.titles[v.id] = res.title;
      else delete state.course.titles[v.id];
      renderList();
      renderLesson();
      renderContinue();
      renderNotes();
      toast(res.title ? 'Lesson renamed' : 'Name reset');
    } catch (err) {
      toast(err.message);
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}
renameBtn.addEventListener('click', startRename);

async function toggleComplete() {
  if (!state.currentId) return;
  const id = state.currentId;
  const p = progressOf(id);
  const completed = !p.completed;
  if (completed) state.manualUnmark.delete(id);
  else state.manualUnmark.add(id);
  state.suppressed.delete(id);
  const payload = { folder: state.course.folder, id, position: videoEl.currentTime || p.position || 0, duration: videoEl.duration || p.duration || 0, completed };
  state.course.progress[id] = { ...p, ...payload, updatedAt: Date.now() };
  updateRow(id);
  renderOverall();
  renderContinue();
  renderLesson();
  try {
    await api('/api/progress', { method: 'POST', body: payload });
  } catch {
    toast('Could not save');
  }
  toast(completed ? 'Marked as watched' : 'Marked as unwatched');
}

async function resetCurrent() {
  if (!state.currentId) return;
  const id = state.currentId;
  const backup = progressOf(id);
  state.suppressed.add(id);
  videoEl.pause();
  if (videoEl.duration) videoEl.currentTime = 0;
  await saveChain;
  delete state.course.progress[id];
  updateRow(id);
  renderOverall();
  renderContinue();
  renderLesson();
  try {
    await api('/api/progress/reset', { method: 'POST', body: { folder: state.course.folder, id } });
  } catch {
    toast('Could not reset');
  }
  toast('Progress reset', {
    label: 'Undo',
    run: async () => {
      state.suppressed.delete(id);
      if (!backup.position && !backup.completed) return;
      state.course.progress[id] = backup;
      updateRow(id);
      renderOverall();
      renderContinue();
      renderLesson();
      await api('/api/progress', {
        method: 'POST',
        body: { folder: state.course.folder, id, position: backup.position || 0, duration: backup.duration || 0, completed: !!backup.completed },
      }).catch(() => {});
    },
  });
}

/* ---------- next lesson ---------- */
function nextVideo(step = 1) {
  if (!state.course || !state.course.videos.length) return null;
  const index = state.course.videos.findIndex((v) => v.id === state.currentId);
  if (index < 0) return state.course.videos[0];
  const next = index + step;
  if (next < 0 || next >= state.course.videos.length) return null;
  return state.course.videos[next];
}

function showNext() {
  const next = nextVideo(1);
  if (!next) return;
  nextTarget = next;
  nextNameEl.textContent = displayName(next);
  const note = lessonNoteFor(next.id);
  nextCommentEl.hidden = !note;
  nextCommentEl.textContent = note ? note.text : '';
  nextOverlay.hidden = false;
  let left = 5;
  nextPlayBtn.textContent = `Play now (${left})`;
  clearInterval(nextTimer);
  nextTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      const id = nextTarget && nextTarget.id;
      cancelNext();
      if (id) selectVideo(id);
      return;
    }
    nextPlayBtn.textContent = `Play now (${left})`;
  }, 1000);
}

function cancelNext() {
  clearInterval(nextTimer);
  nextTimer = null;
  nextTarget = null;
  nextOverlay.hidden = true;
}

/* ---------- video events ---------- */
videoEl.addEventListener('timeupdate', () => {
  if (!state.editingNoteId) updateTimeChip();
  saveProgress(false);
});
videoEl.addEventListener('pause', () => saveProgress(true));
videoEl.addEventListener('seeked', () => saveProgress(true));
videoEl.addEventListener('play', () => {
  if (state.currentId) {
    state.suppressed.delete(state.currentId);
    state.manualUnmark.delete(state.currentId);
  }
});
videoEl.addEventListener('loadedmetadata', () => {
  const p = progressOf(state.currentId);
  if (!p.completed && p.position > 3 && p.position < videoEl.duration - 5) videoEl.currentTime = p.position;
  videoEl.playbackRate = Number(speedEl.value) || 1;
  renderLesson();
});
videoEl.addEventListener('ended', async () => {
  const id = state.currentId;
  if (!id) return;
  const p = progressOf(id);
  if (!state.suppressed.has(id) && !state.manualUnmark.has(id) && p.completed !== true) {
    state.course.progress[id] = { ...p, completed: true, position: videoEl.duration, duration: videoEl.duration, updatedAt: Date.now() };
    await api('/api/progress', {
      method: 'POST',
      body: { folder: state.course.folder, id, position: videoEl.duration, duration: videoEl.duration, completed: true },
    }).catch(() => {});
  }
  updateRow(id);
  renderOverall();
  renderContinue();
  renderLesson();
  showNext();
});
videoEl.addEventListener('error', () => {
  const v = state.course && state.course.videos.find((x) => x.id === state.currentId);
  if (!v) return;
  toast(`${v.name}: this format may not play in your browser`);
});

window.addEventListener('pagehide', () => {
  const payload = buildProgressPayload();
  if (!payload || state.suppressed.has(payload.id)) return;
  navigator.sendBeacon('/api/progress', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
});

/* ---------- list / filters / search ---------- */
playlistEl.addEventListener('click', (e) => {
  const li = e.target.closest('.lesson');
  if (li) selectVideo(li.dataset.id);
});
playlistEl.addEventListener('keydown', (e) => {
  const li = e.target.closest('.lesson');
  if (!li) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    selectVideo(li.dataset.id);
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const rows = [...playlistEl.querySelectorAll('.lesson')];
    const idx = rows.indexOf(li);
    const next = rows[idx + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) next.focus();
  }
});
filtersEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  state.filter = chip.dataset.filter;
  document.querySelectorAll('.chip[data-filter]').forEach((c) => c.classList.toggle('active', c === chip));
  renderList();
});
searchEl.addEventListener('input', () => {
  state.query = searchEl.value;
  renderList();
});
continueCard.addEventListener('click', () => {
  const item = lastWatched();
  if (item) selectVideo(item.v.id);
});

/* ---------- lesson actions ---------- */
markBtn.addEventListener('click', toggleComplete);
resetBtn.addEventListener('click', resetCurrent);
speedEl.addEventListener('change', () => {
  videoEl.playbackRate = Number(speedEl.value) || 1;
});
nextPlayBtn.addEventListener('click', () => {
  if (nextTarget) {
    const id = nextTarget.id;
    cancelNext();
    selectVideo(id);
  }
});
$('nextCancel').addEventListener('click', cancelNext);

/* ---------- note editor ---------- */
noteForm.addEventListener('submit', (e) => {
  e.preventDefault();
  saveNote();
});
noteInput.addEventListener('focus', () => {
  if (!state.editingNoteId && state.pendingNoteTime === null) state.pendingNoteTime = videoEl.currentTime || 0;
  updateTimeChip();
});
noteInput.addEventListener('input', () => {
  if (!state.currentId || state.editingNoteId) return;
  const key = `lvt.draft.${state.course.folder}.${state.currentId}`;
  if (noteInput.value.trim()) localStorage.setItem(key, noteInput.value);
  else localStorage.removeItem(key);
});
noteInput.addEventListener('blur', () => {
  if (!noteInput.value.trim() && !state.editingNoteId) {
    state.pendingNoteTime = null;
    updateTimeChip();
  }
});
noteInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    saveNote();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    wrapSelection('**');
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
    e.preventDefault();
    wrapSelection('*');
  }
});
mdToolbar.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-md]');
  if (!b) return;
  if (b.dataset.md === 'bold') wrapSelection('**');
  if (b.dataset.md === 'italic') wrapSelection('*');
  if (b.dataset.md === 'code') wrapSelection('`');
  if (b.dataset.md === 'bullet') prefixLines('- ');
});
insertTimeBtn.addEventListener('click', insertTimestamp);
cancelEditBtn.addEventListener('click', resetEditor);

noteScopeEl.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  state.noteScope = tab.dataset.scope;
  document.querySelectorAll('#noteScope .tab').forEach((t) => t.classList.toggle('active', t === tab));
  renderNotes();
});
sideTabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) showSide(tab.dataset.side);
});
notesSearchEl.addEventListener('input', () => {
  state.noteQuery = notesSearchEl.value;
  renderNotes();
});
exportNotesBtn.addEventListener('click', exportNotesMarkdown);

commentForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.currentId) return;
  const text = commentInput.value.trim();
  try {
    const prev = lessonNoteFor(state.currentId);
    const res = await api('/api/lesson-note', {
      method: 'POST',
      body: { folder: state.course.folder, videoId: state.currentId, time: videoEl.currentTime || 0, text },
    });
    if (prev && (!res.note || res.note.id !== prev.id)) delete state.course.notes[prev.id];
    if (res.note) state.course.notes[res.note.id] = res.note;
    commentInput.value = '';
    renderNotes();
    renderComments();
  } catch (err) {
    toast(err.message);
  }
});
editCommentBtn.addEventListener('click', () => {
  const note = lessonNoteFor(state.currentId);
  if (!note) return;
  commentView.hidden = true;
  commentForm.hidden = false;
  commentInput.value = note.text;
  commentInput.focus();
  commentInput.setSelectionRange(note.text.length, note.text.length);
});
commentInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    commentForm.requestSubmit();
  }
});

settingsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  settingsMenu.hidden = !settingsMenu.hidden;
});
settingsMenu.addEventListener('click', (e) => {
  if (e.target.closest('.menu-item')) settingsMenu.hidden = true;
});
document.addEventListener('click', (e) => {
  if (!settingsMenu.hidden && !e.target.closest('.top-right')) settingsMenu.hidden = true;
});
openDataBtn.addEventListener('click', () => {
  if (state.course) api('/api/open-data', { method: 'POST', body: { folder: state.course.folder } }).catch(() => {});
});

/* ---------- course header actions ---------- */
backBtn.addEventListener('click', () => {
  saveProgress(true);
  videoEl.pause();
  openLibrary();
});
scanBtn.addEventListener('click', async () => {
  scanBtn.disabled = true;
  try {
    const res = await api('/api/scan', { method: 'POST', body: { folder: state.course.folder } });
    state.course.videos = res.videos;
    renderCourse();
    toast(`Found ${res.videos.length} videos`);
  } catch (err) {
    toast(err.message);
  }
  scanBtn.disabled = false;
});
exportBtn.addEventListener('click', () => {
  if (state.course) window.location.href = `/api/export?folder=${encodeURIComponent(state.course.folder)}`;
});
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  if (!file || !state.course) return;
  try {
    const data = JSON.parse(await file.text());
    await api('/api/import', { method: 'POST', body: { folder: state.course.folder, data } });
    await openCourse(state.course.folder);
    toast('Backup restored');
  } catch (err) {
    toast(`Import failed: ${err.message}`);
  }
  importFile.value = '';
});

/* ---------- library actions ---------- */
addFolderBtn.addEventListener('click', openFolderModal);
$('folderClose').addEventListener('click', () => { folderModal.hidden = true; });
$('cancelFolderBtn').addEventListener('click', () => { folderModal.hidden = true; });
browseFolderBtn.addEventListener('click', pickFolder);
confirmFolderBtn.addEventListener('click', addFolder);
folderPathInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addFolder();
});
folderModal.addEventListener('click', (e) => {
  if (e.target === folderModal) folderModal.hidden = true;
});

/* ---------- help ---------- */
helpBtn.addEventListener('click', () => { helpModal.hidden = false; });
$('helpClose').addEventListener('click', () => { helpModal.hidden = true; });
helpModal.addEventListener('click', (e) => {
  if (e.target === helpModal) helpModal.hidden = true;
});

/* ---------- player mouse ---------- */
playerShell.addEventListener('dblclick', (e) => {
  if (e.target.closest('video')) toggleFullscreen();
});
playerShell.addEventListener('wheel', (e) => {
  if (!videoEl.duration) return;
  e.preventDefault();
  setVolume(videoEl.volume + Math.sign(e.deltaY) * 0.05);
}, { passive: false });

/* ---------- keyboard ---------- */
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!folderModal.hidden && e.key === 'Escape') {
    folderModal.hidden = true;
    return;
  }
  const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  if (typing) {
    if (e.key === 'Escape') t.blur();
    return;
  }
  if (courseView.hidden) return;
  if (t && t.tagName === 'BUTTON' && e.key === ' ') return;

  if (!helpModal.hidden) {
    if (e.key === 'Escape' || e.key === '?') helpModal.hidden = true;
    return;
  }
  if (t && t.closest && t.closest('.lesson') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;

  const k = e.key;

  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'k') {
    e.preventDefault();
    searchEl.focus();
    return;
  }

  switch (k) {
    case ' ':
    case 'k':
    case 'K':
      e.preventDefault();
      togglePlay();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      seekBy(e.shiftKey ? -30 : -5);
      break;
    case 'ArrowRight':
      e.preventDefault();
      seekBy(e.shiftKey ? 30 : 5);
      break;
    case 'j':
    case 'J':
      seekBy(-10);
      break;
    case 'l':
    case 'L':
      seekBy(10);
      break;
    case 'ArrowUp':
      e.preventDefault();
      setVolume(videoEl.volume + 0.05);
      break;
    case 'ArrowDown':
      e.preventDefault();
      setVolume(videoEl.volume - 0.05);
      break;
    case 'm':
    case 'M':
      videoEl.muted = !videoEl.muted;
      toast(videoEl.muted ? 'Muted' : 'Sound on');
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
    case 'n':
    case 'N': {
      const next = nextVideo(1);
      if (next) selectVideo(next.id);
      break;
    }
    case 'p':
    case 'P': {
      const prev = nextVideo(-1);
      if (prev) selectVideo(prev.id);
      break;
    }
    case 'e':
    case 'E':
      toggleComplete();
      break;
    case 'b':
    case 'B':
      addBookmark();
      break;
    case 't':
    case 'T':
      showSide('notes');
      state.pendingNoteTime = videoEl.currentTime || 0;
      updateTimeChip();
      noteInput.focus();
      break;
    case '[':
      setSpeed((videoEl.playbackRate || 1) - 0.25);
      break;
    case ']':
      setSpeed((videoEl.playbackRate || 1) + 0.25);
      break;
    case '/':
      e.preventDefault();
      searchEl.focus();
      break;
    case '?':
      helpModal.hidden = !helpModal.hidden;
      break;
    case 'Escape': {
      const anyOverlay = !helpModal.hidden || !folderModal.hidden || !settingsMenu.hidden || !nextOverlay.hidden;
      if (anyOverlay) {
        helpModal.hidden = true;
        folderModal.hidden = true;
        settingsMenu.hidden = true;
        cancelNext();
      } else {
        backBtn.click();
      }
      break;
    }
    case 'Backspace':
      e.preventDefault();
      backBtn.click();
      break;
    default:
      if (/^[0-9]$/.test(k) && videoEl.duration) videoEl.currentTime = videoEl.duration * (Number(k) / 10);
  }
});

/* ---------- boot ---------- */
openLibrary();
