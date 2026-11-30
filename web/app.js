import * as pdfjsLib from './vendor/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';

/* ================================================================== *
 * Masaüstü köprüsü (WebView2 <-> BelgeOkuyucu.exe)
 * ================================================================== */
const host = window.chrome?.webview;
let seq = 0;
const pending = new Map();

host?.addEventListener('message', (e) => {
  const m = e.data;
  const p = pending.get(m?.id);
  if (!p) return;
  pending.delete(m.id);
  if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || 'Bilinmeyen hata'));
});

function call(cmd, args = {}, objects) {
  if (!host) return Promise.reject(new Error('Masaüstü uygulaması dışında çalışıyor'));
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    const msg = { id, cmd, ...args };
    if (objects) host.postMessageWithAdditionalObjects(msg, objects);
    else host.postMessage(msg);
  });
}

const fileUrl = (path) => `https://files.local/?p=${encodeURIComponent(path)}`;

/* ================================================================== *
 * Yardımcılar
 * ================================================================== */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2600);
  setTimeout(() => el.remove(), 3000);
}

const baseName = (p) => (p || '').split(/[\\/]/).pop();
const dirName = (p) => (p || '').replace(/[\\/][^\\/]*$/, '');
const isPdf = (n) => /\.pdf$/i.test(n || '');
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const loading = (on) => { $('#loading').hidden = !on; };

