"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent, type ReactNode } from "react";
import { itemDirectoryFilters, itemDirectoryHref } from "@/lib/item-navigation";
import styles from "./items.module.css";

export function ItemDirectory({ fields, children }: { fields: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const filters = itemDirectoryFilters({ q: data.get("q"), scope: data.get("scope") });
    startTransition(() => router.push(itemDirectoryHref(filters)));
  }

  return <>
    <form action="/items" method="get" role="search" aria-label="Filter items" className={styles.filters} onSubmit={apply}>
      {fields}
    </form>
    <span role="status" className="meta">{pending ? "Updating items…" : ""}</span>
    <div aria-busy={pending} inert={pending} className={pending ? styles.pendingResults : undefined}>{children}</div>
  </>;
}
