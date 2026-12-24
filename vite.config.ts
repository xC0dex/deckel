import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const FIXED = ['manifest.webmanifest', 'manifest.chromium.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png'];
const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/**
 * Steckt Programm und Gestaltung in die Seite selbst. Cloudflare verteilt eine neue Version nicht überall
 * gleichzeitig: Getrennte Dateien fehlten kurz, und Besucher sahen eine Seite ohne Gestaltung.
 * Dazu gehören sw.js mit der Liste aller Dateien und die Prüfsummen, mit denen die CSP genau diesen Inhalt erlaubt.
 */
function onePage(): Plugin {
  let page = '';
  let headers = '';
  return {
    name: 'deckel-one-page',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const html = bundle['index.html'];
        const [script, ...moreScripts] = Object.values(bundle).filter((file) => file.type === 'chunk');
        const [style, ...moreStyles] = Object.values(bundle).filter((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
        if (html?.type !== 'asset' || !script || style?.type !== 'asset' || moreScripts.length || moreStyles.length) {
          throw new Error('Erwartet genau eine Seite, ein Programm und eine Gestaltung.');
        }
        const code = script.code.trim().replaceAll('</script', '<\\/script');
        const css = String(style.source).trim();
        headers = readFileSync('public/_headers', 'utf8').replace("default-src 'self'", `default-src 'self'; script-src 'self' ${sha256(code)}; style-src 'self' ${sha256(css)}`);

        const template = readFileSync('src/app/sw.js', 'utf8');
        const hash = createHash('sha256');
        for (const file of FIXED) hash.update(readFileSync(`public/${file}`));
        for (const part of [headers, String(html.source), template]) hash.update(part);
        const version = hash.digest('hex').slice(0, 12);

        page = String(html.source)
          .replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${code}</script>`)
          .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
          .replace('<title>', () => `<meta name="version" content="${version}">\n<title>`);
        if (!page.includes(code) || !page.includes(css) || !page.includes(version)) throw new Error('Einbetten hat nicht geklappt.');
        html.source = page;
        delete bundle[script.fileName];
        delete bundle[style.fileName];
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template.replace('__VERSION__', version).replace("['__FILES__']", JSON.stringify(FIXED.map((file) => `/${file}`))),
        });
      },
    },
    writeBundle() {
      writeFileSync('dist/_headers', headers);
      // Gruppen liegen unter /g. Als echte Datei, damit alles andere Unbekannte ehrlich 404 liefert.
      writeFileSync('dist/g.html', page);
    },
  };
}

/** Zählt mit jedem Commit hoch, ohne dass jemand daran denken muss. */
function appVersion(): string {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  try {
    return `${git('rev-list', '--count', 'HEAD')}${git('status', '--porcelain') ? '+' : ''}`;
  } catch {
    return 'ohne Nummer';
  }
}

export default defineConfig({ plugins: [onePage()], define: { __APP_VERSION__: JSON.stringify(appVersion()) }, build: { target: 'es2022' } });
