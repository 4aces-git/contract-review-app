// Chat persistence and history (Supabase `chat_messages`).
// Saving is silent by design: a failed save is only logged, never shown, never awaited by the chat.

const CHAT_LIMIT = 200;      // rows loaded when opening one contract
const LIST_LIMIT = 1000;     // rows scanned to build the contract list (columns: name + time only)
const seenContracts = new Set(); // contracts already shown/saved in this page session

function contractNameFrom(fileName) {
  const name = String(fileName || '').replace(/\.[^./\\]+$/, '').trim();
  return name || 'Untitled contract';
}

// ---- Saving ---------------------------------------------------------------
function saveChatMessage(fileName, question, data) {
  try {
    const contractName = contractNameFrom(fileName);
    seenContracts.add(contractName);
    const citation = (Array.isArray(data.citation) ? data.citation : [])
      .filter(Boolean).map(c => (typeof c === 'string' ? c : JSON.stringify(c)));
    const reasoning = typeof data.reasoning === 'string' && data.reasoning.trim() ? data.reasoning : null;
    Supabase.insert('chat_messages', {
      contract_name: contractName,
      question,
      response: String(data.response ?? ''),
      citation: citation.length ? citation : null,
      reasoning,
    }).catch(err => console.warn('Chat message was not saved:', err));
  } catch (err) {
    console.warn('Chat message was not saved:', err);
  }
}

// ---- Rendering a saved Q&A pair with the live chat's own components --------
function buildPair(row) {
  const q = document.createElement('div');
  q.className = 'message user';
  q.textContent = row.question;
  const a = document.createElement('div');
  a.className = 'message assistant';
  renderAnswer(a, { response: row.response, citation: row.citation || [], reasoning: row.reasoning || '' });
  return [q, a];
}

function fetchContractRows(name) {
  const q = `select=question,response,citation,reasoning,created_at&contract_name=eq.${encodeURIComponent(name)}`
    + `&order=created_at.desc&limit=${CHAT_LIMIT}`;
  return Supabase.select('chat_messages', q).then(rows => rows.reverse());
}

// Reload survival: when a contract with saved chats is opened, show its earlier Q&A above the status line.
function restoreChatHistory(fileName, anchorEl) {
  const name = contractNameFrom(fileName);
  if (seenContracts.has(name) || !Supabase.isConfigured()) return;
  seenContracts.add(name);
  fetchContractRows(name).then(rows => {
    if (!rows.length || !anchorEl.isConnected) return;
    const label = document.createElement('div');
    label.className = 'thread-divider';
    label.textContent = 'Earlier conversation';
    const nodes = [label, ...rows.flatMap(buildPair)];
    const end = document.createElement('div');
    end.className = 'thread-divider';
    end.textContent = 'Now';
    nodes.push(end);
    nodes.forEach(n => messages.insertBefore(n, anchorEl));
    messages.scrollTop = messages.scrollHeight;
  }).catch(err => {
    seenContracts.delete(name);
    console.warn('Could not load earlier chat:', err);
  });
}

// ---- History panel --------------------------------------------------------
(() => {
  const dialog = document.getElementById('history-dialog');
  const body = document.getElementById('history-body');
  const title = document.getElementById('history-title');
  const backBtn = document.getElementById('history-back');
  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let token = 0; // ignores stale responses

  function skeleton(n) {
    body.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'history-list';
    wrap.setAttribute('aria-busy', 'true');
    for (let i = 0; i < n; i++) {
      const s = document.createElement('div');
      s.className = 'skeleton skeleton--row';
      wrap.appendChild(s);
    }
    body.appendChild(wrap);
  }

  function showMessage(text, retry) {
    body.replaceChildren();
    const box = document.createElement('div');
    box.className = retry ? 'history-state history-state--error' : 'history-state';
    const p = document.createElement('p');
    p.textContent = text;
    if (retry) p.setAttribute('role', 'alert');
    box.appendChild(p);
    if (retry) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-secondary';
      btn.textContent = 'Try again';
      btn.addEventListener('click', retry);
      box.appendChild(btn);
    }
    body.appendChild(box);
  }

  function setView(isList, name) {
    backBtn.hidden = isList;
    title.textContent = isList ? 'Chat history' : name;
    title.title = isList ? '' : name;
  }

  async function showList() {
    const my = ++token;
    setView(true);
    skeleton(4);
    try {
      if (!Supabase.isConfigured()) throw new Error('Supabase is not configured');
      const rows = await Supabase.select('chat_messages',
        `select=contract_name,created_at&order=created_at.desc&limit=${LIST_LIMIT}`);
      if (my !== token) return;
      const byName = new Map();
      for (const r of rows) { // rows arrive newest first
        const g = byName.get(r.contract_name);
        if (g) g.count++; else byName.set(r.contract_name, { name: r.contract_name, count: 1, last: r.created_at });
      }
      if (!byName.size) { showMessage('No chat history yet'); return; }
      const list = document.createElement('ul');
      list.className = 'history-list';
      [...byName.values()].sort((a, b) => new Date(b.last) - new Date(a.last)).forEach(g => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'history-item';
        const n = document.createElement('span');
        n.className = 'history-item__name';
        n.textContent = g.name;
        n.title = g.name;
        const meta = document.createElement('span');
        meta.className = 'history-item__meta';
        meta.textContent = `${g.count} ${g.count === 1 ? 'question' : 'questions'} · Last message ${fmt.format(new Date(g.last))}`;
        btn.append(n, meta);
        btn.addEventListener('click', () => showConversation(g.name));
        li.appendChild(btn);
        list.appendChild(li);
      });
      body.replaceChildren(list);
    } catch (err) {
      if (my !== token) return;
      console.error(err);
      showMessage('We couldn’t load your chat history. Check your connection and try again.', showList);
    }
  }

  async function showConversation(name) {
    const my = ++token;
    setView(false, name);
    skeleton(3);
    try {
      const rows = await fetchContractRows(name);
      if (my !== token) return;
      if (!rows.length) { showMessage('No chat history yet'); return; }
      const thread = document.createElement('div');
      thread.className = 'messages history-thread';
      thread.setAttribute('role', 'log');
      rows.flatMap(buildPair).forEach(n => thread.appendChild(n));
      body.replaceChildren(thread);
    } catch (err) {
      if (my !== token) return;
      console.error(err);
      showMessage('We couldn’t load this conversation. Check your connection and try again.', () => showConversation(name));
    }
  }

  // Refetch every time the panel opens, so newly saved messages appear without a manual refresh.
  document.getElementById('history-btn').addEventListener('click', () => { dialog.showModal(); showList(); });
  backBtn.addEventListener('click', showList);
  document.getElementById('history-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('mousedown', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { token++; });
})();
