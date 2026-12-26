"use client";

import { useActionState, useEffect, useState } from "react";
import { BookmarkCheck, BookmarkPlus, UserCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  changeInstructorConnectionAction,
  type ConnectionActionState,
} from "@/lib/org/connections";
import { cn } from "@/lib/utils";

const buttonClass = "flex-1 aria-disabled:cursor-default aria-disabled:opacity-60";

/** Zo lang blijven de knoppen stil nadat ze onder je vinger zijn gewisseld. */
const REST_AFTER_CHANGE_MS = 1000;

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
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [resting, setResting] = useState(false);
  if (handled.state !== state) {
    setHandled({ state, initialConnected, initialInPool });
    if (!state.error) {
      setCurrent({ connected: state.connected, inPool: state.inPool });
      setResting(true);
    }
  } else if (
    handled.initialConnected !== initialConnected ||
    handled.initialInPool !== initialInPool
  ) {
    setHandled({ state, initialConnected, initialInPool });
    setCurrent({ connected: initialConnected, inPool: initialInPool });
  }

  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), REST_AFTER_CHANGE_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  const { connected, inPool } = current;
  // `aria-disabled` in plaats van `disabled`: zo blijft de focus op de knop.
  const blocked = isPending || resting;
  const saving = isPending ? submitted : null;
  const connectAction = connected ? "disconnect" : "connect";
  const poolAction = inPool ? "unpool" : "pool";
  const connectLabel = connected ? "Connectie verwijderen" : "Connectie maken";
  const poolLabel = inPool ? "Verwijderen uit poule" : "Toevoegen aan poule";

  return (
    <form
      action={formAction}
      aria-busy={isPending}
      data-connected={connected || undefined}
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        // Een tweede tik op dezelfde plek hoort nog bij de vorige knop.
        if (blocked) {
          event.preventDefault();
          return;
        }
        const button = (event.nativeEvent as SubmitEvent).submitter;
        setSubmitted(button instanceof HTMLButtonElement ? button.value : null);
      }}
    >
      <input name="instructorId" type="hidden" value={instructorId} />
      <Button
        aria-disabled={blocked}
        aria-label={connectLabel}
        className={cn(buttonClass, connected && "border border-primary/20")}
        name="action"
        size="sm"
        title={connectLabel}
        type="submit"
        value={connectAction}
        variant={connected ? "soft" : "outline"}
      >
        {connected ? (
          <UserCheck className="h-3.5 w-3.5" />
        ) : (
          <UserPlus className="h-3.5 w-3.5" />
        )}
        {saving === connectAction ? "Opslaan…" : connected ? "Verbonden" : "Verbinden"}
      </Button>
      {connected ? (
        <Button
          aria-disabled={blocked}
          aria-label={poolLabel}
          className={cn(buttonClass, inPool && "border border-primary/20")}
          name="action"
          size="sm"
          title={poolLabel}
          type="submit"
          value={poolAction}
          variant={inPool ? "soft" : "outline"}
        >
          {inPool ? (
            <BookmarkCheck className="h-3.5 w-3.5" />
          ) : (
            <BookmarkPlus className="h-3.5 w-3.5" />
          )}
          {saving === poolAction ? "Opslaan…" : inPool ? "In poule" : "Naar poule"}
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
