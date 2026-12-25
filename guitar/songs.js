// ============================================================================
// FretVision XR — Libreria Brani, Scale, Accordi & Parser Tab/MIDI (23 Tasti)
// ============================================================================

export const NUM_FRETS = 23;

// Accordatura Standard: indice 0 = Mi basso (6ª corda), indice 5 = Mi cantino (1ª corda)
export const STRING_MIDI = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
export const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];
export const STRING_LABELS_IT = ["6ª Mi", "5ª La", "4ª Re", "3ª Sol", "2ª Si", "1ª Mi"];

// Colori ad alto contrasto stile Rocksmith (ottimi su Passthrough Quest 3)
export const STRING_COLORS = [
  "#ef4444", // 6ª Mi basso — Rosso
  "#f59e0b", // 5ª La       — Ambra/Giallo
  "#3b82f6", // 4ª Re       — Blu
  "#f97316", // 3ª Sol      — Arancione
  "#22c55e", // 2ª Si       — Verde
  "#c084fc", // 1ª Mi alto  — Viola
];

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToNoteName(midi) {
  const n = ((Math.round(midi) % 12) + 12) % 12;
  const oct = Math.floor(Math.round(midi) / 12) - 1;
  return `${NOTE_NAMES[n]}${oct}`;
}

export function stringFretToMidi(stringIdx, fret) {
  return STRING_MIDI[stringIdx] + fret;
}

// ============================================================================
// Scale musicali (intervalli in semitoni dalla tonica)
// ============================================================================
export const SCALES = [
  { id: "pent_min", name: "Pentatonica Minore", intervals: [0, 3, 5, 7, 10] },
  { id: "blues", name: "Scala Blues", intervals: [0, 3, 5, 6, 7, 10] },
  { id: "pent_maj", name: "Pentatonica Maggiore", intervals: [0, 2, 4, 7, 9] },
  { id: "major", name: "Maggiore (Ionica)", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: "minor", name: "Minore Naturale", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "dorian", name: "Dorica", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: "mixolydian", name: "Misolidia (Rock/Gretsch)", intervals: [0, 2, 4, 5, 7, 9, 10] },
];

// ============================================================================
// Accordi Pronti (frets: [6ª, 5ª, 4ª, 3ª, 2ª, 1ª], -1 = X non suonare, 0 = vuota)
// ============================================================================
export const CHORDS = [
  { name: "E",   frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0] },
  { name: "Em",  frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
  { name: "E7",  frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0] },
  { name: "A",   frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0] },
  { name: "Am",  frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0] },
  { name: "A7",  frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0] },
  { name: "D",   frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
  { name: "Dm",  frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1] },
  { name: "G",   frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
  { name: "C",   frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] },
  { name: "F (Barré)", frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1] },
  { name: "B7",  frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4] },
];

