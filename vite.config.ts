import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/wr-sr-production-chains/",
  plugins: [preact()],
});