function joinPath(dir, rel) {
  rel = decodeURIComponent(rel).replace(/\//g, '\\');
  if (/^[a-zA-Z]:\\/.test(rel) || rel.startsWith('\\\\')) return rel;
  return `${dir}\\${rel.replace(/^\.\\/, '')}`;
}

/* ================================================================== *
 * Durum
 * ================================================================== */
const state = {
  settings: { recent: [], pdfDark: true, fontSize: 17, mdMode: 'read' },
  doc: null, // { type: 'md'|'pdf', path, name, saved, mtime }
};

const saveSettings = debounce(() => {
  const { recent, pdfDark, fontSize, mdMode } = state.settings;
  call('settings', { patch: { recent, pdfDark, fontSize, mdMode } }).catch(() => {});
}, 300);

function setSetting(k, v) {
  state.settings[k] = v;
  saveSettings();
}

/* ================================================================== *
 * Arayüz: başlık, kenar çubuğu, son dosyalar
 * ================================================================== */
const app = $('#app');
const editor = $('#editor');
const preview = $('#preview');
const mdView = $('#md-view');
const pdfView = $('#pdf-view');

function isDirty() {
  return state.doc?.type === 'md' && editor.value !== state.doc.saved;
}

let lastDirty = false;
function updateTitle() {
  const d = state.doc;
  const dirty = isDirty();
  $('#doc-name').textContent = d ? d.name : '';
  $('#doc-title').title = d?.path || '';
  $('#dirty-dot').hidden = !dirty;
  document.title = d ? `${d.name}${dirty ? ' — Düzenlendi' : ''}` : 'Belge Okuyucu';
  if (dirty !== lastDirty) {
    lastDirty = dirty;
    call('dirty', { value: dirty }).catch(() => {});
  }
}

function renderRecent() {
  const list = $('#recent-list');
  const recent = state.settings.recent || [];
  list.innerHTML = '';
  $('#recent-empty').hidden = recent.length > 0;
  $('#btn-clear-recent').hidden = recent.length === 0;
  for (const p of recent) {
    const li = document.createElement('li');
    li.title = p;
    if (state.doc?.path && p.toLowerCase() === state.doc.path.toLowerCase()) li.classList.add('active');
    li.innerHTML = `
      <svg class="r-icon"><use href="#${isPdf(p) ? 'i-pdf' : 'i-doc'}"/></svg>
      <div class="r-text"><div class="r-name"></div><div class="r-dir"></div></div>
      <button class="r-del" title="Listeden kaldır"><svg><use href="#i-x"/></svg></button>`;
    li.querySelector('.r-name').textContent = baseName(p);
    li.querySelector('.r-dir').textContent = `‎${dirName(p)}`;
    li.addEventListener('click', () => openPath(p));
    li.querySelector('.r-del').addEventListener('click', (e) => {
      e.stopPropagation();
      removeRecent(p);
    });
    list.append(li);
  }
}

function removeRecent(p) {
  setSetting('recent', state.settings.recent.filter((x) => x !== p));
  renderRecent();
}

// Uygulama listeyi zaten güncelledi; yalnızca ekrandaki kopyayı yenile
async function pushRecent(p) {
  if (!p) return;
  const r = state.settings.recent.filter((x) => x.toLowerCase() !== p.toLowerCase());
  r.unshift(p);
  state.settings.recent = r.slice(0, 15);
  renderRecent();
  try {
    const s = await call('settings', {});
    if (Array.isArray(s.recent)) { state.settings.recent = s.recent; renderRecent(); }
  } catch { /* */ }
}

function showView(type) {
  $('#welcome').hidden = !!type;
  mdView.hidden = type !== 'md';
  pdfView.hidden = type !== 'pdf';
  $('#md-tools').hidden = type !== 'md';
  $('#pdf-tools').hidden = type !== 'pdf';
  if (type !== 'md') $('#md-stats').textContent = '';
}

function confirmDiscard() {
  return !isDirty() || confirm('Kaydedilmemiş değişiklikler var. Yine de devam edilsin mi?');
}

/* ================================================================== *
 * Dosya açma / kaydetme
 * ================================================================== */
async function openPath(path, { confirmed = false } = {}) {
  if (!confirmed && !confirmDiscard()) return;
  loading(true);
  try {
    if (isPdf(path)) {
      const res = await fetch(fileUrl(path));
      if (!res.ok) throw new Error(res.status === 404 ? 'Dosya bulunamadı' : `Hata (${res.status})`);
      const canon = (await call('touchRecent', { path }).catch(() => null)) || path;
      await openPdf(new Uint8Array(await res.arrayBuffer()), { path: canon, name: baseName(canon) });
      pushRecent(canon);
    } else {
      const r = await call('readText', { path });
      openMarkdown(r.content, { path: r.path, name: baseName(r.path), mtime: r.mtime });
      pushRecent(r.path);
    }
  } catch (e) {
    toast(`Açılamadı: ${e.message}`, 'error');
    if (/bulunamadı/i.test(e.message)) removeRecent(path);
  } finally {
    loading(false);
  }
}

async function openDialog() {
  if (!confirmDiscard()) return;
  try {
    const path = await call('openDialog', { dir: dirName(state.doc?.path) });
    if (path) await openPath(path, { confirmed: true });
  } catch (e) { toast(e.message, 'error'); }
}

function newDocument() {
  if (!confirmDiscard()) return;
  openMarkdown('', { path: null, name: 'Adsız.md' });
  setMdMode('edit', false);
  editor.focus();
}

async function save({ as = false } = {}) {
  const d = state.doc;
  if (!d || d.type !== 'md') return;
  let path = d.path;
  try {
    if (!path || as) {
      path = await call('saveAsDialog', { dir: dirName(d.path), name: d.path ? baseName(d.path) : d.name });
      if (!path) return;
    }
    const content = editor.value;
    const r = await call('save', { path, content });
    Object.assign(d, { path, name: baseName(path), saved: content, mtime: r.mtime });
    state.settings.recent = r.recent;
    renderRecent();
    updateTitle();
    toast('Kaydedildi');
  } catch (e) {
    toast(`Kaydedilemedi: ${e.message}`, 'error');
  }
}

/* ================================================================== *
 * Markdown
 * ================================================================== */
marked.use({ gfm: true, breaks: false });

function slugify(text, used) {
  const s = text.trim().toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
  let out = s || 'baslik';
  for (let i = 1; used.has(out); i++) out = `${s}-${i}`;
  used.add(out);
  return out;
}

function renderMarkdown() {
  const src = editor.value;
  if (!src.trim()) {
    preview.innerHTML = '<p class="empty-doc">Bu belge boş.</p>';
  } else {
    preview.innerHTML = DOMPurify.sanitize(marked.parse(src));
  }
  const used = new Set();
  preview.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h) => { h.id = slugify(h.textContent, used); });
  const dir = dirName(state.doc?.path);
  preview.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    if (dir && !/^(https?:|data:|blob:)/i.test(src)) img.src = fileUrl(joinPath(dir, src));
  });
  preview.querySelectorAll('pre code').forEach((el) => {
    try { hljs.highlightElement(el); } catch { /* */ }
  });
  updateStats();
}
const renderMarkdownSoon = debounce(renderMarkdown, 120);

