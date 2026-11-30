// Общие настройки и протокол обмена между телевизором (index.html) и геймпадом (pad.html).
export const PEER_PREFIX = 'fctv27-room-';
export const VERSION = 1;

// Кнопки геймпада (индексы в массивах протокола)
export const B = { PASS: 0, SHOT: 1, THROUGH: 2, CROSS: 3, SPRINT: 4, TACKLE: 5, START: 6 };
export const NBTN = 7;

// ?ps=host:port — свой PeerJS-сервер (для локальных тестов). По умолчанию — бесплатный 0.peerjs.com
export function peerOptions() {
  const ps = new URLSearchParams(location.search).get('ps');
  const base = { debug: 1, config: { iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
  ] } };
  if (ps) {
    const [host, port] = ps.split(':');
    return { ...base, host, port: +port || 9000, path: '/', secure: false };
  }
  return base;
}

export function extraQuery() {
  const ps = new URLSearchParams(location.search).get('ps');
  return ps ? '&ps=' + encodeURIComponent(ps) : '';
}

export const PAD_COLORS = { 1: '#2f7bff', 2: '#ff3b4e' };
