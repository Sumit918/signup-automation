const API = 'https://api.mail.tm';
const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Safe request: returns { status, ok, data, raw } and never throws on empty/non-JSON bodies
async function request(url, options = {}) {
  const res = await fetch(url, options);
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  return { status: res.status, ok: res.ok, data, raw };
}

// mail.tm returns either a plain array or a { 'hydra:member': [...] } object
function toList(data) {
  if (Array.isArray(data)) return data;
  return (data && data['hydra:member']) || [];
}

// Creates a brand-new temporary inbox and returns its address + login token
export async function createMailbox() {
  const domainsRes = await request(`${API}/domains`, { headers: { Accept: 'application/json' } });
  const domains = toList(domainsRes.data);
  if (!domains.length) {
    throw new Error(`Could not load mail domains (status ${domainsRes.status})`);
  }

  const address = `qa${Date.now()}@${domains[0].domain}`;
  const password = 'Mail@12345';

  const acc = await request(`${API}/accounts`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ address, password }),
  });
  if (!acc.ok) throw new Error(`Could not create mailbox (status ${acc.status}): ${acc.raw}`);

  const tok = await request(`${API}/token`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ address, password }),
  });
  if (!tok.ok || !tok.data?.token) {
    throw new Error(`Could not log in to mailbox (status ${tok.status}): ${tok.raw}`);
  }
  return { address, token: tok.data.token };
}

// Turns an email body into plain text so we don't match numbers inside HTML/CSS
function toPlainText(message) {
  if (message.text) return message.text;
  const html = Array.isArray(message.html) ? message.html.join(' ') : message.html || '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');
}

// Polls the inbox until an email containing a 6-digit code arrives
export async function waitForOtp(token, timeoutMs = 90000) {
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const end = Date.now() + timeoutMs;
  let lastStatus = 'no response yet';

  while (Date.now() < end) {
    const list = await request(`${API}/messages`, { headers });
    lastStatus = `status ${list.status}`;

    if (list.ok) {
      const messages = toList(list.data);
      if (messages.length > 0) {
        const msg = await request(`${API}/messages/${messages[0].id}`, { headers });
        if (msg.ok && msg.data) {
          const match = toPlainText(msg.data).match(/(?<![#\w])\d{6}(?!\w)/);
          if (match) return match[0];
        }
      }
    }
    await sleep(3000);
  }
  throw new Error(`OTP email was not received in time (last inbox check: ${lastStatus})`);
}