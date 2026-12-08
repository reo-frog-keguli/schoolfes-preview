const duration = 1400;
const easeInOut = (progress) => (1 - Math.cos(Math.PI * progress)) / 2;

// 先端から短い火花を数本ずつ放つ。[横方向, 縦方向, 光の長さ] は px。
const bursts = [
  { at: .17, rays: [[-5, -9, 4], [-9, 5, 3], [1, 9, 3]] },
  { at: .33, rays: [[-12, -5, 4], [-5, 14, 4], [2, -8, 3]] },
  { at: .50, rays: [[-15, -12, 6], [-5, -18, 4], [-9, 14, 5], [3, 9, 3]] },
  { at: .69, rays: [[-9, 12, 5], [-13, -7, 4], [1, -11, 4]] },
  { at: .83, rays: [[-6, -13, 4], [-13, 8, 4], [-2, 10, 3]] },
  { at: .98, rays: [[-12, -14, 6], [-3, -20, 5], [-8, 16, 5], [3, 9, 3]] },
];

export function pointsMeter(rail) {
  const light = rail.querySelector('.flow-points-light');
  let frame = 0;

  function setCleared(cleared) {
    cancelAnimationFrame(frame);
    rail.classList.toggle('is-cleared', cleared);
    rail.classList.remove('is-sweeping');
    rail.style.removeProperty('--points-progress');
    light.querySelectorAll('.flow-points-spark').forEach((particle) => particle.remove());
  }

  function emit(at, [x, y, length]) {
    const particle = document.createElement('span');
    particle.className = 'flow-points-spark';
    particle.style.left = `${easeInOut(at) * 100}%`;
    particle.style.setProperty('--spark-x', `${x}px`);
    particle.style.setProperty('--spark-y', `${y}px`);
    particle.style.setProperty('--spark-length', `${length}px`);
    particle.style.setProperty('--spark-angle', `${Math.atan2(y, x)}rad`);
    particle.addEventListener('animationend', () => particle.remove(), { once: true });
    light.append(particle);
  }

  function play() {
    setCleared(true);
    rail.style.setProperty('--points-progress', '0');
    rail.classList.add('is-sweeping');

    const start = performance.now();
    let nextBurst = 0;
    function draw(now) {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      rail.style.setProperty('--points-progress', easeInOut(progress));
      while (nextBurst < bursts.length && bursts[nextBurst].at <= progress) {
        const burst = bursts[nextBurst++];
        if (progress - burst.at < .2) {
          burst.rays.forEach((ray) => emit(burst.at, ray));
        }
      }
      if (progress < 1) {
        frame = requestAnimationFrame(draw);
      } else {
        rail.classList.remove('is-sweeping');
        rail.style.removeProperty('--points-progress');
      }
    }

    frame = requestAnimationFrame(draw);
  }

  return { play, setCleared };
}
