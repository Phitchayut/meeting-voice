import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ChildProcess } from 'child_process';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { cfg, maxPartSeconds } from './config';
import { buildSpeakers, diarize, diarizeAvailable, pruneTinySpeakers, speakerSegments, Tok } from './diarize';
import { agendaFromText, ImportedTranscript, MeetingDoc } from './import';
import { cutWav, detectPauses, extractAudio, planCuts, probe } from './media';
import { transcribeOnMeetingFlow } from './meetingflow-worker';
import { DiarSeg, JobOptions, JobResult, JobView, ModeKey, PartInfo, Seg } from './types';
import { WorkerDestination, workerDestinations } from './worker-destinations';

interface SpeechResult {
  segments: Seg[];
  tokens: Tok[];
  capped: boolean;
}

interface Ctx {
  dir: string;
  upload?: string;
  wav?: string;
  files: string[];
  results: Map<number, { segments: Seg[]; tokens: Tok[] }>;
  turns?: DiarSeg[];
  /** set when the job is deleted while it runs */
  cancelled?: boolean;
  /** the diarization process, so a delete can kill it */
  child?: ChildProcess;
  workerAbort?: AbortController;
  worker?: WorkerDestination;
}

class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const hms = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

@Injectable()
export class JobsService implements OnModuleInit {
  private readonly log = new Logger('Jobs');
  private jobs = new Map<string, JobView>();
  private ctxs = new Map<string, Ctx>();
  private chain: Promise<void> = Promise.resolve();

  private get jobsDir() {
    return join(cfg.dataDir, 'jobs');
  }
  private get workDir() {
    return join(cfg.dataDir, 'work');
  }
  get uploadDir() {
    return join(cfg.dataDir, 'uploads');
  }

  async onModuleInit() {
    await fs.mkdir(this.jobsDir, { recursive: true });
    await fs.mkdir(this.workDir, { recursive: true });
    await fs.mkdir(this.uploadDir, { recursive: true });
    // Reload finished jobs after a restart. Unfinished ones cannot resume, so they are dropped.
    for (const id of await fs.readdir(this.jobsDir)) {
      try {
        const j = JSON.parse(await fs.readFile(join(this.jobsDir, id, 'job.json'), 'utf8')) as JobView;
        this.jobs.set(j.id, j);
      } catch {
        /* ignore broken folders */
      }
    }
    // Leftovers from a crash
    await fs.rm(this.workDir, { recursive: true, force: true });
    await fs.mkdir(this.workDir, { recursive: true });
  }

  // ---------- public API ----------

  /** `presetId` lets a live recording keep the id the browser already knows. */
  create(file: { path: string; originalname: string; size: number }, options: JobOptions, presetId?: string, destination?: WorkerDestination): JobView {
    const id = presetId && !this.jobs.has(presetId) ? presetId : randomUUID();
    const job: JobView = {
      id,
      fileName: file.originalname,
      sizeBytes: file.size,
      createdAt: Date.now(),
      stage: 'queued',
      percent: 1,
      message: 'อัปโหลดเสร็จ รอคิวประมวลผล',
      notes: [],
      options,
      parts: [],
    };
    this.jobs.set(id, job);
    const worker = options.workerModel
      ? destination ?? workerDestinations().find((target) => target.id === (options.workerId ?? 'environment'))
      : undefined;
    this.ctxs.set(id, { dir: join(this.workDir, id), upload: file.path, files: [], results: new Map(), worker });
    this.enqueue(job, () => this.prepareAndRun(job));
    return job;
  }

