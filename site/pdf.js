// The estimate as a PDF: real text, one page for a normal job, the marked photos on it. No library, works with no signal.
// Uses the two Helvetica fonts every PDF reader has, so nothing needs to be downloaded or embedded.

// Letter widths for characters 32 to 255, in thousandths of the type size.
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
/** @type {Record<string, number>} */
const HIGH = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 }; // characters PDF keeps at 128 to 159

const W = 612, H = 792, M = 40, RIGHT = W - M; // US Letter, in points
const INK = '0.043 0.043 0.043', GREY = '0.35 0.35 0.35', YELLOW = '1 0.831 0', WHITE = '1 1 1', RULE = '0.8 0.8 0.8';

/** Text as PDF bytes. Anything the font can't show becomes a question mark, never a broken file. @param {unknown} s @returns {number[]} */
const codes = s => [...String(s ?? '').replace(/[\u2010\u2011\u2212]/g, '-').replace(/\s+/g, ' ')].map(c => { const n = c.codePointAt(0) ?? 63; return HIGH[c] ?? (n >= 32 && n < 127 || n >= 160 && n < 256 ? n : 63); });
/** @param {unknown} s @param {number} size @param {boolean} [bold] */
export const widthOf = (s, size, bold) => codes(s).reduce((a, n) => a + ((bold ? BOLD : REG)[n - 32] || 0), 0) * size / 1000;
/** @param {unknown} s @param {number} size @param {boolean} bold @param {number} max @returns {string[]} */
export function wrap(s, size, bold, max) {
  const out = []; let line = '';
  for (let word of String(s ?? '').trim().split(/\s+/)) {
    while (widthOf(word, size, bold) > max) { // one very long word: break it
      let n = word.length; while (n > 1 && widthOf(word.slice(0, n), size, bold) > max) n--;
      if (line) { out.push(line); line = ''; } out.push(word.slice(0, n)); word = word.slice(n);
    }
    const next = line ? line + ' ' + word : word;
    if (line && widthOf(next, size, bold) > max) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line); return out;
}
/** @param {unknown} n */
const usd = n => '$' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * @param {any} j a saved job, as History keeps it
 * @param {{ bytes: ArrayBuffer | Uint8Array, w: number, h: number }[]} [photos] JPEGs
 * @returns {Uint8Array}
 */
export function estimatePdf(j, photos = []) {
  const shots = photos.slice(0, 3);
  // One page is the point, so a long job gets smaller photos before it gets a second page.
  let pages = draw(j, shots, 168);
  for (const h of shots.length ? [132, 100, 76] : []) { if (pages.length === 1) break; const p = draw(j, shots, h); if (p.length === 1) pages = p; }
  return file(j, shots, pages);
}

