"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Mic, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageBody, PageTitle } from "@/components/app/motion";
import { SpeakerCount, TrickyWords, toWords } from "@/components/app/simple-settings";
import { Config, fmtDur, getConfig } from "@/lib/api";
import { liveUrl, Mic as MicHandle, startMic } from "@/lib/mic";
import { cn } from "@/lib/utils";

type Status = "idle" | "connecting" | "recording" | "stopping" | "lost";
interface Line { start: number; text: string; speaker?: string }

export default function RecordPage() {
  const reduce = useReducedMotion();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [people, setPeople] = useState(0);
  const [words, setWords] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState<Line | null>(null);
  const [info, setInfo] = useState("");
  const [err, setErr] = useState("");
  const [jobId, setJobId] = useState("");

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicHandle | null>(null);
  const ready = useRef(false);
  const stopping = useRef(false);
  const samples = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getConfig().then(setCfg).catch(() => setErr("ระบบยังไม่พร้อม ลองใหม่อีกครั้ง"));
  }, []);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [lines, draft, reduce]);
  useEffect(() => {
    if (status !== "recording") return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [status]);

  const stopMic = async () => {
    const m = mic.current;
    mic.current = null;
    await m?.stop();
  };

  const start = async () => {
    if (!cfg) return;
    setErr("");
    setInfo("");
    setLines([]);
    setDraft(null);
    setSecs(0);
    samples.current = 0;
    stopping.current = false;
    ready.current = false;
    setStatus("connecting");

    try {
      mic.current = await startMic((pcm, p) => {
        setLevel(Math.min(1, Math.sqrt(p)));
        const s = ws.current;
        if (!ready.current || stopping.current || !s || s.readyState !== WebSocket.OPEN) return;
        s.send(pcm);
        samples.current += pcm.byteLength / 2;
        setSecs(samples.current / 16000);
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setErr(
        name === "NotAllowedError"
          ? window.top !== window.self
            ? "หน้านี้ใช้ไมค์ไม่ได้ เพราะเปิดอยู่ในกรอบ ให้เปิดในเบราว์เซอร์โดยตรง"
            : "ยังไม่ได้อนุญาตให้ใช้ไมค์ กดรูปแม่กุญแจที่ช่องที่อยู่เว็บ แล้วอนุญาตไมค์"
          : name === "NotFoundError"
            ? "ไม่พบไมค์ในเครื่องนี้"
            : "เปิดไมค์ไม่ได้",
      );
      setStatus("idle");
      return;
    }

    const sock = new WebSocket(liveUrl());
    sock.binaryType = "arraybuffer";
    ws.current = sock;
    const timer = setTimeout(() => {
      if (!ready.current) {
        setErr("ระบบไม่ตอบ ลองใหม่อีกครั้ง");
        sock.close();
      }
    }, 10_000);
    sock.onopen = () =>
      sock.send(
        JSON.stringify({
          type: "start",
          options: {
            lang: "th",
            // quality, speakers on/off and part length come from หลังบ้าน > ตั้งค่าระบบ
            wordBoost: toWords(words),
            numSpeakers: people,
          },
        }),
      );
    sock.onmessage = async (ev) => {
      if (typeof ev.data !== "string") return;
      const m = JSON.parse(ev.data);
      if (m.type === "ready") {
        clearTimeout(timer);
        setJobId(m.id);
        ready.current = true;
        setStatus("recording");
      } else if (m.type === "partial") setDraft({ start: m.start, text: m.text, speaker: m.speaker });
      else if (m.type === "commit") {
        if (m.text) setLines((l) => [...l, { start: m.start, text: m.text, speaker: m.speaker }]);
        // a finished sentence replaces the draft of that sentence
        setDraft(null);
      } else if (m.type === "info") {
        setInfo(String(m.message));
        if (String(m.message).includes("หยุดบันทึก")) {
          stopping.current = true;
          setStatus("stopping");
          await stopMic();
        }
      } else if (m.type === "saved") window.location.href = `/meetings/${encodeURIComponent(m.jobId)}`;
      else if (m.type === "discarded") setStatus("idle");
      else if (m.type === "error") setErr(String(m.error));
    };
    sock.onerror = () => setErr("เชื่อมต่อระบบไม่ได้");
    sock.onclose = async () => {
      clearTimeout(timer);
      ready.current = false;
      await stopMic();
      setStatus((s) => (s === "recording" ? "lost" : s === "connecting" ? "idle" : s));
    };
  };

  const stop = async (keep: boolean) => {
    if (!keep && !window.confirm("ทิ้งเสียงที่อัดไว้ทั้งหมด? ย้อนกลับไม่ได้")) return;
    stopping.current = true;
    setStatus("stopping");
    await stopMic();
    ws.current?.send(JSON.stringify({ type: "stop", process: keep }));
  };

  const liveOk = !!cfg?.speech.ok && !!cfg.speech.live;
  const busy = status !== "idle" && status !== "lost";
  const bars = Array.from({ length: 24 }, (_, i) => i);

  return (
    <PageBody wide>
      <PageTitle title="อัดเสียงประชุม" sub="พูดใส่ไมค์ เห็นข้อความทันที กดหยุดแล้วระบบจะแยกคนพูดและเขียนบันทึกให้แม่นขึ้น" />

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        {/* controls */}
        <Card className="h-fit">
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col items-center gap-3 py-2">
              <motion.div
                className={cn(
                  "flex size-24 items-center justify-center rounded-full",
                  status === "recording" ? "bg-red-500/10 text-red-600" : "bg-brand/15 text-orange-600",
                )}
                animate={status === "recording" && !reduce ? { scale: [1, 1 + level * 0.15, 1] } : { scale: 1 }}
                transition={{ duration: 0.4 }}
              >
                <Mic className="size-10" />
              </motion.div>
              <p className="font-mono text-4xl font-bold tabular-nums">{fmtDur(secs)}</p>
              <div className="flex h-8 items-end gap-0.5" aria-hidden>
                {bars.map((i) => (
                  <motion.span
                    key={i}
                    className={cn("w-1.5 rounded-full", status === "recording" ? "bg-brand" : "bg-muted")}
                    animate={{ height: status === "recording" ? 6 + level * 26 * (0.4 + ((i * 37) % 10) / 10) : 6 }}
                    transition={{ duration: 0.15 }}
                  />
                ))}
              </div>
              {status === "recording" && (
                <p className="flex items-center gap-2 text-sm font-semibold text-red-600">
                  <span className="size-2.5 animate-pulse rounded-full bg-red-600 motion-reduce:animate-none" /> กำลังอัด
                </p>
              )}
            </div>

            {status === "recording" ? (
              <div className="flex flex-col gap-2">
                <Button size="lg" onClick={() => stop(true)} className="h-12 rounded-xl bg-brand text-base font-semibold text-white hover:bg-brand/90">
                  <Square className="fill-current" /> หยุดและเขียนบันทึก
                </Button>
                <Button variant="ghost" onClick={() => stop(false)}><Trash2 /> ทิ้งเสียงนี้</Button>
              </div>
            ) : status === "connecting" || status === "stopping" ? (
              <Button size="lg" disabled className="h-12 rounded-xl">
                {status === "connecting" ? "กำลังเปิดไมค์…" : "กำลังบันทึกไฟล์…"}
              </Button>
            ) : (
              <Button
                size="lg"
                disabled={!liveOk}
                onClick={start}
                className="h-12 rounded-xl bg-brand text-base font-semibold text-white hover:bg-brand/90"
              >
                <Mic /> เริ่มอัดเสียง
              </Button>
            )}

            <SpeakerCount value={people} onChange={setPeople} disabled={busy} />
            <TrickyWords value={words} onChange={setWords} disabled={busy} />

            {cfg && !liveOk && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">ยังอัดเสียงสดไม่ได้ แจ้งผู้ดูแลระบบ</p>}
            {info && <p className="rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800">{info}</p>}
            {err && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">{err}</p>}
            {status === "lost" && (
              <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">
                การเชื่อมต่อหลุด เสียงที่อัดแล้วถูกเก็บไว้{" "}
                {jobId && <a className="font-semibold underline" href={`/meetings/${jobId}`}>ดูบันทึก</a>}
              </p>
            )}
          </CardContent>
        </Card>

        {/* live text */}
        <Card>
          <CardContent>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">ข้อความระหว่างประชุม</h3>
              <span className="text-xs text-muted-foreground">ฉบับร่าง · ยังไม่แยกคนพูด</span>
            </div>
            <div ref={box} className="h-[52vh] min-h-72 overflow-y-auto rounded-xl bg-muted/40 p-4">
              {lines.map((l, i) => (
                <motion.div
                  key={i}
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="grid grid-cols-[52px_1fr] gap-2 py-1.5 text-[15px] leading-7"
                >
                  <span className="pt-1 font-mono text-xs text-muted-foreground">{fmtDur(l.start)}</span>
                  <span>
                    {l.speaker && <span className="mr-2 font-semibold text-blue-700">คนที่ {l.speaker}</span>}
                    {l.text}
                  </span>
                </motion.div>
              ))}
              {draft?.text && (
                <div className="grid grid-cols-[52px_1fr] gap-2 py-1.5 text-[15px] leading-7">
                  <span className="pt-1 font-mono text-xs text-muted-foreground">{fmtDur(draft.start)}</span>
                  <span className="text-muted-foreground">
                    {draft.speaker && <span className="mr-2 font-semibold">คนที่ {draft.speaker}</span>}
                    {draft.text}
                  </span>
                </div>
              )}
              {!lines.length && !draft?.text && (
                <p className="py-16 text-center text-sm text-muted-foreground">
                  {status === "recording" ? "เริ่มพูดได้เลย ข้อความจะขึ้นที่นี่" : 'กด "เริ่มอัดเสียง" แล้วข้อความจะขึ้นที่นี่ระหว่างพูด'}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </PageBody>
  );
}
