"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { respondInvitationAction } from "@/lib/jobs/actions";

export function RespondInvitationForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(
    respondInvitationAction.bind(null, id),
    { error: null, success: null },
  );
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <Button disabled={pending} name="answer" size="sm" type="submit" value="accept">
        Accepteren
      </Button>
      <Button disabled={pending} name="answer" size="sm" type="submit" value="decline" variant="outline">
        Afslaan
      </Button>
      {state.error ? <p role="alert" className="basis-full text-sm text-destructive">{state.error}</p> : null}
    </form>
  );
}
