'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KINDS, KIND_LABELS, STREAM_INFO, parseDollars, type Kind, type ProjectInput, type Stream } from '@/lib/producing/shared';
import { Button, Checkbox, Field, Input, Select, Textarea } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// Studio → Producing / Design: start a project, or edit one (with delete when it has no
// payments). The fee is typed in dollars; blank means no agreed total.

const BLANK: ProjectInput = { artist: '', title: '', kinds: [], feeCents: null, status: 'active', notes: '' };

export default function ProjectForm({ stream, id, initial, canDelete }: { stream: Stream; id?: number; initial?: ProjectInput; canDelete?: boolean }) {
  const router = useRouter();
  const info = STREAM_INFO[stream];
  const [p, setP] = useState<ProjectInput>(initial ?? BLANK);
  const [fee, setFee] = useState(initial?.feeCents != null ? String(initial.feeCents / 100) : '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const feeBad = fee.trim() !== '' && parseDollars(fee) === null;

  const set = <K extends keyof ProjectInput>(k: K, v: ProjectInput[K]) => {
    setP((prev) => ({ ...prev, [k]: v }));
    setMsg(null);
  };
  const toggleKind = (k: Kind) => set('kinds', p.kinds.includes(k) ? p.kinds.filter((x) => x !== k) : [...p.kinds, k]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const body = { stream, ...p, feeCents: fee.trim() === '' ? null : parseDollars(fee) };
    const res = await fetch(id ? `/api/admin/producing/${id}` : '/api/admin/producing', {
      method: id ? 'PUT' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setMsg({ ok: false, text: d?.error ?? 'Didn’t save. Try again.' });
    if (id) {
      setMsg({ ok: true, text: 'Saved.' });
      router.refresh();
    } else {
      router.push(`${info.href}/${d.id}`);
    }
  }

  async function remove() {
    if (!id || !confirm('Delete this project? Its calendar sessions stay, without a project.')) return;
    const res = await fetch(`/api/admin/producing/${id}`, { method: 'DELETE' }).catch(() => null);
    const d = await res?.json().catch(() => null);
    if (!res?.ok) return setMsg({ ok: false, text: d?.error ?? 'Didn’t delete. Try again.' });
    router.push(info.href);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <Field label={info.client}>
          <Input value={p.artist} maxLength={200} required onChange={(e) => set('artist', e.target.value)} className="mt-1.5" />
        </Field>
        <Field label="Project" hint={info.titleHint}>
          <Input value={p.title} maxLength={200} onChange={(e) => set('title', e.target.value)} className="mt-1.5" />
        </Field>
      </div>
      {info.hasKinds && (
        <fieldset className="space-y-1.5">
          <legend className={FORM.label}>What you&apos;re doing</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {KINDS.map((k) => (
              <Checkbox key={k} label={KIND_LABELS[k]} checked={p.kinds.includes(k)} onChange={() => toggleKind(k)} />
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <Field label="Agreed fee" hint="The total, if there is one. Leave blank for open or hourly." error={feeBad ? 'A dollar amount, like 800.' : undefined}>
          <Input inputMode="decimal" value={fee} invalid={feeBad} onChange={(e) => setFee(e.target.value)} className="mt-1.5" />
        </Field>
        {id && (
          <Field label="Status">
            <Select value={p.status} onChange={(e) => set('status', e.target.value === 'done' ? 'done' : 'active')} className="mt-1.5">
              <option value="active">Active</option>
              <option value="done">Done</option>
            </Select>
          </Field>
        )}
      </div>
      <Field label="Notes" hint="Private">
        <Textarea value={p.notes} maxLength={5000} onChange={(e) => set('notes', e.target.value)} className="mt-1.5 min-h-20" />
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <Button size="s" arrow={false} type="submit" disabled={saving || feeBad || !p.artist.trim()}>
          {saving ? 'Saving…' : id ? 'Save' : 'Start project'}
        </Button>
        {id && canDelete && (
          <button type="button" onClick={remove} className="text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline">
            Delete project
          </button>
        )}
        {msg && (
          <span role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-body-3' : FORM.error}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}
