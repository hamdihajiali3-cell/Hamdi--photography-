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
    const opening = Math.min(12, Math.max(0, (rms - .018) * 80)) * Math.min(1, voiced / 65);
    const width = opening > 1 ? Math.max(.87, Math.min(1.12, .88 + ratio * .22)) : 1;
    pose = pose.map((value, axis) => value + ((axis ? width : opening) - value) * .48);
    const moving = portrait.complete && portrait.naturalWidth && (pose[0] > .4 || Math.abs(pose[1] - 1) > .015);
    if (moving) draw(pose);
    canvas.hidden = !moving;
    portrait.hidden = Boolean(moving);
    frame = requestAnimationFrame(tick);
  }
  function draw([opening, width]) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(portrait, 0, 0, canvas.width, canvas.height);

    // Align the split to the visible seam in the approved scanline portrait.
    const center = 655;
    const seamY = 285;
    const halfMouth = 35;
    const radius = 57;
    const top = 259;
    const bottom = 329;
    for (let offset = -radius; offset < radius; offset += 2) {
      const column = offset + 1;
      const edge = Math.cos(Math.abs(column) / radius * Math.PI / 2) ** 2;
      const sourceOffset = column / (1 + (width - 1) * edge);
      const seam = seamY - 5 * Math.min(1, Math.abs(sourceOffset) / halfMouth) ** 2;
      const lipWeight = Math.max(0, 1 - (sourceOffset / halfMouth) ** 2) ** 1.5;
      const gap = opening * lipWeight;
      const upper = seam - gap * .22;
      const lower = seam + gap * .78;
      const srcX = center + sourceOffset - 1;
      const dstX = center + offset;

      ctx.drawImage(portrait, srcX, top, 2, seam - top, dstX, top, 2, upper - top);
      if (gap > .06) {
        ctx.fillStyle = '#381b1b';
        ctx.fillRect(dstX, upper, 2, gap);
      }
      ctx.drawImage(portrait, srcX, seam, 2, bottom - seam, dstX, lower, 2, bottom - lower);
    }
  }

  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    output.disconnect(analyser);
    canvas.remove();
    portrait.hidden = false;
  };
}
