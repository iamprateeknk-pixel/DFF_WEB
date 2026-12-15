import { defineConfig } from "@medusajs/framework/utils";

/**
 * Medusa v2 Phase 0 PoC Configuration (D09)
 * Single-company modular monolith: uses Medusa native core modules and registers
 * DFF custom domains as supported extensions without modifying framework internals.
 */
export default defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    http: {
      storeCors: process.env.STORE_CORS ?? "http://localhost:3000",
      adminCors: process.env.ADMIN_CORS ?? "http://localhost:5173,http://localhost:9000",
      authCors: process.env.AUTH_CORS ?? "http://localhost:3000,http://localhost:5173",
      jwtSecret: process.env.JWT_SECRET ?? "supersecret-local-dev-only",
      cookieSecret: process.env.COOKIE_SECRET ?? "supersecret-local-dev-only",
    },
  },
  admin: {
    // DFF uses its own dedicated React/Vite internal admin (apps/admin)
    disable: true,
  },
  modules: [
    // Custom DFF extension modules will be registered here progressively in Phases 2-7:
    // cms, gifting, fulfillment, taxation, crm, loyalty, omnichannel
  ],
});
