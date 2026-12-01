import { PluginOption, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";

// Keep HUD output compatible with existing tooling (sign.js, pack) which expects ./build
const outDir = "build";

const getDefinitionTemplate = (variable: string, content: string) => {
  return `export const ${variable} = ${content} as const;`;
};

const updateDefinitionFile = async ({
  filePath,
  content,
}: {
  filePath: string;
  content?: string;
}) => {
  const fileContent =
    content || (await fs.promises.readFile(filePath, "utf-8"));
  const fileName = filePath.endsWith("panel.json") ? "panel.ts" : "keybinds.ts";

  try {
    const json = JSON.parse(fileContent);
    const variableName = filePath.endsWith("panel.json")
      ? "panelDefinition"
      : "keybindDefinition";
    const outDir = path.join(".", "src", "API", "contexts");
    try {
      fs.mkdirSync(outDir, { recursive: true });
    } catch {}
    fs.writeFileSync(
      path.join(outDir, fileName),
      getDefinitionTemplate(variableName, JSON.stringify(json, null, 2))
    );
  } catch (e) {
    console.error(`Updating ${fileName} failed:`);
    console.log(e);
  }
};

const settingsAndKeybindsPlugin = () => {
  return {
    name: "settingsAndKeybinds",
    enforce: "post",
    // HMR
    async handleHotUpdate({ file, read }) {
      if (file.endsWith("panel.json") || file.endsWith("keybinds.json")) {
        console.debug(
          `[vite][${path.basename(file)}] Rebuilding type definitions...`
        );
        const content = await read();

        await updateDefinitionFile({ filePath: file, content });
      }
    },
  } satisfies PluginOption;
};

export default defineConfig(async ({ mode }) => {
  // If this HUD doesn't have API contexts, this is a no-op.
  try {
    await updateDefinitionFile({
      filePath: path.join(".", "public", "panel.json"),
    });
    await updateDefinitionFile({
      filePath: path.join(".", "public", "keybinds.json"),
    });
  } catch {}

  return {
    plugins: [react(), settingsAndKeybindsPlugin()],
    build: {
      outDir,
    },
    base: mode === "development" ? "/dev/" : "./",
    server: {
      open: "http://localhost:3500/dev/",
      host: "localhost",
      port: 3500,
    },
  };
});
