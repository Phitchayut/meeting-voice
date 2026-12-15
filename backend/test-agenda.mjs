// End to end: job with an agenda -> templates -> summary by agenda (calls kiro-cli once or twice) -> edit a resolution.
// node test-agenda.mjs
import { readFile } from 'node:fs/promises';
const API = 'http://127.0.0.1:4000/api';
const j = async (r) => {
  const b = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(b)}`);
  return b;
};
const call = (m, p, body) => fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(j);
const ok = (n, c) => console.log(c ? 'PASS' : 'FAIL', n);

const tpls = await call('GET', '/templates');
ok('templates seeded', tpls.length >= 4 && tpls.some((t) => t.isDefault));
const minutes = tpls.find((t) => t.byAgenda);

const fd = new FormData();
fd.append('lang', 'zh');
fd.append('mode', 'flash');
fd.append('diarize', 'true');
fd.append('numSpeakers', '4');
fd.append('agenda', '1. เปิดการทดสอบ\n2. เสียงตัวอย่างของแต่ละคน');
fd.append('file', new Blob([await readFile('models/0-four-speakers-zh.wav')]), 'agenda-test.wav');
const { id } = await j(await fetch(`${API}/jobs`, { method: 'POST', body: fd }));
for (;;) {
  const job = await call('GET', `/jobs/${id}`);
  if (job.stage === 'done' || job.stage === 'error') break;
  await new Promise((r) => setTimeout(r, 1000));
}
let r = await call('GET', `/jobs/${id}/result`);
ok('agenda from upload', JSON.stringify(r.agenda) === JSON.stringify(['เปิดการทดสอบ', 'เสียงตัวอย่างของแต่ละคน']));
r = await call('PUT', `/jobs/${id}/agenda`, { items: ['เปิดการทดสอบ', 'เสียงตัวอย่างของแต่ละคน', 'ปิดการทดสอบ'] });
ok('agenda edited', r.agenda.length === 3);

await call('POST', `/jobs/${id}/summary`, { templateId: minutes.id });
let s;
for (let i = 0; i < 120; i++) {
  s = await call('GET', `/jobs/${id}/summary`);
  if (s.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 2000));
}
ok('summary done', s.status === 'done');
ok('structured data', !!s.data && s.data.kind === 'agenda');
console.log('agendas:', s.data?.agendas.map((a) => `${a.no}. ${a.title} -> มติ: ${a.resolution}`));
ok('3 agenda items or more', (s.data?.agendas.length ?? 0) >= 3);
console.log('credits', s.credits, 'calls', s.calls, 'template', s.templateName);

const d = structuredClone(s.data);
d.agendas[0].resolution = 'ที่ประชุมรับทราบ (แก้โดยผู้ใช้)';
d.agendas[0].actions.push({ task: 'ส่งรายงาน', owner: 'สมชาย', due: '15 ม.ค.' });
const u = await call('PUT', `/jobs/${id}/summary`, { data: d });
ok('edit saved', u.data.agendas[0].resolution.includes('แก้โดยผู้ใช้') && u.editedAt > 0);
const md = await (await fetch(`${API}/jobs/${id}/summary/download`)).text();
ok('download has edit', md.includes('แก้โดยผู้ใช้') && md.includes('| ส่งรายงาน | สมชาย | 15 ม.ค. |'));
console.log('KEEP_JOB', id);
