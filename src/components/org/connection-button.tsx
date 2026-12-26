"use client";

import { useActionState, useState } from "react";
import { BookmarkCheck, BookmarkPlus, UserCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  changeInstructorConnectionAction,
  type ConnectionActionState,
} from "@/lib/org/connections";

/**
 * Eén knop om te verbinden; wie verbonden is, kan daarna in de poule. Beide
 * zijn alleen zichtbaar voor de sportschool zelf.
 */
export function ConnectionButton({
  instructorId,
  initialConnected,
  initialInPool,
}: {
  instructorId: string;
  initialConnected: boolean;
  initialInPool: boolean;
}) {
  const initialState: ConnectionActionState = {
    connected: initialConnected,
    inPool: initialInPool,
    error: null,
  };
  const [state, formAction, isPending] = useActionState(
    changeInstructorConnectionAction,
    initialState,
  );

  // Het laatste nieuws telt: het resultaat van een tik of een ververste pagina.
  // Zonder `key` op de knop blijft ook de toetsenbordfocus staan.
  const [handled, setHandled] = useState({ state, initialConnected, initialInPool });
  const [current, setCurrent] = useState({ connected: initialConnected, inPool: initialInPool });
  if (handled.state !== state) {
    setHandled({ state, initialConnected, initialInPool });
    if (!state.error) setCurrent({ connected: state.connected, inPool: state.inPool });
  } else if (
    handled.initialConnected !== initialConnected ||
    handled.initialInPool !== initialInPool
  ) {
    setHandled({ state, initialConnected, initialInPool });
    setCurrent({ connected: initialConnected, inPool: initialInPool });
  }

  const { connected, inPool } = current;
  const connectLabel = connected ? "Connectie verwijderen" : "Connectie maken";
  const poolLabel = inPool ? "Verwijderen uit poule" : "Toevoegen aan poule";

  return (
    <form action={formAction} aria-busy={isPending} className="flex flex-wrap items-center gap-2">
      <input name="instructorId" type="hidden" value={instructorId} />
      <Button
        aria-label={connectLabel}
        className={connected ? "flex-1 border border-primary/20" : "flex-1"}
        name="action"
        size="sm"
        title={connectLabel}
        type="submit"
        value={connected ? "disconnect" : "connect"}
        variant={connected ? "soft" : "outline"}
      >
        {connected ? (
          <UserCheck className="h-3.5 w-3.5" />
        ) : (
          <UserPlus className="h-3.5 w-3.5" />
        )}
        {connected ? "Verbonden" : "Verbinden"}
      </Button>
      {connected ? (
        <Button
          aria-label={poolLabel}
          className={inPool ? "flex-1 border border-primary/20" : "flex-1"}
            name="action"
          size="sm"
          title={poolLabel}
          type="submit"
          value={inPool ? "unpool" : "pool"}
          variant={inPool ? "soft" : "outline"}
        >
          {inPool ? (
            <BookmarkCheck className="h-3.5 w-3.5" />
          ) : (
            <BookmarkPlus className="h-3.5 w-3.5" />
          )}
          {inPool ? "In poule" : "Naar poule"}
        </Button>
      ) : null}
      {state.error ? (
        <span className="w-full text-xs text-destructive" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