  /**
   * A meeting from a Teams transcript: the text and the speakers are already there,
   * so there is no audio, no queue and no speech server. The job is done at once.
   */
  async createFromTranscript(fileName: string, size: number, t: ImportedTranscript, options: JobOptions): Promise<JobView> {
    const id = randomUUID();
    const now = Date.now();
    const job: JobView = {
      id,
      fileName: t.title ? `${t.title}.docx` : fileName,
      sizeBytes: size,
      createdAt: now,
      startedAt: now,
      finishedAt: now,
      stage: 'done',
      percent: 100,
      message: 'เสร็จแล้ว',
      durationSec: t.durationSec,
      notes: [`นำเข้าจาก Transcript ของ Teams: ${t.segments.length} บรรทัด ${t.speakers.length} คน`, ...(t.dateLine ? [`วันที่ใน Transcript: ${t.dateLine}`] : [])],
      options,
      parts: [],
      source: 'teams',
    };
    const result: JobResult = {
      durationSec: t.durationSec,
      segments: t.segments,
      text: t.segments.map((s) => s.text).join('\n'),
      speakers: t.speakers,
      agenda: options.agenda ?? [],
    };
    const out = join(this.jobsDir, id);
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(join(out, 'result.json'), JSON.stringify(result));
    await fs.writeFile(join(out, 'job.json'), JSON.stringify(job));
    this.jobs.set(id, job);
    return job;
  }

  // ---------- meeting documents (agenda, papers) ----------

  private docsFile(id: string) {
    return join(this.jobsDir, id, 'docs.json');
  }

  async getDocs(id: string): Promise<MeetingDoc[]> {
    this.get(id);
    try {
      return JSON.parse(await fs.readFile(this.docsFile(id), 'utf8')) as MeetingDoc[];
    } catch {
      return [];
    }
  }

  private async saveDocs(job: JobView, docs: MeetingDoc[]) {
    await fs.mkdir(join(this.jobsDir, job.id), { recursive: true });
    await fs.writeFile(this.docsFile(job.id), JSON.stringify(docs));
    job.docs = docs.map((d) => ({ name: d.name, chars: d.chars }));
    // a running job writes job.json itself when it ends; a done one needs it now
    if (job.stage === 'done') await fs.writeFile(join(this.jobsDir, job.id, 'job.json'), JSON.stringify(job));
  }

  /**
   * Add documents. When the meeting has no agenda yet, the agenda is read from an agenda table in them.
   * Returns the documents and the agenda now in use.
   */
  async addDocs(id: string, files: { name: string; text: string }[]): Promise<{ docs: { name: string; chars: number }[]; agenda: string[]; agendaFilled: boolean }> {
    const job = this.get(id);
    const docs = (await this.getDocs(id)).filter((d) => !files.some((f) => f.name === d.name));
    for (const f of files) docs.push({ name: f.name.slice(0, 200), chars: f.text.length, text: f.text.slice(0, 400_000), addedAt: Date.now() });
    if (docs.length > 10) throw new BadRequestException('แนบเอกสารได้ไม่เกิน 10 ไฟล์ต่อประชุม');
    await this.saveDocs(job, docs);

    let agenda = job.stage === 'done' ? ((await this.getResult(id)).agenda ?? []) : (job.options.agenda ?? []);
    let agendaFilled = false;
    if (!agenda.length) {
      const found = files.map((f) => agendaFromText(f.text)).find((a) => a.length) ?? [];
      if (found.length) {
        agenda = found;
        agendaFilled = true;
        if (job.stage === 'done') await this.setAgenda(id, found);
        else job.options.agenda = found;
      }
    }
    return { docs: job.docs ?? [], agenda, agendaFilled };
  }

  async removeDoc(id: string, name: string) {
    const job = this.get(id);
    const docs = (await this.getDocs(id)).filter((d) => d.name !== name);
    await this.saveDocs(job, docs);
    return { docs: job.docs ?? [] };
  }

  get(id: string): JobView {
    const j = this.jobs.get(id);
    if (!j) throw new NotFoundException('ไม่พบงานนี้');
    return j;
  }

