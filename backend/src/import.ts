/**
 * Things a meeting brings besides audio:
 *  - a transcript from Microsoft Teams (.docx download, or .vtt), which already names each speaker
 *  - meeting documents (agenda, papers) as .docx / .txt, used to fill the agenda and to help the summary
 *
 * Everything here only reads the files; nothing leaves the machine.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { Seg, Speaker } from './types';

// ---------------- read a .docx ----------------

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

/** Text of one paragraph's XML: <w:t> joined, <w:br/> = new line, <w:tab/> = tab. */
function paraText(xml: string): string {
  let out = '';
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>|<w:tab\b[^>]*\/>/g;
  for (let m; (m = re.exec(xml)); ) {
    if (m[1] !== undefined) out += decode(m[1]);
    else if (m[0].startsWith('<w:tab')) out += '\t';
    else out += '\n';
  }
  return out;
}

/**
 * Paragraphs of a .docx, in order. A table row becomes one line: "cell 1 | cell 2 | cell 3".
 * Text boxes are skipped (Word keeps a second copy of them, which only repeats text).
 */
export function docxParagraphs(buf: Buffer): string[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
  } catch {
    throw new Error('อ่านไฟล์ Word ไม่ได้ ไฟล์อาจเสีย หรือไม่ใช่ .docx');
  }
  const doc = files['word/document.xml'];
  if (!doc) throw new Error('ไฟล์นี้ไม่ใช่เอกสาร Word (.docx)');
  let xml = strFromU8(doc);
  const body = /<w:body>([\s\S]*)<\/w:body>/.exec(xml);
  xml = body ? body[1] : xml;
  // text boxes and fallbacks repeat what is on the page
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:txbxContent>[\s\S]*?<\/w:txbxContent>/g, '');
  // a table row -> one marked paragraph
  xml = xml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (row) => {
    const cells = [...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) =>
      [...c[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((p) => paraText(p[0]).replace(/\s+/g, ' ').trim()).filter(Boolean).join(' '),
    );
    // starts with "|" even for a one-cell row, so a table stays one run of lines
    return `\u0001| ${cells.join(' | ')}\u0002`;
  });
  const out: string[] = [];
  const re = /\u0001([\s\S]*?)\u0002|<w:p\b[\s\S]*?<\/w:p>/g;
  for (let m; (m = re.exec(xml)); ) {
    const t = m[1] !== undefined ? m[1] : paraText(m[0]);
    if (t.trim()) out.push(t);
  }
  return out;
}

// ---------------- Teams transcript ----------------

export interface ImportedTranscript {
  title?: string;
  /** the date line Teams writes, e.g. "December 9, 2026, 6:25AM" */
  dateLine?: string;
  durationSec: number;
  segments: Seg[];
  speakers: Speaker[];
}

const toSec = (t: string) => t.split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
const HEAD = /^(.{1,120}?)\s{2,}(\d{1,2}:\d{2}(?::\d{2})?)\s*$/;
/** "Name   2:17text" when the time and the words were not split by a line break */
const HEAD_INLINE = /^(.{1,120}?)\s{2,}(\d{1,2}:\d{2}(?::\d{2})?)(\S[\s\S]*)$/;

function build(entries: { name: string; start: number; text: string }[], meta: Partial<ImportedTranscript>): ImportedTranscript {
  const clean = entries
    .map((e) => ({ ...e, name: e.name.replace(/\s+/g, ' ').trim(), text: e.text.replace(/\s+/g, ' ').trim() }))
    .filter((e) => e.text && e.name);
  if (!clean.length) throw new Error('ไม่พบบทสนทนาในไฟล์ ใช้ไฟล์ Transcript ที่ดาวน์โหลดจาก Teams (.docx หรือ .vtt)');
  const ids = new Map<string, number>();
  for (const e of clean) if (!ids.has(e.name)) ids.set(e.name, ids.size);
  const last = clean[clean.length - 1];
  const duration = Math.max(meta.durationSec ?? 0, last.start + 5);
  const segments: Seg[] = clean.map((e, i) => {
    const next = clean[i + 1]?.start ?? duration;
    return { start: e.start, end: Math.max(e.start + 1, Math.min(next, e.start + 600)), text: e.text.slice(0, 5000), speaker: ids.get(e.name)! };
  });
  return {
    ...meta,
    durationSec: duration,
    segments,
    speakers: [...ids].map(([name, id]) => ({ id, name: name.slice(0, 60) })),
  };
}

/** Teams "Download as .docx": a title, a date, a length, then "Name   m:ss" + the words, one paragraph each. */
export function parseTeamsDocx(paragraphs: string[]): ImportedTranscript {
  const entries: { name: string; start: number; text: string }[] = [];
  const meta: Partial<ImportedTranscript> = {};
  let cur: { name: string; start: number; text: string } | null = null;
  for (const p of paragraphs) {
    const lines = p.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const h = HEAD.exec(line) ?? HEAD_INLINE.exec(line);
      if (h) {
        cur = { name: h[1], start: toSec(h[2]), text: h[3] ?? '' };
        entries.push(cur);
        continue;
      }
      if (/\b(started|stopped) transcription$/.test(line)) continue;
      if (!entries.length) {
        const d = /^(\d+)h\s*(\d+)m\s*(\d+)s$|^(\d+)m\s*(\d+)s$/.exec(line);
        if (d) meta.durationSec = d[1] ? +d[1] * 3600 + +d[2] * 60 + +d[3] : +d[4] * 60 + +d[5];
        else if (/^[A-Z][a-z]+ \d{1,2}, \d{4}/.test(line)) meta.dateLine = line;
        else if (!meta.title) meta.title = line.replace(/-\d{8}_\d{6}-Meeting Recording$/i, '').trim();
        continue;
      }
      if (cur) cur.text += (cur.text ? ' ' : '') + line;
    }
  }
  return build(entries, meta);
}

