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

// Presentation-only references (no integration logic depends on these).
const docHeader = document.getElementById('doc-header');
const docNameEl = document.getElementById('doc-name');
const docStatus = document.getElementById('doc-status');
const emptyState = document.getElementById('empty-state');
const openLink = document.getElementById('open-link');
const chatContext = document.getElementById('chat-context');
const suggestions = document.getElementById('suggestions');
const workspace = document.querySelector('.workspace');

function setDocStatus(kind, label) {
  docStatus.className = `badge badge--${kind}`;
  docStatus.textContent = label;
}

// Webhook URLs come from config.js (window.APP_CONFIG), which loads before this file.
const { INGEST_URL, CHAT_URL } = window.APP_CONFIG || {};
const isConfigured = u => typeof u === 'string' && /^https?:\/\//.test(u) && !u.includes('YOUR_');
const configured = isConfigured(INGEST_URL) && isConfigured(CHAT_URL);

// fetch with a timeout so a stalled webhook cannot leave the UI waiting forever.
async function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`the server did not respond within ${Math.round(ms / 1000)}s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
let currentUrl = null;
let currentFile = null;   // set only after the contract has been indexed successfully
let uploadToken = 0;      // lets a newer upload cancel the result of an older one

// The chat stays locked until the contract has been indexed.
function setChatEnabled(enabled) {
  input.disabled = !enabled;
  sendBtn.disabled = !enabled || !input.value.trim();
  input.placeholder = enabled ? 'Ask a question about the contract' : 'Upload and index a contract to start';
}
setChatEnabled(false);

async function ingestFile(file) {
  const body = new FormData();
  body.append('data', file, file.name);
  const res = await fetchWithTimeout(INGEST_URL, { method: 'POST', body }, 120000);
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
  if (!configured) {
    showError('The app is not configured. Copy config.example.js to config.js and set the webhook URLs.');
    return;
  }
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
  emptyState.hidden = true;

  fileNameEl.textContent = file.name;
  fileNameEl.title = file.name;
  replaceBtn.hidden = false;
  openLink.href = currentUrl;
  openLink.hidden = false;
  docNameEl.textContent = file.name;
  docNameEl.title = file.name;
  docHeader.hidden = false;
  fileMetaEl.textContent = formatSize(file.size);
  chatContext.textContent = file.name;
  chatContext.hidden = false;
  suggestions.hidden = true;
  setDocStatus('info', 'Indexing…');

  const token = ++uploadToken;
  const status = addMessage('assistant', 'Indexing contract…');
  ingestFile(file)
    .then(() => {
      if (token !== uploadToken) { status.remove(); return; }
      currentFile = file;
      status.textContent = `Loaded "${file.name}". What would you like to know?`;
      setDocStatus('success', 'Indexed');
      suggestions.hidden = false;
      setChatEnabled(true);
      input.focus();
      restoreChatHistory(file.name, status); // prior Q&A for this contract, if any
    })
    .catch(err => {
      if (token !== uploadToken) { status.remove(); return; }
      console.error(err);
      setDocStatus('danger', 'Indexing failed');
      showError(`Indexing failed: ${err.message}`); // visible in the document pane, not only in the chat thread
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
  suggestions.hidden = true;
  input.value = '';
  sendBtn.disabled = true;

  if (!currentFile) {
    addMessage('assistant', 'Please upload a contract PDF first, then ask your question.');
    return;
  }

  const pending = addMessage('assistant', '');
  pending.innerHTML = '<span class="typing" aria-label="Typing"><span></span><span></span><span></span></span>';

  const askedAbout = currentFile.name; // the contract this question belongs to, even if it is replaced meanwhile
  askWebhook(text, askedAbout)
    .then(data => {
      if (!currentFile || currentFile.name !== askedAbout) {
        // The contract was replaced while this answer was pending; it would land in the wrong thread.
        pending.textContent = 'This answer was discarded because the contract changed. Please ask again.';
        return;
      }
      renderAnswer(pending, data);
      saveChatMessage(askedAbout, text, data); // fire-and-forget; never affects the chat
    })
    .catch(err => {
      console.error(err);
      pending.classList.add('error-message');
      pending.textContent = `Sorry, the request failed (${err.message}). Please try again.`;
    })
    .finally(() => { messages.scrollTop = messages.scrollHeight; });
});

async function askWebhook(message, contractName) {
  const body = new FormData();
  body.append('message', message);
  body.append('contract_name', contractName);

  const res = await fetchWithTimeout(CHAT_URL, { method: 'POST', body }, 90000);
  const raw = await res.text();
  const snippet = raw.trim().slice(0, 200) || '(empty body)';
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${snippet}`);

  const data = extractAnswer(raw);
  if (data) return data;
  // Fallback: the webhook returned plain text instead of the JSON shape.
  if (!raw.trim()) throw new Error('the webhook returned an empty response');
  if (/^[\[{]/.test(raw.trim())) throw new Error('the webhook returned an unexpected response');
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

  // Sources and reasoning are collapsed disclosures, shown only when the response has them.
  const citations = Array.isArray(data.citation) ? data.citation.filter(Boolean) : [];
  if (citations.length) {
    const details = document.createElement('details');
    details.className = 'disclosure';
    const summary = document.createElement('summary');
    summary.textContent = `Sources (${citations.length})`;
    const list = document.createElement('ul');
    list.className = 'citations';
    citations.forEach(c => {
      const li = document.createElement('li');
      li.textContent = typeof c === 'string' ? c : JSON.stringify(c);
      list.appendChild(li);
    });
    details.append(summary, list);
    el.appendChild(details);
  }

  if (data.reasoning) {
    const details = document.createElement('details');
    details.className = 'disclosure';
    const summary = document.createElement('summary');
    summary.textContent = 'Show model reasoning';
    const p = document.createElement('div');
    p.className = 'reasoning';
    p.textContent = data.reasoning;
    details.append(summary, p);
    el.appendChild(details);
  }
}

// Suggested questions go through the normal submit path, exactly like typed messages.
suggestions.addEventListener('click', e => {
  const btn = e.target.closest('.suggestion');
  if (!btn || input.disabled) return;
  input.value = btn.textContent;
  sendBtn.disabled = false;
  form.requestSubmit();
});

// Small screens: one pane at a time.
document.querySelectorAll('.view-switch__btn').forEach(btn =>
  btn.addEventListener('click', () => {
    workspace.dataset.view = btn.dataset.view;
    document.querySelectorAll('.view-switch__btn').forEach(b =>
      b.setAttribute('aria-pressed', String(b === btn)));
  }));
