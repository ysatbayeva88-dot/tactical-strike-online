// Телевизор = хост PeerJS. Телефоны подключаются к ID «fctv27-room-КОД».
import { PEER_PREFIX, peerOptions, extraQuery, PAD_COLORS } from './config.js';

const rand4 = () => String(1000 + Math.floor(Math.random() * 9000));

export class PadHost {
  constructor(input) {
    this.input = input;
    this.code = null;
    this.status = 'connecting';
    this.slots = { 1: null, 2: null };    // открытые соединения
    this.lastSeen = { 1: 0, 2: 0 };
    this.info = { 1: {}, 2: {} };          // что отправлять каждому пульту: color, team, ctx, phase
    this.ping = { 1: 0, 2: 0 };
    this.handlers = {};
    this.attempt = 0;
    setInterval(() => this._tick(), 500);
  }
  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.handlers[ev] || []).forEach(f => f(...a)); }

  start() {
    if (typeof Peer === 'undefined') { this.status = 'nolib'; this.emit('status'); return; }
    let saved = null;
    try { saved = sessionStorage.getItem('fctv-room'); } catch (e) {}
    this._open(saved || rand4());
  }

  padUrl() {
    const u = new URL('pad.html', location.href);
    return u.href.split('?')[0] + '?room=' + this.code + extraQuery();
  }

  _open(code) {
    this.code = code;
    this.status = 'connecting'; this.emit('status');
    const peer = new Peer(PEER_PREFIX + code, peerOptions());
    this.peer = peer;
    peer.on('open', () => {
      this.attempt = 0;
      try { sessionStorage.setItem('fctv-room', code); } catch (e) {}
      this.status = 'online'; this.emit('room', code); this.emit('status');
    });
    peer.on('connection', conn => this._onConn(conn));
    peer.on('disconnected', () => {
      if (peer.destroyed || this.peer !== peer) return;
      this.status = 'reconnecting'; this.emit('status');
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch (e) {} }, 1500);
    });
    peer.on('error', e => {
      if (this.peer !== peer) return;
      if (e.type === 'unavailable-id') {
        // после перезагрузки страницы старый ID может ещё «висеть» на сервере
        this.attempt++;
        peer.destroy();
        setTimeout(() => this._open(this.attempt < 3 ? code : rand4()), this.attempt < 3 ? 2500 : 0);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        this.status = 'reconnecting'; this.emit('status');
        setTimeout(() => {
          if (this.peer !== peer) return;
          if (peer.destroyed) this._open(code);
          else if (peer.disconnected) try { peer.reconnect(); } catch (er) { peer.destroy(); this._open(code); }
        }, 2500);
      }
    });
  }

  _onConn(conn) {
    conn.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (d.t === 'in') {
        if (conn.slot && this.slots[conn.slot] === conn) {
          this.lastSeen[conn.slot] = performance.now();
          this.input.padPacket(conn.slot, d);
        } else if (d.slot && !this.slots[d.slot]) {
          this._assign(conn, d.slot, d.dev);   // пакет после переподключения без hello
        }
      } else if (d.t === 'hello') {
        const s = d.slot === 2 ? 2 : (d.slot === 1 ? 1 : 0);
        if (!s) { this._send(conn, this._state(conn)); return; }   // просто запрос статуса
        const cur = this.slots[s];
        if (cur && cur !== conn && cur.open && cur.dev !== d.dev && performance.now() - this.lastSeen[s] < 3000) {
          this._send(conn, { t: 'reject', slot: s, reason: 'Место «Игрок ' + s + '» уже занято' });
          this._send(conn, this._state(conn));
          return;
        }
        this._assign(conn, s, d.dev);
      } else if (d.t === 'ping') {
        this._send(conn, { t: 'pong', ts: d.ts });
        if (d.rtt && conn.slot) this.ping[conn.slot] = d.rtt;
      } else if (d.t === 'leave') {
        if (conn.slot && this.slots[conn.slot] === conn) this._drop(conn.slot, true);
        conn.slot = 0;
      }
    });
    conn.on('open', () => this._send(conn, this._state(conn)));
    conn.on('close', () => { if (conn.slot && this.slots[conn.slot] === conn) this._drop(conn.slot); });
    conn.on('error', () => { if (conn.slot && this.slots[conn.slot] === conn) this._drop(conn.slot); });
  }

  _assign(conn, s, dev) {
    const cur = this.slots[s];
    if (cur && cur !== conn) { try { cur.close(); } catch (e) {} }
    if (conn.slot && conn.slot !== s && this.slots[conn.slot] === conn) this._drop(conn.slot, true);
    conn.slot = s; conn.dev = dev;
    this.slots[s] = conn;
    this.lastSeen[s] = performance.now();
    this.input.padState(s, true);
    this.emit('pad', s, true);
    this.broadcast();
  }

  _drop(s, voluntary) {
    const conn = this.slots[s];
    this.slots[s] = null;
    this.input.padState(s, false);
    this.emit('pad', s, false, voluntary);
    if (conn && voluntary) { /* соединение оставляем открытым для выбора другого места */ }
    this.broadcast();
  }

  _tick() {
    const now = performance.now();
    for (const s of [1, 2]) {
      const c = this.slots[s];
      if (c && now - this.lastSeen[s] > 3500) { try { c.close(); } catch (e) {} this._drop(s); }
    }
    this.broadcast();
  }

  _state(conn) {
    const s = conn.slot && this.slots[conn.slot] === conn ? conn.slot : 0;
    return {
      t: 'state', you: s,
      taken: { 1: !!this.slots[1], 2: !!this.slots[2] },
      color: s ? (this.info[s].color || PAD_COLORS[s]) : '#1c2333',
      team: s ? (this.info[s].team || '') : '',
      ctx: s ? (this.info[s].ctx || 'menu') : 'menu',
      phase: this.info.phase || 'menu',
    };
  }
  _send(conn, msg) { try { if (conn.open) conn.send(msg); } catch (e) {} }

  broadcast() {
    if (!this.peer) return;
    const all = new Set();
    for (const s of [1, 2]) if (this.slots[s]) all.add(this.slots[s]);
    const conns = this.peer.connections || {};
    for (const k in conns) for (const c of conns[k]) if (c.open) all.add(c);
    for (const c of all) this._send(c, this._state(c));
  }

  setInfo(s, patch) {
    const before = JSON.stringify(this.info[s]);
    Object.assign(this.info[s], patch);
    if (JSON.stringify(this.info[s]) !== before && this.slots[s]) this._send(this.slots[s], this._state(this.slots[s]));
  }
  setPhase(p) { if (this.info.phase !== p) { this.info.phase = p; this.broadcast(); } }
  vibrate(s, ms) { const c = this.slots[s]; if (c) this._send(c, { t: 'vib', ms }); }
  connected(s) { return !!this.slots[s]; }
}

// QR-код (библиотека qrcode-generator с CDN, глобальная функция qrcode)
export function drawQR(canvas, text) {
  if (typeof qrcode === 'undefined') return false;
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), q = 2, size = canvas.width, cell = size / (n + q * 2);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  g.fillStyle = '#05070c';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
    if (qr.isDark(r, c)) g.fillRect(Math.floor((c + q) * cell), Math.floor((r + q) * cell), Math.ceil(cell), Math.ceil(cell));
  return true;
}
