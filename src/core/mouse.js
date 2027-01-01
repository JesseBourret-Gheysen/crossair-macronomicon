// The Scimitar RGB Elite over the Bragi protocol. Callers see snapshots and plans, never packets or file ids.
// Packet and file layouts: ../../docs/mouse-format.md
const SET = 0x01, GET = 0x02, CLOSE = 0x05, WRITE = 0x06, CONTINUE = 0x07, READ = 0x08, SIZE = 0x09, OPEN = 0x0d;
const PROP_MODE = 0x03, PROP_FIRMWARE = 0x13, PROP_TOTAL = 0x3d, PROP_FREE = 0x3e;
const ONBOARD = 1, HOST = 2;
const PROFILE_FILES = [0x07, 0x08, 0x09], PROFILE_TAG = 0xf11e, ASSIGNMENT_TAG = 0xac3d;
const FIRST_BUTTON = 0x0105, BUTTONS = 12;
const HANDLE = 1, PACKET = 128, HUNK = 512;

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export class Mouse {
  #connect; #sleep; #busy = Promise.resolve();

  /** @param connect async () => transport {send(128 bytes), receive(timeoutMs) => 128 bytes or null, close()} */
  constructor(connect, { sleep = pause } = {}) {
    this.#connect = connect;
    this.#sleep = sleep;
  }

  /** Reads all buttons. Changes nothing on the mouse. */
  read() {
    return this.#alone(async (link) => {
      const layout = await readLayout(link);
      return {
        firmware: await readFirmware(link),
        storage: await readStorage(link),
        profiles: layout.map(({ name, buttons }) => ({ name, buttons: buttons.map(({ bytes, option }) => ({ bytes, option })) })),
      };
    });
  }

  /**
   * Makes the mouse match the plan. Only files that differ are written, each is read back, and on any failure the
   * old files are put back. onBackup gets {file id: hex} and must finish before the first write.
   */
  write(plan, options = {}) {
    return this.#alone(async (link) => this.#apply(link, filesFor(await readLayout(link), plan), options));
  }

  /** Puts back files from an earlier onBackup. */
  restore(backup, options = {}) {
    return this.#alone(async (link) => {
      const layout = await readLayout(link);
      const allowed = new Map(layout.flatMap((p) => [[p.mapId, p.map], ...p.buttons.map((b) => [b.id, b.bytes])]));
      const wanted = new Map(Object.entries(backup).map(([id, hex]) => [parseInt(id, 16), { bytes: fromHex(hex) }]));
      for (const [id, file] of wanted) {
        if (!allowed.has(id)) throw new Error("This backup doesn't match the mouse's current files, so nothing was written.");
        file.old = allowed.get(id);
      }
      return this.#apply(link, wanted, options);
    });
  }

  async #apply(link, files, { onBackup, onProgress = () => {} }) {
    const changes = [...files].filter(([, f]) => !same(f.old, f.bytes));
    if (!changes.length) return { changed: 0 };
    const growth = ([, f]) => f.bytes.length - f.old.length;
    changes.sort((a, b) => growth(a) - growth(b)); // shrink first, so the mouse never needs extra room
    const storage = await readStorage(link), needed = changes.reduce((sum, c) => sum + growth(c), 0);
    if (storage && needed > storage.free)
      throw new Error(`This doesn't fit: it needs ${needed} more bytes and the mouse has ${storage.free} free. Nothing was written.`);
    await onBackup?.(Object.fromEntries(changes.map(([id, f]) => [id.toString(16).toUpperCase().padStart(4, "0"), toHex(f.old)])));

    const started = [];
    try {
      for (const [id, file] of changes) {
        started.push([id, file]);
        await writeFile(link, id, file.bytes);
        onProgress(started.length, changes.length);
      }
    } catch (error) {
      await this.#rollBack(link, started, error);
    }
    await this.#reload(link, changes);
    return { changed: changes.length };
  }

  async #rollBack(link, started, cause) {
    try {
      for (const [id, file] of started) await writeFile(link, id, file.old);
    } catch {
      throw new Error(`Writing failed (${cause.message}) and the old files could not all be put back. Replug the mouse, then use Undo last write.`);
    }
    throw new Error(`Writing failed (${cause.message}). The old files were put back, so the mouse is unchanged.`);
  }

  /** A short switch to host mode and back makes the firmware use the new files. 400 ms instead of 30 lost them once. */
  async #reload(link, changes) {
    try {
      await link.setProperty(PROP_MODE, HOST);
      await this.#sleep(30);
      await link.setProperty(PROP_MODE, ONBOARD);
    } catch { /* the mouse may leave USB for a moment here */ }
    await link.close();
    await this.#sleep(2000);
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.#reopen(link);
      if ((await link.getProperty(PROP_MODE)) === ONBOARD) {
        for (const [id, file] of changes)
          if (!same(await readFile(link, id), file.bytes))
            throw new Error("The mouse lost some changes while restarting. Write again, or use Undo last write.");
        return;
      }
      await link.setProperty(PROP_MODE, ONBOARD).catch(() => {});
      await link.close();
      await this.#sleep(1000);
    }
    throw new Error("The mouse didn't return to its onboard mode. Unplug it and plug it back in.");
  }

  async #reopen(link) {
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        link.use(await this.#connect());
        await link.getProperty(PROP_MODE);
        return;
      } catch {
        await link.close();
        await this.#sleep(500);
      }
    }
    throw new Error("The mouse didn't come back after the write. Unplug it, plug it back in and read it again.");
  }

  /** Runs one job at a time on its own connection. */
  #alone(job) {
    const run = this.#busy.then(async () => {
      const link = new Link();
      link.use(await this.#connect());
      try {
        if ((await link.getProperty(PROP_MODE)) !== ONBOARD)
          throw new Error("The mouse is controlled by another program, such as iCUE. Close it, replug the mouse and try again.");
        return await job(link);
      } finally {
        await link.close();
      }
    });
    this.#busy = run.catch(() => {});
    return run;
  }
}

