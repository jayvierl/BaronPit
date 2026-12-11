// next.config.ts substitutes this module for the server-only pg driver in browser bundles.
export class Pool {
  constructor() {
    throw new Error("pg is not available in the browser");
  }
}
const pg = { Pool };
export default pg;
