"use client";

import { Fragment, useState } from "react";

export interface SteadyListItem {
  id: string;
  node: React.ReactNode;
}

/** Nieuwe inhoud op de oude plek; wie van de pagina schuift, blijft nog staan. */
function keepPlaces(shown: SteadyListItem[], next: SteadyListItem[]): SteadyListItem[] {
  const updated = new Map(next.map((item) => [item.id, item]));
  return shown.map((item) => updated.get(item.id) ?? item);
}

/**
 * Houdt kaarten op hun plek zolang dezelfde lijst openstaat. Een nieuwe
 * connectie hoort bovenaan, maar de kaart mag tijdens het tikken niet onder je
 * vinger wegspringen. Geef de zoekopdracht als `key` mee: een andere
 * zoekopdracht, verversen of terugkomen toont meteen de nieuwe volgorde.
 */
export function SteadyList({ items }: { items: SteadyListItem[] }) {
  const [received, setReceived] = useState(items);
  const [shown, setShown] = useState(items);
  if (received !== items) {
    setReceived(items);
    setShown(keepPlaces(shown, items));
  }

  return shown.map((item) => <Fragment key={item.id}>{item.node}</Fragment>);
}
