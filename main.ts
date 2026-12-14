'use strict';
const fs = require('fs');

let buf;
let outPath = null;
try {
  const names = fs.readdirSync('/input');
  const name = names.find((n) => n.endsWith('.in')) || names[0];
  if (!name) throw new Error('empty /input');
  buf = fs.readFileSync('/input/' + name);
  outPath = '/output/' + (name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out');
} catch (e) {
  if (outPath !== null) throw e;
  buf = fs.readFileSync(0);
}

// Count words by scanning raw bytes; a word is a maximal run of bytes
// above space (input is lowercase a-z separated by whitespace).
// A custom open-addressing hash table keyed by the word bytes avoids
// allocating a string for every occurrence: each slot remembers the
// offset/length of the word's first occurrence plus its count, and
// collisions are resolved by comparing bytes in the buffer directly.
const n = buf.length;
let cap = 1024;
while (cap < 2097152 && cap * 16 < n) cap <<= 1;
let mask = cap - 1;
let hashes = new Int32Array(cap);
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap); // 0 marks an empty slot
let used = []; // occupied slot indices, in insertion order
let distinct = 0;

function grow() {
  const oldUsed = used;
  const oldHashes = hashes, oldStarts = starts, oldLens = lens, oldCounts = counts;
  cap <<= 1;
  mask = cap - 1;
  hashes = new Int32Array(cap);
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  used = [];
  for (let k = 0; k < oldUsed.length; k++) {
    const s = oldUsed[k];
    const h = oldHashes[s];
    let idx = (h ^ (h >>> 16)) & mask;
    while (counts[idx] !== 0) idx = (idx + 1) & mask;
    hashes[idx] = h;
    starts[idx] = oldStarts[s];
    lens[idx] = oldLens[s];
    counts[idx] = oldCounts[s];
    used.push(idx);
  }
}

let i = 0;
while (i < n) {
  while (i < n && buf[i] <= 32) i++;
  if (i >= n) break;
  const start = i;
  // Polynomial rolling hash (base 31): one multiply-add per byte,
  // measurably cheaper than FNV-1a here and well distributed for
  // short lowercase words once the high bits are folded in below.
  let h = 0;
  while (i < n && buf[i] > 32) {
    h = (Math.imul(h, 31) + buf[i]) | 0;
    i++;
  }
  const len = i - start;
  let idx = (h ^ (h >>> 16)) & mask;
  for (;;) {
    if (counts[idx] === 0) {
      if ((distinct + 1) * 2 > cap) {
        grow();
        idx = (h ^ (h >>> 16)) & mask;
        while (counts[idx] !== 0) idx = (idx + 1) & mask;
      }
      hashes[idx] = h;
      starts[idx] = start;
      lens[idx] = len;
      counts[idx] = 1;
      used.push(idx);
      distinct++;
      break;
    }
    if (hashes[idx] === h && lens[idx] === len) {
      const s = starts[idx];
      let same = true;
      for (let k = 0; k < len; k++) {
        if (buf[s + k] !== buf[start + k]) { same = false; break; }
      }
      if (same) { counts[idx]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic compare of two words by their bytes in the buffer.
function cmpWord(a, b) {
  const sa = starts[a], sb = starts[b];
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d !== 0) return d;
  }
  return la - lb;
}
// Is slot a ranked ahead of slot b? Count descending, word ascending.
function better(a, b) {
  return counts[a] !== counts[b] ? counts[a] > counts[b] : cmpWord(a, b) < 0;
}

// Partial selection of the top 10 slots, best first; never sorts all
// distinct words, and byte compares happen only on count ties.
const top = [];
for (let k = 0; k < used.length; k++) {
  const slot = used[k];
  if (top.length === 10) {
    // Fast reject on count alone; byte compare only for exact ties.
    const worstCount = counts[top[9]];
    if (counts[slot] < worstCount) continue;
    if (counts[slot] === worstCount && cmpWord(slot, top[9]) > 0) continue;
  }
  let j = top.length < 10 ? top.length : 9;
  while (j > 0 && better(slot, top[j - 1])) j--;
  top.splice(j, 0, slot);
  if (top.length > 10) top.length = 10;
}

let out = '';
for (let k = 0; k < top.length; k++) {
  const slot = top[k];
  out += buf.toString('ascii', starts[slot], starts[slot] + lens[slot]) +
    ' ' + counts[slot] + '\n';
}

if (outPath !== null) {
  try { fs.writeFileSync(outPath, out); }
  catch (e) {
    fs.mkdirSync('/output', { recursive: true });
    fs.writeFileSync(outPath, out);
  }
} else {
  process.stdout.write(out);
}
