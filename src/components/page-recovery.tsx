"use client";

export function RetryPage() {
  return <button type="button" className="btn small" onClick={() => window.location.reload()}>Try again</button>;
}

export function SessionRecovery({title}: {title: string}) {
  return <section className="empty">
    <h1 className="page-title">{title}</h1>
    <p role="status">We couldn’t check your session. Try this page again in a moment.</p>
    <RetryPage/>
  </section>;
}
