import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, createLogger } from "vite";
import { getSpicetifyDir } from "./scripts/spicetifyDir.js";

const FILE_NAME = "Basify.js";

const customLogger = createLogger();
const loggerWarn = customLogger.warn;

customLogger.warn = (msg, options) => {
  if (msg.includes("build.outDir must not be the same directory")) return;
  loggerWarn(msg, options);
};

// Copies the finished build into Spicetify's Extensions folder. Skipped when Spicetify isn't installed.
function copyToSpicetify() {
  return {
    name: "copy-to-spicetify",
    apply: "build",
    writeBundle({ dir }) {
      const spicetifyDir = getSpicetifyDir();
      if (!existsSync(spicetifyDir)) {
        customLogger.info(`Spicetify folder not found, skipped copy: ${spicetifyDir}`);
        return;
      }

      const target = join(spicetifyDir, "Extensions", FILE_NAME);
      mkdirSync(join(spicetifyDir, "Extensions"), { recursive: true });
      copyFileSync(join(dir, FILE_NAME), target);
      customLogger.info(`Copied to ${target}`);
    },
  };
}

export default defineConfig({
  customLogger,
  plugins: [copyToSpicetify()],
  build: {
    lib: {
      entry: "src/index.js",
      formats: ["iife"],
      name: "Basify",
      fileName: () => FILE_NAME,
    },
    outDir: ".",
    emptyOutDir: false,
    minify: false,
    rollupOptions: {
      external: ["react", "react-dom"],
      output: {
        globals: {
          react: "Spicetify.React",
          "react-dom": "Spicetify.ReactDOM",
        },
      },
    },
  },
});
