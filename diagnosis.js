// Everything that decides what Claude is asked and how its answer is read.
// The phone app (index.html) and the accuracy test (src/diagnosis, phase0) both load this file, so the test score
// describes what mechanics get. Change it here only. Then put the new ?v= in index.html: npm test prints it.

export const MODEL = 'claude-opus-5-5';
export const BETA = 'server-side-fallback-2026-07-01';
export const PHOTO_SIDE = 1568, PHOTO_QUALITY = 85; // longest side in pixels, JPEG quality out of 100
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }; // dollars per million tokens for MODEL

/**
 * @typedef {{ campaign: string, component: string, summary: string }} Recall
 * @typedef {{ comp: string, text: string, date: string }} Complaint
 * @typedef {{ car: string, engine: string, miles: string, vin: string, areas: { area: string, sym: string[] }[], when: string[], where: string[], problem: string, codes: string[], checks?: { title: string, check: string, found: boolean }[] }} Job
 * @typedef {{ recalls: Recall[] | null, complaints: Complaint[] | null, complaintsCar: string }} Nhtsa
 * @typedef {{ title: string, reason: string, quickCheck: string, videoQuery: string, diagramQuery: string, laborHours: number, parts: { name: string, qty: number, low: number, high: number }[] }} Cause
 * @typedef {{ label: string, causes: Cause[], confidence: 'high' | 'medium' | 'low', followUp: string | null, why: string | null }} Problem
 * @typedef {{ partsInPhoto: { name: string, observation: string }[], problems: Problem[], vinNote: string | null }} Diagnosis
 */

/* ---------- words the mechanic can pick ---------- */
export const MAKES = ['Acura','Alfa Romeo','Audi','BMW','Buick','Cadillac','Chevrolet','Chrysler','Dodge','Fiat','Ford','Genesis','GMC','Honda','Hyundai','Infiniti','Jaguar','Jeep','Kia','Land Rover','Lexus','Lincoln','Mazda','Mercedes-Benz','Mercury','Mini','Mitsubishi','Nissan','Pontiac','Porsche','Ram','Saab','Saturn','Scion','Subaru','Suzuki','Tesla','Toyota','Volkswagen','Volvo'];
/** @param {unknown} s */
export const title = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
/** The way the car list spells a make: NHTSA sends "TOYOTA" and "BMW". @param {string} mk */
export const makeName = mk => MAKES.find(m => m.toLowerCase() === mk.trim().toLowerCase()) || title(mk);
/** @param {unknown} liters @param {unknown} cyl */
export const engineText = (liters, cyl) => Number(liters) ? `${Number(liters).toFixed(1)}L${cyl ? ` ${cyl}-cyl` : ''}` : '';
export const AREAS = [['brakes','Brakes'],['engine','Check engine / runs rough'],['starting',"Won't start / battery"],['cooling','Overheating'],['transmission','Transmission'],['steering','Steering & suspension'],['noise','Noise or vibration'],['leak','Fluid leak'],['hvac','Heat & A/C'],['exhaust','Exhaust'],['electrical','Electrical / lights'],['other','Something else']];
// One tap each. Symptoms depend on the area; When and Where are the same for every area.
/** @type {Record<string, string[]>} */
export const SYM = {
  brakes: ['Grinding', 'Squeal', 'Pulsing pedal', 'Soft or low pedal', 'Pulls when braking', 'Brake light on'],
  engine: ['Check engine light', 'Rough idle', 'Misfire / shaking', 'Stalls', 'Loss of power', 'Hesitates'],
  starting: ["Clicks, won't crank", 'Slow crank', "Cranks, won't start", 'Battery light on', 'Dead overnight', 'Dim lights'],
  cooling: ['Running hot', 'Coolant smell', 'Losing coolant', 'Steam', 'No heat', 'Fan not running'],
  transmission: ['Slipping', 'Hard shifts', 'Late shifts', 'Clunk into gear', "Won't go in gear", 'Fluid leak'],
  steering: ['Clunk over bumps', 'Pulls to one side', 'Loose steering', 'Bouncy ride', 'Hard to steer', 'Noise when turning'],
  noise: ['Hum or growl', 'Clicking when turning', 'Rattle', 'Squeak', 'Vibration at speed', 'Thump'],
  leak: ['Oil', 'Coolant', 'Transmission fluid', 'Brake fluid', 'Power steering fluid', 'Fuel smell'],
  hvac: ['A/C blows warm', 'No air flow', 'No heat', 'Clicking in dash', 'Bad smell', 'Fan one speed'],
  exhaust: ['Loud exhaust', 'Ticking', 'Rattle underneath', 'Exhaust smell', 'Check engine light', 'Smoke'],
  electrical: ['Light out', 'Battery drains', 'Window or lock dead', 'Gauges dead', 'Flickering', 'Fuse keeps blowing'],
  other: []
};
export const WHEN = ['Cold start', 'Warmed up', 'At idle', 'Accelerating', 'When braking', 'When turning', 'Over bumps', 'Highway speed', 'All the time'];
export const WHERE = ['Front left', 'Front right', 'Rear left', 'Rear right', 'Engine bay', 'Underneath', 'Inside'];
/** @param {string} k */
export const areaName = k => (AREAS.find(a => a[0] === k) || [, ''])[1];

