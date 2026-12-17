import { useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getWorkerSettings, putWorkerSettings, type WorkerSettings, type WorkerSettingsDraft } from "@/lib/api";

const emptyWorker: WorkerSettingsDraft = {
  name: "", url: "", tlsName: "", defaultModel: "openthai-tdt", token: "", caPem: "", clearCa: false,
};

export default function WorkerSettingsPanel({ onSaved }: { onSaved: () => void }) {
  const [workers, setWorkers] = useState<WorkerSettings[]>([]);
  const [draft, setDraft] = useState<WorkerSettingsDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setWorkers(await getWorkerSettings());
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดปลายทางไม่ได้");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function begin(worker?: WorkerSettings) {
    setMessage("");
    setError("");
    setDraft(worker ? {
      ...emptyWorker, id: worker.id, name: worker.name, url: worker.url,
      tlsName: worker.tlsName ?? "", defaultModel: worker.defaultModel,
    } : emptyWorker);
  }

  function field<K extends keyof WorkerSettingsDraft>(key: K, value: WorkerSettingsDraft[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    try {
      setWorkers(await putWorkerSettings(draft));
      setDraft(null);
      setMessage("บันทึกปลายทางแล้ว");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "บันทึกปลายทางไม่ได้");
    } finally {
      setSaving(false);
    }
  }

  const editing = workers.find((worker) => worker.id === draft?.id);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Server className="size-5" /></span>
            <div>
              <h2 className="font-semibold">ปลายทาง MeetingFlow Worker</h2>
              <p className="text-sm text-muted-foreground">หน้าอัปโหลดแสดงโมเดลที่แต่ละปลายทางรายงานว่าพร้อมใช้</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={loading || saving}><RefreshCw /> ตรวจสถานะ</Button>
            <Button size="sm" onClick={() => begin()} disabled={saving}><Plus /> เพิ่มปลายทาง</Button>
          </div>
        </div>
        {workers.length ? (
          <ul className="divide-y rounded-xl border">
            {workers.map((worker) => (
              <li key={worker.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{worker.name}</p>
                  <p className="break-all text-sm text-muted-foreground">{worker.url}</p>
                  {worker.models.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {worker.device === "cuda" ? "GPU · " : worker.device === "cpu" ? "CPU · " : ""}{worker.models.join(", ")}
                    </p>
                  )}
                  {worker.reason && <p className="mt-1 text-sm text-red-700">{worker.reason}</p>}
                </div>
                {worker.fromEnvironment
                  ? <span className="pt-1 text-xs text-muted-foreground">ตั้งจากเซิร์ฟเวอร์</span>
                  : <Button size="sm" variant="outline" onClick={() => begin(worker)} disabled={saving}>แก้ไข</Button>}
              </li>
            ))}
          </ul>
        ) : !loading && <p className="text-sm text-muted-foreground">ยังไม่มีปลายทาง</p>}
        {loading && <p className="text-sm text-muted-foreground" role="status">กำลังตรวจสถานะ worker</p>}
        {draft && (
          <form onSubmit={(event) => void save(event)} autoComplete="off" className="grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-medium">
              ชื่อปลายทาง
              <Input value={draft.name} onChange={(e) => field("name", e.target.value)} required maxLength={100} />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              URL ของ Worker
              <Input type="url" value={draft.url} onChange={(e) => field("url", e.target.value)} placeholder="https://worker.example:8444" required />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              โมเดลเริ่มต้น
              <Input value={draft.defaultModel} onChange={(e) => field("defaultModel", e.target.value)} maxLength={64} />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              ชื่อในใบรับรอง TLS (ถ้ามี)
              <Input value={draft.tlsName} onChange={(e) => field("tlsName", e.target.value)} maxLength={253} placeholder="localhost" />
            </label>
            <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
              Worker token
              <Input type="password" autoComplete="new-password" required={!editing?.hasToken || editing.url !== draft.url}
                value={draft.token} onChange={(e) => field("token", e.target.value)}
                placeholder={editing?.hasToken ? "เว้นว่างเพื่อใช้ token เดิมกับ URL เดิม" : undefined} />
            </label>
            <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
              ใบรับรอง CA (PEM)
              <textarea className="block w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
                rows={3} value={draft.caPem} onChange={(e) => field("caPem", e.target.value)} disabled={draft.clearCa}
                placeholder={editing?.hasCa ? "เว้นว่างเพื่อใช้ CA เดิมกับ URL เดิม" : "วางใบรับรองเมื่อ worker ใช้ CA ส่วนตัว"} />
            </label>
            {editing?.hasCa && (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" checked={draft.clearCa} onChange={(e) => field("clearCa", e.target.checked)} /> ใช้ CA มาตรฐานแทนใบรับรองที่บันทึกไว้
              </label>
            )}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button variant="ghost" type="button" disabled={saving} onClick={() => setDraft(null)}>ยกเลิก</Button>
              <Button type="submit" disabled={saving}>{saving ? "กำลังบันทึก" : "บันทึกปลายทาง"}</Button>
            </div>
          </form>
        )}
        {message && <p className="text-sm text-emerald-700" role="status">{message}</p>}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      </CardContent>
    </Card>
  );
}