/** Lays the job out and returns the drawing commands for each page. @param {any} j @param {{ w: number, h: number }[]} shots @param {number} photoH @returns {string[][]} */
function draw(j, shots, photoH) {
  /** @type {string[][]} */
  const pages = []; let y = 0;
  const op = (/** @type {string} */ s) => { pages[pages.length - 1].push(s); };
  /** @param {unknown} s @param {number} x @param {number} top baseline, from the top of the page */
  const text = (s, x, top, size = 10, bold = false, color = INK) => op(`BT /F${bold ? 2 : 1} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${(H - top).toFixed(2)} Tm (${String.fromCharCode(...codes(s)).replace(/[\\()]/g, '\\$&')}) Tj ET`);
  const textR = (/** @type {unknown} */ s, /** @type {number} */ x, /** @type {number} */ top, size = 10, bold = false, color = INK) => text(s, x - widthOf(s, size, bold), top, size, bold, color);
  const box = (/** @type {number} */ x, /** @type {number} */ top, /** @type {number} */ w, /** @type {number} */ h, /** @type {string} */ color) => op(`${color} rg ${x.toFixed(2)} ${(H - top - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const rule = (color = RULE, x = M, w = RIGHT - M) => box(x, y, w, color === INK ? 1.5 : 0.75, color);
  const newPage = () => {
    pages.push([]); box(0, 0, W, 44, INK);
    text('MECHAN', M, 28, 16, true, YELLOW); text('IQ', M + widthOf('MECHAN', 16, true), 28, 16, true, WHITE);
    textR(pages.length > 1 ? `${j.car}, continued` : 'Estimate for the owner to review', RIGHT, 27, 10, true, WHITE); y = 72;
  };
  const need = (/** @type {number} */ h) => { if (y + h > H - 56) newPage(); };
  /** Wrapped lines that move down the page. @param {unknown} s */
  const para = (s, size = 10, bold = false, color = INK, x = M, w = RIGHT - M) => { for (const l of wrap(s, size, bold, w)) { need(size * 1.35); text(l, x, y, size, bold, color); y += size * 1.35; } };

  const t = j.totals || {}, r = j.rates || t.r || {}, many = j.problems.length > 1, label = j.partsOnly ? 'Parts only, no labor' : j.sample ? 'Sample total' : 'Recommended';
  newPage();
  if (j.sample) { box(M, 56, RIGHT - M, 24, YELLOW); text('SAMPLE, DO NOT QUOTE. Made-up causes and prices. Nothing looked at this car.', M + 8, 72, 10, true); y = 104; }
  // the car on the left, the number on the right
  const top = y, totalW = Math.max(widthOf(usd(t.total), 22, true), widthOf(label, 9, true));
  textR(label, RIGHT, top - 4, 9, true, GREY); textR(usd(t.total), RIGHT, top + 18, 22, true);
  y = top + 4; para(j.car, 18, true, INK, M, RIGHT - M - totalW - 24);
  const when = new Date(j.createdAt), date = isNaN(+when) ? '' : when.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  para([j.engine, j.miles && `${/^\d+$/.test(j.miles) ? Number(j.miles).toLocaleString('en-US') : j.miles} mi`, j.vin && `VIN ${j.vin}`].filter(Boolean).join('  ·  '), 10, false, INK, M, RIGHT - M - totalW - 24);
  para([date, j.mechanic, j.location, j.state].filter(Boolean).join('  ·  '), 10, false, GREY, M, RIGHT - M - totalW - 24);
  y = Math.max(y, top + 34) + 4;
  if (j.problem) para(`Customer says: ${j.problem}`);
  const facts = [['When', (j.when || []).join(', ')], ['Where', (j.where || []).join(', ')], ['Codes', (j.codes || []).join(' ')]].flatMap(([k, v]) => v ? [`${k}: ${v}`] : []);
  if (facts.length) para(facts.join('  ·  '));

  // marked photos, side by side
  const gap = 12, room = RIGHT - M - gap * (shots.length - 1);
  if (shots.length) {
    const ph = Math.min(photoH, room / shots.reduce((a, p) => a + p.w / p.h, 0)); y += 2; need(ph + 16);
    let x = M; shots.forEach((p, i) => { const pw = ph * p.w / p.h; op(`q ${pw.toFixed(2)} 0 0 ${ph.toFixed(2)} ${x.toFixed(2)} ${(H - y - ph).toFixed(2)} cm /P${i} Do Q`); x += pw + gap; });
    y += ph + 20;
  } else y += 10;

  const QTY = 392, EACH = 476;
  j.problems.forEach((/** @type {any} */ p, /** @type {number} */ pi) => {
    need(96); rule(INK); y += 18;
    if (many || p.label) para(`${many ? `Problem ${pi + 1}: ` : ''}${p.label}`, 10, true, GREY);
    const found = !(p.chosen < 0);
    y += 4; para(found ? p.chosenTitle : 'Cause not found yet', 14, true);
    para(!found ? '' : j.sample ? 'Sample cause' : p.confirmed ? `Confirmed by a check${p.check ? `: ${p.check}` : ''}` : `Likely cause${p.chosen === 0 && p.confidence ? `, ${p.confidence} confidence` : ''}. Not confirmed by a check yet.`);
    if (p.ruledOut?.length) para(`Checked and ruled out: ${p.ruledOut.join('; ')}`);
    const others = (p.causes || []).filter((/** @type {string} */ c, /** @type {number} */ ci) => ci !== p.chosen && !p.ruledOut?.includes(c));
    if (others.length && !p.confirmed) para(`Also possible: ${others.join('; ')}`, 10, false, GREY);
    if (p.recall) para(`Open recall on file for this model: ${p.recall}. Check the VIN. Recall repairs are free at the dealer.`, 10, true);
    y += 4; need(48);
    text('Part', M, y, 8, true, GREY); textR('Qty', QTY, y, 8, true, GREY); textR('Each', EACH, y, 8, true, GREY); textR('Amount', RIGHT, y, 8, true, GREY); y += 6;
    for (const l of p.lines || []) {
      const name = wrap(l.name || 'Part', 10, false, QTY - M - 40), src = l.src === 'Entered' ? 'Entered by the mechanic' : l.src || '';
      need(name.length * 13 + 20); rule(); y += 14;
      textR(l.qty, QTY, y); textR(usd(l.price), EACH, y); textR(usd(l.qty * l.price), RIGHT, y);
      for (const n of name) { text(n, M, y); y += 12; }
      // where the price came from: beside the name when it fits, under it when it doesn't
      const end = M + widthOf(name[name.length - 1], 10) + 8, beside = end + widthOf(src, 8) < QTY - 24;
      if (src) { text(src, beside ? end : M, beside ? y - 12 : y - 1, 8, false, GREY); if (!beside) y += 10; } y -= 4;
    }
    if (!p.lines?.length) { rule(); y += 14; text('No parts', M, y, 10, false, GREY); y += 8; }
    need(24); rule(); y += 14;
    text(`Labor, ${p.hours} hr`, M, y); textR(j.partsOnly ? 'Not priced' : usd(r.laborRate) + '/hr', EACH, y); if (!j.partsOnly) textR(usd(p.hours * (r.laborRate || 0)), RIGHT, y); y += 18;
  });

  // how the total adds up
  const rows = [['Parts', t.parts], r.markupPct && [`Parts markup, ${r.markupPct}%`, t.markup], j.partsOnly ? [`Labor, ${t.hours} hr`, 'Not priced'] : ['Labor', t.labor], r.suppliesPct && [`Shop supplies, ${r.suppliesPct}%`, t.supplies], ['Tax', t.tax]].filter(Boolean);
  need(rows.length * 15 + 46); const X = 340; y += 4; const start = y;
  box(X, y, RIGHT - X, 1.5, INK); y += 18;
  for (const [k, v] of rows) { text(k, X, y); textR(typeof v === 'string' ? v : usd(v), RIGHT, y); y += 15; }
  box(X, y - 4, RIGHT - X, 26, j.sample ? YELLOW : INK); const on = j.sample ? INK : YELLOW;
  text(label, X + 8, y + 13, 11, true, on); textR(usd(t.total), RIGHT - 8, y + 13, 12, true, on);
  // room for the owner's pen, beside the totals
  ["Owner's price  $", 'Reviewed by', 'Date'].forEach((k, i) => { const at = start + 26 + i * 32, a = M + 84; text(k, M, at, 9, true); box(a, at + 2, 300 - a, 0.75, INK); });

  pages.forEach((_, i) => {
    const s = `BT /F1 8 Tf ${GREY} rg 1 0 0 1`; const f = 'Recommendation only. The owner sets the price. Nobody quotes the customer from this.';
    pages[i].push(`${s} ${M} 28 Tm (${f}) Tj ET`);
    if (pages.length > 1) { const n = `Page ${i + 1} of ${pages.length}`; pages[i].push(`${s} ${(RIGHT - widthOf(n, 8)).toFixed(2)} 28 Tm (${n}) Tj ET`); }
  });

  return pages;
}

/** Wraps the drawing in a PDF file. @param {any} j @param {{ bytes: ArrayBuffer | Uint8Array, w: number, h: number }[]} shots @param {string[][]} pages */
function file(j, shots, pages) {
  /** @type {Uint8Array[]} */
  const out = []; let size = 0; const at = /** @type {number[]} */ ([]);
  const put = (/** @type {string | Uint8Array} */ v) => { const b = typeof v === 'string' ? Uint8Array.from(v, c => c.charCodeAt(0)) : v; out.push(b); size += b.length; };
  const obj = (/** @type {number} */ n, /** @type {string} */ dict, /** @type {string | Uint8Array} */ stream = '') => {
    at[n] = size; put(`${n} 0 obj\n${dict}`); if (stream.length) { put('\nstream\n'); put(stream); put('\nendstream'); } put('\nendobj\n');
  };
  const P = 6, pageNo = (/** @type {number} */ i) => P + shots.length + i * 2, esc = (/** @type {string} */ v) => String.fromCharCode(...codes(v)).replace(/[\\()]/g, '\\$&');
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (en-US) >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageNo(i)} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, `<< /Title (${esc(`${j.sample ? 'SAMPLE ' : ''}${j.car} estimate`)}) /Creator (Mechaniq) >>`);
  shots.forEach((p, i) => { const b = new Uint8Array(p.bytes); obj(P + i, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.length} >>`, b); });
  pages.forEach((ops, i) => {
    const body = ops.join('\n');
    obj(pageNo(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${pageNo(i) + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${shots.map((_, k) => `/P${k} ${P + k} 0 R`).join(' ')} >> >> >>`);
    obj(pageNo(i) + 1, `<< /Length ${body.length} >>`, body);
  });
  const start = size;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${at.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  const all = new Uint8Array(size); let o = 0; for (const b of out) { all.set(b, o); o += b.length; } return all;
}
/** @param {any} j */
export const pdfName = j => `${j.sample ? 'SAMPLE ' : ''}${String(j.car || 'car').replace(/[^\w -]/g, '').trim()} estimate.pdf`;
