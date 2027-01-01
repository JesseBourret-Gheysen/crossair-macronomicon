// The WebHID adapter for Mouse. Works in the desktop app and in Chrome or Edge.
const VENDOR = 0x1b1c, PRODUCT = 0x1be3, USAGE_PAGE = 0xff42, USAGE = 1;
const isCommandChannel = (d) => d.vendorId === VENDOR && d.productId === PRODUCT &&
  d.collections.some((c) => c.usagePage === USAGE_PAGE && c.usage === USAGE);

export const hidSupported = () => "hid" in navigator;
export const isScimitar = (d) => d.vendorId === VENDOR && d.productId === PRODUCT;
export const findMouse = async () => (hidSupported() ? (await navigator.hid.getDevices()).find(isCommandChannel) ?? null : null);

/** Asks for the mouse. Must run from a click, because the browser may show its own device list. */
export async function requestMouse() {
  const known = await findMouse();
  if (known) return known;
  const picked = await navigator.hid.requestDevice({ filters: [{ vendorId: VENDOR, productId: PRODUCT, usagePage: USAGE_PAGE, usage: USAGE }] });
  return picked.find(isCommandChannel) ?? null;
}

export async function openMouse() {
  const device = await findMouse();
  if (!device) throw new Error("The mouse isn't connected.");
  if (!device.opened) {
    try { await device.open(); } catch (error) {
      throw Object.assign(new Error("The mouse was found, but the system didn't let the app open it."), { code: "blocked", cause: error });
    }
  }
  const replies = [];
  let wake = null;
  const onReport = (event) => {
    replies.push(new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength));
    wake?.();
  };
  device.addEventListener("inputreport", onReport);
  return {
    send: (packet) => device.sendReport(0, packet),
    async receive(timeout) {
      if (!replies.length) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, timeout);
          wake = () => { clearTimeout(timer); resolve(); };
        });
        wake = null;
      }
      return replies.shift() ?? null;
    },
    async close() {
      device.removeEventListener("inputreport", onReport);
      await device.close();
    },
  };
}
