"use client";

import { useEffect } from "react";
import { WardEmptyState } from "@/components/ward-mascot";
import { reportClientError } from "@/lib/report-error";

export default function PageError({ error, retry }: { error?: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    if (error) reportClientError(error);
  }, [error]);
  return <section data-page-unavailable>
    <WardEmptyState page text="This page couldn’t load." action={
      <button type="button" className="btn small" onClick={retry}>Try again</button>
    }/>
  </section>;
}
