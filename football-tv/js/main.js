import { Input } from './input.js';
import { PadHost } from './net.js';
import { setupLobby } from './lobby.js';

const input = new Input();
const host = new PadHost(input);
const lobby = setupLobby(host, input);
host.start();
document.getElementById('loading').style.display = 'none';
document.getElementById('fade').style.opacity = 0;
document.getElementById('scrMain').classList.add('on');
window.__tv = { input, host };
