// Sentry client-side initialization for Baron Pit.
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,

  // No session replay: Baron Pit does not need it, and replay is the
  // highest-PII-risk Sentry feature. Errors + performance only.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,

  sendDefaultPii: false,
});

// Required by @sentry/nextjs for client-side navigation instrumentation.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
