// Панель «Геймпады»: код комнаты, QR-код, кто подключился.
import { drawQR } from './net.js';

export function setupLobby(host, input, getNames) {
  const $ = id => document.getElementById(id);
  const refresh = () => {
    const names = getNames ? getNames() : {};
    for (const s of [1, 2]) {
      const on = host.connected(s);
      $('ps' + s).classList.toggle('on', on);
      $('ps' + s + 'n').textContent = names[s] || ('Игрок ' + s);
      $('ps' + s + 's').textContent = on ? ('телефон ✓' + (host.ping[s] ? ' · ' + host.ping[s] + ' мс' : '')) : (input.kbUsed[s] ? 'клавиатура' : 'ожидание');
    }
    const st = { online: 'Сервер на связи — сканируйте QR', connecting: 'Подключение к серверу…', reconnecting: 'Переподключение к серверу…', nolib: 'PeerJS не загрузился — только клавиатура' }[host.status] || host.status;
    $('netst').textContent = st;
  };
  host.on('room', code => {
    $('roomCode').textContent = code;
    const url = host.padUrl();
    $('padUrl').textContent = url.replace(/^https?:\/\//, '');
    if (!drawQR($('qr'), url)) $('qr').style.display = 'none';
    refresh();
  });
  host.on('status', refresh);
  host.on('pad', refresh);
  setInterval(refresh, 1000);
  return { refresh, mode(m) { const p = $('pads'); p.classList.toggle('mini', m === 'mini'); p.classList.toggle('hide', m === 'hide'); } };
}
