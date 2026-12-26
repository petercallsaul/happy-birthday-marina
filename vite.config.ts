import { defineConfig } from "vite";

export default defineConfig({
  base: "/happy-birthday-marina/",
  build: {
    target: "es2022",
    sourcemap: false,
    outDir: "dist",
    assetsDir: "assets",
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) {
            return "vendor-three";
          }
          if (id.includes("node_modules/gsap") || id.includes("node_modules/lenis")) {
            return "vendor-motion";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