// ============================================================================
// Helper per costruire brani a beat (1 beat = semiminima)
// Ogni nota: { beat, dur, s (0..5), f (0..23), finger (0..4) }
// ============================================================================
function buildGretschRockabilly() {
  const notes = [];
  let b = 4; // 4 beat di count-in
  // Giro Rockabilly classico in E -> A -> E -> B7 -> A -> E
  const walkBar = (rootString, baseFret) => {
    const seq = [
      [rootString, baseFret, 0],
      [rootString, baseFret + 4, 3],
      [rootString + 1, baseFret + 2, 1],
      [rootString + 1, baseFret + 4, 3],
      [rootString + 1, baseFret + 5, 4],
      [rootString + 1, baseFret + 4, 3],
      [rootString + 1, baseFret + 2, 1],
      [rootString, baseFret + 4, 3],
    ];
    for (const [s, f, finger] of seq) {
      notes.push({ beat: b, dur: 0.45, s, f, finger });
      b += 0.5;
    }
  };
  // 2 battute di E
  walkBar(0, 0);
  walkBar(0, 0);
  // 2 battute di A
  walkBar(1, 0);
  walkBar(1, 0);
  // 1 battuta di E
  walkBar(0, 0);
  // Turnaround B7 -> A -> E (con twang acuto)
  const turnaround = [
    [1, 2, 1, 0.5], [2, 4, 3, 0.5], [3, 4, 4, 0.5], [2, 4, 3, 0.5],
    [1, 0, 0, 0.5], [2, 2, 1, 0.5], [3, 2, 2, 0.5], [2, 2, 1, 0.5],
    [0, 0, 0, 0.5], [2, 2, 2, 0.5], [3, 1, 1, 0.5], [4, 0, 0, 0.5],
    [5, 0, 0, 1.5],
  ];
  for (const [s, f, finger, d] of turnaround) {
    notes.push({ beat: b, dur: d * 0.9, s, f, finger });
    b += d;
  }
  return {
    id: "gretsch_rockabilly",
    title: "Gretsch Rockabilly Twang",
    subtitle: "Giro classico in Mi • 110 BPM",
    bpm: 110,
    totalBeats: b + 2,
    notes,
  };
}

function buildBluesShuffleA() {
  const notes = [];
  let b = 4;
  const addPower = (s1, f1, s2, f2, f2Finger, dur = 0.48) => {
    notes.push({ beat: b, dur, s: s1, f: f1, finger: f1 === 0 ? 0 : 1 });
    notes.push({ beat: b, dur, s: s2, f: f2, finger: f2Finger });
  };
  const shuffleBar = (lowS, highS) => {
    const pattern = [2, 2, 4, 4, 2, 2, 5, 4];
    const fingers = [1, 1, 3, 3, 1, 1, 4, 3];
    for (let i = 0; i < pattern.length; i++) {
      addPower(lowS, 0, highS, pattern[i], fingers[i], 0.42);
      b += 0.5;
    }
  };
  // 2 battute A5/A6
  shuffleBar(1, 2);
  shuffleBar(1, 2);
  // 2 battute D5/D6
  shuffleBar(2, 3);
  shuffleBar(2, 3);
  // 1 battuta A5/A6
  shuffleBar(1, 2);
  // 1 battuta E5/E6
  shuffleBar(0, 1);
  // Lick Blues finale in La (tasti 5-8)
  const lick = [
    [3, 7, 3, 0.5], [3, 5, 1, 0.5], [2, 7, 3, 0.5], [2, 5, 1, 0.5],
    [1, 7, 3, 0.5], [1, 6, 2, 0.5], [1, 5, 1, 0.5], [0, 8, 4, 0.5],
    [0, 5, 1, 2.0],
  ];
  for (const [s, f, finger, d] of lick) {
    notes.push({ beat: b, dur: d * 0.9, s, f, finger });
    b += d;
  }
  return {
    id: "blues_shuffle_a",
    title: "Blues Shuffle in La",
    subtitle: "Ritmica + Lick Pentatonico • 96 BPM",
    bpm: 96,
    totalBeats: b + 2,
    notes,
  };
}

