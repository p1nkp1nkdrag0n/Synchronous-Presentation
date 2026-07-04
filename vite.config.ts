import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  root: ".",
  server: {
    host: "0.0.0.0",
    port: 5174,
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/socket.io": {
        target: "http://127.0.0.1:3000",
        ws: true
      },
      "/files": "http://127.0.0.1:3000"
    }
  },
  build: {
    outDir: "dist/client",
    emptyOutDir: true
  }
});
