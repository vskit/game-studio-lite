import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// Official Web distribution, LayaEnv.version 3.3.0. Never execute an unpinned update.
const checksums = {
  "laya.core.js": "c38964551cb1a52e3640e093f6dcfc5b6a33282419f7b55bee070867be0b7249",
  "laya.webgl_2D.js": "7febeb63a37398a581da5b2d1d27dd50b48d41c752965c99e00726c991d049f2",
};

async function library(name, checksum) {
  const folder = resolve(process.env.LAYA_LIBS ?? ".tools/laya33");
  const path = resolve(folder, name);
  let data;
  let downloaded = false;
  try {
    data = await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT" || process.env.LAYA_LIBS) throw error;
    const url = `https://layaair.com/3.3/demo/libs/${name}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    data = Buffer.from(await response.arrayBuffer());
    downloaded = true;
  }
  if (createHash("sha256").update(data).digest("hex") !== checksum) {
    throw new Error(`Unexpected LayaAir library: ${name}. Set LAYA_LIBS to the pinned 3.3.0 libraries.`);
  }
  if (downloaded) {
    await mkdir(folder, { recursive: true });
    await writeFile(path, data);
  }
  return { fileName: `laya-engine/${name}`, source: data };
}

/** Only instantiated for --mode laya. Production is fully local, including engine JS. */
export async function layaLibraries() {
  const files = await Promise.all(Object.entries(checksums).map(([name, hash]) => library(name, hash)));
  return {
    name: "laya-web-runtime",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = files.find(f => request.url === `/${f.fileName}`);
        if (!file) return next();
        response.setHeader("Content-Type", "text/javascript");
        response.end(file.source);
      });
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: "asset", ...file });
    },
  };
}
