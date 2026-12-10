// Browser stand-in for the Node-only `pg` driver. next.config.ts aliases
// `pg` to this module for browser bundles only (Turbopack resolveAlias +
// webpack alias): db.ts is reachable from client components for shared
// helpers, but the pg code path in db-driver.ts only ever executes on the
// server. If that invariant is ever broken, fail loudly instead of silently.
export class Pool {
  constructor() {
    throw new Error("pg is not available in the browser");
  }
}
export default { Pool };
