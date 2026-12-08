const padding = 9;
const lapTime = 1150;
const tailSteps = 16;

function positionOnFrame(distance, width, height) {
  const perimeter = 2 * (width + height);
  const position = (distance % perimeter + perimeter) % perimeter;
  if (position < width) return [padding + position, padding];
  if (position < width + height) return [padding + width, padding + position - width];
  if (position < 2 * width + height) return [padding + 2 * width + height - position, padding + height];
  return [padding, padding + perimeter - position];
}

export function answerScan(canvas, field) {
  const host = canvas.parentElement;
  let context;
  let frame = 0;
  let started;
  let width;
  let height;
  const observer = new ResizeObserver(resize);

  function resize() {
    const bounds = field.getBoundingClientRect();
    const parent = host.getBoundingClientRect();
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    width = Math.max(1, bounds.width - 1);
    height = Math.max(1, bounds.height - 1);
    const canvasWidth = width + 2 * padding;
    const canvasHeight = height + 2 * padding;
    canvas.width = Math.ceil(canvasWidth * pixelRatio);
    canvas.height = Math.ceil(canvasHeight * pixelRatio);
    Object.assign(canvas.style, {
      left: `${bounds.left - parent.left - padding + .5}px`,
      top: `${bounds.top - parent.top - padding + .5}px`,
      width: `${canvasWidth}px`,
      height: `${canvasHeight}px`,
    });
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.lineCap = 'round';
  }

  function beam(head, opacity) {
    const tail = Math.min(68, Math.max(36, width * .26));
    let [x, y] = positionOnFrame(head - tail, width, height);
    for (let i = 1; i <= tailSteps; i++) {
      const progress = i / tailSteps;
      const [nextX, nextY] = positionOnFrame(head - tail * (1 - progress), width, height);
      const strength = opacity * progress ** 2;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(nextX, nextY);
      context.strokeStyle = `rgba(176, 213, 255, ${strength * .19})`;
      context.lineWidth = 4;
      context.stroke();
      context.strokeStyle = `rgba(234, 246, 255, ${strength * .86})`;
      context.lineWidth = 1.25;
      context.stroke();
      x = nextX;
      y = nextY;
    }

    const halo = context.createRadialGradient(x, y, 0, x, y, 7);
    halo.addColorStop(0, `rgba(255, 255, 255, ${opacity})`);
    halo.addColorStop(.24, `rgba(223, 239, 255, ${opacity * .86})`);
    halo.addColorStop(.55, `rgba(164, 208, 255, ${opacity * .24})`);
    halo.addColorStop(1, 'rgba(164, 208, 255, 0)');
    context.fillStyle = halo;
    context.fillRect(x - 7, y - 7, 14, 14);
  }

  function draw(now) {
    const elapsed = Math.max(0, now - started);
    const perimeter = 2 * (width + height);
    const head = (elapsed % lapTime) / lapTime * perimeter;
    const opacity = Math.min(1, elapsed / 90);
    context.clearRect(0, 0, width + 2 * padding, height + 2 * padding);
    beam(head, opacity);
    beam(head + perimeter / 2, opacity);
    frame = requestAnimationFrame(draw);
  }

  return {
    start() {
      if (frame) return;
      context ??= canvas.getContext('2d');
      if (!context) return;
      canvas.hidden = false;
      resize();
      observer.observe(field);
      started = performance.now();
      frame = requestAnimationFrame(draw);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      observer.disconnect();
      canvas.hidden = true;
    },
  };
}
