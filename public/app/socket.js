// A small reconnecting WebSocket with the same surface the app uses from the prototype's mock:
// send(string), addEventListener('message', fn), removeEventListener, close().
// Reconnects with backoff, and right away when the phone wakes up or comes back online.
// The server sends a full state snapshot on every connect, so nothing needs replaying.

export class RoomSocket {
  constructor(url) {
    this.url = url;
    this.listeners = new Set();
    this.queue = [];
    this.tries = 0;
    this.closed = false;
    this.wake = () => {
      if (document.visibilityState === 'visible' && (!this.ws || this.ws.readyState > 1)) this.open(true);
    };
    document.addEventListener('visibilitychange', this.wake);
    addEventListener('online', this.wake);
    this.open();
  }

  open(now = false) {
    clearTimeout(this.timer);
    if (this.closed) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      const q = this.queue.splice(0);
      q.forEach((m) => ws.send(m));
    };
    ws.onmessage = (e) => this.listeners.forEach((f) => f(e));
    ws.onclose = () => {
      if (this.closed || ws !== this.ws) return;
      const wait = now ? 0 : Math.min(8000, 400 * 2 ** this.tries++);
      this.timer = setTimeout(() => this.open(), wait);
    };
    ws.onerror = () => ws.close();
  }

  send(str) {
    if (this.ws?.readyState === 1) this.ws.send(str);
    else this.queue.push(str);
  }

  addEventListener(type, fn) {
    if (type === 'message') this.listeners.add(fn);
  }

  removeEventListener(type, fn) {
    this.listeners.delete(fn);
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.wake);
    removeEventListener('online', this.wake);
    this.ws?.close();
  }
}