/** WebVTT from Teams: "00:01:02.300 --> 00:01:05.000" then "<v Name>words</v>". */
export function parseVtt(text: string): ImportedTranscript {
  const entries: { name: string; start: number; text: string }[] = [];
  for (const block of text.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const start = toSec(lines[ti].split('-->')[0].trim().replace(/[.,]\d+$/, ''));
    const body = lines.slice(ti + 1).join(' ');
    const v = /<v\s+([^>]+)>([\s\S]*?)(?:<\/v>|$)/.exec(body);
    const name = v ? v[1] : 'ไม่ทราบชื่อ';
    const words = (v ? v[2] : body).replace(/<[^>]+>/g, '');
    const prev = entries[entries.length - 1];
    // Teams cuts one turn into many short cues
    if (prev && prev.name === name && start - prev.start < 60) prev.text += ' ' + words;
    else entries.push({ name, start, text: words });
  }
  return build(entries, {});
}

export function parseTranscriptFile(name: string, buf: Buffer): ImportedTranscript {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'vtt') return parseVtt(buf.toString('utf8'));
  if (ext === 'docx') return parseTeamsDocx(docxParagraphs(buf));
  if (ext === 'txt') {
    const t = buf.toString('utf8').replace(/^\uFEFF/, '');
    return t.trimStart().startsWith('WEBVTT') ? parseVtt(t) : parseTeamsDocx(t.split(/\r?\n/));
  }
  throw new Error('ไฟล์ Transcript ต้องเป็น .docx, .vtt หรือ .txt ที่ดาวน์โหลดจาก Teams');
}

// ---------------- meeting documents ----------------

export interface MeetingDoc {
  name: string;
  chars: number;
  text: string;
  addedAt: number;
}

/** Lines that are noise for a summary, or should not travel: meeting links, IDs, passcodes. */
const NOISE = /teams\.microsoft\.com|meeting id:|passcode|scan for join|^link เข้าร่วมประชุม$|^https?:\/\//i;

export function docText(name: string, buf: Buffer): string {
  const ext = name.split('.').pop()?.toLowerCase();
  let lines: string[];
  if (ext === 'docx') lines = docxParagraphs(buf);
  else if (ext === 'txt' || ext === 'md') lines = buf.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  else throw new Error(`ไฟล์ .${ext ?? '?'} ใช้เป็นเอกสารประกอบไม่ได้ ใช้ .docx หรือ .txt (ถ้าเป็น PDF ให้บันทึกเป็น Word ก่อน)`);
  const out: string[] = [];
  for (const raw of lines) {
    const l = raw.replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim();
    if (!l || NOISE.test(l)) continue;
    if (out[out.length - 1] === l) continue; // Word often repeats a line (cover pages, text boxes)
    out.push(l);
  }
  return out.join('\n');
}

/**
 * Agenda items from an agenda table: rows like "1.1 | คำสั่งแต่งตั้ง... | 1 - 4".
 * A heading row that has sub-items (1 เรื่องแจ้งที่ประชุมทราบ -> 1.1, 1.2) is left out; the sub-items stay.
 */
export function agendaFromText(text: string): string[] {
  // tables are runs of "a | b | c" lines; documents have many tables, the agenda is the first one
  // that says วาระ (or, failing that, the first one with numbered rows)
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const line of text.split('\n')) {
    if (line.includes('|')) cur.push(line);
    else if (cur.length) {
      blocks.push(cur);
      cur = [];
    }
  }
  if (cur.length) blocks.push(cur);
  const parsed = blocks.map(agendaRows).filter((b) => b.rows.length >= 2);
  const pick = parsed.find((b) => b.saysAgenda) ?? parsed[0];
  if (!pick) return [];
  const rows = pick.rows;
  return rows
    .filter((r) => !rows.some((o) => o.no.startsWith(r.no + '.')))
    .slice(0, 50)
    .map((r) => `${r.no} ${r.title}`.slice(0, 300));
}

function agendaRows(lines: string[]) {
  const rows: { no: string; title: string }[] = [];
  const saysAgenda = lines.some((l) => /วาระ/.test(l));
  for (const line of lines) {
    const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) continue;
    const no = cells[0].replace(/^วาระที่\s*/, '');
    if (!/^\d{1,2}(\.\d{1,2}){0,3}$/.test(no)) continue;
    const title = cells[1].replace(/\s+/g, ' ').trim();
    if (!title || /^\d+(\s*-\s*\d+)?$/.test(title)) continue;
    if (!rows.some((r) => r.no === no)) rows.push({ no, title });
  }
  return { rows, saysAgenda };
}
