// Check the transcript editing API on a public sample. node test-edit.mjs
import { readFile } from 'node:fs/promises';
const API = 'http://127.0.0.1:4000/api';
const j = async (r) => {
  const b = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(b)}`);
  return b;
};
const call = (m, p, body) =>
  fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(j);
const ok = (name, cond) => console.log(cond ? 'PASS' : 'FAIL', name);

// 1. a job with speakers and a word-boost list
const fd = new FormData();
fd.append('lang', 'zh');
fd.append('mode', 'flash');
fd.append('diarize', 'true');
fd.append('numSpeakers', '4');
fd.append('wordBoost', '雷军\n测试音频');
fd.append('file', new Blob([await readFile('models/0-four-speakers-zh.wav')]), 'sample.wav');
const { id } = await j(await fetch(`${API}/jobs`, { method: 'POST', body: fd }));
let job;
for (;;) {
  job = await call('GET', `/jobs/${id}`);
  if (job.stage === 'done' || job.stage === 'error') break;
  await new Promise((r) => setTimeout(r, 1000));
}
ok('job done', job.stage === 'done');
ok('word boost kept in options', JSON.stringify(job.options.wordBoost) === JSON.stringify(['雷军', '测试音频']));
let r = await call('GET', `/jobs/${id}/result`);
const n0 = r.segments.length;
console.log('lines', n0, 'speakers', r.speakers.length);

// 2. edit text, then revert
const t0 = r.segments[0].text;
r = await call('PATCH', `/jobs/${id}/segments/0`, { text: 'ABC CBD ทดสอบ' });
ok('edit text', r.segments[0].text === 'ABC CBD ทดสอบ' && r.segments[0].original === t0 && r.editedAt > 0);
r = await call('PATCH', `/jobs/${id}/segments/0`, { revert: true });
ok('revert', r.segments[0].text === t0 && r.segments[0].original === undefined);

// 3. replace all (case-insensitive)
await call('PATCH', `/jobs/${id}/segments/1`, { text: 'cbd one CBD two' });
r = await call('POST', `/jobs/${id}/replace`, { find: 'CBD', replace: 'CPD' });
ok('replace all = 2', r.replaced === 2 && r.segments[1].text === 'CPD one CPD two');

// 4. split line 1 after "CPD one", second part to another speaker
const other = r.speakers.find((s) => s.id !== r.segments[1].speaker).id;
r = await call('POST', `/jobs/${id}/segments/1/split`, { at: 7, speakerAfter: other });
ok('split', r.segments.length === n0 + 1 && r.segments[1].text === 'CPD one' && r.segments[2].text === 'CPD two' && r.segments[2].speaker === other);
ok('split keeps time order', r.segments[1].start <= r.segments[2].start && r.segments[2].start <= r.segments[2].end);

// 5. merge back up
r = await call('POST', `/jobs/${id}/segments/2/merge-up`);
ok('merge up', r.segments.length === n0 && r.segments[1].text === 'CPD one CPD two');

// 6. move many lines to one speaker
const target = r.speakers[0].id;
r = await call('POST', `/jobs/${id}/segments/move`, { indices: [2, 3, 4], speaker: target });
ok('move 3 lines', [2, 3, 4].every((i) => r.segments[i].speaker === target));

// 7. delete a line
r = await call('DELETE', `/jobs/${id}/segments/${r.segments.length - 1}`);
ok('delete line', r.segments.length === n0 - 1);

// 8. bad input is refused
const bad = await fetch(`${API}/jobs/${id}/segments/0`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '   ' }) });
ok('empty text refused (400)', bad.status === 400);

// 9. download uses edited text
const txt = await (await fetch(`${API}/jobs/${id}/download?format=txt`)).text();
ok('download has edit', txt.includes('CPD one CPD two'));

// 10. summary cancel (no kiro call should finish)
await call('POST', `/jobs/${id}/summary`);
await new Promise((r) => setTimeout(r, 1500));
const c = await call('DELETE', `/jobs/${id}/summary`);
ok('summary cancelled', c.status === 'idle');
await new Promise((r) => setTimeout(r, 1500));
const after = await call('GET', `/jobs/${id}/summary`);
ok('summary stays cancelled', after.status === 'idle');

await fetch(`${API}/jobs/${id}`, { method: 'DELETE' });
