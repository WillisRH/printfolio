import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Use a pre-existing toolchain when working offline.
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const base = resolve(process.env.TOOL_ROOT || '.', 'package.json');
const requireTool = createRequire(base);
const { build, dev } = await import(pathToFileURL(requireTool.resolve('astro')));
const options = { devToolbar: { enabled: false }, build: { inlineStylesheets: 'always' } };

if (process.env.TOOL_ROOT) {
  options.vite = {
    ssr: { noExternal: true },
    plugins: [{
      name: 'use-local-astro',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'cookie' || /^(astro|@astrojs)\//.test(id)) return requireTool.resolve(id);
      }
    }]
  };
}

if (process.argv[2] === 'dev') await dev(options);
else await build(options);



