import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./drizzle",
  schema: "./worker/schema.mts",
  dialect: "sqlite",
});
