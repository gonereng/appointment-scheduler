"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "@/components/ui";
import type { ManageState } from "./actions";

export function CancelForm({
  action,
  isSeries,
  refundNote,
}: {
  action: (prev: ManageState, form: FormData) => Promise<ManageState>;
  isSeries: boolean;
  refundNote: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [open, setOpen] = useState(false);

  if (!open) {
    return <Button variant="danger" onClick={() => setOpen(true)}>Cancel appointment</Button>;
  }
  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-red-200 p-4">
      <p className="text-sm text-zinc-700">{refundNote}</p>
      {isSeries && (
        <fieldset className="space-y-2 text-sm">
          <legend className="sr-only">What to cancel</legend>
          <label className="flex items-center gap-2"><input type="radio" name="scope" value="one" defaultChecked /> Only this appointment</label>
          <label className="flex items-center gap-2"><input type="radio" name="scope" value="following" /> This and all following appointments</label>
        </fieldset>
      )}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={pending}>{pending ? "Cancelling…" : "Yes, cancel"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </form>
  );
}
