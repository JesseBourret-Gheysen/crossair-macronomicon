// A stand-in for the real mouse: answers the same packets from an in-memory copy of the factory files.
// It is as strict as the documented firmware, so a packet mistake shows up here first.
import { FACTORY_FILES } from "./factory-files.js";

const bytesOf = (hex) => Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));

export class SimulatedMouse {
  constructor({ files = FACTORY_FILES, total = 65536, reserved = 9000, failWrite = 0, dropOnReload = false, storage = true } = {}) {
    this.files = new Map(Object.entries(files).map(([id, hex]) => [parseInt(id, 16), bytesOf(hex)]));
    Object.assign(this, { total, reserved, failWrite, dropOnReload, storage, writes: 0, mode: 1, reloads: 0 });
  }

  /** Transport factory, used in place of the WebHID one. */
  connect = async () => {
    const replies = [], open = new Map();
    let alive = true;
    return {
      send: async (packet) => {
        if (!alive) throw new Error("The simulated mouse is unplugged.");
        const reply = this.#answer(packet, open);
        if (reply) replies.push(reply);
        else alive = false;
      },
      receive: async () => replies.shift() ?? null,
      close: async () => { alive = false; },
    };
  };

  get free() {
    return this.total - this.reserved - [...this.files.values()].reduce((sum, f) => sum + f.length, 0);
  }

  #answer(packet, open) {
    if (packet.length !== 128 || packet[0] !== 0x08) throw new Error("malformed packet");
    const view = new DataView(packet.buffer, packet.byteOffset);
    const command = packet[1], handle = open.get(packet[2]);
    const reply = new Uint8Array(128);
    const out = new DataView(reply.buffer);
    reply[1] = command;
    const properties = { 0x03: this.mode, 0x13: 0x00150201, ...(this.storage && { 0x3d: this.total, 0x3e: this.free }) };
    switch (command) {
      case 0x01:
        if (packet[2] !== 0x03) { reply[2] = 5; break; }
        if (this.mode === 2 && packet[4] === 1) this.reloads += 1;
        this.mode = packet[4];
        if (this.dropOnReload && this.mode === 1) return null;
        break;
      case 0x02: {
        const value = properties[packet[2]];
        if (value === undefined) reply[2] = 5;
        else out.setUint32(3, value, true);
        break;
      }
      case 0x05: open.delete(packet[3]); break;
      case 0x06: case 0x07: {
        let from = 3;
        if (command === 0x06) {
          this.writes += 1;
          if (this.writes === this.failWrite) { reply[2] = 7; break; }
          handle.hunk = view.getUint32(3, true);
          if (handle.hunk > 512) { reply[2] = 2; break; }
          if (!handle.writing) { this.files.set(handle.id, new Uint8Array()); handle.writing = true; }
          from = 7;
        }
        const piece = packet.subarray(from, from + Math.min(handle.hunk, 128 - from));
        handle.hunk -= piece.length;
        const now = Uint8Array.from([...this.files.get(handle.id), ...piece]);
        if (now.length > 4000 || this.free - piece.length < 0) { reply[2] = 2; break; }
        this.files.set(handle.id, now);
        break;
      }
      case 0x08: {
        const file = this.files.get(handle.id);
        reply.set(file.subarray(handle.at, handle.at + 125), 3);
        handle.at += 125;
        break;
      }
      case 0x09: out.setUint32(5, this.files.get(handle.id).length, true); break;
      case 0x0d: {
        const id = view.getUint16(3, true);
        if (open.has(packet[2])) reply[2] = 3;
        else if (this.files.has(id)) open.set(packet[2], { id, at: 0, writing: false, hunk: 0 });
        else reply[2] = 6;
        break;
      }
      default: reply[2] = 4;
    }
    return reply;
  }
}
