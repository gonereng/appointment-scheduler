"use client";

import { useActionState } from "react";
import { Alert, Button, Field, inputStyles } from "@/components/ui";
import { createStaffAction } from "../actions";

export function NewStaffForm() {
  const [state, action, pending] = useActionState(createStaffAction, {});
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><input name="name" required className={inputStyles} /></Field>
        <Field label="Email (optional)"><input name="email" type="email" className={inputStyles} /></Field>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add staff member"}</Button>
    </form>
  );
}
