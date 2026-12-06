// Thin PeerJS wrapper (WebRTC peer-to-peer; PeerJS's free cloud broker only introduces peers).
// The HOST registers a peer id  "sixofus-<CODE>".  Clients connect to it.
import Peer from 'peerjs';
import { ROOM_PREFIX } from '../core/config.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const randomCode = () =>
  Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

export class Net {
  constructor() {
    this.peer = null;
    this.conns = new Map(); // peerId -> DataConnection
    this.h = {};            // handlers: message(peerId,msg) close(peerId) error(err)
  }
  on(evt, fn) { this.h[evt] = fn; return this; }

  /** HOST: claim a room code. Resolves with the code. */
  host() {
    return new Promise((resolve, reject) => {
      const attempt = n => {
        const code = randomCode();
        const peer = new Peer(ROOM_PREFIX + code);
        peer.on('open', () => {
          this.peer = peer; this.code = code;
          peer.on('connection', c => this.wire(c));
          peer.on('error', e => this.h.error && this.h.error(e));
          resolve(code);
        });
        peer.on('error', e => {
          if (e.type === 'unavailable-id' && n < 6) { peer.destroy(); attempt(n + 1); }
          else if (!this.peer) reject(e);
        });
      };
      attempt(0);
    });
  }

  /** CLIENT: connect to a room code. Resolves when the data channel is open. */
  join(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer();
      let settled = false;
      const fail = err => { if (!settled) { settled = true; clearTimeout(timer); peer.destroy(); reject(err); } };
      const timer = setTimeout(() => fail(new Error('Could not reach the room (timed out). Strict networks can block peer-to-peer.')), 15000);
      peer.on('error', e => {
        fail(new Error(e.type === 'peer-unavailable' ? `No room "${code}" found.` : `Connection error: ${e.type || e.message}`));
        if (settled && this.peer) this.h.error && this.h.error(e);
      });
      peer.on('open', () => {
        const c = peer.connect(ROOM_PREFIX + code, { reliable: true, serialization: 'json' });
        c.on('open', () => {
          if (settled) return;
          settled = true; clearTimeout(timer); this.peer = peer; this.wire(c); resolve();
        });
        c.on('error', e => fail(e));
      });
    });
  }

  wire(c) {
    const register = () => this.conns.set(c.peer, c);
    if (c.open) register(); else c.on('open', register);
    c.on('data', d => this.h.message && this.h.message(c.peer, d));
    c.on('close', () => { this.conns.delete(c.peer); this.h.close && this.h.close(c.peer); });
    c.on('error', () => {});
  }

  send(peerId, msg) { const c = this.conns.get(peerId); if (c && c.open) c.send(msg); }
  sendAll(msg) { for (const c of this.conns.values()) if (c.open) c.send(msg); }
  drop(peerId) { const c = this.conns.get(peerId); if (c) c.close(); }
  get firstPeer() { return this.conns.keys().next().value; }

  close() {
    for (const c of this.conns.values()) { try { c.close(); } catch (e) { /* ignore */ } }
    this.conns.clear();
    if (this.peer) { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
    this.peer = null;
  }
}