  list(): JobView[] {
    return [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  async getResult(id: string): Promise<JobResult> {
    const j = this.get(id);
    if (j.stage !== 'done') throw new BadRequestException('งานนี้ยังไม่เสร็จ');
    return JSON.parse(await fs.readFile(join(this.jobsDir, id, 'result.json'), 'utf8')) as JobResult;
  }

  // ---------- edit speakers (after the job is done) ----------

  private async edit(id: string, fn: (r: JobResult) => unknown): Promise<JobResult> {
    const r = await this.getResult(id);
    r.speakers ??= [];
    fn(r);
    r.text = r.segments.map((s) => s.text).join('\n');
    r.editedAt = Date.now();
    await fs.writeFile(join(this.jobsDir, id, 'result.json'), JSON.stringify(r));
    return r;
  }

  renameSpeaker(id: string, speakerId: number, name: string) {
    const n = name.trim().slice(0, 60);
    if (!n) throw new BadRequestException('ชื่อว่างไม่ได้');
    return this.edit(id, (r) => {
      const sp = r.speakers.find((s) => s.id === speakerId);
      if (!sp) throw new NotFoundException('ไม่พบผู้พูดนี้');
      sp.name = n;
    });
  }

  addSpeaker(id: string, name: string) {
    const n = name.trim().slice(0, 60);
    if (!n) throw new BadRequestException('ชื่อว่างไม่ได้');
    return this.edit(id, (r) => {
      const next = r.speakers.reduce((m, s) => Math.max(m, s.id), -1) + 1;
      r.speakers.push({ id: next, name: n });
    });
  }

  mergeSpeakers(id: string, from: number, to: number) {
    if (from === to) throw new BadRequestException('เลือกผู้พูดคนละคน');
    return this.edit(id, (r) => {
      if (!r.speakers.some((s) => s.id === from) || !r.speakers.some((s) => s.id === to)) {
        throw new NotFoundException('ไม่พบผู้พูดนี้');
      }
      for (const s of r.segments) if (s.speaker === from) s.speaker = to;
      r.speakers = r.speakers.filter((s) => s.id !== from);
    });
  }

  setSegmentSpeaker(id: string, index: number, speaker: number | null) {
    return this.editSegment(id, index, { speaker });
  }

  /** Replace the meeting agenda. Does not count as a transcript edit. */
  async setAgenda(id: string, items: string[]) {
    const r = await this.getResult(id);
    r.agenda = items;
    await fs.writeFile(join(this.jobsDir, id, 'result.json'), JSON.stringify(r));
    return r;
  }

  // ---------- edit the transcript ----------

  private checkSpeaker(r: JobResult, speaker: number | null) {
    if (speaker !== null && !r.speakers.some((s) => s.id === speaker)) throw new NotFoundException('ไม่พบผู้พูดนี้');
  }

  private setText(seg: Seg, text: string) {
    const t = text.replace(/\s+/g, ' ').trim().slice(0, 5000);
    if (!t) throw new BadRequestException('ข้อความว่างไม่ได้ ถ้าจะลบให้ใช้ปุ่มลบบรรทัด');
    if (t === seg.text) return;
    if (seg.original === undefined) seg.original = seg.text; // keep what the machine heard, for "คืนค่าเดิม"
    seg.text = t;
    if (seg.original === t) delete seg.original;
  }

  /** Change the text and/or speaker of one line. */
  editSegment(id: string, index: number, b: { text?: string; speaker?: number | null; revert?: boolean }) {
    return this.edit(id, (r) => {
      const seg = r.segments[index];
      if (!seg) throw new NotFoundException('ไม่พบบรรทัดนี้');
      if (b.revert && seg.original !== undefined) {
        seg.text = seg.original;
        delete seg.original;
      }
      if (typeof b.text === 'string') this.setText(seg, b.text);
      if (b.speaker !== undefined) {
        this.checkSpeaker(r, b.speaker);
        seg.speaker = b.speaker;
      }
    });
  }

  /** Split one line in two at a character position. Time is shared by the length of each piece. */
  splitSegment(id: string, index: number, at: number, speakerAfter?: number | null) {
    return this.edit(id, (r) => {
      const seg = r.segments[index];
      if (!seg) throw new NotFoundException('ไม่พบบรรทัดนี้');
      const a = seg.text.slice(0, at).trim();
      const b = seg.text.slice(at).trim();
      if (!a || !b) throw new BadRequestException('ตำแหน่งแยกต้องอยู่กลางข้อความ');
      if (speakerAfter !== undefined) this.checkSpeaker(r, speakerAfter);
      const mid = seg.start + (seg.end - seg.start) * (a.length / (a.length + b.length));
      const first: Seg = { start: seg.start, end: mid, text: a, speaker: seg.speaker, original: seg.original ?? seg.text };
      const second: Seg = {
        start: mid,
        end: seg.end,
        text: b,
        speaker: speakerAfter !== undefined ? speakerAfter : seg.speaker,
        original: seg.original ?? seg.text,
      };
      r.segments.splice(index, 1, first, second);
    });
  }

  /** Join a line onto the one above it. */
  mergeWithPrevious(id: string, index: number) {
    return this.edit(id, (r) => {
      const prev = r.segments[index - 1];
      const seg = r.segments[index];
      if (!seg || !prev) throw new BadRequestException('ไม่มีบรรทัดด้านบนให้รวม');
      if (prev.original === undefined) prev.original = prev.text;
      prev.text = `${prev.text} ${seg.text}`.trim();
      prev.end = Math.max(prev.end, seg.end);
      r.segments.splice(index, 1);
    });
  }

  deleteSegment(id: string, index: number) {
    return this.edit(id, (r) => {
      if (!r.segments[index]) throw new NotFoundException('ไม่พบบรรทัดนี้');
      r.segments.splice(index, 1);
    });
  }

  /** Give many lines to one speaker. */
  moveSegments(id: string, indices: number[], speaker: number | null) {
    return this.edit(id, (r) => {
      this.checkSpeaker(r, speaker);
      const ok = [...new Set(indices)].filter((i) => Number.isInteger(i) && r.segments[i]);
      if (!ok.length) throw new BadRequestException('ยังไม่ได้เลือกบรรทัด');
      for (const i of ok) r.segments[i].speaker = speaker;
    });
  }

  /** Find and replace in every line. Plain text, not a pattern. */
  async replaceAll(id: string, find: string, replace: string, matchCase: boolean) {
    const f = find.trim();
    if (!f) throw new BadRequestException('ใส่คำที่ต้องการหา');
    if (f.length > 200 || replace.length > 200) throw new BadRequestException('คำยาวเกินไป');
    let count = 0;
    const esc = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(esc, matchCase ? 'g' : 'gi');
    const r = await this.edit(id, (res) => {
      for (const seg of res.segments) {
        const hits = seg.text.match(re)?.length ?? 0;
        if (!hits) continue;
        count += hits;
        this.setText(seg, seg.text.replace(re, () => replace));
      }
    });
    return { ...r, replaced: count };
  }

  retry(id: string): JobView {
    const job = this.get(id);
    const ctx = this.ctxs.get(id);
    if (job.stage !== 'error' || !job.retryable || !ctx) throw new BadRequestException('งานนี้ลองใหม่ไม่ได้');
    job.error = undefined;
    job.retryable = false;
    job.stage = 'queued';
    job.message = 'รอคิวถอดท่อนที่เหลือ';
    this.enqueue(job, () => this.transcribeAndMerge(job, ctx));
    return job;
  }

  async remove(id: string) {
    this.get(id);
    this.jobs.delete(id);
    const ctx = this.ctxs.get(id);
    this.ctxs.delete(id);
    if (ctx) {
      // stop work that is still running for this job, so it does not block the queue
      ctx.cancelled = true;
      ctx.child?.kill();
      ctx.workerAbort?.abort();
      await fs.rm(ctx.dir, { recursive: true, force: true });
      if (ctx.upload) await fs.rm(ctx.upload, { force: true });
    }
    await fs.rm(join(this.jobsDir, id), { recursive: true, force: true });
  }

  // ---------- pipeline ----------

  private enqueue(job: JobView, work: () => Promise<void>) {
    this.chain = this.chain.then(async () => {
      try {
        await work();
      } catch (e) {
        this.fail(job, e);
      }
    });
  }

  private fail(job: JobView, e: unknown) {
    if (e instanceof Cancelled || !this.jobs.has(job.id)) {
      this.log.log(`job ${job.id}: cancelled`);
      return;
    }
    const msg = e instanceof Error ? e.message : String(e);
    this.log.error(`job ${job.id}: ${msg}`);
    job.stage = 'error';
    job.error = msg;
    job.message = 'เกิดข้อผิดพลาด';
    job.retryable = job.parts.length > 0 && job.parts.some((p) => p.status !== 'done');
    if (!job.retryable) void this.cleanup(job.id);
  }

  private async cleanup(id: string) {
    const ctx = this.ctxs.get(id);
    if (!ctx) return;
    await fs.rm(ctx.dir, { recursive: true, force: true });
    if (ctx.upload) await fs.rm(ctx.upload, { force: true });
    this.ctxs.delete(id);
  }

  /** Stop a pipeline whose job was deleted while it waited or ran. */
  private alive(id: string) {
    const ctx = this.ctxs.get(id);
    if (!ctx || ctx.cancelled || !this.jobs.has(id)) throw new Cancelled();
  }

  private async prepareAndRun(job: JobView) {
    this.alive(job.id);
    const ctx = this.ctxs.get(job.id)!;
    await fs.mkdir(ctx.dir, { recursive: true });
    const upload = ctx.upload!;
    job.startedAt = Date.now(); // work starts now (before this the job waited in the queue)
    job.timings = {};
    let t = Date.now();

    // 1. look at the file
    job.stage = 'probing';
    job.percent = 2;
    job.message = 'ตรวจไฟล์';
    const info = await probe(upload).catch(() => {
      throw new Error('อ่านไฟล์นี้ไม่ได้ ไฟล์อาจเสียหรือไม่ใช่ไฟล์เสียง/วิดีโอ');
    });
    if (!info.hasAudio) throw new Error('ไฟล์นี้ไม่มีแทร็กเสียง');
    if (!(info.duration > 0)) throw new Error('อ่านความยาวไฟล์ไม่ได้');
    job.durationSec = info.duration;
    job.hasVideo = info.hasVideo;

    const sizeMb = job.sizeBytes / 1024 / 1024;
    if (info.hasVideo) job.notes.push(`เป็นวิดีโอ ระบบดึงเฉพาะเสียงออกมา (ภาพไม่ถูกส่งไปถอดเสียง)`);
    if (sizeMb > cfg.speechMaxBodyMb) {
      job.notes.push(
        `ไฟล์ ${Math.round(sizeMb).toLocaleString('en-US')} MB เกินที่เซิร์ฟเวอร์ถอดเสียงรับ (${cfg.speechMaxBodyMb} MB) แต่ไม่เป็นปัญหา เพราะส่งเฉพาะเสียงที่แยกแล้ว`,
      );
    }

    // 2. audio only, 16 kHz mono
    job.stage = 'extracting';
    job.message = 'แยกเสียงจากไฟล์';
    const wav = join(ctx.dir, 'audio.wav');
    await extractAudio(upload, wav, (s) => {
      job.percent = 2 + 13 * Math.min(1, s / info.duration);
    });
    this.alive(job.id);
    ctx.wav = wav;
    await fs.rm(upload, { force: true }); // the big original is no longer needed
    ctx.upload = undefined;
    t = this.addTime(job, 'prepare', t);

    // 2b. who speaks when (whole file at once, so "ผู้พูด 1" is the same person in every part)
    if (job.options.diarize && !ctx.turns) {
      const avail = diarizeAvailable();
      if (!avail.ok) {
        job.notes.push(`ข้ามการแยกคนพูด: ${avail.reason}`);
      } else {
        job.stage = 'diarizing';
        job.percent = 15;
        const t0 = Date.now();
        const tick = setInterval(() => {
          const s = Math.round((Date.now() - t0) / 1000);
          job.message = `แยกคนพูด (ใช้เวลาไปแล้ว ${hms(s)})`;
        }, 1000);
        job.message = 'แยกคนพูด';
        try {
          const limitS = Math.round(cfg.diarTimeoutBaseS + cfg.diarTimeoutFactor * info.duration);
          const d = await diarize(wav, job.options.numSpeakers, limitS, (c) => (ctx.child = c));
          ctx.child = undefined;
          this.alive(job.id);
          const raw = new Set(d.segments.map((s) => s.speaker)).size;
          // when the user gave the number of speakers, trust it; otherwise drop tiny noise "speakers"
          const p = job.options.numSpeakers > 0 ? { turns: d.segments, dropped: 0 } : pruneTinySpeakers(d.segments, cfg.diarMinShare);
          ctx.turns = p.turns;
          const n = new Set(p.turns.map((s) => s.speaker)).size;
          job.notes.push(
            `แยกคนพูดได้ ${n} คน ใช้เวลา ${hms(d.seconds)}` +
              (p.dropped ? ` (ตัดผู้พูดที่พูดน้อยกว่า ${Math.round(cfg.diarMinShare * 100)}% ออก ${p.dropped} คน จากที่เจอ ${raw} คน)` : ''),
          );
        } catch (e) {
          ctx.child = undefined;
          this.alive(job.id);
          job.notes.push(`แยกคนพูดไม่สำเร็จ ถอดเสียงต่อโดยไม่ระบุผู้พูด (${e instanceof Error ? e.message : e})`);
        } finally {
          clearInterval(tick);
        }
      }
    }

    if (job.options.diarize) t = this.addTime(job, 'diarize', t);

    // 3. cut into parts if needed
    job.stage = 'splitting';
    job.percent = 15;
    job.message = 'วางแผนตัดท่อน';
    const partLen = Math.min(job.options.partMinutes * 60, maxPartSeconds());
    let bounds = [0, info.duration];
    if (info.duration > partLen) {
      job.message = 'หาจุดเงียบเพื่อตัดท่อน';
      const pauses = await detectPauses(wav);
      bounds = planCuts(info.duration, partLen, pauses, cfg.silenceSearchS);
      job.notes.push(
        `เสียงยาว ${hms(info.duration)} เกินท่อนละ ${hms(partLen)} จึงตัดเป็น ${bounds.length - 1} ท่อน โดยตัดใกล้จุดเงียบเพื่อไม่ให้คำขาดกลางประโยค`,
      );
    }
    if (info.duration > cfg.speechMaxAudioS) {
      job.notes.push(`เสียงยาวเกิน ${hms(cfg.speechMaxAudioS)} ซึ่งเป็นขีดจำกัดของเซิร์ฟเวอร์ถอดเสียง จึงต้องแบ่งท่อน`);
    }

    job.parts = [];
    ctx.files = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const start = bounds[i];
      const end = bounds[i + 1];
      let file = wav;
      if (bounds.length > 2) {
        file = join(ctx.dir, `part-${String(i).padStart(3, '0')}.wav`);
        job.message = `ตัดท่อน ${i + 1}/${bounds.length - 1}`;
        await cutWav(wav, start, end - start, file);
      }
      ctx.files.push(file);
      job.parts.push({ index: i, start, end, status: 'pending', attempts: 0 });
    }
    job.percent = 20;
    this.addTime(job, 'prepare', t);

    await this.transcribeAndMerge(job, ctx);
  }

  /** Add the time since `from` to one step, return now. */
  private addTime(job: JobView, step: keyof NonNullable<JobView['timings']>, from: number): number {
    const now = Date.now();
    job.timings ??= {};
    job.timings[step] = (job.timings[step] ?? 0) + (now - from);
    return now;
  }

  private async transcribeAndMerge(job: JobView, ctx: Ctx) {
    job.startedAt ??= Date.now();
    let t = Date.now();
    job.stage = 'transcribing';
    const total = job.durationSec ?? 1;
    const doneSec = () => job.parts.filter((p) => p.status === 'done').reduce((a, p) => a + (p.end - p.start), 0);
    job.percent = 20 + 75 * (doneSec() / total);

    for (const part of job.parts) {
      if (part.status === 'done') continue;
      this.alive(job.id);
      part.status = 'running';
      part.error = undefined;
      job.message = `ถอดเสียงท่อน ${part.index + 1}/${job.parts.length}`;
      const file = ctx.files[part.index];
      let ok = false;
      let lastErr = '';

      for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
        part.attempts = attempt;
        try {
          const t0 = Date.now();
          const model = job.options.workerModel;
          let r: SpeechResult;
          if (model) {
            if (!ctx.worker) throw new Error('ไม่พบปลายทาง MeetingFlow Worker ของงานนี้');
            ctx.workerAbort ??= new AbortController();
            const name = createHash('sha256').update(`${job.id}:${part.index}`).digest('hex').slice(0, 32);
            const segments = await transcribeOnMeetingFlow(ctx.worker, file, name, model, job.options.wordBoost ?? [], ctx.workerAbort.signal);
            r = { segments, tokens: [], capped: false };
          } else {
            r = await this.callSpeech(file, job.options, job.options.mode);
          }
          this.alive(job.id);
          if (r.capped && job.options.mode !== 'flash') {
            // The attention decoder looped. Flash (CTC) cannot loop, so redo this part with it.
            r = await this.callSpeech(file, job.options, 'flash');
            part.warning = 'พบคำวนซ้ำ จึงถอดท่อนนี้ใหม่ด้วยโหมด Flash';
          }
          ctx.results.set(part.index, { segments: r.segments, tokens: r.tokens });
          part.elapsedMs = Date.now() - t0;
          part.status = 'done';
          ok = true;
        } catch (e) {
          this.alive(job.id);
          lastErr = e instanceof Error ? e.message : String(e);
          if (attempt < 3) await sleep(attempt * 3000);
        }
      }
      if (!ok) {
        part.status = 'error';
        part.error = lastErr;
        throw new Error(`ท่อนที่ ${part.index + 1} ถอดไม่สำเร็จ: ${lastErr}`);
      }
      job.percent = 20 + 75 * (doneSec() / total);
    }

    t = this.addTime(job, 'transcribe', t);

    // merge
    job.stage = 'merging';
    job.percent = 96;
    job.message = 'รวมผลทุกท่อน';
    const segments: Seg[] = [];
    for (const part of job.parts) {
      const got = ctx.results.get(part.index);
      if (!got) continue;
      const clean = got.segments
        .map((s) => ({ ...s, text: (s.text ?? '').trim() }))
        .filter((s) => s.text);
      if (ctx.turns) {
        // split each window by who is talking, using word times
        segments.push(...speakerSegments(clean, got.tokens, ctx.turns, part.start));
      } else {
        for (const s of clean) segments.push({ start: part.start + s.start, end: part.start + s.end, text: s.text });
      }
    }
    const result: JobResult = {
      durationSec: total,
      segments,
      text: segments.map((s) => s.text).join('\n'),
      speakers: ctx.turns ? buildSpeakers(segments) : [],
      agenda: job.options.agenda ?? [],
    };
    const out = join(this.jobsDir, job.id);
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(join(out, 'result.json'), JSON.stringify(result));

    job.stage = 'done';
    job.percent = 100;
    job.message = 'เสร็จแล้ว';
    this.addTime(job, 'merge', t);
    job.finishedAt = Date.now();
    job.retryable = false;
    await fs.writeFile(join(out, 'job.json'), JSON.stringify(job));
    await this.cleanup(job.id);
  }