/** Request and reply over whichever transport is current. */
class Link {
  #transport = null;
  use(transport) { this.#transport = transport; }

  async close() {
    const transport = this.#transport;
    this.#transport = null;
    await transport?.close().catch(() => {});
  }

  async call(command, body = []) {
    if (!this.#transport) throw new Error("the mouse is not connected");
    const packet = new Uint8Array(PACKET);
    packet.set([0x08, command]);
    packet.set(body, 2);
    await this.#transport.send(packet);
    const end = Date.now() + 1500;
    while (Date.now() < end) {
      const reply = await this.#transport.receive(end - Date.now());
      if (!reply) break;
      if (reply[0] === 0 && reply[1] === command) return { status: reply[2], data: reply.subarray(3) };
    }
    throw new Error("the mouse didn't answer");
  }

  async must(command, body, what) {
    const { status, data } = await this.call(command, body);
    if (status) throw new Error(`the mouse refused to ${what}, code ${status}`);
    return data;
  }

  /** Null when the firmware doesn't have this property. */
  async getProperty(id) {
    const { status, data } = await this.call(GET, [id, 0]);
    return status ? null : new DataView(data.buffer, data.byteOffset).getUint32(0, true);
  }

  setProperty(id, value) { return this.must(SET, [id, 0, value & 0xff, value >> 8], "change mode"); }
}

async function withFile(link, id, job) {
  const body = [HANDLE, id & 0xff, id >> 8];
  let { status } = await link.call(OPEN, body);
  if (status === 3) { // left open by an interrupted run
    await link.call(CLOSE, [1, HANDLE]);
    ({ status } = await link.call(OPEN, body));
  }
  if (status) throw new Error(`the mouse has no file ${id.toString(16)}, code ${status}`);
  try {
    return await job();
  } finally {
    await link.call(CLOSE, [1, HANDLE]);
  }
}

const readFile = (link, id) => withFile(link, id, async () => {
  const head = await link.must(SIZE, [HANDLE], "give a file size");
  const size = new DataView(head.buffer, head.byteOffset).getUint32(2, true);
  if (size > 65536) throw new Error("the mouse gave an impossible file size");
  const bytes = new Uint8Array(size);
  for (let at = 0; at < size; at += PACKET - 3) {
    const piece = await link.must(READ, [HANDLE], "read a file");
    bytes.set(piece.subarray(0, Math.min(PACKET - 3, size - at)), at);
  }
  return bytes;
});

async function writeFile(link, id, bytes) {
  await withFile(link, id, async () => {
    for (let start = 0; start < bytes.length; start += HUNK) {
      const hunk = bytes.subarray(start, start + HUNK);
      const length = [hunk.length & 0xff, hunk.length >> 8, 0, 0];
      await link.must(WRITE, [HANDLE, ...length, ...hunk.subarray(0, PACKET - 7)], "write a file");
      for (let at = PACKET - 7; at < hunk.length; at += PACKET - 3)
        await link.must(CONTINUE, [HANDLE, ...hunk.subarray(at, at + PACKET - 3)], "write a file");
    }
  });
  if (!same(await readFile(link, id), bytes)) throw new Error("a file read back differently");
}

async function readFirmware(link) {
  const v = await link.getProperty(PROP_FIRMWARE);
  return v === null ? "unknown" : `${v & 0xff}.${(v >> 8) & 0xff}.${v >>> 16}`;
}

async function readStorage(link) {
  const total = await link.getProperty(PROP_TOTAL), free = await link.getProperty(PROP_FREE);
  return total && free !== null && free <= total ? { total, free } : null;
}

/** Follows each onboard profile to its assignment list, and from there to the 12 action files. */
async function readLayout(link) {
  const layout = [], used = new Set();
  for (const fileId of PROFILE_FILES) {
    const head = await readFile(link, fileId);
    if (u16(head, 0) !== PROFILE_TAG) throw new Error("This mouse stores its profiles in a way this app doesn't know.");
    const name = new TextDecoder().decode(head.subarray(0x20, 0x20 + u16(head, 0x1e))).replace(/\0.*$/, "");
    const mapId = u16(head, 6), map = await readFile(link, mapId), buttons = Array(BUTTONS).fill(null);
    if (u16(map, 0) !== ASSIGNMENT_TAG) throw new Error("This mouse stores its buttons in a way this app doesn't know.");
    for (let at = 4; at + 8 <= map.length; at += 8) {
      const button = u16(map, at) - FIRST_BUTTON;
      if (button < 0 || button >= BUTTONS || u16(map, at + 2) !== 0) continue;
      const id = u16(map, at + 4);
      buttons[button] = { id, option: u16(map, at + 6), optionAt: at + 6, bytes: await readFile(link, id) };
    }
    if (buttons.includes(null) || buttons.some((b) => used.has(b.id) || !used.add(b.id)))
      throw new Error("A side button has no file of its own on this mouse, so this app can't program it safely.");
    layout.push({ name, mapId, map, buttons });
  }
  return layout;
}

/** The files a plan needs: Map of file id -> {old, bytes}. */
function filesFor(layout, plan) {
  const files = new Map();
  layout.forEach((profile, p) => {
    if (!plan[p]) return;
    const map = Uint8Array.from(profile.map);
    profile.buttons.forEach((button, i) => {
      files.set(button.id, { old: button.bytes, bytes: plan[p][i].bytes });
      map.set([plan[p][i].option & 0xff, plan[p][i].option >> 8], button.optionAt);
    });
    files.set(profile.mapId, { old: profile.map, bytes: map });
  });
  return files;
}
