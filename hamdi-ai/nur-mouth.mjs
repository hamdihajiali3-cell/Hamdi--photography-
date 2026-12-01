export function attachNurMouth(audio, output) {
  const portrait = document.querySelector('html[data-nur-hologram] img.tau-projection-art');
  if (!portrait || !audio.createAnalyser || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.width = 1312;
  canvas.height = 1199;
  canvas.className = portrait.className;
  canvas.hidden = true;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  portrait.after(canvas);

  const analyser = audio.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = .35;
  output.connect(analyser);

  const waveform = new Float32Array(analyser.fftSize);
  const spectrum = new Uint8Array(analyser.frequencyBinCount);
  let pose = [0, 1];
  let frame;

  function bandEnergy(low, high) {
    const first = Math.ceil(low * analyser.fftSize / audio.sampleRate);
    const last = Math.min(spectrum.length, Math.ceil(high * analyser.fftSize / audio.sampleRate));
    let total = 0;
    for (let bin = first; bin < last; bin++) total += spectrum[bin];
    return total / Math.max(1, last - first);
  }

  function tick() {
    analyser.getFloatTimeDomainData(waveform);
    analyser.getByteFrequencyData(spectrum);
    const rms = Math.sqrt(waveform.reduce((sum, value) => sum + value * value, 0) / waveform.length);
    const voiced = bandEnergy(260, 900);
    const bright = bandEnergy(1000, 3000);
    const ratio = bright / Math.max(1, voiced);
    // Audio-only estimate of jaw opening and rounded versus spread lips.
    const opening = Math.min(15, Math.max(0, (rms - .012) * 90)) * Math.min(1, voiced / 65);
    const width = opening > 1 ? Math.max(.72, Math.min(1.18, .77 + ratio * .37)) : 1;
    pose = pose.map((value, axis) => value + ((axis ? width : opening) - value) * .48);
    const moving = portrait.complete && portrait.naturalWidth && (pose[0] > .4 || Math.abs(pose[1] - 1) > .015);
    if (moving) draw(pose);
    canvas.hidden = !moving;
    portrait.hidden = Boolean(moving);
    frame = requestAnimationFrame(tick);
  }
function draw([opening, width]) {
  if (!portrait.naturalWidth) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(portrait, 0, 0, canvas.width, canvas.height);
  if (opening < .4 && Math.abs(width - 1) < .015) return;

  const x = 659;
  const y = 287;
  const half = 29 * width;
  const cornerY = y + opening * .10;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y + 5, 43, 25, 0, 0, 2 * Math.PI);
  ctx.clip();
  const radius = 43;
  // Fade the deformation into the cheeks and chin, keeping the surrounding face still.
  for (let dy = -20; dy < 30; dy += 2) {
    const verticalWeight = Math.max(0, 1 - Math.abs(dy - 3) / 25);
    const jawShift = opening * (dy >= 0 ? .44 : -.12) * verticalWeight;
    const spread = 1 + (width - 1) * verticalWeight;
    for (let dx = -radius; dx < radius; dx += 4) {
      const edgeWeight = Math.max(0, 1 - Math.abs(dx) / radius);
      const sourceX = x + dx / (1 + (spread - 1) * edgeWeight);
      const sourceY = y + dy - jawShift * edgeWeight;
      ctx.drawImage(portrait, sourceX, sourceY, 4.1, 2.1, x + dx, y + dy, 4, 2);
    }
  }
  if (opening < .8) { ctx.restore(); return; }
  ctx.beginPath();
  ctx.moveTo(x - half, cornerY);
  ctx.bezierCurveTo(x - half * .48, y - 2, x + half * .40, y - 4, x + half, cornerY);
  ctx.bezierCurveTo(x + half * .48, y + opening * 1.14, x - half * .52, y + opening * 1.31, x - half, cornerY);
  const cavity = ctx.createLinearGradient(x, y - 3, x, y + opening);
  cavity.addColorStop(0, '#2e1318');
  cavity.addColorStop(1, '#713536');
  ctx.fillStyle = cavity;
  ctx.fill();
  if (opening > 8 && width > .85) {
    ctx.clip();
    ctx.fillStyle = '#ebc6aa';
    ctx.beginPath();
    ctx.ellipse(x, y - 1, half * .65, 3, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    output.disconnect(analyser);
    canvas.remove();
    portrait.hidden = false;
  };
}
