// @ts-check
// Cue v1: STORE ZIP. Keep source files, notes, time settings and local rehearsal history together.
import { $, doc, download, toast } from "./state.js";
import { sendState } from "./room.js";
import { historyForProject } from "./rehearsal.js";
import { checkReady } from "./preflight.js";

/** @typedef {import("./rehearsal.js").Store} History */
/** @typedef {{version: number, pages: number, names: string[], notes: string[] | null, slides?: string[], script?: boolean,
 * ai: string[] | null, notePdf: boolean, minutes: number, history: History}} Manifest */
const maxArchive = 256 * 1024 * 1024;
const maxManifest = 8 * 1024 * 1024;
/** @type {File[]} */
let sources = [];

/** @param {File[]} files */
export function attachProject(files) {
  sources = files;
  $("saveCue").hidden = !files.length;
  $("saveHint").hidden = !files.length;
  $("projectBtn").hidden = false;
  checkReady();
}

/** @param {unknown} value */
function requireValid(value) {
  if (!value) throw new Error(tr("cueInvalid"));
}

/** @param {Manifest} m */
function validate(m) {
  const n = m.pages;
  requireValid(m.version === 1 && Number.isSafeInteger(n) && n > 0);
  requireValid(Number.isInteger(m.minutes) && m.minutes >= 0 && m.minutes <= 1440 && typeof m.notePdf === "boolean");
  for (const arr of [m.names, m.notes, m.ai, m.slides]) {
    if (arr != null) requireValid(Array.isArray(arr) && arr.every(s => typeof s === "string"));
  }
  requireValid(m.ai === null || m.ai.length === n);
  requireValid(m.notes === null || Array.isArray(m.notes));
  requireValid(m.script === undefined || typeof m.script === "boolean");
  requireValid(Array.isArray(m.names) && m.names.length && m.names.length <= 10000 && m.names.every(s => !/[\\/\0]/.test(s)));
  requireValid((m.names.length === 1 && /\.(pdf|pptx)$/i.test(m.names[0])) ||
    (m.names.length === n && m.names.every(s => /\.(png|jpe?g|webp)$/i.test(s))));
  requireValid(m.history && typeof m.history === "object" && !Array.isArray(m.history));
  const { goals, runs } = m.history;
  /** @param {number[]} a */
  const times = a => Array.isArray(a) && a.length === n && a.every(v => Number.isSafeInteger(v) && v >= 0 && v <= 86400);
  requireValid(goals === undefined || times(goals));
  requireValid(runs === undefined || (Array.isArray(runs) && runs.length <= 10 &&
    runs.every(r => Number.isSafeInteger(r.at) && times(r.secs))));
}

// Verify only the bounded STORE entries selected by name. A second ZIP load
// with checkCRC32 would also expand shadowed entries with duplicate names.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

/** @param {CueZip} zip @param {string} name */
async function readMember(zip, name) {
  const entry = zip.files[name];
  requireValid(entry);
  const bytes = await entry.async("arraybuffer");
  let crc = -1;
  for (const byte of new Uint8Array(bytes)) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  requireValid((~crc >>> 0) === (entry._data.crc32 >>> 0));
  return bytes;
}

/** @param {File} file */
export async function readProject(file) {
  requireValid(file.size >= 22 && file.size <= maxArchive);
  const data = await file.arrayBuffer();
  // Cue writes a single directory, without a ZIP comment or duplicate names.
  const footer = new DataView(data, data.byteLength - 22);
  requireValid(footer.getUint32(0, true) === 0x06054b50 && footer.getUint16(20, true) === 0);
  const count = footer.getUint16(10, true);
  requireValid(count >= 2 && count <= 10001);
  const zip = await JSZip.loadAsync(data);
  requireValid(Object.keys(zip.files).length === count);
  // v1 writes uncompressed members only. Check size before reading any content.
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    const raw = entry._data;
    requireValid(raw.compression.magic === "\0\0" && raw.compressedSize === raw.uncompressedSize);
    total += raw.uncompressedSize;
    requireValid(total <= file.size && (entry.name !== "manifest.json" || raw.uncompressedSize <= maxManifest));
  }

  const manifest = await readMember(zip, "manifest.json");
  /** @type {Manifest} */
  const m = JSON.parse(new TextDecoder().decode(manifest));
  validate(m);
  requireValid(Object.keys(zip.files).length === m.names.length + 1);
  const files = [];
  for (const [i, name] of m.names.entries()) {
    const bytes = await readMember(zip, "source-" + i);
    files.push(new File([bytes], name));
  }
  const notes = m.notes && Object.assign(m.notes, { script: m.script, slides: m.slides });
  return { files, notes, manifest: m };
}

$("projectBtn").onclick = () => {
  $("minutes").value = doc.minutes || "";
  $("saveError").hidden = true;
  $("project").showModal();
  checkReady();
};
addEventListener("cue-minutes", () => { $("minutes").value = doc.minutes || ""; });
$("minutes").onchange = () => {
  const input = $("minutes");
  doc.minutes = Math.min(1440, Math.max(0, Math.round(Number(input.value) || 0)));
  input.value = doc.minutes || "";
  sendState();
};

$("saveCue").onclick = async () => {
  if (!doc.pdf || !sources.length) return;
  $("saveCue").disabled = true;
  $("saveError").hidden = true;
  try {
    const files = sources, session = doc.session;
    const manifest = {
      version: 1, pages: doc.pdf.numPages, names: files.map(f => f.name),
      notes: doc.pptx, script: doc.pptx?.script, slides: doc.pptx?.slides,
      ai: doc.aiNotes, notePdf: doc.notePdf, minutes: doc.minutes ?? 0, history: historyForProject(),
    };
    validate(manifest);
    const meta = new Blob([JSON.stringify(manifest)]);
    requireValid(meta.size <= maxManifest && files.reduce((n, f) => n + f.size, meta.size) <= maxArchive);
    const zip = new JSZip();
    zip.file("manifest.json", meta);
    files.forEach((f, i) => zip.file("source-" + i, f));
    const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
    requireValid(blob.size <= maxArchive);
    if (session !== doc.session) return;
    download(blob, "application/zip", files[0].name.replace(/\.[^.]+$/, ".cue"));
  } catch {
    $("saveError").hidden = false;
    if (!$("project").open) toast(tr("saveError"));
  } finally {
    $("saveCue").disabled = false;
  }
};
