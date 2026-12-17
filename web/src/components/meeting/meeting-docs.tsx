"use client";

/* Meeting documents (agenda, papers) as a small file list.
   - DocPicker: before the meeting exists, keeps File objects in the page
   - MeetingDocs: for a meeting that exists, sends files to the backend at once
   The backend reads the agenda table from them when the meeting has no agenda yet. */
import { useRef, useState } from "react";
import { FilePlus2, FileText, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addMeetingDocs, fmtBytes, MeetingDocInfo, removeMeetingDoc } from "@/lib/api";

export const DOC_ACCEPT = ".docx,.txt,.md";
const DOC_EXT = ["docx", "txt", "md"];
const MAX_DOCS = 10;

export const docError = (f: File) => {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  if (!DOC_EXT.includes(ext)) return `${f.name}: ใช้ได้เฉพาะ .docx หรือ .txt (PDF ให้บันทึกเป็น Word ก่อน)`;
  if (f.size > 50 * 1024 * 1024) return `${f.name}: ใหญ่เกิน 50 MB`;
  return "";
};

function Row({ name, size, onRemove, busy }: { name: string; size: string; onRemove: () => void; busy?: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2">
      <FileText className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{size}</span>
      <Button size="icon-xs" variant="ghost" aria-label={`เอา ${name} ออก`} disabled={busy} onClick={onRemove}>
        <X />
      </Button>
    </li>
  );
}

function AddButton({ onFiles, disabled, busy }: { onFiles: (f: File[]) => void; disabled?: boolean; busy?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={DOC_ACCEPT}
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <Button type="button" size="sm" variant="outline" className="self-start" disabled={disabled || busy} onClick={() => ref.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <FilePlus2 />} แนบเอกสาร
      </Button>
    </>
  );
}

/** Before upload: the page owns the files. */
export function DocPicker({ files, onChange, disabled }: { files: File[]; onChange: (f: File[]) => void; disabled?: boolean }) {
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {files.map((f, i) => (
            <Row key={f.name + i} name={f.name} size={fmtBytes(f.size)} onRemove={() => onChange(files.filter((_, k) => k !== i))} busy={disabled} />
          ))}
        </ul>
      )}
      <AddButton
        disabled={disabled || files.length >= MAX_DOCS}
        onFiles={(add) => {
          const bad = add.map(docError).filter(Boolean);
          setErr(bad.join(" · "));
          const ok = add.filter((f) => !docError(f) && !files.some((x) => x.name === f.name));
          onChange([...files, ...ok].slice(0, MAX_DOCS));
        }}
      />
      {err && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** For a meeting that exists: add / remove at once. `onAgenda` gets the agenda the backend read, if it filled one. */
export function MeetingDocs({
  jobId,
  docs,
  onChange,
  onAgenda,
}: {
  jobId: string;
  docs: MeetingDocInfo[];
  onChange: (d: MeetingDocInfo[]) => void;
  onAgenda?: (items: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const add = async (files: File[]) => {
    const bad = files.map(docError).filter(Boolean);
    const ok = files.filter((f) => !docError(f));
    setErr(bad.join(" · "));
    setNote("");
    if (!ok.length) return;
    setBusy(true);
    try {
      const r = await addMeetingDocs(jobId, ok);
      onChange(r.docs);
      if (r.agendaFilled) {
        onAgenda?.(r.agenda);
        setNote(`ใส่วาระให้จากเอกสาร ${r.agenda.length} วาระ ตรวจและแก้ได้ด้านบน`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "แนบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {docs.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {docs.map((d) => (
            <Row
              key={d.name}
              name={d.name}
              size={`${d.chars.toLocaleString("th-TH")} ตัวอักษร`}
              busy={busy}
              onRemove={async () => {
                setErr("");
                try {
                  onChange((await removeMeetingDoc(jobId, d.name)).docs);
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "เอาออกไม่ได้");
                }
              }}
            />
          ))}
        </ul>
      )}
      <AddButton busy={busy} disabled={docs.length >= MAX_DOCS} onFiles={add} />
      {note && <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{note}</p>}
      {err && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}