function buildArpeggioClean() {
  const notes = [];
  let b = 4;
  // Arpeggio stile ballata rock (Am -> C -> D -> Fmaj7 -> Em)
  const shapes = [
    // Am: 5ª(0), 4ª(2), 3ª(2), 2ª(1), 1ª(0), 2ª(1), 3ª(2), 4ª(2)
    [[1,0,0],[2,2,2],[3,2,3],[4,1,1],[5,0,0],[4,1,1],[3,2,3],[2,2,2]],
    // C: 5ª(3), 4ª(2), 3ª(0), 2ª(1), 1ª(0), 2ª(1), 3ª(0), 4ª(2)
    [[1,3,3],[2,2,2],[3,0,0],[4,1,1],[5,0,0],[4,1,1],[3,0,0],[2,2,2]],
    // D: 4ª(0), 3ª(2), 2ª(3), 1ª(2), 2ª(3), 3ª(2), 1ª(2), 2ª(3)
    [[2,0,0],[3,2,1],[4,3,3],[5,2,2],[4,3,3],[3,2,1],[5,2,2],[4,3,3]],
    // Em: 6ª(0), 4ª(2), 3ª(0), 2ª(0), 1ª(0), 2ª(0), 3ª(0), 4ª(2)
    [[0,0,0],[2,2,2],[3,0,0],[4,0,0],[5,0,0],[4,0,0],[3,0,0],[2,2,2]],
  ];
  for (let rep = 0; rep < 2; rep++) {
    for (const bar of shapes) {
      for (const [s, f, finger] of bar) {
        notes.push({ beat: b, dur: 0.9, s, f, finger });
        b += 0.5;
      }
    }
  }
  return {
    id: "arpeggio_ballad",
    title: "Arpeggio Pulito (Am-C-D-Em)",
    subtitle: "Perfetto per prendere confidenza • 84 BPM",
    bpm: 84,
    totalBeats: b + 2,
    notes,
  };
}

function buildPentatonicBox1() {
  const notes = [];
  let b = 4;
  // Box 1 Pentatonica di La minore (tasti 5-8) + estensione acuta fino al tasto 17!
  const up = [
    [0, 5, 1], [0, 8, 4],
    [1, 5, 1], [1, 7, 3],
    [2, 5, 1], [2, 7, 3],
    [3, 5, 1], [3, 7, 3],
    [4, 5, 1], [4, 8, 4],
    [5, 5, 1], [5, 8, 4],
  ];
  const down = [...up].reverse().slice(1);
  // Estensione alta sulla 1ª e 2ª corda per testare i tasti alti (12-17) della Gretsch 23 tasti!
  const highRun = [
    [4, 8, 1], [4, 10, 3], [5, 8, 1], [5, 10, 3],
    [5, 12, 1], [5, 15, 3], [5, 17, 4], [5, 15, 3], [5, 12, 1],
  ];
  for (const [s, f, finger] of [...up, ...down, ...highRun]) {
    notes.push({ beat: b, dur: 0.7, s, f, finger });
    b += 0.75;
  }
  return {
    id: "pentatonic_am",
    title: "Pentatonica La Min + Acuti",
    subtitle: "Tasti 5 → 17 (test allineamento) • 90 BPM",
    bpm: 90,
    totalBeats: b + 2,
    notes,
  };
}

function buildPopChords() {
  const notes = [];
  let b = 4;
  const prog = ["Em", "C", "G", "D"];
  for (let rep = 0; rep < 2; rep++) {
    for (const cName of prog) {
      const ch = CHORDS.find((c) => c.name === cName);
      if (!ch) continue;
      // 2 pennate per accordo (beat 0 e beat 2)
      for (const offset of [0, 2]) {
        for (let s = 0; s < 6; s++) {
          if (ch.frets[s] >= 0) {
            notes.push({
              beat: b + offset,
              dur: 1.7,
              s,
              f: ch.frets[s],
              finger: ch.fingers[s],
              chordName: cName,
            });
          }
        }
      }
      b += 4;
    }
  }
  return {
    id: "pop_chords",
    title: "Accordi Em – C – G – D",
    subtitle: "Posizioni complete sui tasti • 82 BPM",
    bpm: 82,
    totalBeats: b + 2,
    notes,
  };
}

export const BUILTIN_SONGS = [
  buildGretschRockabilly(),
  buildBluesShuffleA(),
  buildArpeggioClean(),
  buildPentatonicBox1(),
  buildPopChords(),
];

