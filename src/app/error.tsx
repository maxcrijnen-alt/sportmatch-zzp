"use client";

import { Button } from "@/components/ui/button";

export default function PageError() {
  return (
    <main className="mx-auto my-auto max-w-md space-y-4 p-6">
      <h1 className="text-xl font-semibold">Pagina tijdelijk niet beschikbaar</h1>
      <p role="alert">
        We konden de gegevens niet laden. Controleer je verbinding en probeer
        het opnieuw.
      </p>
      <Button onClick={() => window.location.reload()}>Opnieuw proberen</Button>
    </main>
  );
}
