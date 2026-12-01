const fileInput = document.getElementById('file-input');
const dropZone = document.getElementById('drop-zone');
const viewerWrap = document.getElementById('viewer-wrap');
const viewer = document.getElementById('pdf-viewer');
const fileNameEl = document.getElementById('file-name');
const fileMetaEl = document.getElementById('file-meta');
const replaceBtn = document.getElementById('replace-btn');
const errorEl = document.getElementById('upload-error');
const form = document.getElementById('chat-form');
const input = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const messages = document.getElementById('messages');

const INGEST_URL = 'https://fouraces.app.n8n.cloud/webhook-test/ab25033f-5b82-4a79-ba47-3fc6a75d529b';
const CHAT_URL = 'https://fouraces.app.n8n.cloud/webhook-test/226abf88-2457-4e7d-bf50-7a5afd8441d2';
let currentUrl = null;
let currentFile = null;   // set only after the contract has been indexed successfully
let uploadToken = 0;      // lets a newer upload cancel the result of an older one

// The chat stays locked until the contract has been indexed.
function setChatEnabled(enabled) {
  input.disabled = !enabled;
  sendBtn.disabled = !enabled || !input.value.trim();
}
setChatEnabled(false);

async function ingestFile(file) {
  const body = new FormData();
  body.append('data', file, file.name);
  const res = await fetch(INGEST_URL, { method: 'POST', body });
  if (!res.ok) {
    const raw = await res.text();
    throw new Error(`HTTP ${res.status}: ${raw.trim().slice(0, 200) || '(empty body)'}`);
  }
}

function showError(msg) {
  errorEl.textContent = msg;
  errorEl.hidden = !msg;
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadFile(file) {
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    showError('Please upload a PDF file.');
    return;
  }
  showError('');
  currentFile = null;
  setChatEnabled(false);
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);

  viewer.src = currentUrl;
  viewerWrap.hidden = false;
  dropZone.hidden = true;

  fileNameEl.textContent = file.name;
  fileNameEl.hidden = false;
  replaceBtn.hidden = false;
  fileMetaEl.textContent = formatSize(file.size);

  const token = ++uploadToken;
  const status = addMessage('assistant', 'Indexing contract…');
  ingestFile(file)
    .then(() => {
      if (token !== uploadToken) return;
      currentFile = file;
      status.textContent = `Loaded "${file.name}". What would you like to know?`;
      setChatEnabled(true);
      input.focus();
    })
    .catch(err => {
      if (token !== uploadToken) return;
      console.error(err);
      status.classList.add('error-message');
      status.textContent = `Sorry, the contract could not be indexed (${err.message}). Please upload it again using "Replace file".`;
    })
    .finally(() => { messages.scrollTop = messages.scrollHeight; });
}

fileInput.addEventListener('change', () => {
  loadFile(fileInput.files[0]);
  fileInput.value = '';
});

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
replaceBtn.addEventListener('click', () => fileInput.click());

// Drag and drop anywhere on the contract panel (also works when replacing)
const contractPanel = document.querySelector('.contract-panel');
['dragenter', 'dragover'].forEach(evt =>
  contractPanel.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.add('dragover'); }));
['dragleave', 'drop'].forEach(evt =>
  contractPanel.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.remove('dragover'); }));
contractPanel.addEventListener('drop', e => loadFile(e.dataTransfer.files[0]));

function addMessage(role, text) {
  const el = document.createElement('div');
  el.className = `message ${role}`;
  el.textContent = text;
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
  return el;
}

input.addEventListener('input', () => {
  sendBtn.disabled = input.disabled || !input.value.trim();
});

form.addEventListener('submit', e => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  addMessage('user', text);
  input.value = '';
  sendBtn.disabled = true;

  if (!currentFile) {
    addMessage('assistant', 'Please upload a contract PDF first, then ask your question.');
    return;
  }

  const pending = addMessage('assistant', '');
  pending.innerHTML = '<span class="typing" aria-label="Typing"><span></span><span></span><span></span></span>';

  askWebhook(text)
    .then(data => renderAnswer(pending, data))
    .catch(err => {
      console.error(err);
      pending.classList.add('error-message');
      pending.textContent = `Sorry, the request failed (${err.message}). Please try again.`;
    })
    .finally(() => { messages.scrollTop = messages.scrollHeight; });
});

async function askWebhook(message) {
  const body = new FormData();
  body.append('message', message);

  const res = await fetch(CHAT_URL, { method: 'POST', body });
  const raw = await res.text();
  const snippet = raw.trim().slice(0, 200) || '(empty body)';
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${snippet}`);

  const data = extractAnswer(raw);
  if (data) return data;
  // Fallback: the webhook returned plain text instead of the JSON shape.
  if (!raw.trim()) throw new Error('the webhook returned an empty response');
  return { response: raw.trim(), citation: [], reasoning: '' };
}

// Parse the webhook body, tolerating code fences, arrays, and wrapper keys like "output".
function extractAnswer(raw) {
  let value = raw;
  for (let i = 0; i < 4; i++) {
    if (typeof value === 'string') {
      const s = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      try { value = JSON.parse(s); } catch { return null; }
    }
    if (Array.isArray(value)) value = value[0];
    if (value && typeof value === 'object') {
      if (typeof value.response === 'string') return value;
      const inner = value.output ?? value.text ?? value.json ?? value.data;
      if (inner === undefined) return null;
      value = inner;
    } else if (typeof value !== 'string') {
      return null;
    }
  }
  return null;
}

function renderAnswer(el, data) {
  el.textContent = '';

  const answer = document.createElement('div');
  answer.textContent = data.response;
  el.appendChild(answer);

  const citations = Array.isArray(data.citation) ? data.citation.filter(Boolean) : [];
  if (citations.length) {
    const label = document.createElement('div');
    label.className = 'answer-label';
    label.textContent = 'Citations';
    const list = document.createElement('ul');
    list.className = 'citations';
    citations.forEach(c => {
      const li = document.createElement('li');
      li.textContent = c;
      list.appendChild(li);
    });
    el.append(label, list);
  }

  if (data.reasoning) {
    const label = document.createElement('div');
    label.className = 'answer-label';
    label.textContent = 'Reasoning';
    const p = document.createElement('div');
    p.className = 'reasoning';
    p.textContent = data.reasoning;
    el.append(label, p);
  }
}
