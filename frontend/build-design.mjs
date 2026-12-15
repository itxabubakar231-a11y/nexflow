// Separate review-only build. Vite's normal entry is always index.html.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const studio = process.argv.includes('--studio');
const nexus = process.argv.includes('--nexus');
const intelligence = process.argv.includes('--intelligence');
const result = await build({
  configFile: false,
  envDir: false,
  envPrefix: 'OFFLINE_DESIGN_',
  plugins: [react(), tailwind()],
  build: {
    write: false,
    assetsInlineLimit: 1_000_000,
    modulePreload: false,
    rollupOptions: {
      input: studio
        ? 'studio.html'
        : nexus
          ? 'nexus.html'
          : intelligence
            ? 'intelligence.html'
            : 'design.html',
      output: { inlineDynamicImports: true },
    },
  },
});
const file = (ext) => result.output.find((entry) => entry.fileName.endsWith(ext));
const script = file('.js').code.replace(/<\/script/gi, '<\\/script');
const css = file('.css').source;
const fontLicense = await readFile('node_modules/@fontsource-variable/geist/LICENSE', 'utf8');
const page = file('.html')
  .source.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/, '')
  .replace(/<link[^>]+stylesheet[^>]+>/, () => '<style>' + css + '</style>')
  .replace('</head>', () => '<!-- Geist\n' + fontLicense + ' -->\n</head>')
  .replace('</body>', () => '<script type="module">' + script + '</script></body>');
if (/<(?:script|link) [^>]*(?:src|href)="[./]/.test(page)) throw Error('Unexpected external asset');
await mkdir('dist-review', { recursive: true });
await writeFile(
  studio
    ? 'dist-review/NexFlow-Workflow-Studio.html'
    : nexus
      ? 'dist-review/NexFlow-Business-Nexus.html'
      : intelligence
        ? 'dist-review/NexFlow-Intelligence.html'
        : 'dist-review/NexFlow-Design-Preview.html',
  page
);
