// Runs the engine over the test set and measures what matters for v1:
// - false stops: sure findings that are not a planted item (precision)
// - missed items: planted items not found as sure with the right label (recall)
// - underline noise: clean documents with any unsure finding
// - speed: time to scan a large paste
const { performance } = require('node:perf_hooks');
const { scan } = require('../../engine/scan.js');
const { buildCorpus } = require('./build');

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

function evaluate() {
  const { planted, clean } = buildCorpus();
  const perLabel = {};
  let truePositives = 0;
  const falseStops = [];
  const missed = [];

  for (const doc of [...planted, ...clean]) {
    const found = scan(doc.text);
    const sure = found.filter((f) => f.tier === 'sure');
    for (const item of doc.planted) {
      const stats = (perLabel[item.label] ||= { planted: 0, found: 0 });
      stats.planted++;
      if (sure.some((f) => f.label === item.label && overlaps(f, item))) stats.found++;
      else missed.push({ label: item.label, text: doc.text, found });
    }
    for (const f of sure) {
      if (doc.planted.some((item) => item.label === f.label && overlaps(f, item))) truePositives++;
      else falseStops.push({ label: f.label, value: f.value, text: doc.text });
    }
  }

  const cleanWithUnsure = clean.filter((doc) => scan(doc.text).some((f) => f.tier === 'unsure')).length;
  const plantedCount = planted.reduce((n, d) => n + d.planted.length, 0);

  return {
    docs: { planted: planted.length, clean: clean.length },
    // With no sure findings at all, nothing was wrongly stopped; recall shows the failure.
    precision: truePositives + falseStops.length ? truePositives / (truePositives + falseStops.length) : 1,
    recall: (plantedCount - missed.length) / plantedCount,
    falseStops,
    missed,
    perLabel,
    underlineNoise: cleanWithUnsure / clean.length,
    speed: measureSpeed([...planted, ...clean].map((d) => d.text)),
  };
}

function measureSpeed(texts) {
  const paste = (bytes) => {
    let s = '';
    for (let i = 0; s.length < bytes; i++) s += texts[i % texts.length] + '\n\n';
    return s.slice(0, bytes);
  };
  const time = (text, runs) => {
    scan(text); // warm up
    const ms = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      scan(text);
      ms.push(performance.now() - t0);
    }
    return ms.sort((a, b) => a - b)[Math.floor(runs / 2)];
  };
  return {
    typical2kb: time(paste(2_000), 200),
    paste100kb: time(paste(100_000), 30),
    paste1mb: time(paste(1_000_000), 5),
  };
}

module.exports = { evaluate };
