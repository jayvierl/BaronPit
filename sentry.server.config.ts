// Sentry server-side initialization for Baron Pit.
// DSN comes from the SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN env vars — if no DSN
// is set (local dev, previews without the var), Sentry stays inert.
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Capture 10% of transactions for performance monitoring; errors are
  // always captured. Raise once traffic justifies the event volume.
  tracesSampleRate: 0.1,

  // PII scrubbing: do not send default PII (no user IPs, no request headers
  // or cookies beyond what Sentry needs), and strip auth-shaped fields if
  // they ever appear in event data.
  sendDefaultPii: false,
  beforeSend(event) {
    if (event.request) {
      delete event.request.cookies;
      if (event.request.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
      }
    }
    if (event.user) {
      delete event.user.email;
      delete event.user.ip_address;
    }
    return event;
  },
});