  private async callSpeech(
    file: string,
    o: JobOptions,
    mode: ModeKey,
  ): Promise<SpeechResult> {
    const q = new URLSearchParams({ lang: o.lang });
    // word times let us put a speaker change in the middle of a window
    if (o.diarize) q.set('timestamps', 'token');
    // help the model spell company words right (CPD, names)
    for (const w of o.wordBoost ?? []) q.append('word_boost', w);
    if (mode === 'flash') {
      q.set('mode', 'ctc');
    } else {
      q.set('mode', 'decoder');
      if (mode === 'performance') q.set('decode', 'beam');
      if (o.pnc) q.set('pnc', 'true');
      if (o.itn) q.set('itn', 'true');
    }
    const body = await fs.readFile(file);
    const res = await fetch(`${cfg.speechUrl}/v1/transcribe?${q}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.speechKey}`, 'Content-Type': 'application/octet-stream' },
      body,
      signal: AbortSignal.timeout((cfg.speechDecodeTimeoutS + 120) * 1000),
    });
    if (!res.ok) {
      const t = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`เซิร์ฟเวอร์ถอดเสียงตอบ ${res.status} ${t}`);
    }
    const j = (await res.json()) as {
      text?: string;
      segments?: Array<Seg & { capped?: boolean }>;
      token_times?: Array<{ text: string; start: number | null; end: number | null; aligned: boolean }>;
    };
    const tokens: Tok[] = (j.token_times ?? []).map((t) => ({ text: t.text, start: t.start, end: t.end, aligned: t.aligned }));
    let segs = (j.segments ?? []).map((s) => ({ start: s.start, end: s.end, text: s.text }));
    if (!segs.length && j.text) segs = [{ start: 0, end: 0, text: j.text }];
    return { segments: segs, tokens, capped: (j.segments ?? []).some((s) => s.capped) };
  }
}
