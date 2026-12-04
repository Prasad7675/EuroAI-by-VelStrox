/* EuroAI · VelStrox front end (pixel-koi design) */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const timeNow = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dateFmt = t => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/* ───────────── icons ───────────── */
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  arrowup: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  up: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  down2: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
  down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
};
const svg = (k, { size = 18, sw = 1.8 } = {}) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const hydrateIcons = (root = document) => $$('[data-icon]', root).forEach(el => {
  if (!el.dataset.done) { el.innerHTML = svg(el.dataset.icon, { size: +el.dataset.size || 18, sw: +el.dataset.sw || 1.8 }); el.dataset.done = 1; }
});
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement('textarea'); a.value = text; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
}

/* ───────────── markdown (small, safe) ───────────── */
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
       .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
       .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${codes[i]}</code>`);
}
function md(src) {
  src = String(src).replace(/[\u0001\u0002]/g, '');   /* reserved as internal placeholders */
  const blocks = [];
  src = src.replace(/```([\w+-]*)[^\n]*\n?([\s\S]*?)(```|$)/g, (_, lang, code) => { blocks.push({ lang, code: code.replace(/\n$/, '') }); return `\n\u0002${blocks.length - 1}\u0002\n`; });
  const lines = esc(src).split('\n');
  let out = '', para = [], list = null;
  const flushP = () => { if (para.length) { out += `<p>${inline(para.join('<br>'))}</p>`; para = []; } };
  const flushL = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd(); let m;
    if (!line.trim()) { flushP(); flushL(); continue; }
    if ((m = line.match(/^\u0002(\d+)\u0002$/))) {
      flushP(); flushL(); const b = blocks[m[1]];
      out += `<pre><header><span>${esc(b.lang || 'code')}</span><button type="button" class="code-copy">${svg('copy', { size: 13 })}Copy</button></header><code>${esc(b.code)}</code></pre>`;
    } else if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushP(); flushL(); out += '<hr>'; }
    else if ((m = line.match(/^&gt;\s?(.*)$/))) { flushP(); flushL(); out += `<blockquote>${inline(m[1])}</blockquote>`; }
    else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) { flushP(); if (list !== 'ul') { flushL(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (list !== 'ol') { flushL(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; }
    else { flushL(); para.push(line); }
  }
  flushP(); flushL();
  return out;
}

/* ───────────── state ───────────── */
const KEY = 'euroai:v3', OLD_KEY = 'euroai:v2';
const DEFAULT_SYSTEM = 'Your name is Euro. You are the AI assistant inside EuroAI, powered by VelStrox. Be friendly, accurate, and clear. Explain things simply when helpful.';
const S = { chats: [], currentId: null, settings: { model: '', temperature: 0.7, system: DEFAULT_SYSTEM }, theme: null };
const net = { online: false, models: [], defaultModel: 'llama3.2:1b', host: '' };
let streaming = false, controller = null, live = null, attachments = [], stick = true, pillBusy = false;

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || '{}');   /* v2 chats carry over */
    S.chats = d.chats || []; S.settings = { ...S.settings, ...(d.settings || {}) }; S.theme = d.theme || null;
  } catch { /* ignore corrupt storage */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ chats: S.chats.filter(c => c.messages.length), settings: S.settings, theme: S.theme })); }
  catch { toast('Browser storage is full - delete old chats to keep saving.'); }
}
function newChat() {
  S.chats = S.chats.filter(c => c.messages.length);
  const c = { id: uid(), title: 'New chat', created: Date.now(), messages: [], pdf: null };
  S.chats.unshift(c); S.currentId = c.id; return c;
}
const cur = () => S.chats.find(c => c.id === S.currentId) || newChat();
const model = () => S.settings.model || net.defaultModel;

/* ───────────── theme ───────────── */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const m = $('meta[name="theme-color"]'); if (m) m.content = t === 'dark' ? '#000000' : '#fbfbf9';
  window.koi && window.koi.setTheme(t);
}
function setTheme(t, x, y) {
  S.theme = t; save();
  if (!document.startViewTransition || reduced) { applyTheme(t); syncSeg(); return; }
  document.documentElement.style.setProperty('--vx', x + 'px'); document.documentElement.style.setProperty('--vy', y + 'px');
  document.startViewTransition(() => { applyTheme(t); syncSeg(); });
}
$('#themeBtn').addEventListener('click', e => {
  const r = e.currentTarget.getBoundingClientRect();
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', r.left + r.width / 2, r.top + r.height / 2);
});
function syncSeg() { const s = $('.seg'); if (!s) return; const t = document.documentElement.dataset.theme; s.dataset.v = t; $$('button', s).forEach(b => b.classList.toggle('on', b.dataset.v === t)); }

/* ───────────── server status ───────────── */
async function refreshStatus() {
  try {
    const r = await (await fetch('/api/status')).json();
    Object.assign(net, { online: r.online, models: r.models, defaultModel: r.default_model, host: r.host });
  } catch { net.online = false; }
  if (!S.settings.model || (net.models.length && !net.models.includes(S.settings.model))) {
    S.settings.model = net.models.includes(net.defaultModel) ? net.defaultModel : (net.models[0] || net.defaultModel);
  }
  $('#dot').classList.toggle('off', !net.online);
  $('#statusText').textContent = net.online ? `ollama · ${model()}` : 'ollama offline';
  const sl = $('#statusLine'); if (sl) sl.innerHTML = statusHtml();
}
const statusHtml = () => `<span class="dot${net.online ? '' : ' off'}"></span>${net.online ? `Ollama is running · ${net.models.length} model${net.models.length === 1 ? '' : 's'} installed` : 'Ollama is not reachable. Start it with “ollama serve”.'}`;

/* ───────────── routing ───────────── */
const PAGES = ['chat', 'history', 'pdf', 'settings'];
const TITLES = { chat: 'EuroAI', history: 'History · EuroAI', pdf: 'PDF Assistant · EuroAI', settings: 'Settings · EuroAI' };
const pageNow = () => { const h = location.hash.slice(1); return PAGES.includes(h) ? h : 'chat'; };
function moveInd(first) {
  const a = $('.nav a.active'), ind = $('#navInd'); if (!a) return;
  if (first) ind.classList.add('no-anim');
  ind.style.width = a.offsetWidth + 'px'; ind.style.transform = `translateX(${a.offsetLeft}px)`;
  if (first) requestAnimationFrame(() => requestAnimationFrame(() => ind.classList.remove('no-anim')));
}
function syncBody() {
  const p = pageNow(), chatting = p === 'chat' && cur().messages.length > 0;
  document.body.dataset.page = p;
  document.body.classList.toggle('chatting', chatting);
  document.body.classList.toggle('solid-top', p !== 'chat' || chatting);
  $('#chatCol').toggleAttribute('data-koi-skip', innerWidth < 1000);
  window.koi && window.koi.setMode(p !== 'chat' ? 'page' : chatting ? 'chat' : 'idle');
}
function route(first) {
  const p = pageNow();
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + p));
  $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.page === p));
  moveInd(first); document.title = TITLES[p];
  ({ chat: renderChat, history: renderHistory, pdf: renderPdf, settings: renderSettings })[p]();
  syncBody();
}
addEventListener('hashchange', () => route(false));
addEventListener('resize', () => { moveInd(false); syncBody(); });
function startNewChat(e) {
  if (e) e.preventDefault(); stopStream(); newChat(); attachments = []; renderAttach();
  if (pageNow() === 'chat') route(false); else location.hash = '#chat';
}
$('#newChat').addEventListener('click', startNewChat);
$('#brand').addEventListener('click', startNewChat);

/* ───────────── chat view ───────────── */
const SUGGEST = [
  { t: 'What does VelStrox offer?' }, { t: 'How long does a website take?' }, { t: 'Plan my project' },
];
const SUGGEST_PDF = [
  { t: 'Summarize this document', p: 'Summarize this document in a few short paragraphs.' },
  { t: 'List the key points', p: 'List the key points of this document as bullets.' },
  { t: 'Find dates & numbers', p: 'Find the important dates, names and numbers in this document.' },
];
function buildPills() {
  const list = cur().pdf ? SUGGEST_PDF : SUGGEST;
  $('#pills').innerHTML = list.map((s, i) => `<button type="button" class="pill" style="--d:${i}" data-p="${esc(s.p || s.t)}">${esc(s.t)}</button>`).join('');
}
$('#pills').addEventListener('click', e => { const b = e.target.closest('.pill'); if (b) fillAndSend(b.dataset.p); });
/* typed-in effect from the reference: the question is typed into the box, then asked */
async function fillAndSend(text) {
  if (streaming || pillBusy) return; pillBusy = true;
  try {
    input.focus({ preventScroll: true }); input.value = '';
    if (reduced) input.value = text; else for (const ch of text) { input.value += ch; autosize(); updateComposer(); await sleep(15); }
    autosize(); updateComposer(); if (!reduced) await sleep(280);
    if (input.value.trim() === text.trim()) composer.requestSubmit();
  } finally { pillBusy = false; }
}

function msgNode(m, i) {
  const el = document.createElement('div'); el.dataset.i = i;
  if (m.role === 'user') {
    el.className = 'msg user';
    const chips = (m.files || []).map(n => `<div class="chip">${svg('clip', { size: 12 })}${esc(n)}</div>`).join('');
    el.innerHTML = `<div class="stack"><div class="bubble">${chips}${esc(m.content).replace(/\n/g, '<br>')}</div><div class="time">${esc(m.time || '')}</div></div>`;
  } else {
    el.className = 'msg ai' + (m.error ? ' err-msg' : '');
    el.innerHTML = `<div class="m-mark" aria-hidden="true">${'<i></i>'.repeat(9)}</div><div class="ai-body"><div class="md"></div>
      <div class="actions">
        <button class="act" data-act="copy" aria-label="Copy reply" title="Copy">${svg('copy', { size: 16 })}</button>
        <button class="act${m.fb === 'up' ? ' on' : ''}" data-act="up" aria-label="Good reply" title="Good reply">${svg('up', { size: 16 })}</button>
        <button class="act${m.fb === 'down' ? ' on' : ''}" data-act="down" aria-label="Bad reply" title="Bad reply">${svg('down2', { size: 16 })}</button>
        <span class="time">${esc(m.time || '')}</span></div></div>`;
    paintAI(el, m);
  }
  return el;
}
function paintAI(el, m, { typing = false, isLive = false } = {}) {
  const md_ = $('.md', el);
  md_.classList.toggle('live', isLive && !typing);
  md_.innerHTML = typing ? '<div class="typing" aria-label="Euro is thinking"><i></i><i></i><i></i></div>'
    : m.error ? `<p class="err">${esc(m.content)}</p>` : md(m.content);
  el.classList.toggle('live-on', typing || isLive);
  el.classList.toggle('done', !typing && !isLive && !m.error);
}
function renderMessages() {
  const c = cur(), box = $('#messages'); box.innerHTML = '';
  c.messages.forEach((m, i) => {
    const el = msgNode(m, i); el.style.animation = 'none'; box.appendChild(el);
    if (live && live.msg === m) { live.el = el; paintAI(el, m, { typing: !m.content, isLive: true }); }
  });
}
function setChatting() {
  const c = cur(), on = c.messages.length > 0;
  $('#view-chat').classList.toggle('chatting', on);
  const bar = $('#pdfbar');
  if (c.pdf) {
    bar.hidden = false;
    bar.innerHTML = `${svg('file', { size: 18 })}<span class="n"><b>${esc(c.pdf.name)}</b> · ${c.pdf.chars.toLocaleString()} characters${c.pdf.pages ? ' · ' + c.pdf.pages + ' pages' : ''}</span><button type="button" id="pdfRemove">Remove</button>`;
  } else bar.hidden = true;
  input.placeholder = on ? 'Ask a follow-up…' : 'Start typing — EuroAI will make room…';
  $('#heroSub').innerHTML = c.pdf ? `Ask anything about “${esc(c.pdf.name)}”.` : '';
  syncBody();
}
$('#pdfbar').addEventListener('click', e => {
  if (e.target.id === 'pdfRemove') { cur().pdf = null; save(); setChatting(); buildPills(); toast('PDF removed from this chat'); }
});
function renderChat() {
  buildPills(); setChatting(); renderMessages(); updateComposer();
  requestAnimationFrame(() => { if (cur().messages.length) scrollDown(true); else scroller.scrollTop = 0; if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true }); });
}

const scroller = $('#scroller');
const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
function scrollDown(instant) { scroller.scrollTo({ top: scroller.scrollHeight, behavior: instant || reduced ? 'auto' : 'smooth' }); }
scroller.addEventListener('scroll', () => { stick = nearBottom(); $('#toBottom').classList.toggle('show', !stick && cur().messages.length > 0); }, { passive: true });
$('#toBottom').addEventListener('click', () => { stick = true; scrollDown(); });

/* message actions */
$('#messages').addEventListener('click', e => {
  const code = e.target.closest('.code-copy');
  if (code) {
    copyText($('code', code.closest('pre')).textContent);
    code.innerHTML = svg('check', { size: 13 }) + 'Copied'; setTimeout(() => code.innerHTML = svg('copy', { size: 13 }) + 'Copy', 1500); return;
  }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const el = b.closest('.msg'), m = cur().messages[+el.dataset.i]; if (!m) return;
  if (b.dataset.act === 'copy') {
    copyText(m.content); b.innerHTML = svg('check', { size: 16 }); b.classList.add('on');
    setTimeout(() => { b.innerHTML = svg('copy', { size: 16 }); b.classList.remove('on'); }, 1400);
  } else {
    m.fb = m.fb === b.dataset.act ? null : b.dataset.act; save();
    $$('[data-act=up],[data-act=down]', el).forEach(x => x.classList.remove('on'));
    if (m.fb) { b.classList.add('on'); toast(m.fb === 'up' ? 'Thanks for the feedback' : 'Thanks - noted'); }
  }
});

/* composer */
const input = $('#input'), composer = $('#composer');
function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 190) + 'px'; }
function updateComposer() {
  const ready = (input.value.trim().length > 0 || attachments.some(a => a.status === 'ok')) && !attachments.some(a => a.status === 'loading');
  composer.classList.toggle('ready', ready && !streaming);
  composer.classList.toggle('streaming', streaming);
  $('#sendBtn').setAttribute('aria-label', streaming ? 'Stop generating' : 'Send message');
  document.body.classList.toggle('typing', input.value.length > 0);            /* the grid fades in while you type… */
  window.koi && window.koi.setRoom(document.activeElement === input || input.value.length > 0);  /* …and the koi make room */
}
input.addEventListener('input', () => { autosize(); updateComposer(); });
input.addEventListener('focus', updateComposer);
input.addEventListener('blur', updateComposer);
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); composer.requestSubmit(); } });
composer.addEventListener('submit', e => {
  e.preventDefault();
  if (streaming) { stopStream(); return; }
  const files = attachments.filter(a => a.status === 'ok');
  if (!input.value.trim() && !files.length) return;
  if (attachments.some(a => a.status === 'loading')) { toast('Still reading your file...'); return; }
  const text = input.value; input.value = ''; autosize(); attachments = []; renderAttach(); send(text, files);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (streaming) stopStream();
  else if (pageNow() === 'chat' && input.value) { input.value = ''; autosize(); updateComposer(); }
});

/* attachments */
$('#attachBtn').addEventListener('click', () => $('#fileInput').click());
$('#fileInput').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
function renderAttach() {
  $('#attachRow').innerHTML = attachments.map((a, i) => `<span class="afile">${a.status === 'loading' ? '<span class="spin"></span>' : svg('clip', { size: 13 })}${esc(a.name)}<button type="button" data-rm="${i}" aria-label="Remove ${esc(a.name)}">${svg('x', { size: 12 })}</button></span>`).join('');
  updateComposer();
}
$('#attachRow').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { attachments.splice(+b.dataset.rm, 1); renderAttach(); } });
const FILE_TYPES = /\.(pdf|txt|md|csv|json|py)$/i;
async function extractFile(f) {
  if (!FILE_TYPES.test(f.name)) throw new Error(`${f.name}: unsupported file type. Use PDF, TXT, MD, CSV, JSON or PY.`);
  if (!/\.pdf$/i.test(f.name) && f.size < 1.5e6) {
    const text = (await f.text()).replace(/\u0000/g, '').trim();
    if (!text) throw new Error(`${f.name}: the file is empty.`);
    return { name: f.name, text };
  }
  const fd = new FormData(); fd.append('file', f);
  const r = await fetch('/api/extract', { method: 'POST', body: fd }); const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Could not read this file.');
  return j;
}
function addFiles(files) {
  if (pageNow() !== 'chat') return;
  files.forEach(f => {
    const a = { name: f.name, text: '', status: 'loading' }; attachments.push(a); renderAttach();
    extractFile(f).then(r => { a.text = r.text; a.status = 'ok'; })
      .catch(err => { attachments.splice(attachments.indexOf(a), 1); toast(err.message); })
      .finally(renderAttach);
  });
}
let dragDepth = 0;
addEventListener('dragenter', e => { if (pageNow() === 'chat' && e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#drop').classList.add('show'); } });
addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#drop').classList.remove('show'); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('#drop').classList.remove('show'); if (pageNow() === 'chat' && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

/* sending + streaming */
const chunkText = (t, size = 1200, ov = 150) => { const out = []; t = t.replace(/[ \t]+/g, ' '); for (let i = 0; i < t.length; i += size - ov) out.push(t.slice(i, i + size)); return out; };
function topChunks(chunks, q, k = 4) {
  const w = new Set((q.toLowerCase().match(/\w{3,}/g) || []));
  const sc = chunks.map(c => { const cw = new Set(c.toLowerCase().match(/\w{3,}/g) || []); let n = 0; w.forEach(x => cw.has(x) && n++); return n; });
  return [...chunks.keys()].sort((a, b) => sc[b] - sc[a] || a - b).slice(0, k).sort((a, b) => a - b).map(i => chunks[i]);
}
function buildMessages(chat) {
  let system = S.settings.system || DEFAULT_SYSTEM;
  const msgs = chat.messages.filter(m => !m.error && !(m === (live && live.msg)));
  if (chat.pdf) {
    const lastQ = [...msgs].reverse().find(m => m.role === 'user')?.content || '';
    system += `\n\nThe user is asking about the PDF "${chat.pdf.name}". Answer using only the excerpts below. If the answer is not in them, say you could not find it in the document.\n\n` + topChunks(chat.pdf.chunks, lastQ).join('\n---\n');
  }
  return [{ role: 'system', content: system }, ...msgs.slice(-20).map(m => ({
    role: m.role,
    content: m.context ? `Attached file (${(m.files || []).join(', ')}):\n"""\n${m.context}\n"""\n\n${m.content}` : m.content,
  }))];
}
/* Long files: keep the parts most relevant to the question instead of silently cutting the end off. */
const CONTEXT_LIMIT = 9000;
function fitContext(files, question) {
  const per = Math.floor(CONTEXT_LIMIT / files.length);
  let cut = false;
  const parts = files.map(f => {
    if (f.text.length <= per) return `[${f.name}]\n${f.text}`;
    cut = true;
    const picked = topChunks(chunkText(f.text), question || 'summary', Math.max(2, Math.floor(per / 1050)));
    return `[${f.name}] (long file: only the parts most relevant to the question are shown)\n${picked.join('\n...\n')}`;
  });
  if (cut) toast('Long file: using the parts most relevant to your question');
  return parts.join('\n\n');
}
function send(text, files = []) {
  if (streaming) return;
  text = (text || '').trim(); if (!text && !files.length) return;
  const chat = cur();
  const m = { role: 'user', content: text || 'Please summarize the attached file.', time: timeNow() };
  if (files.length) { m.files = files.map(f => f.name); m.context = fitContext(files, text); }
  chat.messages.push(m);
  if (chat.title === 'New chat') chat.title = (text || files[0].name).slice(0, 48);
  save(); setChatting();
  const el = msgNode(m, chat.messages.length - 1); $('#messages').appendChild(el);
  stick = true; requestAnimationFrame(() => scrollDown()); streamReply(chat);
}
let paintQueued = false;
function schedulePaint() {
  if (paintQueued) return; paintQueued = true;
  requestAnimationFrame(() => {
    paintQueued = false; if (!live || !live.el || !live.el.isConnected) return;
    paintAI(live.el, live.msg, { isLive: true }); if (stick) scroller.scrollTop = scroller.scrollHeight;
  });
}
async function streamReply(chat) {
  streaming = true; updateComposer();
  const reply = { role: 'assistant', content: '', time: timeNow() };
  chat.messages.push(reply);
  const el = msgNode(reply, chat.messages.length - 1); paintAI(el, reply, { typing: true });
  $('#messages').appendChild(el); live = { chatId: chat.id, msg: reply, el };
  if (stick) scrollDown();
  controller = new AbortController();
  let error = '', stopped = false;
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ model: model(), temperature: S.settings.temperature, messages: buildMessages(chat) }) });
    if (!res.ok || !res.body) { let msg = ''; try { msg = (await res.json()).error || ''; } catch {} if (msg) { error = msg; throw new Error('handled'); } throw new Error('server'); }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl; while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (!line) continue;
        let j; try { j = JSON.parse(line); } catch { continue; }
        if (j.error) { error = j.error; } else if (j.t) { reply.content += j.t; schedulePaint(); }
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') stopped = true; else if (!error) error = 'Could not reach the EuroAI server. Make sure "python app.py" is still running.';
  }
  streaming = false; controller = null;
  if (error && !reply.content) { reply.content = error; reply.error = true; }
  else if (error) reply.content += `\n\n*(Response interrupted: ${error})*`;
  else if (stopped && !reply.content) { chat.messages.splice(chat.messages.indexOf(reply), 1); }
  else if (!reply.content) { reply.content = 'The model returned an empty response. Try again, or pick a different model in Settings.'; reply.error = true; }
  const wasLive = live; live = null; save();
  if (wasLive && wasLive.el.isConnected) {
    if (!chat.messages.includes(reply)) wasLive.el.remove();
    else { wasLive.el.className = 'msg ai' + (reply.error ? ' err-msg' : ''); wasLive.el.style.animation = 'none'; paintAI(wasLive.el, reply); wasLive.el.dataset.i = chat.messages.indexOf(reply); }
  }
  updateComposer(); if (stick) scroller.scrollTop = scroller.scrollHeight;
}
function stopStream() { if (controller) controller.abort(); }

/* ───────────── other pages ───────────── */
const savedChats = () => S.chats.filter(c => c.messages.length);
function openChat(id) { stopStream(); S.currentId = id; attachments = []; renderAttach(); if (pageNow() === 'chat') route(false); else location.hash = '#chat'; }
const badge = () => `<div class="badge">${Array.from({ length: 8 }, (_, k) => `<i style="--k:${k}"></i>`).join('')}</div>`;
const itemHtml = (c, i, anim = true) => `
  <div class="panel item${anim ? ' rise' : ''}" style="--d:${i + 2}" role="button" tabindex="0" data-id="${c.id}">
    <div class="t"><b>${esc(c.title)}</b><span>${dateFmt(c.created)} · ${c.messages.length} messages${c.pdf ? ' · PDF' : ''}</span></div>
    <button class="del" data-del="${c.id}" aria-label="Delete chat" title="Delete">${svg('trash', { size: 17 })}</button>
  </div>`;

function renderHistory() {
  $('#historyCol').innerHTML = `
    <div class="page-title rise" style="--d:0">History</div>
    <p class="page-sub rise" style="--d:1">Pick up a conversation where you left off.</p>
    <label class="panel search rise" style="--d:2">${svg('search', { size: 18 })}<input id="hSearch" type="search" placeholder="Search your chats…" aria-label="Search chats"></label>
    <div class="list" id="hList"></div>`;
  paintHistory('');
}
function paintHistory(q, anim = true) {
  const chats = savedChats().filter(c => !q || c.title.toLowerCase().includes(q) || c.messages.some(m => m.content.toLowerCase().includes(q)));
  $('#hList').innerHTML = chats.length ? chats.map((c, i) => itemHtml(c, Math.min(i, 8), anim)).join('')
    : `<div class="empty">${badge()}<div>${q ? 'No chats match your search.' : 'No conversations yet. Ask something and it will show up here.'}</div></div>`;
}
$('#historyCol').addEventListener('input', e => { if (e.target.id === 'hSearch') paintHistory(e.target.value.trim().toLowerCase(), false); });
$('#historyCol').addEventListener('click', e => {
  const d = e.target.closest('[data-del]');
  if (d) {
    e.stopPropagation(); const row = d.closest('.item');
    row.style.transition = 'transform .45s var(--ease),opacity .35s'; row.style.transform = 'translateX(40px)'; row.style.opacity = '0';
    setTimeout(() => { S.chats = S.chats.filter(c => c.id !== d.dataset.del); if (S.currentId === d.dataset.del) newChat(); save(); paintHistory($('#hSearch').value.trim().toLowerCase(), false); }, reduced ? 0 : 320);
    return;
  }
  const it = e.target.closest('.item'); if (it) openChat(it.dataset.id);
});
$('#historyCol').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('item')) openChat(e.target.dataset.id); });

function renderPdf() {
  $('#pdfCol').innerHTML = `
    <div class="page-title rise" style="--d:0">PDF Assistant</div>
    <p class="page-sub rise" style="--d:1">Upload a PDF, then ask questions about what's inside.</p>
    <div class="drop-zone rise" style="--d:2" id="pdfZone" tabindex="0" role="button" aria-label="Upload a PDF">
      <div class="up">${svg('upload', { size: 24 })}</div><b>Drop a PDF here, or click to browse</b><span>Text-based PDFs work best. Everything is read on your own computer.</span>
    </div>`;
}
async function loadPdf(file) {
  if (!file) return; const z = $('#pdfZone'); z.classList.add('busy'); z.querySelector('b').textContent = 'Reading your PDF…';
  try {
    const fd = new FormData(); fd.append('file', file);
    const r = await fetch('/api/extract', { method: 'POST', body: fd }), j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Could not read this PDF.');
    stopStream(); const c = newChat();
    c.title = 'PDF: ' + j.name.slice(0, 40); c.pdf = { name: j.name, chars: j.chars, pages: j.pages, chunks: chunkText(j.text.slice(0, 400000)) };
    save(); if (pageNow() === 'chat') route(false); else location.hash = '#chat';
  } catch (err) { toast(err.message); z.classList.remove('busy'); z.querySelector('b').textContent = 'Drop a PDF here, or click to browse'; }
}
$('#pdfCol').addEventListener('click', e => { if (e.target.closest('#pdfZone')) $('#pdfInput').click(); });
$('#pdfCol').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pdfZone') $('#pdfInput').click(); });
$('#pdfInput').addEventListener('change', e => { loadPdf(e.target.files[0]); e.target.value = ''; });
$('#pdfCol').addEventListener('dragover', e => { e.preventDefault(); $('#pdfZone')?.classList.add('over'); });
$('#pdfCol').addEventListener('dragleave', () => $('#pdfZone')?.classList.remove('over'));
$('#pdfCol').addEventListener('drop', e => { e.preventDefault(); $('#pdfZone')?.classList.remove('over'); loadPdf(e.dataTransfer.files[0]); });

function renderSettings() {
  const s = S.settings, models = net.models.includes(s.model) || !net.models.length ? net.models : [s.model, ...net.models];
  $('#settingsCol').innerHTML = `
    <div class="page-title rise" style="--d:0">Settings</div>
    <p class="page-sub rise" style="--d:1">Choose your local model and how it responds. Changes save automatically.</p>
    <div class="panel form rise" style="--d:2">
      <div class="field"><label for="sModel">Model</label>
        ${models.length ? `<select id="sModel">${models.map(m => `<option value="${esc(m)}"${m === s.model ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select>`
          : `<input id="sModel" type="text" value="${esc(s.model)}" placeholder="llama3.2:1b">`}
        <small id="statusLine" class="status-line">${statusHtml()}</small></div>
      <div class="field"><label for="sTemp">Creativity (temperature)</label>
        <div class="range"><input id="sTemp" type="range" min="0" max="1.5" step="0.05" value="${s.temperature}"><output id="sTempOut">${(+s.temperature).toFixed(2)}</output></div>
        <small>Lower is more precise, higher is more imaginative.</small></div>
      <div class="field"><label for="sSys">System prompt</label><textarea id="sSys">${esc(s.system)}</textarea></div>
      <div class="field"><label>Theme</label>
        <div class="seg" data-v="${document.documentElement.dataset.theme}" id="seg"><i></i>
          <button type="button" data-v="light">${svg('sun', { size: 16 })}Light</button><button type="button" data-v="dark">${svg('moon', { size: 16 })}Dark</button></div></div>
    </div>
    <div class="row-btns rise" style="--d:3"><button class="btn danger" id="clearAll">${svg('trash', { size: 17 })}<span>Delete all chat history</span></button></div>`;
  syncSeg(); rangeFill($('#sTemp'));
}
const rangeFill = r => r.style.setProperty('--p', (r.value / r.max * 100) + '%');
let saveT;
const autosave = () => { clearTimeout(saveT); saveT = setTimeout(() => { save(); $('#statusText').textContent = net.online ? `ollama · ${model()}` : 'ollama offline'; toast('Settings saved'); }, 500); };
$('#settingsCol').addEventListener('input', e => {
  if (e.target.id === 'sModel') { S.settings.model = e.target.value.trim() || net.defaultModel; autosave(); }
  if (e.target.id === 'sTemp') { S.settings.temperature = +e.target.value; $('#sTempOut').textContent = (+e.target.value).toFixed(2); rangeFill(e.target); autosave(); }
  if (e.target.id === 'sSys') { S.settings.system = e.target.value || DEFAULT_SYSTEM; autosave(); }
});
$('#settingsCol').addEventListener('click', e => {
  const seg = e.target.closest('.seg button');
  if (seg) { const r = seg.getBoundingClientRect(); setTheme(seg.dataset.v, r.left + r.width / 2, r.top + r.height / 2); return; }
  const c = e.target.closest('#clearAll');
  if (c) {
    const label = $('span', c);
    if (!c.classList.contains('confirm')) { c.classList.add('confirm'); label.textContent = 'Click again to confirm'; setTimeout(() => { c.classList.remove('confirm'); label.textContent = 'Delete all chat history'; }, 3500); }
    else { stopStream(); S.chats = []; newChat(); save(); toast('Chat history deleted'); c.classList.remove('confirm'); label.textContent = 'Delete all chat history'; }
  }
});

/* ───────────── boot ───────────── */
load();
applyTheme(S.theme || document.documentElement.dataset.theme || 'dark');
newChat();
hydrateIcons();
if (location.hash === '#home') history.replaceState(null, '', '#chat');
route(true);
document.fonts && document.fonts.ready.then(() => moveInd(false));
refreshStatus().then(() => { if (pageNow() === 'settings') renderSettings(); });
setInterval(refreshStatus, 10000);
addEventListener('pagehide', save);
})();