/* ---------- recalls and owner complaints (NHTSA) ---------- */
/**
 * Recalls on file for a car. Null when NHTSA can't be reached, which is not the same as none.
 * @param {{ year: string | number, make: string, model: string }} car @returns {Promise<Recall[] | null>}
 */
export async function fetchRecalls({ year, make, model }, fetchFn = fetch) {
  try {
    const r = await fetchFn(`https://api.nhtsa.gov/recalls/recallsByVehicle?${new URLSearchParams({ make, model, modelYear: String(year) })}`), d = await r.json();
    if (!Array.isArray(d.results)) return null;
    return d.results.map((/** @type {any} */ x) => ({ campaign: String(x.NHTSACampaignNumber || ''), component: String(x.Component || ''), summary: String(x.Summary || '') }));
  } catch { return null; }
}
// Owner complaints filed with NHTSA: match a tapped area by NHTSA's component name. Words in the owner's story are used
// only where NHTSA has no component for it (noises, leaks, heat and A/C, no-starts); elsewhere they match too loosely.
/** @type {Record<string, [string[], RegExp?]>} */
const COMPLAINT = { brakes: [['BRAKE']], engine: [['ENGINE', 'FUEL SYSTEM']], starting: [['BATTERY'], /won.?t start|no.start|starter|won.?t crank/i],
  cooling: [['COOLING']], transmission: [['POWER TRAIN']], steering: [['STEERING', 'SUSPENSION']], noise: [[], /noise|vibrat|rattl|clunk|grind/i],
  leak: [[], /leak/i], hvac: [[], /a\/c\b|air condition|heater|blower/i], exhaust: [['EXHAUST']], electrical: [['ELECTRICAL', 'LIGHTING']] };
/** @param {string} area @param {Complaint[] | null} complaints @returns {Complaint[]} */
export function complaintsFor(area, complaints) {
  const rule = COMPLAINT[area]; if (!rule || !complaints) return [];
  return complaints.filter(x => rule[0].some(w => x.comp.toUpperCase().includes(w)) || (rule[1] ? rule[1].test(x.text) : false));
}
/**
 * Owner complaints for a car, newest first. Null when NHTSA can't be reached.
 * @param {{ year: string | number, make: string, model: string }} car
 * @returns {Promise<{ car: string, list: Complaint[] } | null>}
 */
export async function fetchComplaints({ year, make, model }, fetchFn = fetch) {
  /** @param {string} m @returns {Promise<{ results?: any[] }>} */
  const get = m => fetchFn(`https://api.nhtsa.gov/complaints/complaintsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(m)}&modelYear=${year}`).then(r => r.json()).catch(() => ({}));
  let name = model, d = await get(model);
  // NHTSA files some trucks under another name (Silverado is "Silverado 1500"), so try that when the plain name finds nothing.
  if (Array.isArray(d.results) && !d.results.length && !/\d/.test(model)) { const d2 = await get(model + ' 1500'); if (d2.results?.length) { d = d2; name = model + ' 1500'; } }
  if (!Array.isArray(d.results)) return null;
  return { car: `${year} ${make} ${name}`, list: d.results.map(x => ({ comp: String(x.components || ''), text: String(x.summary || '').replace(/\s+/g, ' ').trim(), date: String(x.dateComplaintFiled || '') }))
    .filter(x => x.text).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)) };
}

