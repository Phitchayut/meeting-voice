// Import a Teams transcript (+ documents) through the local API, like the web page does.
// node test-import-api.mjs <transcript> [doc ...]      API defaults to http://127.0.0.1:4000/api
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const API = process.env.API ?? 'http://127.0.0.1:4000/api';
const [tr, ...docs] = process.argv.slice(2);
const fd = new FormData();
fd.append('lang', 'th');
fd.append('templateId', process.env.TPL ?? 'dev-tonnamm');
fd.append('transcript', new Blob([await readFile(tr)]), basename(tr));
for (const d of docs) fd.append('docs', new Blob([await readFile(d)]), basename(d));
const r = await fetch(`${API}/jobs/import`, { method: 'POST', body: fd });
const b = await r.json();
console.log(r.status, JSON.stringify({ ...b, agenda: b.agenda?.length }));
if (!r.ok) process.exit(1);
const job = await (await fetch(`${API}/jobs/${b.id}`)).json();
console.log('job:', job.stage, job.source, 'docs:', JSON.stringify(job.docs), 'length s:', job.durationSec);
const res = await (await fetch(`${API}/jobs/${b.id}/result`)).json();
console.log('segments:', res.segments.length, 'speakers:', res.speakers.length, 'agenda:', res.agenda.length);