function updateStats() {
  const text = editor.value;
  const words = (text.match(/[\p{L}\p{N}’'-]+/gu) || []).length;
  const mins = Math.max(1, Math.round(words / 200));
  $('#md-stats').textContent = `${words.toLocaleString('tr')} kelime · ~${mins} dk okuma`;
}

function openMarkdown(content, { path, name, mtime }) {
  destroyPdf();
  state.doc = { type: 'md', path, name, saved: content, mtime };
  editor.value = content;
  showView('md');
  setMdMode(state.settings.mdMode || 'read', false);
  renderMarkdown();
  $('#preview-pane').scrollTop = 0;
  editor.scrollTop = 0;
  editor.setSelectionRange(0, 0);
  updateTitle();
  renderRecent();
}

function setMdMode(mode, persist = true) {
  mdView.dataset.mode = mode;
  $$('#md-tools .seg button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  if (persist) setSetting('mdMode', mode);
  if (mode !== 'read') setTimeout(() => editor.focus(), 0);
}

function setFontSize(px) {
  px = Math.min(28, Math.max(12, px));
  document.documentElement.style.setProperty('--md-font', `${px}px`);
  $('#md-font-val').textContent = px;
  if (px !== state.settings.fontSize) setSetting('fontSize', px);
}

editor.addEventListener('input', () => { renderMarkdownSoon(); updateTitle(); });

// Düzenleyici kısayolları: Tab, liste devamı, kalın/italik
editor.addEventListener('keydown', (e) => {
  const { selectionStart: s, selectionEnd: en, value: v } = editor;
  if (e.key === 'Tab' && !e.ctrlKey) {
    e.preventDefault();
    const lineStart = v.lastIndexOf('\n', s - 1) + 1;
    if (s !== en && v.slice(s, en).includes('\n')) {
      const block = v.slice(lineStart, en);
      const next = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
      editor.setSelectionRange(lineStart, en);
      document.execCommand('insertText', false, next);
      editor.setSelectionRange(lineStart, lineStart + next.length);
    } else if (e.shiftKey) {
      if (v.startsWith('  ', lineStart)) {
        editor.setSelectionRange(lineStart, lineStart + 2);
        document.execCommand('insertText', false, '');
        editor.setSelectionRange(s - 2, en - 2);
      }
    } else {
      document.execCommand('insertText', false, '  ');
    }
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && s === en) {
    const lineStart = v.lastIndexOf('\n', s - 1) + 1;
    const line = v.slice(lineStart, s);
    const m = line.match(/^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/);
    if (m) {
      e.preventDefault();
      if (line.trim() === m[0].trim()) {
        editor.setSelectionRange(lineStart, s);
        document.execCommand('insertText', false, '');
        return;
      }
      let bullet = m[2];
      if (/^\d+/.test(bullet)) bullet = `${parseInt(bullet, 10) + 1}${bullet.slice(-1)}`;
      document.execCommand('insertText', false, `\n${m[1]}${bullet}${m[3]}${m[4] ? '[ ] ' : ''}`);
    }
    return;
  }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
    e.preventDefault();
    const mark = e.key === 'b' ? '**' : '*';
    const sel = v.slice(s, en);
    document.execCommand('insertText', false, `${mark}${sel}${mark}`);
    if (!sel) editor.setSelectionRange(s + mark.length, s + mark.length);
  }
});

// Bölünmüş görünümde orantılı kaydırma
let syncing = null;
function syncScroll(from, to) {
  if (mdView.dataset.mode !== 'split' || syncing === to) return;
  syncing = from;
  const ratio = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
  to.scrollTop = ratio * (to.scrollHeight - to.clientHeight);
  requestAnimationFrame(() => { syncing = null; });
}
editor.addEventListener('scroll', () => syncScroll(editor, $('#preview-pane')));
$('#preview-pane').addEventListener('scroll', () => syncScroll($('#preview-pane'), editor));

// Önizlemedeki bağlantılar
preview.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (/^(https?:|mailto:)/i.test(href)) {
    window.open(href, '_blank'); // varsayılan tarayıcıda açılır
  } else if (state.doc?.path) {
    openPath(joinPath(dirName(state.doc.path), href.split('#')[0]));
  }
});

/* ================================================================== *
 * PDF
 * ================================================================== */
const CSS_UNITS = 96 / 72;
const pdf = { doc: null, scale: 1, sizes: [], pages: [], observer: null, token: 0 };

function destroyPdf() {
  pdf.token++;
  pdf.observer?.disconnect();
  pdf.pages.forEach((p) => p.task?.cancel());
  pdf.doc?.destroy();
  Object.assign(pdf, { doc: null, pages: [], sizes: [], observer: null });
  $('#pdf-container').innerHTML = '';
}

async function openPdf(data, { path, name }) {
  destroyPdf();
  const token = pdf.token;
  const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  if (token !== pdf.token) { doc.destroy(); return; }
  pdf.doc = doc;
  state.doc = { type: 'pdf', path, name };

  showView('pdf');
  pdfView.classList.toggle('pdf-dark', !!state.settings.pdfDark);
  $('#pdf-dark').classList.toggle('on', !!state.settings.pdfDark);
  $('#pdf-pages').textContent = doc.numPages;
  $('#pdf-page').value = 1;
  $('#md-stats').textContent = `${doc.numPages} sayfa`;

  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  pdf.sizes = Array.from({ length: doc.numPages }, () => ({ w: first.width, h: first.height }));
  pdf.scale = Math.min(fitWidthScale(), 1.5);

  const frag = document.createDocumentFragment();
  for (let i = 0; i < doc.numPages; i++) {
    const el = document.createElement('div');
    el.className = 'pdf-page';
    el.dataset.index = i;
    frag.append(el);
    pdf.pages.push({ el, rendered: 0, task: null });
  }
  $('#pdf-container').append(frag);
  layoutPages();
  pdfView.scrollTop = 0;

  pdf.observer = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const i = +en.target.dataset.index;
      if (en.isIntersecting) renderPage(i); else releasePage(i);
    }
  }, { root: pdfView, rootMargin: '1500px 0px' });
  pdf.pages.forEach((p) => pdf.observer.observe(p.el));

  updateTitle();
  renderRecent();
  loadPageSizes(token);
}

