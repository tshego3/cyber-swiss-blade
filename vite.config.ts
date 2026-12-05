import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { buildEntry } from './src/modules/docs/entry';

// The build uses relative URLs, so the same files work at any path:
// https://<user>.github.io/cyber-swiss-blade/ and https://blade.eoifilms.co.za/.
const BUILD_BASE = './';
const DEV_BASE = '/cyber-swiss-blade/';
const SERVICE_WORKER = 'sw.js';

const DOCS_ARTICLES = 'src/modules/docs/articles';

// LiteRT.js loads its runtime by file name from one directory, so the files keep their names.
// The model worker imports each script as an ES module (see src/modules/ai/models.worker.ts).
// The SDKs never ask for the threaded or JSPI builds, so those are left out.
const LITERT_SOURCE = 'node_modules/@litertjs/core/wasm';
const LITERT_OUTPUT = 'litert';
const LITERT_RUNTIMES = ['litert_wasm_internal', 'litert_wasm_compat_internal'];

// Files at or above this size (the model runtimes) are cached on first use, not at install.
const LAZY_CACHE_MIN_BYTES = 2_000_000;

function docsImageOrigins(): string[] {
  const origins = new Set<string>();
  for (const file of readdirSync(DOCS_ARTICLES).filter((name) => name.endsWith('.md'))) {
    for (const match of readFileSync(join(DOCS_ARTICLES, file), 'utf8').matchAll(/!\[[^\]]*\]\((https:\/\/[^)\s]+)/g)) {
      origins.add(new URL(match[1] ?? '').origin);
    }
  }
  return [...origins].sort();
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // WebKit (Safari) gives every <select> an internal style="text-overflow:inherit" attribute and
  // reports it as a CSP violation. Allow only that exact value; all other inline styles stay blocked.
  "style-src-attr 'unsafe-hashes' 'sha256-3oFxofzq3N//6J8H86e9ul4WT2OkJrtonB66gn/TLJw='",
  ["img-src 'self' data: blob:", ...docsImageOrigins()].join(' '),
  "media-src 'self' blob:",
  // The Vibrations playlist plays in the YouTube player (privacy-enhanced mode).
  "frame-src https://www.youtube-nocookie.com",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function listFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)));
}

function precachePlugin(): Plugin {
  let publicDir = '';
  return {
    name: 'csb-precache',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`);
    },
    generateBundle(_options, bundle) {
      const worker = bundle[SERVICE_WORKER];
      if (!worker || worker.type !== 'chunk') {
        this.error(`${SERVICE_WORKER} was not emitted`);
      }
      const hash = createHash('sha256').update(worker.code);
      const sizes = new Map<string, number>();
      const bundled = Object.values(bundle).filter((file) => file.fileName !== SERVICE_WORKER);
      for (const file of bundled) {
        const content = file.type === 'chunk' ? file.code : file.source;
        hash.update(file.fileName).update(content);
        sizes.set(file.fileName, typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength);
      }
      for (const file of listFiles(publicDir)) {
        hash.update(file).update(readFileSync(join(publicDir, file)));
        sizes.set(file, statSync(join(publicDir, file)).size);
      }
      const names = [...sizes.keys()].sort();
      const isLazy = (name: string): boolean => (sizes.get(name) ?? 0) >= LAZY_CACHE_MIN_BYTES;
      const manifest = {
        version: hash.digest('hex').slice(0, 12),
        files: ['./', ...names.filter((name) => !isLazy(name)).map((name) => `./${name}`)],
        lazy: names.filter(isLazy).map((name) => `./${name}`),
      };
      worker.code = `const CSB_MANIFEST = ${JSON.stringify(manifest)};\n${worker.code}`;
    },
  };
}

function litertRuntimeFiles(): Map<string, Buffer | string> {
  const files = new Map<string, Buffer | string>();
  for (const name of LITERT_RUNTIMES) {
    const script = readFileSync(join(LITERT_SOURCE, `${name}.js`), 'utf8');
    files.set(`${name}.mjs`, `${script}\nexport default ModuleFactory;\n`);
    files.set(`${name}.wasm`, readFileSync(join(LITERT_SOURCE, `${name}.wasm`)));
  }
  return files;
}

// The file names are fixed, so a content hash in the folder keeps the service worker's lazy cache from
// serving an old runtime after a @litertjs/core upgrade. The app reads the folder from import.meta.env.
function litertRuntimePlugin(): Plugin {
  const files = litertRuntimeFiles();
  const hash = createHash('sha256');
  for (const [name, source] of files) hash.update(name).update(source);
  const folder = `${LITERT_OUTPUT}/${hash.digest('hex').slice(0, 12)}/`;
  let isBuild = false;
  return {
    name: 'csb-litert-runtime',
    config() {
      return { define: { 'import.meta.env.CSB_LITERT_PATH': JSON.stringify(folder) } };
    },
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(`${DEV_BASE}${folder}`, (request, response, next) => {
        const name = basename(new URL(request.url ?? '', 'http://localhost').pathname);
        const source = files.get(name);
        if (source === undefined) return next();
        response.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        response.end(source);
      });
    },
    buildStart() {
      if (!isBuild) return;
      for (const [name, source] of files) {
        this.emitFile({ type: 'asset', fileName: `${folder}${name}`, source });
      }
    },
  };
}

const DOCS_META_QUERY = '?meta';

function docsIndexPlugin(): Plugin {
  return {
    name: 'csb-docs-index',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith(`.md${DOCS_META_QUERY}`)) return null;
      const file = id.slice(0, -DOCS_META_QUERY.length);
      this.addWatchFile(file);
      const entry = buildEntry(basename(file, '.md'), readFileSync(file, 'utf8'));
      return `export default ${JSON.stringify(entry)};`;
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? BUILD_BASE : DEV_BASE,
  plugins: [docsIndexPlugin(), litertRuntimePlugin(), precachePlugin()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // The model packages load their WebAssembly next to their own files; pre-bundling would move them.
    exclude: ['@desert-ant-labs/clear', '@desert-ant-labs/emo', '@desert-ant-labs/redact', '@desert-ant-labs/uhm', '@desert-ant-labs/voz', '@desert-ant-labs/core', '@litertjs/core', 'onnxruntime-web', '@wllama/wllama'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      input: { app: 'index.html', sw: 'src/sw.ts' },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'sw' ? SERVICE_WORKER : 'assets/[name]-[hash].js'),
      },
    },
  },
}));
