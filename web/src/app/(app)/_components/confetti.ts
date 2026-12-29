const PIECES_PER_SIDE = 90;
const DURATION_MS = 3500;
const FADE_MS = 700;
/** In pixels and seconds. */
const GRAVITY = 900;
const AIR = 1.4;

/** The colors of the stages, but stronger: the original ones are hard to see on white. */
const COLORS = ["#c6ee2f", "#5fb4f5", "#ff9d5c", "#a88bf5", "#5cc083", "#000000"];

type Piece = {
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  width: number;
  height: number;
  angle: number;
  spin: number;
  color: string;
};

/** Throw confetti from both sides of the screen, once. It cleans up after itself. */
export function throwConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;

  const { innerWidth: width, innerHeight: height, devicePixelRatio: density } = window;
  canvas.width = width * density;
  canvas.height = height * density;
  context.scale(density, density);
  canvas.ariaHidden = "true";
  // Never in the way: clicks go through it.
  canvas.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;max-width:none;margin:0;padding:0;border:0;background:none;pointer-events:none";
  // An open card is a modal, and only another popover can be drawn over it.
  canvas.popover = "manual";
  document.body.append(canvas);
  canvas.showPopover();

  const pieces = [1, -1].flatMap((direction) =>
    Array.from({ length: PIECES_PER_SIDE }, () => makePiece(direction, width, height)),
  );
  const start = performance.now();
  let last = start;

  function draw(now: number) {
    const elapsed = now - start;
    if (elapsed >= DURATION_MS) {
      canvas.remove();
      return;
    }
    // After a pause, such as another tab, the pieces must not jump.
    const seconds = Math.min(now - last, 50) / 1000;
    last = now;
    context!.clearRect(0, 0, width, height);
    context!.globalAlpha = Math.min(1, (DURATION_MS - elapsed) / FADE_MS);
    for (const piece of pieces) {
      movePiece(piece, seconds);
      drawPiece(context!, piece);
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

function between(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function makePiece(direction: number, width: number, height: number): Piece {
  return {
    x: direction === 1 ? -10 : width + 10,
    y: height * between(0.6, 0.8),
    speedX: direction * between(0.1, 1.3) * Math.max(width, 500),
    speedY: -between(0.7, 1.9) * height,
    width: between(6, 11),
    height: between(9, 16),
    angle: between(0, Math.PI * 2),
    spin: between(-9, 9),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  };
}

function movePiece(piece: Piece, seconds: number) {
  const slowdown = Math.exp(-AIR * seconds);
  piece.speedX *= slowdown;
  piece.speedY = piece.speedY * slowdown + GRAVITY * seconds;
  piece.x += piece.speedX * seconds;
  piece.y += piece.speedY * seconds;
  piece.angle += piece.spin * seconds;
}

function drawPiece(context: CanvasRenderingContext2D, piece: Piece) {
  context.save();
  context.translate(piece.x, piece.y);
  context.rotate(piece.angle);
  // Thinner and wider again, like paper that turns in the air.
  context.scale(1, Math.cos(piece.angle * 1.7));
  context.fillStyle = piece.color;
  context.fillRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height);
  context.restore();
}