async function loadPageSizes(token) {
  for (let i = 1; i < pdf.sizes.length; i++) {
    if (token !== pdf.token) return;
    const vp = (await pdf.doc.getPage(i + 1)).getViewport({ scale: 1 });
    const s = pdf.sizes[i];
    if (Math.abs(s.w - vp.width) > 0.5 || Math.abs(s.h - vp.height) > 0.5) {
      pdf.sizes[i] = { w: vp.width, h: vp.height };
      sizePage(i);
    }
  }
}

function fitWidthScale() {
  const maxW = Math.max(...pdf.sizes.map((s) => s.w), 1);
  return Math.max(0.25, (pdfView.clientWidth - 64) / (maxW * CSS_UNITS));
}

function sizePage(i) {
  const s = pdf.sizes[i];
  const k = pdf.scale * CSS_UNITS;
  const el = pdf.pages[i].el;
  el.style.width = `${Math.floor(s.w * k)}px`;
  el.style.height = `${Math.floor(s.h * k)}px`;
}

function layoutPages() {
  pdf.sizes.forEach((_, i) => sizePage(i));
  $('#pdf-zoom-val').textContent = `${Math.round(pdf.scale * 100)}%`;
}

async function renderPage(i) {
  const p = pdf.pages[i];
  if (!p || p.rendered === pdf.scale) return;
  const scale = pdf.scale;
  const token = pdf.token;
  p.task?.cancel();
  p.rendered = scale;
  try {
    const page = await pdf.doc.getPage(i + 1);
    if (token !== pdf.token || scale !== pdf.scale) return;
    const viewport = page.getViewport({ scale: scale * CSS_UNITS });
    const dpr = window.devicePixelRatio || 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    p.task = page.render({
      canvasContext: canvas.getContext('2d', { alpha: false }),
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
    });
    await p.task.promise;
    if (token !== pdf.token || scale !== pdf.scale) return;

    const textLayer = document.createElement('div');
    textLayer.className = 'textLayer';
    textLayer.style.setProperty('--scale-factor', viewport.scale);
    p.el.querySelectorAll('canvas, .textLayer').forEach((n) => n.remove());
    p.el.prepend(canvas, textLayer);
    await new pdfjsLib.TextLayer({
      textContentSource: page.streamTextContent(),
      container: textLayer,
      viewport,
    }).render();
  } catch (e) {
    if (e?.name !== 'RenderingCancelledException') {
      p.rendered = 0;
      console.error(e);
    }
  }
}

