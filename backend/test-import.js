// Check the Teams transcript and meeting-document readers on real files. Reads only.
// node test-import.js <transcript.docx|.vtt> [document.docx ...]
const { readFileSync } = require('fs');
const { basename } = require('path');
const { parseTranscriptFile, docText, agendaFromText } = require('./dist/import');

const [tr, ...docs] = process.argv.slice(2);
if (tr && tr !== '-') {
  const t = parseTranscriptFile(basename(tr), readFileSync(tr));
  console.log('title:', t.title);
  console.log('date:', t.dateLine, '| length s:', t.durationSec);
  console.log('lines:', t.segments.length, '| speakers:', t.speakers.length);
  console.log('speakers:', t.speakers.map((s) => s.name).join(', '));
  for (const s of t.segments.slice(0, 3)) console.log(`  ${s.start}-${s.end}s spk=${s.speaker} ${s.text.slice(0, 60)}`);
  const last = t.segments[t.segments.length - 1];
  console.log(`  ... last ${last.start}s spk=${last.speaker} ${last.text.slice(0, 60)}`);
}
for (const d of docs) {
  const text = docText(basename(d), readFileSync(d));
  console.log('\ndoc:', basename(d), '| chars:', text.length, '| has passcode:', /passcode|teams\.microsoft/i.test(text));
  const a = agendaFromText(text);
  console.log('agenda items:', a.length);
  for (const x of a) console.log('  ' + x.slice(0, 110));
}
