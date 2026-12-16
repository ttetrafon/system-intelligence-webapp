import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'path';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';

/**
 * Turns `src/sw/sw.js` into `/sw.js`: written to `dist/` with the files of the build to cache and a version derived
 * from them; under the dev server, served with caching off.
 */
function serviceWorker(): Plugin {
  const readTemplate = () => readFileSync(resolve(import.meta.dirname, './src/sw/sw.js'), 'utf-8');
  const fill = (template: string, dev: boolean, version: string, urls: string[]) =>
    template.replace('__DEV__', String(dev)).replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(urls));
  return {
    name: 'si-service-worker',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_request, response) => {
        response.setHeader('Content-Type', 'text/javascript');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(fill(readTemplate(), true, 'dev', [])); // read on each request, so edits are picked up
      });
    },
    generateBundle: {
      order: 'post', // after index.html is in the bundle
      handler(_options, bundle) {
        const template = readTemplate();
        const files = Object.keys(bundle).filter((name) => name.startsWith('assets/')).sort();
        const html = bundle['index.html'];
        if (html?.type !== 'asset') this.error('index.html is missing from the bundle');
        const urls = ['/', ...files.map((name) => `/${name}`)];
        const version = createHash('sha256')
          .update(template + String(html.source) + urls.join())
          .digest('hex')
          .slice(0, 8);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: fill(template, false, version, urls)
        });
      }
    }
  };
}

export default defineConfig({
  plugins: [serviceWorker()],
  server: {
    // exposes the vite web-server to the local network
    // may need to open the specified port in the firewall
    host: true,
    port: 5173
  },
  build: {
    rollupOptions: {
      input: {
        // define multiple separate entry points
        // pages will be individual, not requiring the full package to open each one
        main: './index.html'
      }
    }
  },
  resolve: {
    alias: {
      'library': resolve(import.meta.dirname, './library')
    }
  },
  // Ensure CSS is handled properly for web components
  css: {
    // Disable CSS modules for web components to prevent scoping issues
    modules: {
      generateScopedName: '[name]__[local]___[hash:base64:5]',
    }
  }
});