function releasePage(i) {
  const p = pdf.pages[i];
  if (!p || !p.rendered) return;
  p.task?.cancel();
  p.rendered = 0;
  p.el.querySelectorAll('canvas, .textLayer').forEach((n) => n.remove());
}

function currentPageIndex() {
  const mid = pdfView.scrollTop + pdfView.clientHeight * 0.35;
  let lo = 0, hi = pdf.pages.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (pdf.pages[m].el.offsetTop <= mid) lo = m; else hi = m - 1;
  }
  return lo;
}

function setPdfScale(next) {
  if (!pdf.doc) return;
  next = Math.min(5, Math.max(0.25, next));
  if (Math.abs(next - pdf.scale) < 0.001) return;
  const i = currentPageIndex();
  const el = pdf.pages[i].el;
  const frac = (pdfView.scrollTop - el.offsetTop) / el.offsetHeight;
  const xfrac = (pdfView.scrollLeft + pdfView.clientWidth / 2) / Math.max(1, pdfView.scrollWidth);
  pdf.scale = next;
  layoutPages();
  pdfView.scrollTop = el.offsetTop + frac * el.offsetHeight;
  pdfView.scrollLeft = xfrac * pdfView.scrollWidth - pdfView.clientWidth / 2;
  const v = pdfView.getBoundingClientRect();
  pdf.pages.forEach((p, idx) => {
    if (!p.rendered) return;
    const r = p.el.getBoundingClientRect();
    if (r.bottom > v.top - 1500 && r.top < v.bottom + 1500) renderPage(idx); else releasePage(idx);
  });
}

function zoomStep(dir) {
  const steps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  const s = pdf.scale;
  const next = dir > 0 ? steps.find((x) => x > s + 0.001) : [...steps].reverse().find((x) => x < s - 0.001);
  setPdfScale(next ?? s);
}

function goToPage(n) {
  if (!pdf.doc) return;
  n = Math.min(pdf.pages.length, Math.max(1, n | 0));
  pdfView.scrollTop = pdf.pages[n - 1].el.offsetTop - 16;
  $('#pdf-page').value = n;
}

let pageRaf = 0;
pdfView.addEventListener('scroll', () => {
  if (pageRaf) return;
  pageRaf = requestAnimationFrame(() => {
    pageRaf = 0;
    if (pdf.doc && document.activeElement !== $('#pdf-page')) $('#pdf-page').value = currentPageIndex() + 1;
  });
});

$('#pdf-zoom-in').onclick = () => zoomStep(1);
$('#pdf-zoom-out').onclick = () => zoomStep(-1);
$('#pdf-fit').onclick = () => setPdfScale(fitWidthScale());
$('#pdf-dark').onclick = () => {
  const on = !state.settings.pdfDark;
  setSetting('pdfDark', on);
  pdfView.classList.toggle('pdf-dark', on);
  $('#pdf-dark').classList.toggle('on', on);
  $('#pdf-dark').title = on ? 'Sayfaları orijinal renklerde göster' : 'Sayfaları koyulaştır';
};
$('#pdf-page').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { goToPage(parseInt(e.target.value, 10)); e.target.blur(); }
});
$('#pdf-page').addEventListener('focus', (e) => e.target.select());
$('#pdf-page').addEventListener('blur', (e) => { e.target.value = currentPageIndex() + 1; });

/* ================================================================== *
 * Sürükle-bırak (gerçek dosya yolu uygulamadan alınır)
 * ================================================================== */
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (![...e.dataTransfer.types].includes('Files')) return;
  dragDepth++;
  app.classList.add('dragging');
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) { dragDepth = 0; app.classList.remove('dragging'); }
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  app.classList.remove('dragging');
  const files = e.dataTransfer.files;
  if (!files?.length) return;
  try {
    const paths = await call('dropped', {}, files);
    if (paths?.[0]) openPath(paths[0]);
  } catch (err) {
    toast(`Açılamadı: ${err.message}`, 'error');
  }
});

