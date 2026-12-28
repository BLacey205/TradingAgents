// Caption building: short on-screen chunks timed proportionally to their length within each
// scene's speech window, written as SRT.

function chunkWords(text, maxWords = 6, maxChars = 36) {
  const chunks = [];
  let current = [];
  for (const word of String(text).trim().split(/\s+/).filter(Boolean)) {
    const next = [...current, word];
    if (current.length && (next.length > maxWords || next.join(' ').length > maxChars)) {
      chunks.push(current.join(' '));
      current = [word];
    } else {
      current = next;
    }
  }
  if (current.length) chunks.push(current.join(' '));
  return chunks;
}

// scenes: [{narration}], timings: [{start, speech}] (seconds; speech = spoken length of the scene)
function buildCues(scenes, timings) {
  const cues = [];
  scenes.forEach((scene, i) => {
    const t = timings[i];
    if (!t || !scene.narration) return;
    const chunks = chunkWords(scene.narration);
    const total = chunks.reduce((n, c) => n + c.length, 0) || 1;
    let at = t.start;
    for (const text of chunks) {
      const length = (t.speech * text.length) / total;
      cues.push({ start: at, end: at + length, text });
      at += length;
    }
  });
  return cues;
}

function stamp(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

function toSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n');
}

// Cues inside [from, to), re-based so `from` becomes 0 (for clips cut from a longer video).
function window(cues, from, to) {
  return cues
    .filter(c => c.end > from && c.start < to)
    .map(c => ({ start: Math.max(c.start, from) - from, end: Math.min(c.end, to) - from, text: c.text }));
}

module.exports = { chunkWords, buildCues, toSrt, window };
