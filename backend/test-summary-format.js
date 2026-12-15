// node test-summary-format.js  (after npm run build)
const f = require('./dist/summary-format');
const ok = (n, c) => console.log(c ? 'PASS' : 'FAIL', n);

const answer = 'นี่คือผลครับ\n```json\n' + JSON.stringify({
  overview: 'ทดสอบ',
  attendees: ['สมชาย'],
  agendas: [{ no: '1', title: 'งบประมาณ', discussion: ['คุยเรื่องงบ'], resolution: 'อนุมัติ', actions: [{ task: 'ทำแผน', owner: 'สมหญิง' }] }],
  sections: [{ title: 'คำถามที่ยังค้าง', items: [] }],
}) + '\n```\nจบ';

const s = f.parseAi(answer, 'agenda');
ok('parse JSON inside words and a code fence', s.agendas.length === 1 && s.overview === 'ทดสอบ');
ok('missing due becomes ไม่ระบุ', s.agendas[0].actions[0].due === 'ไม่ระบุ');
ok('kind kept', s.kind === 'agenda');

let threw = false;
try { f.parseAi('ไม่มี json เลย', 'topic'); } catch { threw = true; }
ok('no JSON throws', threw);

const n = f.normalize({ agendas: [{ title: '', actions: [{ task: '' }, { task: 'x' }] }] }, 'topic');
ok('empty title gets a name, empty task dropped', n.agendas[0].title === 'ข้อ 1' && n.agendas[0].actions.length === 1);

const md = f.toMarkdown(s, 'ประชุมทดสอบ');
ok('markdown has agenda and resolution', md.includes('## วาระที่ 1 งบประมาณ') && md.includes('**มติ:** อนุมัติ'));
ok('markdown has action table', md.includes('| ทำแผน | สมหญิง | ไม่ระบุ |'));

const p = f.finalPrompt('ข้อความ', 'transcript', 'a.wav', { name: 'ทดสอบ', tone: 'ทางการ', byAgenda: true, attendees: true, sections: ['คำถามที่ยังค้าง'], instructions: '' }, ['เรื่องแจ้ง', 'งบประมาณ']);
ok('prompt lists the agenda', p.includes('1. เรื่องแจ้ง') && p.includes('2. งบประมาณ'));
ok('prompt asks for extra sections', p.includes('"คำถามที่ยังค้าง"'));
