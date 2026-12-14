'use client';
// Reads uploaded files in the browser and turns them into { name, kind, body, tables, meta }

async function api(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}

export function kindOf(file) {
  const n = file.name.toLowerCase();
  if (/\.(xlsx|xlsm|xls|ods)$/.test(n)) return 'excel';
  if (/\.csv$/.test(n)) return 'csv';
  if (/\.pdf$/.test(n)) return 'pdf';
  if (/\.docx$/.test(n)) return 'word';
  if (/\.(png|jpe?g|webp|gif|bmp|heic)$/.test(n) || file.type.startsWith('image/')) return 'image';
  if (/\.(txt|md|json|html?|xml|log)$/.test(n) || file.type.startsWith('text/')) return 'text';
  if (/\.doc$/.test(n)) return 'doc-old';
  if (/\.pptx?$/.test(n)) return 'ppt';
  return 'unknown';
}

async function parseSheet(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const tables = [];
  for (const sn of wb.SheetNames) {
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '', dateNF: 'yyyy-mm-dd' }).filter((r) => r.some((c) => String(c).trim()));
    if (!raw.length) continue;
    const hIdx = Math.max(0, raw.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2));
    const width = Math.max(...raw.slice(hIdx, hIdx + 50).map((r) => r.length));
    const seen = {};
    const columns = Array.from({ length: width }, (_, i) => {
      let c = String(raw[hIdx][i] ?? '').trim() || `Column ${i + 1}`;
      if (seen[c]) c = `${c} ${++seen[c]}`;
      else seen[c] = 1;
      return c;
    });
    const rows = raw.slice(hIdx + 1).map((r) => columns.map((_, i) => (r[i] === undefined ? '' : r[i])));
    tables.push({ name: sn, columns, rows });
  }
  if (!tables.length) throw new Error('The sheet looks empty');
  return { body: '', tables, meta: { sheets: tables.length, rows: tables.reduce((a, t) => a + t.rows.length, 0) } };
}

let pdfjsPromise = null;
async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
      return m;
    });
  }
  return pdfjsPromise;
}

async function canvasToB64(canvas, q = 0.85) {
  return canvas.toDataURL('image/jpeg', q).split(',')[1];
}

async function ocrImageB64(b64, name) {
  const d = await api('/api/notebooks/ocr', { b64, mime: 'image/jpeg', name });
  return d;
}

async function parsePdf(file, onProgress) {
  const pdfjs = await getPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let line = '';
    let out = '';
    let lastY = null;
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const y = it.transform?.[5];
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        out += line.trimEnd() + '\n';
        line = '';
      }
      line += it.str + (it.hasEOL ? '\n' : '');
      lastY = y;
    }
    out += line;
    pages.push(out.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim());
    onProgress?.(`Reading page ${p} of ${doc.numPages}`);
  }
  const avg = pages.join('').length / Math.max(1, pages.length);
  if (avg >= 60) {
    return { body: pages.map((t, i) => `[Page ${i + 1}]\n${t}`).join('\n\n'), tables: [], meta: { pages: doc.numPages } };
  }
  // scanned PDF → read pages with AI vision
  const max = Math.min(doc.numPages, 20);
  const texts = [];
  const tables = [];
  for (let p = 1; p <= max; p++) {
    onProgress?.(`Scanned PDF — reading page ${p} of ${max} with AI`);
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1.7 });
    const c = document.createElement('canvas');
    c.width = vp.width;
    c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const r = await ocrImageB64(await canvasToB64(c), `${file.name} page ${p}`);
    texts.push(`[Page ${p}]\n${r.text}`);
    (r.tables || []).forEach((t, i) => tables.push({ ...t, name: t.name || `Page ${p} table ${i + 1}` }));
  }
  return { body: texts.join('\n\n'), tables, meta: { pages: doc.numPages, scanned: true, ocrPages: max } };
}

async function parseWord(file) {
  const mammoth = await import('mammoth/mammoth.browser');
  const r = await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return { body: r.value || '', tables: [], meta: {} };
}

async function parseImage(file, onProgress) {
  onProgress?.('Reading the image with AI');
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Could not open this image'));
    i.src = url;
  });
  const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const r = await ocrImageB64(await canvasToB64(c), file.name);
  return { body: r.text || r.description || '', tables: r.tables || [], meta: { description: r.description } };
}

export async function parseFile(file, onProgress) {
  const kind = kindOf(file);
  let out;
  if (kind === 'excel' || kind === 'csv') out = await parseSheet(file);
  else if (kind === 'pdf') out = await parsePdf(file, onProgress);
  else if (kind === 'word') out = await parseWord(file);
  else if (kind === 'image') out = await parseImage(file, onProgress);
  else if (kind === 'text') out = { body: await file.text(), tables: [], meta: {} };
  else if (kind === 'doc-old') throw new Error('Old .doc files are not supported — open in Word and "Save As" .docx or PDF');
  else if (kind === 'ppt') throw new Error('PowerPoint files: please save as PDF and upload the PDF');
  else throw new Error('This file type is not supported yet');
  return { name: file.name, kind, ...out, meta: { ...out.meta, size: file.size } };
}

export async function addSource(nb, src) {
  return api('/api/notebooks', { op: 'add_source', nb, ...src });
}