/* ================================================================== *
 * Düğmeler ve klavye
 * ================================================================== */
const toggleSidebar = () => app.classList.toggle('sidebar-open');
$('#btn-sidebar').onclick = toggleSidebar;
$('#btn-open').onclick = $('#w-open').onclick = openDialog;
$('#btn-new').onclick = $('#w-new').onclick = newDocument;
$('#btn-save').onclick = () => save();
$('#btn-clear-recent').onclick = () => { setSetting('recent', []); renderRecent(); };
$$('#md-tools .seg button').forEach((b) => { b.onclick = () => setMdMode(b.dataset.mode); });
$('#md-font-inc').onclick = () => setFontSize(state.settings.fontSize + 1);
$('#md-font-dec').onclick = () => setFontSize(state.settings.fontSize - 1);

function zoom(dir) {
  if (state.doc?.type === 'pdf') zoomStep(dir);
  else if (state.doc?.type === 'md') setFontSize(state.settings.fontSize + dir);
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.ctrlKey && !e.altKey) {
    if (k === 'o') { e.preventDefault(); openDialog(); }
    else if (k === 'n') { e.preventDefault(); newDocument(); }
    else if (k === 's') { e.preventDefault(); save({ as: e.shiftKey }); }
    else if (k === 'e' && state.doc?.type === 'md') {
      e.preventDefault();
      setMdMode(mdView.dataset.mode === 'read' ? 'edit' : 'read');
    }
    else if (k === '\\') { e.preventDefault(); toggleSidebar(); }
    else if (k === '=' || k === '+') { e.preventDefault(); zoom(1); }
    else if (k === '-') { e.preventDefault(); zoom(-1); }
    else if (k === '0') {
      e.preventDefault();
      if (state.doc?.type === 'pdf') setPdfScale(fitWidthScale()); else if (state.doc) setFontSize(17);
    }
    else if (k === 'r' || k === 'p' || k === 'u') { e.preventDefault(); } // tarayıcı kısayollarını kapat
    return;
  }
  if (e.key === 'F5' || e.key === 'F7' || e.key === 'F12' || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) {
    e.preventDefault();
    return;
  }
  if (state.doc?.type === 'pdf' && document.activeElement?.tagName !== 'INPUT') {
    if (e.key === 'Home') { e.preventDefault(); goToPage(1); }
    else if (e.key === 'End') { e.preventDefault(); goToPage(pdf.pages.length); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goToPage(currentPageIndex() + 2); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goToPage(currentPageIndex()); }
  }
});

window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1 : -1);
}, { passive: false });

window.addEventListener('resize', debounce(() => {
  if (pdf.doc) pdf.pages.forEach((p, i) => {
    const r = p.el.getBoundingClientRect();
    if (r.bottom > -1500 && r.top < innerHeight + 1500) renderPage(i);
  });
}, 200));

// Dosya dışarıda değiştiyse (ve burada değişiklik yoksa) yeniden yükle
window.addEventListener('focus', async () => {
  const d = state.doc;
  if (!d || d.type !== 'md' || !d.path || !d.mtime) return;
  try {
    const st = await call('stat', { path: d.path });
    if (!st.exists || st.mtime <= d.mtime + 0.001) return;
    if (isDirty()) {
      d.mtime = st.mtime;
      toast('Dosya başka bir programda değişti. Kaydederseniz o değişikliklerin üzerine yazılır.', 'error');
      return;
    }
    const r = await call('readText', { path: d.path });
    const top = $('#preview-pane').scrollTop;
    Object.assign(d, { saved: r.content, mtime: r.mtime });
    editor.value = r.content;
    renderMarkdown();
    $('#preview-pane').scrollTop = top;
    toast('Dosya diskte değişti, yeniden yüklendi.');
  } catch { /* */ }
});

/* ================================================================== *
 * Başlangıç
 * ================================================================== */
(async function init() {
  try {
    const r = await call('init');
    state.settings = { ...state.settings, ...r.settings };
    if (!Array.isArray(state.settings.recent)) state.settings.recent = [];
    setFontSize(state.settings.fontSize || 17);
    renderRecent();
    if (r.file) await openPath(r.file);
  } catch (e) {
    toast(`Başlatılamadı: ${e.message}`, 'error');
  }
})();
