import frame from "../assets/bar-frame.png";
import empty from "../assets/bar-empty.png";
import green from "../assets/bar-green.png";
import yellow from "../assets/bar-yellow.png";
import red from "../assets/bar-red.png";
import blue from "../assets/bar-blue.png";

const WIDTH = 150, HEIGHT = 11, INSET = 3, SPAN = WIDTH - 2 * INSET;
const sprites = Object.fromEntries(Object.entries({ frame, empty, green, yellow, red, blue }).map(([name, src]) => {
  const image = new Image();
  image.src = src;
  return [name, image];
}));
export const barReady = Promise.all(Object.values(sprites).map((i) => i.decode()));

/** Draws the bar at its native pixel size; CSS scales it up. `used` and `after` run from 0 to 1. */
export function drawBar(canvas, used, after) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  const stretch = (img, x, y, w, cap) => {
    g.drawImage(img, 0, 0, cap, img.height, x, y, cap, img.height);
    g.drawImage(img, cap, 0, img.width - 2 * cap, img.height, x + cap, y, w - 2 * cap, img.height);
    g.drawImage(img, img.width - cap, 0, cap, img.height, x + w - cap, y, cap, img.height);
  };
  const fill = (name, share) => {
    const width = share > 0 ? Math.max(2, Math.round(SPAN * Math.min(share, 1))) : 0;
    g.save();
    g.beginPath();
    g.rect(INSET, 0, width, HEIGHT);
    g.clip();
    stretch(sprites[name], INSET, 3, SPAN, 2);
    g.restore();
  };
  stretch(sprites.empty, INSET, 3, SPAN, 2);
  const colour = Math.max(used, after) >= 0.9 ? "red" : Math.max(used, after) >= 0.7 ? "yellow" : "green";
  if (after > used) fill("blue", after);
  fill(colour, Math.min(used, after));
  stretch(sprites.frame, 0, 0, WIDTH, 9);
}