// ============================================================================
// Parser ASCII Guitar Tab (es. copiata da Ultimate Guitar / Songsterr!)
// Riconosce blocchi da 6 righe: e|---, B|---, G|---, D|---, A|---, E|---
// ============================================================================
export function parseAsciiTab(text, title = "Tab Importata", bpm = 95) {
  const rawLines = text.replace(/\r/g, "").split("\n");
  // Raccoglie gruppi consecutivi di 6 righe che sembrano corde di tab
  const isTabLine = (line) => {
    const t = line.trim();
    if (t.length < 8) return false;
    return /^[eEBGDAa]?[b#]?\s*\|[-0-9hpb/\\~xX|()^s\s]+/.test(t) && t.includes("-");
  };

  const blocks = [];
  let i = 0;
  while (i < rawLines.length) {
    if (isTabLine(rawLines[i])) {
      const grp = [];
      while (i < rawLines.length && isTabLine(rawLines[i]) && grp.length < 6) {
        grp.push(rawLines[i].trim());
        i++;
      }
      if (grp.length === 6) {
        blocks.push(grp);
      }
    } else {
      i++;
    }
  }

  if (blocks.length === 0) return null;

  const notes = [];
  let cursorBeat = 4; // count-in 4 beat

  for (const blk of blocks) {
    // Rimuove prefisso tipo "e|" fino al primo "|"
    const bodies = blk.map((line) => {
      const idx = line.indexOf("|");
      return idx >= 0 ? line.slice(idx + 1) : line;
    });
    const maxLen = Math.max(...bodies.map((s) => s.length));
    // Riga 0 = 1ª corda (indice 5 = Mi cantino), Riga 5 = 6ª corda (indice 0 = Mi basso)
    // Scansiona colonna per colonna raggruppando numeri a 2 cifre (es. 12, 15, 23)
    let col = 0;
    while (col < maxLen) {
      let foundInCol = [];
      let advance = 1;
      for (let row = 0; row < 6; row++) {
        const str = bodies[row];
        const ch = str[col] || "-";
        if (ch >= "0" && ch <= "9") {
          let numStr = ch;
          const nextCh = str[col + 1] || "-";
          if (nextCh >= "0" && nextCh <= "9") {
            numStr += nextCh;
            advance = 2;
          }
          const fret = parseInt(numStr, 10);
          if (fret >= 0 && fret <= NUM_FRETS) {
            foundInCol.push({ s: 5 - row, f: fret });
          }
        }
      }
      if (foundInCol.length > 0) {
        for (const item of foundInCol) {
          notes.push({
            beat: cursorBeat,
            dur: 0.45,
            s: item.s,
            f: item.f,
            finger: item.f === 0 ? 0 : Math.min(4, Math.max(1, ((item.f - 1) % 4) + 1)),
          });
        }
        cursorBeat += 0.5;
      }
      col += advance;
    }
  }

  if (notes.length === 0) return null;
  return {
    id: `custom_tab_${Date.now()}`,
    title,
    subtitle: `ASCII Tab (${notes.length} note) • ${bpm} BPM`,
    bpm,
    totalBeats: cursorBeat + 2,
    notes,
  };
}

// ============================================================================
// Parser MIDI Standard (.mid) -> Mappatura intelligente su 6 corde / 23 tasti
// ============================================================================
export function parseMidiArrayBuffer(buffer, title = "MIDI Importato") {
  const view = new DataView(buffer);
  let offset = 0;
  const readStr = (n) => {
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(view.getUint8(offset++));
    return s;
  };
  const readU32 = () => { const v = view.getUint32(offset); offset += 4; return v; };
  const readU16 = () => { const v = view.getUint16(offset); offset += 2; return v; };
  const readVLQ = () => {
    let val = 0;
    while (offset < view.byteLength) {
      const b = view.getUint8(offset++);
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  };

  if (readStr(4) !== "MThd") throw new Error("File MIDI non valido");
  const hdrLen = readU32();
  readU16(); // format
  const numTracks = readU16();
  const division = readU16();
  offset = 8 + hdrLen;

  let bpm = 100;
  const rawTracks = [];

  for (let t = 0; t < numTracks && offset < view.byteLength; t++) {
    const id = readStr(4);
    const len = readU32();
    const end = offset + len;
    if (id !== "MTrk") {
      offset = end;
      continue;
    }
    let tick = 0;
    let runningStatus = 0;
    const active = new Map();
    const trackNotes = [];

    while (offset < end) {
      const delta = readVLQ();
      tick += delta;
      let status = view.getUint8(offset);
      if (status < 0x80) {
        status = runningStatus;
      } else {
        offset++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = view.getUint8(offset++);
        const metaLen = readVLQ();
        if (metaType === 0x51 && metaLen === 3) {
          const usPerBeat =
            (view.getUint8(offset) << 16) |
            (view.getUint8(offset + 1) << 8) |
            view.getUint8(offset + 2);
          if (usPerBeat > 0) bpm = Math.round(60000000 / usPerBeat);
        }
        offset += metaLen;
      } else if (status === 0xf0 || status === 0xf7) {
        const syxLen = readVLQ();
        offset += syxLen;
      } else {
        const type = status & 0xf0;
        const ch = status & 0x0f;
        if (type === 0x90 || type === 0x80) {
          const pitch = view.getUint8(offset++);
          const vel = view.getUint8(offset++);
          if (ch !== 9) { // salta batteria (canale 10)
            const key = `${ch}_${pitch}`;
            if (type === 0x90 && vel > 0) {
              active.set(key, { tick, pitch });
            } else if (active.has(key)) {
              const st = active.get(key);
              active.delete(key);
              const startBeat = st.tick / division;
              const durBeat = Math.max(0.2, (tick - st.tick) / division);
              trackNotes.push({ beat: startBeat, dur: durBeat, midi: pitch });
            }
          }
        } else if (type === 0xc0 || type === 0xd0) {
          offset += 1;
        } else {
          offset += 2;
        }
      }
    }
    offset = end;
    if (trackNotes.length > 0) rawTracks.push(trackNotes);
  }

  if (rawTracks.length === 0) throw new Error("Nessuna nota melodica trovata nel MIDI");
  // Sceglie la traccia con più note nel range della chitarra (MIDI 40..87)
  rawTracks.sort((a, b) => {
    const score = (tr) => tr.filter((n) => n.midi >= 40 && n.midi <= 87).length;
    return score(b) - score(a);
  });
  const chosen = rawTracks[0].sort((a, b) => a.beat - b.beat);

  // Mappa ogni nota MIDI sulla corda/tasto più ergonomica rispetto alla mano precedente
  let lastFret = 5;
  const notes = [];
  const minBeat = chosen[0].beat;

  for (const n of chosen) {
    let m = n.midi;
    while (m < 40) m += 12;
    while (m > 87) m -= 12;

    let best = null;
    let bestCost = 1e9;
    for (let s = 0; s < 6; s++) {
      const f = m - STRING_MIDI[s];
      if (f >= 0 && f <= NUM_FRETS) {
        const cost = (f === 0 ? 1.2 : Math.abs(f - lastFret)) + f * 0.12;
        if (cost < bestCost) {
          bestCost = cost;
          best = { s, f };
        }
      }
    }
    if (best) {
      if (best.f > 0) lastFret = best.f;
      notes.push({
        beat: 4 + (n.beat - minBeat),
        dur: Math.min(3.5, n.dur),
        s: best.s,
        f: best.f,
        finger: best.f === 0 ? 0 : Math.min(4, Math.max(1, ((best.f - 1) % 4) + 1)),
      });
    }
  }

  const maxBeat = notes.reduce((acc, n) => Math.max(acc, n.beat + n.dur), 8);
  return {
    id: `midi_${Date.now()}`,
    title,
    subtitle: `MIDI (${notes.length} note) • ${bpm} BPM`,
    bpm: Math.min(180, Math.max(50, bpm)),
    totalBeats: maxBeat + 2,
    notes,
  };
}
