// @ts-check
import { defineConfig } from 'astro/config';
import { readdir, readFile, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Keeps the original photographs off the public site.
 *
 * Astro copies every full-size file into the build next to the WebP versions
 * it makes from it, even though no page ever points at the original: they were
 * more than half the weight of the site, and anyone could download them. This
 * deletes each one that nothing in the finished site mentions.
 */
const withoutOriginals = () => ({
  name: 'without-originals',
  hooks: {
    /** @param {{ dir: URL, logger: { info: (message: string) => void } }} options */
    'astro:build:done': async ({ dir, logger }) => {
      const root = fileURLToPath(dir);
      const files = await readdir(root, { recursive: true });
      const pages = files.filter((f) => ['.html', '.css', '.js', '.xml'].includes(extname(f)));
      const text = (await Promise.all(pages.map((f) => readFile(join(root, f), 'utf8')))).join('\n');

      const unused = files.filter(
        (f) =>
          f.startsWith('_astro/') &&
          /\.(jpe?g|png|tiff?|webp|avif)$/i.test(f) &&
          !text.includes(f.slice('_astro/'.length)),
      );
      await Promise.all(unused.map((f) => rm(join(root, f))));
      logger.info(`${unused.length} original photographs left out of the site.`);
    },
  },
});

// https://astro.build/config
export default defineConfig({
  // ─────────────────────────────────────────────────────────────
  //  YOUR SITE ADDRESS
  //  This is the ONLY line that changes if you add a custom
  //  domain later. Swap it for e.g. 'https://www.bedrofoto.com'
  //  and follow the steps in NOTES.md.
  //
  //  No "base" setting is needed: the repo is named
  //  PedPuj.github.io, so the site lives at the root of this
  //  address rather than in a subfolder.
  // ─────────────────────────────────────────────────────────────
  site: 'https://pedpuj.github.io',

  integrations: [withoutOriginals()],

  // Warms the next page on hover, so hovering a series row on /work
  // has its first frames ready by the time the click lands.
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
