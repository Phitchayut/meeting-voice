import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { rm } from 'fs/promises';
import type { Response } from 'express';
import { diskStorage, memoryStorage } from 'multer';
import { docText, parseTranscriptFile } from './import';
import { extname, join } from 'path';
import { ACCEPT_EXT, cfg, maxPartSeconds } from './config';
import { diarizeAvailable } from './diarize';
import { hms, JobsService } from './jobs.service';
import { LIVE_NAMES, liveEngine, typhoonAvailable } from './live-typhoon';
import { meetingFlowStatus, probeWorker } from './meetingflow-worker';
import { engines, getSettings, saveSettings, Settings } from './settings';
import { parseAgenda, parseOptions } from './options';
import { SummaryService } from './summary.service';
import { Template, TemplatesService } from './templates.service';
import { JobOptions, Seg } from './types';
import { saveWorkerDestination, WorkerDestination, workerDestinations, WORKER_MODEL_ID } from './worker-destinations';

/** largest transcript or meeting document (MB); a Teams transcript of 4 hours is about 4 MB */
const DOC_MAX_MB = 50;

// multer reads file names as latin1; Thai names need to be decoded as UTF-8
const fixName = (n: string) => Buffer.from(n, 'latin1').toString('utf8');

const two = (n: number) => String(n).padStart(2, '0');
const srtTime = (sec: number) => {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${two(h)}:${two(m)}:${two(s)},${String(ms % 1000).padStart(3, '0')}`;
};

@Controller()
export class AppController {
  constructor(
    private readonly jobs: JobsService,
    private readonly summary: SummaryService,
    private readonly templates: TemplatesService,
  ) {}

  @Get('jobs/:id/summary')
  getSummary(@Param('id') id: string) {
    return this.summary.get(id);
  }

  /** Start a summary. Body: `{templateId?}` (default: the job's template, then the default template). */
  @Post('jobs/:id/summary')
  startSummary(@Param('id') id: string, @Body() b: { templateId?: string }) {
    return this.summary.start(id, typeof b?.templateId === 'string' ? b.templateId : undefined);
  }

  /** Save a person's edits to the summary. Body: `{data}` in the MeetingSummary shape. */
  @Put('jobs/:id/summary')
  updateSummary(@Param('id') id: string, @Body() b: { data?: unknown }) {
    return this.summary.update(id, b?.data);
  }

  /** Replace the agenda. Body: `{items: string[]}` */
  @Put('jobs/:id/agenda')
  setAgenda(@Param('id') id: string, @Body() b: { items?: unknown }) {
    let items: string[];
    try {
      items = parseAgenda(b?.items ?? []);
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
    return this.jobs.setAgenda(id, items);
  }

  // ---------- system settings (engines / models) ----------

  private async engineList() {
    const [visai, meetingFlow] = await Promise.all([this.visaiStatus(), meetingFlowStatus()]);
    return engines({
      typhoon: typhoonAvailable(),
      diarize: diarizeAvailable(),
      speechOk: visai.ok,
      speechLive: visai.streaming,
      meetingFlow,
    });
  }

  @Get('settings')
  async getSystemSettings() {
    return { settings: getSettings(), engines: await this.engineList() };
  }

  @Put('settings')
  async putSystemSettings(@Body() b: Partial<Settings>) {
    try {
      const settings = saveSettings(b ?? {}, await this.engineList());
      return { settings, engines: await this.engineList() };
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
  }

  @Get('workers')
  async availableWorkers() {
    const [visai, workers] = await Promise.all([
      this.visaiStatus(),
      Promise.all(workerDestinations().map(async (worker) => ({
        id: worker.id, name: worker.name, defaultModel: worker.defaultModel, ...await probeWorker(worker),
      }))),
    ]);
    return { workers, visaiOk: visai.ok };
  }

  @Get('settings/workers')
  async workerSettings() {
    return Promise.all(workerDestinations().map(async (worker) => ({
      id: worker.id,
      name: worker.name,
      url: worker.url,
      tlsName: worker.tlsName,
      defaultModel: worker.defaultModel,
      fromEnvironment: worker.fromEnvironment ?? false,
      hasToken: !!(worker.token || worker.tokenFile),
      hasCa: !!(worker.caPem || worker.caFile),
      ...await probeWorker(worker),
    })));
  }

  @Put('settings/workers')
  async putWorkerSettings(@Body() input: Record<string, unknown>) {
    try {
      saveWorkerDestination(input ?? {});
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
    return this.workerSettings();
  }

  // ---------- summary templates ----------

  @Get('templates')
  listTemplates() {
    return this.templates.all();
  }

  @Post('templates')
  createTemplate(@Body() b: Partial<Template>) {
    return this.templates.create(b ?? {});
  }

  @Put('templates/:tid')
  updateTemplate(@Param('tid') tid: string, @Body() b: Partial<Template>) {
    return this.templates.update(tid, b ?? {});
  }

  @Post('templates/:tid/default')
  defaultTemplate(@Param('tid') tid: string) {
    return this.templates.setDefault(tid);
  }

  @Delete('templates/:tid')
  deleteTemplate(@Param('tid') tid: string) {
    return this.templates.remove(tid);
  }

  @Delete('jobs/:id/summary')
  cancelSummary(@Param('id') id: string) {
    return this.summary.cancel(id);
  }

  /** Chat to change the summary with kiro-cli. Body: `{message, data?}` (data = what the person sees now). */
  @Post('jobs/:id/summary/chat')
  chatSummary(@Param('id') id: string, @Body() b: { message?: unknown; data?: unknown }) {
    return this.summary.chat(id, b?.message, b?.data);
  }

  @Delete('jobs/:id/summary/chat')
  clearSummaryChat(@Param('id') id: string) {
    return this.summary.clearChat(id);
  }

  /** `?format=docx` gives a Word file, otherwise Markdown. */
  @Get('jobs/:id/summary/download')
  async downloadSummary(@Param('id') id: string, @Query('format') format: string, @Res() res: Response) {
    if (format === 'docx') {
      const { buf, name } = await this.summary.docx(id);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${name}-สรุปการประชุม.docx`)}`);
      res.send(buf);
      return;
    }
    const { text, name } = await this.summary.markdown(id);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${name}-summary.md`)}`);
    res.send('\uFEFF' + text);
  }

  @Get('health')
  async health() {
    return { ok: true, speech: await this.speechStatus() };
  }

  /** Everything the UI needs to show conditions, so numbers on screen always match the server. */
  @Get('config')
  async config() {
    const speech = await this.speechStatus();
    const worker = getSettings().fileEngine === 'meetingflow-worker';
    const maxPart = maxPartSeconds();
    return {
      accept: ACCEPT_EXT,
      limits: {
        maxUploadMb: cfg.maxUploadMb,
        speechMaxAudioS: cfg.speechMaxAudioS,
        speechMaxBodyMb: cfg.speechMaxBodyMb,
        speechDecodeTimeoutS: worker ? cfg.meetingFlowWorker.timeoutS : cfg.speechDecodeTimeoutS,
        defaultPartMin: cfg.defaultPartMin,
        minPartMin: cfg.minPartMin,
        maxPartMin: Math.floor(maxPart / 60),
      },
      languages: [
        { value: 'th', label: 'ไทย' },
        { value: 'en', label: 'อังกฤษ' },
        { value: 'zh', label: 'จีน' },
        { value: 'auto', label: 'ให้ระบบเดา (อาจไม่แม่น)' },
      ],
      speech,
      diarize: diarizeAvailable(),
      rules: [
        `ไฟล์ที่อัปโหลดได้สูงสุด ${cfg.maxUploadMb.toLocaleString('en-US')} MB`,
        `ระบบดึงเฉพาะเสียงออกจากวิดีโอก่อน จึงไม่ติดขีดจำกัดขนาดไฟล์ ${cfg.speechMaxBodyMb} MB ของเซิร์ฟเวอร์ถอดเสียง`,
        `เสียงที่ยาวกว่าท่อนที่ตั้งไว้ (ตั้งได้ 1-${Math.floor(maxPart / 60)} นาที) จะถูกตัดเป็นท่อน โดยตัดตรงจุดเงียบ`,
        `เซิร์ฟเวอร์ถอดเสียงรับเสียงได้ท่อนละไม่เกิน ${hms(cfg.speechMaxAudioS)} และรอผลแต่ละท่อนได้ไม่เกิน ${hms(worker ? cfg.meetingFlowWorker.timeoutS : cfg.speechDecodeTimeoutS)}`,
        'ถอดทีละท่อนตามลำดับ ท่อนไหนพลาดจะลองใหม่เองสูงสุด 3 ครั้ง',
        ...(worker ? [] : ['ถ้าโหมด Normal/Performance เกิดคำวนซ้ำ ระบบถอดท่อนนั้นใหม่ด้วย Flash ให้อัตโนมัติ']),
        'แยกคนพูด (ถ้าเปิด): ทำกับเสียงทั้งไฟล์ก่อนตัดท่อน เพื่อให้ "ผู้พูด 1" เป็นคนเดิมทุกท่อน แล้วจับคู่กับข้อความตามเวลา',
        'ถ้าคนสองคนพูดอยู่ในประโยคเดียวกัน ระบบติดป้ายให้คนที่พูดนานกว่า แก้เองได้ในหน้าผลลัพธ์',
        'หลังถอดเสร็จ แก้ชื่อผู้พูด รวมผู้พูดที่ซ้ำกัน และเปลี่ยนผู้พูดรายบรรทัดได้',
      ],
    };
  }

  @Post('jobs')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => cb(null, join(cfg.dataDir, 'uploads')),
        filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
      }),
      limits: { fileSize: cfg.maxUploadMb * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = extname(fixName(file.originalname)).slice(1).toLowerCase();
        if (!ACCEPT_EXT.includes(ext)) {
          return cb(new BadRequestException(`ไม่รับไฟล์ .${ext || '?'} (รับ: ${ACCEPT_EXT.join(', ')})`), false);
        }
        cb(null, true);
      },
    }),
  )
  async create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    if (!file) throw new BadRequestException('ไม่พบไฟล์ (ส่งในฟิลด์ชื่อ file)');
    let options: JobOptions;
    let destination: WorkerDestination | undefined;
    try {
      options = parseOptions(body);
      const { workerId, workerModel } = body;
      if (workerId === 'visai' && workerModel === undefined) {
        delete options.workerId;
        delete options.workerName;
        delete options.workerModel;
      } else if (workerId !== undefined || workerModel !== undefined) {
        if (typeof workerId !== 'string' || typeof workerModel !== 'string' || !WORKER_MODEL_ID.test(workerModel)) {
          throw new Error('เลือกปลายทางและโมเดลให้ครบ');
        }
        destination = workerDestinations().find((worker) => worker.id === workerId);
        if (!destination) throw new Error('ไม่พบปลายทางที่เลือก');
        const status = await probeWorker(destination);
        if (!status.models.includes(workerModel)) {
          throw new Error(status.reason ?? `โมเดล ${workerModel} ยังไม่พร้อมบน ${destination.name}`);
        }
        options.workerId = destination.id;
        options.workerName = destination.name;
        options.workerModel = workerModel;
      }
    } catch (e) {
      await rm(file.path, { force: true });
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
    const job = this.jobs.create(
      { path: file.path, originalname: fixName(file.originalname), size: file.size },
      options,
      undefined,
      destination,
    );
    return { id: job.id };
  }

  /**
   * A meeting from a Teams transcript (.docx / .vtt / .txt), with meeting documents if any.
   * No audio: the job is done at once and can be summarized.
   */
  @Post('jobs/import')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'transcript', maxCount: 1 },
        { name: 'docs', maxCount: 10 },
      ],
      { storage: memoryStorage(), limits: { fileSize: DOC_MAX_MB * 1024 * 1024, files: 11 } },
    ),
  )
  async importTranscript(
    @UploadedFiles() files: { transcript?: Express.Multer.File[]; docs?: Express.Multer.File[] } | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    const tf = files?.transcript?.[0];
    if (!tf) throw new BadRequestException('ไม่พบไฟล์ Transcript (ส่งในฟิลด์ชื่อ transcript)');
    let options: JobOptions;
    let t: ReturnType<typeof parseTranscriptFile>;
    let docs: { name: string; text: string }[];
    try {
      options = parseOptions(body, 'teams');
      t = parseTranscriptFile(fixName(tf.originalname), tf.buffer);
      docs = (files?.docs ?? []).map((f) => ({ name: fixName(f.originalname), text: docText(fixName(f.originalname), f.buffer) }));
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
    const job = await this.jobs.createFromTranscript(fixName(tf.originalname), tf.size, t, options);
    const added = docs.length ? await this.jobs.addDocs(job.id, docs) : undefined;
    return { id: job.id, lines: t.segments.length, speakers: t.speakers.length, agenda: added?.agenda ?? options.agenda ?? [] };
  }

  /** Meeting documents (agenda, papers): .docx / .txt. Fills the agenda when the meeting has none. */
  @Post('jobs/:id/docs')
  @UseInterceptors(FilesInterceptor('docs', 10, { storage: memoryStorage(), limits: { fileSize: DOC_MAX_MB * 1024 * 1024 } }))
  async addDocs(@Param('id') id: string, @UploadedFiles() files: Express.Multer.File[] | undefined) {
    if (!files?.length) throw new BadRequestException('ไม่พบไฟล์ (ส่งในฟิลด์ชื่อ docs)');
    let docs: { name: string; text: string }[];
    try {
      docs = files.map((f) => ({ name: fixName(f.originalname), text: docText(fixName(f.originalname), f.buffer) }));
    } catch (e) {
      throw new BadRequestException(e instanceof Error ? e.message : String(e));
    }
    return this.jobs.addDocs(id, docs);
  }

  @Get('jobs/:id/docs')
  async listDocs(@Param('id') id: string) {
    return (await this.jobs.getDocs(id)).map((d) => ({ name: d.name, chars: d.chars }));
  }

  @Delete('jobs/:id/docs')
  removeDoc(@Param('id') id: string, @Query('name') name: string) {
    return this.jobs.removeDoc(id, String(name ?? ''));
  }

  @Get('jobs')
  list() {
    return this.jobs.list().map((j) => ({ ...j, summary: this.summary.peek(j.id) }));
  }

  @Get('jobs/:id')
  get(@Param('id') id: string) {
    return this.jobs.get(id);
  }

  @Get('jobs/:id/result')
  result(@Param('id') id: string) {
    return this.jobs.getResult(id);
  }

  @Patch('jobs/:id/speakers/:speakerId')
  renameSpeaker(@Param('id') id: string, @Param('speakerId') sid: string, @Body() b: { name?: string }) {
    return this.jobs.renameSpeaker(id, Number(sid), String(b?.name ?? ''));
  }

  @Post('jobs/:id/speakers')
  addSpeaker(@Param('id') id: string, @Body() b: { name?: string }) {
    return this.jobs.addSpeaker(id, String(b?.name ?? ''));
  }

  @Post('jobs/:id/speakers/merge')
  mergeSpeakers(@Param('id') id: string, @Body() b: { from?: number; to?: number }) {
    return this.jobs.mergeSpeakers(id, Number(b?.from), Number(b?.to));
  }

  /** Edit one line: `{text}`, `{speaker}` (null = none) or `{revert: true}` (back to the machine's text). */
  @Patch('jobs/:id/segments/:index')
  setSegment(
    @Param('id') id: string,
    @Param('index') index: string,
    @Body() b: { text?: string; speaker?: number | null; revert?: boolean },
  ) {
    const speaker = b && 'speaker' in b ? (b.speaker === null ? null : Number(b.speaker)) : undefined;
    return this.jobs.editSegment(id, Number(index), {
      text: typeof b?.text === 'string' ? b.text : undefined,
      speaker,
      revert: b?.revert === true,
    });
  }

  @Post('jobs/:id/segments/move')
  moveSegments(@Param('id') id: string, @Body() b: { indices?: number[]; speaker?: number | null }) {
    const speaker = b?.speaker === null || b?.speaker === undefined ? null : Number(b.speaker);
    return this.jobs.moveSegments(id, (b?.indices ?? []).map(Number), speaker);
  }

  @Post('jobs/:id/segments/:index/split')
  splitSegment(@Param('id') id: string, @Param('index') index: string, @Body() b: { at?: number; speakerAfter?: number | null }) {
    const after = b && 'speakerAfter' in b ? (b.speakerAfter === null ? null : Number(b.speakerAfter)) : undefined;
    return this.jobs.splitSegment(id, Number(index), Number(b?.at), after);
  }

  @Post('jobs/:id/segments/:index/merge-up')
  mergeUp(@Param('id') id: string, @Param('index') index: string) {
    return this.jobs.mergeWithPrevious(id, Number(index));
  }

  @Delete('jobs/:id/segments/:index')
  deleteSegment(@Param('id') id: string, @Param('index') index: string) {
    return this.jobs.deleteSegment(id, Number(index));
  }

  @Post('jobs/:id/replace')
  replaceAll(@Param('id') id: string, @Body() b: { find?: string; replace?: string; matchCase?: boolean }) {
    return this.jobs.replaceAll(id, String(b?.find ?? ''), String(b?.replace ?? ''), b?.matchCase === true);
  }

  @Post('jobs/:id/retry')
  retry(@Param('id') id: string) {
    return this.jobs.retry(id);
  }

  @Delete('jobs/:id')
  async remove(@Param('id') id: string) {
    await this.jobs.remove(id);
    return { ok: true };
  }

  @Get('jobs/:id/download')
  async download(
    @Param('id') id: string,
    @Query('format') format: string = 'txt',
    @Query('timestamps') timestamps: string = '1',
    @Res() res: Response,
  ) {
    const job = this.jobs.get(id);
    const r = await this.jobs.getResult(id);
    const base = job.fileName.replace(/\.[^.]+$/, '') || 'transcript';
    let body: string;
    let type: string;
    let ext: string;

    const names = new Map((r.speakers ?? []).map((s) => [s.id, s.name]));
    const who = (s: Seg) => (s.speaker != null && names.has(s.speaker) ? `${names.get(s.speaker)}: ` : '');

    if (format === 'srt') {
      body = r.segments
        .map((s: Seg, i: number) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end || s.start + 2)}\n${who(s)}${s.text}\n`)
        .join('\n');
      type = 'application/x-subrip';
      ext = 'srt';
    } else if (format === 'json') {
      body = JSON.stringify(r, null, 2);
      type = 'application/json';
      ext = 'json';
    } else {
      body = r.segments.map((s: Seg) => (timestamps === '0' ? `${who(s)}${s.text}` : `[${hms(s.start)}] ${who(s)}${s.text}`)).join('\n');
      type = 'text/plain';
      ext = 'txt';
    }
    res.setHeader('Content-Type', `${type}; charset=utf-8`);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${base}.${ext}`)}`);
    res.send('\uFEFF' + body);
  }

  private async speechStatus() {
    const worker = getSettings().fileEngine === 'meetingflow-worker';
    const engine = liveEngine();
    const [visai, meetingFlow] = await Promise.all([
      !worker || engine === 'visai' ? this.visaiStatus() : undefined,
      worker ? meetingFlowStatus() : undefined,
    ]);
    return {
      ok: meetingFlow?.ok ?? visai?.ok ?? false,
      live: engine !== 'visai' || visai?.streaming === true,
      liveEngine: LIVE_NAMES[engine],
      modes: !worker && visai ? visai.modes : { flash: false, normal: false, performance: false },
      error: worker ? meetingFlow?.reason : visai?.error,
    };
  }

  private async visaiStatus() {
    try {
      const r = await fetch(`${cfg.speechUrl}/health`, { signal: AbortSignal.timeout(3000) });
      if (!r.ok) throw new Error();
      const h = (await r.json()) as { modes?: string[]; decodes?: string[]; live?: boolean };
      const modes = h.modes ?? [];
      return {
        ok: true,
        streaming: h.live === true,
        modes: {
          flash: modes.includes('ctc'),
          normal: modes.includes('decoder'),
          performance: modes.includes('decoder') && (h.decodes ?? []).includes('beam'),
        },
      };
    } catch {
      return {
        ok: false,
        streaming: false,
        modes: { flash: false, normal: false, performance: false },
        error: 'เชื่อมต่อเซิร์ฟเวอร์ถอดเสียงไม่ได้',
      };
    }
  }
}
