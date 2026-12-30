/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import claudeMd from '../CLAUDE.md?raw';
import npmrc from '../.npmrc?raw';
import playwrightConfigSource from '../playwright.config.ts?raw';
import viteConfigSource from '../vite.config.ts?raw';
import pkg from '../package.json';
import lock from '../package-lock.json';
import config from '../vite.config';

const approvedDevDependencies = {
  '@fontsource-variable/inter': '5.3.2',
  '@playwright/test': '1.66.1',
  jsdom: '31.3.0',
  typescript: '7.1.2',
  vite: '8.4.5',
  vitest: '5.1.2',
};

const sources = import.meta.glob<string>(['../src/**/*.{ts,tsx,mts,js,mjs}', '../public/**/*.{js,mjs}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const UNSAFE_APIS: readonly RegExp[] = [
  /\b(?:innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe|parseHTMLUnsafe|createContextualFragment|DOMParser|srcdoc)\b/,
  /\bdocument\s*(?:\.\s*write(?:ln)?\b|\[)/,
  /\bsetAttribute\s*\(\s*['"`](?:on|style)/i,
  /\beval\b/,
  /\bFunction\s*\(/,
  /\bset(?:Timeout|Interval)\s*\(\s*['"`]/,
];

function unsafeApis(source: string): string[] {
  return UNSAFE_APIS.flatMap((pattern) => pattern.exec(source)?.[0] ?? []);
}

/** What stops a core file from being pure: imports from outside the folder, or page globals. */
function coreBreaches(source: string): string[] {
  const specifiers = [...source.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1] ?? '');
  const outside = specifiers.filter((specifier) => !/^\.\/(?!.*\.\.)/.test(specifier));
  const globals = source.match(/\b(?:document|window|localStorage|sessionStorage|navigator|fetch)\b/g) ?? [];
  return [...outside, ...globals];
}

describe('dependencies', () => {
  it('declares exactly the six approved versions', () => {
    expect(pkg.devDependencies).toEqual(approvedDevDependencies);
  });

  it('has no runtime dependencies', () => {
    expect(pkg).not.toHaveProperty('dependencies');
    expect(pkg).not.toHaveProperty('optionalDependencies');
  });

  it('has no install lifecycle scripts', () => {
    for (const name of ['preinstall', 'install', 'postinstall', 'prepare']) {
      expect(pkg.scripts).not.toHaveProperty(name);
    }
  });

  it('keeps the npm safety settings', () => {
    expect(npmrc.trim().split('\n')).toEqual(['save-exact=true', 'min-release-age=7', 'ignore-scripts=true']);
  });

  it('has a lockfile that records the same exact versions', () => {
    const root = lock.packages[''] as { devDependencies?: Record<string, string> };
    expect(root.devDependencies).toEqual(approvedDevDependencies);
  });

  it('resolves every locked package from the npm registry with a sha512 integrity hash', () => {
    const entries = Object.entries(lock.packages as Record<string, { resolved?: string; integrity?: string }>).filter(
      ([path]) => path !== '',
    );
    expect(entries.length).toBeGreaterThan(6);
    for (const [path, entry] of entries) {
      expect(entry.resolved, path).toMatch(/^https:\/\/registry\.npmjs\.org\//);
      expect(entry.integrity, path).toMatch(/^sha512-/);
    }
  });
});

describe('local servers', () => {
  it('binds the dev and preview servers to localhost', () => {
    expect(config.server?.host).toBe('localhost');
    expect(config.preview?.host).toBe('localhost');
  });

  it('never exposes a server from a script or config file', () => {
    for (const text of [...Object.values(pkg.scripts), viteConfigSource, playwrightConfigSource]) {
      expect(text).not.toMatch(/--host|0\.0\.0\.0/);
    }
  });
});

describe('build', () => {
  it('never inlines files as data: URLs, which the content security policy blocks', () => {
    expect(config.build?.assetsInlineLimit).toBe(0);
  });
});

describe('CLAUDE.md (AC1)', () => {
  it('names the stack', () => {
    for (const name of ['TypeScript', 'Vite', 'Vitest', 'Playwright']) {
      expect(claudeMd).toContain(name);
    }
  });

  it('lists every npm script', () => {
    for (const name of Object.keys(pkg.scripts)) {
      expect(claudeMd).toContain(name === 'test' ? '`npm test`' : `\`npm run ${name}\``);
    }
  });
});

describe('source rules', () => {
  it('uses no unsafe page or code APIs in src/ or public/', () => {
    expect(Object.keys(sources)).toContain('../src/main.ts');
    expect(Object.keys(sources)).toContain('../public/theme-init.js');
    for (const [path, source] of Object.entries(sources)) {
      expect(unsafeApis(source), path).toEqual([]);
    }
  });

  it('keeps src/core/ free of outside imports and page globals', () => {
    for (const [path, source] of Object.entries(sources)) {
      if (path.startsWith('../src/core/')) expect(coreBreaches(source), path).toEqual([]);
    }
  });

  it.each([
    'el.innerHTML = x',
    'el.outerHTML = x',
    "el.insertAdjacentHTML('beforeend', x)",
    'document.write(x)',
    'eval(x)',
    'new Function(x)',
    'Function(x)',
    'el.setHTMLUnsafe(x)',
    'Document.parseHTMLUnsafe(x)',
    'range.createContextualFragment(x)',
    'new DOMParser()',
    'frame.srcdoc = x',
    "document['write'](x)",
    "el.setAttribute('onclick', x)",
    "el.setAttribute('style', x)",
    "setTimeout('run()', 1)",
  ])('detects the unsafe call %s', (source) => {
    expect(unsafeApis(source)).toHaveLength(1);
  });

  it.each([
    "import { x } from '../storage'",
    "import '../style.css'",
    "import x from 'jsdom'",
    "export { x } from './../main'",
    "const x = await import('../main')",
    'document.title',
    'window.name',
    'localStorage.clear()',
    'sessionStorage.clear()',
    'navigator.language',
    'fetch(x)',
  ])('detects the core breach %s', (source) => {
    expect(coreBreaches(source)).toHaveLength(1);
  });

  it('allows imports inside core and callbacks in timers', () => {
    expect(coreBreaches("import { x } from './grid'")).toEqual([]);
    expect(unsafeApis('setTimeout(() => run(), 1)')).toEqual([]);
  });
});