/* ---------- the question ---------- */
export const SYSTEM = `You help mechanics at an auto repair shop find the most likely cause of each problem on the car in front of them. They read your answer on a phone while working, so keep every field short and plain.

You get the car, the problems the mechanic tapped (an area and symptoms for each), when and where it happens, the customer's words (often voice-to-text, so expect slips), any scanner codes, open recalls for the model, and sometimes photos. A photo may carry a thick, see-through red highlight the mechanic drew over the area they are asking about. Name the parts under the highlight and say what is visibly wrong with each, or say that nothing visible looks wrong. Don't guess at what a photo can't show.

The car may have more than one thing wrong. Give one entry in problems for each problem tapped, in the order given. If the customer's words describe another, separate problem, add it as its own entry at the end; don't repeat a tapped problem just because the words describe it too. Never merge separate problems into one entry; if one cause could explain two of them, say so in each. Name each entry in a few words in problem.

For each problem give 1 to 3 likely causes, most likely first, each with one concrete quick check the mechanic can do to confirm or rule it out, such as a measurement, a sound, or what to look for. If an open recall listed for the model fits a problem, say so in that cause. If checks already done are listed, trust them: leave out every cause that was ruled out, keep one that was confirmed, and work from what is left.

Never claim to have read a repair manual. Never write any URLs or links. Give only short search phrases that include the year, make and model: videoQuery for a repair video, diagramQuery for a diagram of the part or circuit (an exploded view for parts, a wiring diagram for electrical faults).

Owner complaints are what owners of this model reported to NHTSA, not confirmed diagnoses. If several describe the same failure as a problem, mention in reason that owners report it often; don't let them outweigh what the mechanic sees.

In why, explain in two or three short sentences how the evidence led to this order: what points to the first cause and what makes the others less likely. Use plain shop words; the mechanic reads it only if they want to know.

Set confidence for each problem. Use "high" only when the evidence clearly points to one cause. When you are unsure, use "low" and say in followUp exactly which photo, angle, code or check would settle it. A confident wrong answer is worse than saying you're not sure. Use null for followUp when nothing more is needed.

For each cause, also give a rough repair estimate as a starting point for the shop owner, who checks every number: the parts a shop would usually replace for that fix (an empty list if none), each with quantity and a typical US retail price range per unit in dollars, and typical book labor hours for that job on this car. These are starting points, not exact figures.

If a VIN is given and its 10th character (model year) or first three characters (maker) clearly disagree with the car given, say so in vinNote; otherwise vinNote is null.`;
const str = { type: 'string' }, strOrNull = { anyOf: [{ type: 'string' }, { type: 'null' }] };
/** @param {Record<string, unknown>} props */
const obj = props => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
const CAUSE = obj({
  title: str, reason: str, quickCheck: str, videoQuery: str, diagramQuery: str,
  parts: { type: 'array', items: obj({ name: str, qty: { type: 'integer' }, priceLow: { type: 'number' }, priceHigh: { type: 'number' } }) },
  laborHours: { type: 'number' }
});
export const SCHEMA = obj({
  partsInPhoto: { type: 'array', items: obj({ name: str, observation: str }) },
  problems: { type: 'array', minItems: 1, items: obj({
    problem: str, causes: { type: 'array', minItems: 1, items: CAUSE }, why: str,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, followUp: strOrNull
  }) },
  vinNote: strOrNull
});
/** @param {Job} inp @param {Nhtsa} nhtsa @param {number} n photos sent */
export function userText(inp, { recalls, complaints, complaintsCar }, n) {
  const probs = inp.areas.length ? inp.areas.map((p, i) => `${i + 1}. ${areaName(p.area)}. Symptoms tapped: ${p.sym.join(', ') || 'none'}`).join('\n')
    : "None tapped. Work out the problems from the customer's words, codes and photos.";
  return [`Car: ${inp.car}${inp.engine ? ', ' + inp.engine : ''}`, `VIN: ${inp.vin || 'not given'}`, `Mileage: ${inp.miles || 'unknown'}`,
    `Problems tapped, in order:\n${probs}`, `When: ${inp.when.join(', ') || 'not given'}`, `Where on the car: ${inp.where.join(', ') || 'not given'}`,
    `Customer's words (may be voice-to-text, so expect transcription slips): ${inp.problem || 'none'}`,
    `Scanner codes: ${inp.codes.length ? inp.codes.join(', ') : 'none'}`,
    `Open recalls for this model (NHTSA): ${!recalls ? 'not available, NHTSA could not be reached' : recalls.length ? recalls.slice(0, 12).map(r => `${r.campaign} ${r.component}`).join('; ') : 'none found'}`,
    !complaints ? 'Owner complaints to NHTSA: not available.' : !complaints.length ? "Owner complaints to NHTSA: none on file under this model name (NHTSA's data has gaps; this doesn't mean the model has no known problems)." : `Owner complaints to NHTSA for the ${complaintsCar}: ${complaints.length} in total.${inp.areas.map((p, i) => { const m = complaintsFor(p.area, complaints);
      return `\n${i + 1}. ${areaName(p.area)}: ${m.length}${m.slice(0, 3).map(x => `\n   - "${x.text.slice(0, 220)}"`).join('')}`; }).join('')}`,
    ...(inp.checks?.length ? [`Checks already done on this car:${inp.checks.map(c => `\n- ${c.title}: ${c.found ? 'confirmed' : 'ruled out'}${c.check ? ` (${c.check})` : ''}`).join('')}`] : []),
    n ? `${n} photo(s) above. A thick see-through red highlight, if present, marks the area in question.` : 'No photos: diagnose from the description and codes.'].join('\n');
}
/** The whole request, the same for the phone and the test. @param {Job} inp @param {Nhtsa} nhtsa @param {string[]} images base64 JPEGs */
export function buildRequest(inp, nhtsa, images) {
  return {
    model: MODEL, max_tokens: 16000, system: SYSTEM,
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    fallbacks: 'default',
    messages: [{ role: 'user', content: [
      ...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
      { type: 'text', text: userText(inp, nhtsa, images.length) }
    ] }]
  };
}

