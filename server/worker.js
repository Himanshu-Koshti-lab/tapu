// The phone host: the same room in a worker. The app's own small server (Relay.java)
// owns the sockets and passes every message through one line, marked with whose it is:
//   "+7|" player 7 connected   "-7|" gone (or, from here: disconnect them)   ".7|text" a message
import { Room } from './room.js';
const key = new URLSearchParams(location.search).get('key'), seats = new Map();
let urls = [], room = null;
const line = new WebSocket(`ws://${location.host}/engine?key=${key}`), put = s => { if (line.readyState === 1) line.send(s); };
const refresh = async () => { try { const u = await (await fetch(`/addresses?key=${key}`)).json(); if (u.join() !== urls.join()) { urls = u; room?.lobby(); } } catch {} };
line.onopen = async () => {
  room = new Room({ addresses: () => urls }); room.changed = () => put('=|' + JSON.stringify(room.hello())); room.changed();
  await refresh(); setInterval(refresh, 4000); postMessage('ready');
};
line.onmessage = ({ data }) => {
  const at = data.indexOf('|'), op = data[0], id = +data.slice(1, at);
  if (op === '+') seats.set(id, room.connect({ send: s => put(`.${id}|${s}`), close: () => put(`-${id}|`) }));
  else if (op === '.') seats.get(id)?.message(data.slice(at + 1));
  else if (op === '-') { seats.get(id)?.close(); seats.delete(id); }
};
line.onclose = () => postMessage('lost');
