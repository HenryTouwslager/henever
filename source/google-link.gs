/**
 * Henever link
 *
 * This small script runs inside your own Google account. It lets the Henever
 * app read and change the events on your main Google calendar, and it keeps a
 * backup copy of the things that never go on the calendar (shifts, finger
 * writing, entries marked "Only in this app") in this script's own storage.
 *
 * To connect the first device: choose allow beside Run and press Run. Then, in
 * Henever, paste this script's Web app address and press Connect within 10
 * minutes. After that, use Add another device in Henever.
 *
 * The script makes its own key and gives it only to a device you let in. The
 * key together with the Web app address works like a password.
 * To cut off every device at once: choose newKey beside Run and press Run.
 *
 * Needs: Services > Google Calendar API (named "Calendar").
 * Deploy as: Web app, Execute as "Me", Who has access "Anyone".
 */
const CAL = 'primary';

/** Run this, then connect in Henever within 10 minutes. One run lets one device in. */
function allow() {
  PropertiesService.getScriptProperties().setProperty('open', String(Date.now() + 10 * 60000));
  console.log('Ready. Now press Connect in Henever, within 10 minutes.');
}

/** Run this to cut off every connected device. Each one then has to be connected again. */
function newKey() {
  PropertiesService.getScriptProperties().setProperty('key', Utilities.getUuid().replace(/-/g, ''));
  console.log('Done. Every device has to be connected again.');
}

function key_() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('key')) newKey();
  return p.getProperty('key');
}
function letIn_() {
  const p = PropertiesService.getScriptProperties();
  if (Date.now() > Number(p.getProperty('open') || 0)) return { ok: false, err: 'not allowed yet' };
  p.deleteProperty('open');
  return { ok: true, k: key_() };
}

function doGet() {
  return ContentService.createTextOutput('Henever link is on.');
}