/* ---------- the answer ---------- */
/** @param {Record<string, any> | null | undefined} u the usage block of a reply */
export function costUsd(u) {
  return ((u?.input_tokens || 0) * PRICE.input + (u?.output_tokens || 0) * PRICE.output + (u?.cache_read_input_tokens || 0) * PRICE.cacheRead + (u?.cache_creation_input_tokens || 0) * PRICE.cacheWrite) / 1e6;
}
/**
 * Reads Claude's reply. `bad` says why it can't be used.
 * @param {any} data @returns {{ dx: Diagnosis, bad?: undefined } | { dx?: undefined, bad: 'refusal' | 'max_tokens' | 'garbled' }}
 */
export function readAnswer(data) {
  if (data?.stop_reason === 'refusal' || data?.stop_reason === 'max_tokens') return { bad: data.stop_reason };
  /** @type {any[]} */
  const blocks = Array.isArray(data?.content) ? data.content : [];
  let start = 0; blocks.forEach((b, i) => { if (b.type === 'fallback') start = i + 1; });
  const text = blocks.slice(start).filter(b => b.type === 'text').map(b => b.text).join('');
  try { const dx = clean(JSON.parse(text)); return dx ? { dx } : { bad: 'garbled' }; } catch { return { bad: 'garbled' }; }
}
/** Keeps only what the screen can show. Null when there is no cause at all. @param {any} r @returns {Diagnosis | null} */
function clean(r) {
  if (!r || typeof r !== 'object') return null;
  /** @param {unknown} v */
  const s = v => typeof v === 'string' ? v.trim() : '';
  /** @param {unknown} v */
  const n = v => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : 0; };
  /** @param {any} c @returns {Cause} */
  const cause = c => ({
    title: s(c?.title) || 'Unnamed cause', reason: s(c?.reason), quickCheck: s(c?.quickCheck), videoQuery: s(c?.videoQuery), diagramQuery: s(c?.diagramQuery), laborHours: n(c?.laborHours),
    parts: (Array.isArray(c?.parts) ? c.parts : []).slice(0, 10).map((/** @type {any} */ p) => ({ name: s(p?.name) || 'Part', qty: Math.max(1, Math.round(n(p?.qty)) || 1), low: n(p?.priceLow), high: n(p?.priceHigh) }))
  });
  const problems = (Array.isArray(r.problems) ? r.problems : []).slice(0, 6).map((/** @type {any} */ p) => ({
    label: s(p?.problem) || 'Problem', causes: (Array.isArray(p?.causes) ? p.causes : []).slice(0, 3).map(cause),
    confidence: ['high', 'medium', 'low'].includes(p?.confidence) ? p.confidence : 'low', followUp: s(p?.followUp) || null, why: s(p?.why) || null
  })).filter((/** @type {Problem} */ p) => p.causes.length);
  if (!problems.length) return null;
  return {
    partsInPhoto: (Array.isArray(r.partsInPhoto) ? r.partsInPhoto : []).slice(0, 6).map((/** @type {any} */ p) => ({ name: s(p?.name), observation: s(p?.observation) })).filter((/** @type {{ name: string }} */ p) => p.name),
    problems, vinNote: s(r.vinNote) || null
  };
}