function doPost(e) {
  let q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return reply({ ok: false, err: 'bad request' }); }
  if (q && q.join) return reply(letIn_());
  if (!q || q.k !== key_()) return reply({ ok: false, err: 'wrong key' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return reply({ ok: false, err: 'busy' });
  try {
    const now = Date.now();
    const res = (q.ch || []).map(function (c) { return applyChange(c, q.z); });
    const kept = keepPrivate(q.pr || {}, q.ps || 0, now);
    const ev = listEvents(q.from, q.to, q.z);
    return reply({ ok: true, v: 1, now: now, res: res, ev: ev, pr: kept.docs, warn: kept.warn });
  } catch (x) {
    return reply({ ok: false, err: message(x) });
  } finally {
    lock.releaseLock();
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function message(x) { return String((x && x.message) || x); }
function isGone(x) { return /not found|404|410|has been deleted|resource.*deleted/i.test(message(x)); }
function isTaken(x) { return /already exists|409|duplicate/i.test(message(x)); }

/* ---- Google calendar ---- */

/** One change from the app: add, edit or delete. Only the fields that changed are sent. */
function applyChange(c, zone) {
  try {
    if (c.op === 'del') {
      try { Calendar.Events.remove(CAL, c.i); } catch (x) { if (!isGone(x)) throw x; }
      return { i: c.i, ok: 1, gone: 1 };
    }
    const body = toGoogle(c, zone);

    if (c.n) { // new in the app, or brought back with Undo
      if (/^h[0-9a-v]{21}$/.test(c.i)) {
        try {
          body.id = c.i;
          return done(c, Calendar.Events.insert(body, CAL));
        } catch (x) {
          if (!isTaken(x)) throw x;
          delete body.id;
        }
      }
      body.status = 'confirmed';
      return done(c, Calendar.Events.patch(body, CAL, c.i));
    }

    let cur;
    try { cur = Calendar.Events.get(CAL, c.i); } catch (x) { if (isGone(x)) return { i: c.i, ok: 1, gone: 1 }; throw x; }
    if (cur.status === 'cancelled') return { i: c.i, ok: 1, gone: 1 };
    // Changed in both places: the newest change wins.
    if (cur.etag !== c.e && Date.parse(cur.updated) > c.m) return { i: c.i, ok: 1, kept: 'google' };
    if (c.w && !!cur.start.date !== !!c.w.day) {
      // Going from a time to no time, or back: send the whole event so nothing else on it is lost.
      Object.keys(body).forEach(function (f) { cur[f] = body[f]; });
      return done(c, Calendar.Events.update(cur, CAL, c.i));
    }
    return done(c, Calendar.Events.patch(body, CAL, c.i));
  } catch (x) {
    return { i: c.i, ok: 0, err: message(x) };
  }
}
function done(c, ev) { return { i: c.i, ok: 1, e: ev.etag }; }

function toGoogle(c, zone) {
  const b = {};
  if (c.t !== undefined) b.summary = c.t;
  if (c.c !== undefined) b.colorId = c.c;
  if (c.l) b.location = c.l;
  if (c.w) {
    const use = c.w.day ? 'date' : 'dateTime';
    b.start = {}; b.end = {};
    b.start[use] = c.w.a; b.end[use] = c.w.b;
    if (!c.w.day) { b.start.timeZone = zone; b.end.timeZone = zone; }
    // A new entry with no time: shown as free, and no alert (Google's usual one would ring at 11:30 the night before).
    if (c.n && c.w.day) { b.transparency = 'transparent'; b.reminders = { useDefault: false }; }
  }
  return b;
}

/** Every event between two days. Notes, guests and meeting links are never sent to the app. */
function listEvents(from, to, zone) {
  const out = [];
  let page;
  do {
    const opt = {
      timeMin: from + 'T00:00:00Z', timeMax: to + 'T23:59:59Z', timeZone: zone,
      singleEvents: true, maxResults: 2500,
      fields: 'nextPageToken,items(id,etag,updated,status,summary,location,start,end,colorId,recurringEventId,eventType)'
    };
    if (page) opt.pageToken = page;
    const r = Calendar.Events.list(CAL, opt);
    (r.items || []).forEach(function (ev) {
      if (ev.status === 'cancelled' || !ev.start || ev.eventType === 'workingLocation') return;
      const day = !!ev.start.date;
      const o = {
        i: ev.id, e: ev.etag, u: Date.parse(ev.updated) || 0, t: ev.summary || '(No title)',
        a: day ? ev.start.date : ev.start.dateTime.slice(0, 16),
        b: day ? ev.end.date : ev.end.dateTime.slice(0, 16)
      };
      if (day) o.day = 1;
      if (ev.colorId) o.c = ev.colorId;
      if (ev.recurringEventId) o.r = 1;
      if (ev.eventType === 'birthday') o.y = 1;
      if (ev.location) o.l = String(ev.location).slice(0, 200);
      out.push(o);
    });
    page = r.nextPageToken;
  } while (page);
  return out;
}

/* ---- App-only things: one small document per month, kept in this script ---- */

function keepPrivate(changed, since, now) {
  const p = PropertiesService.getScriptProperties();
  const index = JSON.parse(p.getProperty('index') || '{}');
  let warn = '';
  Object.keys(changed).forEach(function (mo) {
    if (!/^\d{4}-\d{2}$/.test(mo)) return;
    try {
      const merged = mergeDoc(readDoc(p, mo, index), changed[mo]);
      index[mo] = { n: writeDoc(p, mo, merged, index), u: now };
    } catch (x) { warn = message(x); }
  });
  if (Object.keys(changed).length) p.setProperty('index', JSON.stringify(index));
  const docs = {};
  Object.keys(index).forEach(function (mo) {
    if (index[mo].u > since || changed[mo]) docs[mo] = readDoc(p, mo, index);
  });
  return { docs: docs, warn: warn };
}
function readDoc(p, mo, index) {
  if (!index[mo]) return {};
  let s = '';
  for (let i = 0; i < index[mo].n; i++) s += p.getProperty(mo + ':' + i) || '';
  return s ? JSON.parse(s) : {};
}
function writeDoc(p, mo, doc, index) {
  const s = JSON.stringify(doc).replace(/[\u007f-\uffff]/g, function (ch) {
    return '\\u' + ('000' + ch.charCodeAt(0).toString(16)).slice(-4);
  });
  const size = 8500, n = Math.ceil(s.length / size), put = {};
  for (let i = 0; i < n; i++) put[mo + ':' + i] = s.slice(i * size, (i + 1) * size);
  p.setProperties(put);
  for (let i = n; i < ((index[mo] && index[mo].n) || 0); i++) p.deleteProperty(mo + ':' + i);
  return n;
}
/** Same rule as in the app: for each one, the newest wins. */
function mergeDoc(a, b) {
  const out = {};
  ['s', 'k', 'i', 'x'].forEach(function (kind) {   // shifts, strokes, app-only entries, hidden ones
    const x = (a && a[kind]) || {}, y = (b && b[kind]) || {}, z = {};
    Object.keys(x).forEach(function (id) { z[id] = x[id]; });
    Object.keys(y).forEach(function (id) { if (!z[id] || (y[id].m || 0) >= (z[id].m || 0)) z[id] = y[id]; });
    if (Object.keys(z).length) out[kind] = z;
  });
  return out;
}
