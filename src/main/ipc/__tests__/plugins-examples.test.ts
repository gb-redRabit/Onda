import { describe, it, expect } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import vm from 'node:vm';
import { installPluginFromDir, listPluginExamples } from '../plugins/plugins-examples';
import { isPluginUiSlot } from '../../../shared/plugin-ui-slots';

async function makeExample(dir: string, id: string): Promise<void> {
  await mkdir(join(dir, id), { recursive: true });
  await writeFile(
    join(dir, id, 'manifest.json'),
    JSON.stringify({
      name: 'Demo Plugin',
      version: '1.0.0',
      description: 'demo',
      entry: 'index.js',
      permissions: { notifications: true, network: { allow: ['https://api.example/*'] } },
      hooks: ['track:play']
    })
  );
  await writeFile(join(dir, id, 'index.js'), 'api.log.info("demo");');
}

describe('plugins-examples', () => {
  it('lists the bundled examples', async () => {
    const examples = await mkdtemp(join(tmpdir(), 'onda-examples-'));
    try {
      await makeExample(examples, 'demo');
      await mkdir(join(examples, 'not-a-plugin'));
      await writeFile(join(examples, 'README.md'), 'not a plugin');

      await mkdir(join(examples, 'bad-manifest'));
      await writeFile(join(examples, 'bad-manifest', 'manifest.json'), '{"name":"x"}');

      await mkdir(join(examples, 'huge-manifest'));
      await writeFile(
        join(examples, 'huge-manifest', 'manifest.json'),
        JSON.stringify({
          name: 'Huge',
          version: '1.0.0',
          entry: 'index.js',
          description: 'x'.repeat(70 * 1024)
        })
      );

      await mkdir(join(examples, 'escaping'));
      await writeFile(
        join(examples, 'escaping', 'manifest.json'),
        JSON.stringify({ name: 'Escape', version: '1.0.0', entry: '../outside.js' })
      );

      const list = await listPluginExamples(examples);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        id: 'demo',
        name: 'Demo Plugin',
        version: '1.0.0',
        description: 'demo',
        permissions: { notifications: true, network: { allow: ['https://api.example/*'] } },
        hooks: ['track:play']
      });
    } finally {
      await rm(examples, { recursive: true, force: true });
    }
  });

  it('is a no-op listing a missing directory', async () => {
    await expect(listPluginExamples(join(tmpdir(), 'onda-no-such-examples'))).resolves.toEqual([]);
  });

  it('installs an example into the plugins directory', async () => {
    const examples = await mkdtemp(join(tmpdir(), 'onda-examples-'));
    const dest = await mkdtemp(join(tmpdir(), 'onda-plugins-'));
    try {
      await makeExample(examples, 'demo');
      const result = await installPluginFromDir(join(examples, 'demo'), dest, 'demo');

      expect(result.success).toBe(true);
      expect(result.installed).toMatchObject({
        id: 'demo',
        name: 'Demo Plugin',
        enabled: false,
        capabilityHash: expect.stringMatching(/^[a-f0-9]{64}$/)
      });
      await expect(readFile(join(dest, 'demo', 'index.js'), 'utf-8')).resolves.toContain('demo');
    } finally {
      await rm(examples, { recursive: true, force: true });
      await rm(dest, { recursive: true, force: true });
    }
  });

  it('rejects an invalid or missing example', async () => {
    const dest = await mkdtemp(join(tmpdir(), 'onda-plugins-'));
    try {
      await expect(installPluginFromDir(join(dest, 'nope'), dest, 'nope')).resolves.toMatchObject({
        success: false
      });
      await expect(installPluginFromDir(dest, dest, 'Bad Id')).resolves.toMatchObject({
        success: false,
        error: 'Invalid plugin id'
      });
    } finally {
      await rm(dest, { recursive: true, force: true });
    }
  });

  it('rejects a directory entry', async () => {
    const examples = await mkdtemp(join(tmpdir(), 'onda-examples-'));
    const dest = await mkdtemp(join(tmpdir(), 'onda-plugins-'));
    try {
      await mkdir(join(examples, 'dir-entry'));
      await mkdir(join(examples, 'dir-entry', 'sub.js'));
      await writeFile(
        join(examples, 'dir-entry', 'manifest.json'),
        JSON.stringify({ name: 'Dir', version: '1.0.0', entry: 'sub.js' })
      );
      await expect(
        installPluginFromDir(join(examples, 'dir-entry'), dest, 'dir-entry')
      ).resolves.toMatchObject({ success: false, error: 'Entry file missing' });

      await mkdir(join(examples, 'missing-entry'));
      await writeFile(
        join(examples, 'missing-entry', 'manifest.json'),
        JSON.stringify({ name: 'Missing', version: '1.0.0', entry: 'gone.js' })
      );
      await expect(
        installPluginFromDir(join(examples, 'missing-entry'), dest, 'missing-entry')
      ).resolves.toMatchObject({ success: false, error: 'Entry file missing' });
    } finally {
      await rm(examples, { recursive: true, force: true });
      await rm(dest, { recursive: true, force: true });
    }
  });

  it('every bundled example parses and declares only host-known slots', async () => {
    const examples = await listPluginExamples(
      resolve(__dirname, '../../../../resources/plugins-examples')
    );
    const ids = examples.map((e) => e.id).sort();
    expect(ids).toEqual(expect.arrayContaining(['hello', 'triangle', 'progress-slot']));
    for (const example of examples) {
      for (const slot of example.uiSlots ?? []) {
        expect(isPluginUiSlot(slot)).toBe(true);
        expect(example.permissions.visual).toBe(true);
      }
    }
    expect(examples.find((e) => e.id === 'progress-slot')?.uiSlots).toEqual(['audio-view']);
  });

  it('ships the documented example set, all with a valid entry file', async () => {
    const dir = resolve(__dirname, '../../../../resources/plugins-examples');
    const examples = await listPluginExamples(dir);
    expect(examples.map((e) => e.id).sort()).toEqual([
      'auto-fade',
      'focus-mode',
      'hello',
      'listen-history',
      'metadata-lookup',
      'note-readout',
      'progress-slot',
      'sleep-timer',
      'smart-queue',
      'track-actions',
      'triangle',
      'vu-meter'
    ]);
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const code = await readFile(join(dir, entry.name, 'index.js'), 'utf-8');
      // Błąd składni w przykładzie ujawniłby się dopiero, gdy użytkownik go zainstaluje.
      expect(() => new vm.Script(code, { filename: `${entry.name}/index.js` })).not.toThrow();
      // console.log z workera nigdy nie dociera do aplikacji — zakładka Logs używa api.log.
      expect(code).not.toMatch(/console\s*\.\s*log/);
      expect(code).toContain('api.');
    }
  });

  it('declares the permissions and slots used by every example', async () => {
    const dir = resolve(__dirname, '../../../../resources/plugins-examples');
    const knownHooks = new Set([
      'app:start',
      'app:stop',
      'track:play',
      'track:timeupdate',
      'track:end',
      'track:queued',
      'library:scan',
      'download:start',
      'download:complete',
      'download:error'
    ]);
    const layoutVariants: Record<string, string[]> = {
      cover: ['triangle', 'circle', 'diamond', 'hexagon', 'flip-x']
    };
    for (const example of await listPluginExamples(dir)) {
      const manifest = JSON.parse(
        await readFile(join(dir, example.id, 'manifest.json'), 'utf-8')
      ) as {
        entry: string;
        permissions?: Record<string, unknown>;
        hooks?: string[];
        uiSlots?: string[];
        layoutElements?: Array<{ element: string; variant: string }>;
        settings?: Array<{ key: string }>;
      };
      const code = await readFile(join(dir, example.id, manifest.entry), 'utf-8');
      const perms = manifest.permissions ?? {};
      if (/api\.storage\./.test(code)) expect(perms.storage).toBe(true);
      if (/api\.notify\(/.test(code)) expect(perms.notifications).toBe(true);
      if (/api\.visual\(|api\.ui\.(set|clear)\(|api\.query\(['"]player:spectrum['"]/.test(code)) {
        expect(perms.visual).toBe(true);
      }
      if (/api\.action\(['"](player|track):/.test(code)) expect(perms.player).toBe(true);
      if (/api\.fetch\(/.test(code)) {
        expect(Array.isArray((perms.network as { allow?: unknown })?.allow)).toBe(true);
      }

      for (const hook of manifest.hooks ?? []) {
        expect(knownHooks.has(hook)).toBe(true);
        // Manifest obiecuje użytkownikowi, jakich zdarzeń słucha wtyczka;
        // deklaracja bez `api.on` to nadmiarowa zgoda i wprowadza w błąd.
        expect(new RegExp(`api\\.on\\(\\s*['"]${hook}['"]`).test(code)).toBe(true);
      }
      for (const slot of manifest.uiSlots ?? []) {
        expect(isPluginUiSlot(slot)).toBe(true);
      }
      for (const layout of manifest.layoutElements ?? []) {
        expect(layoutVariants[layout.element] ?? []).toContain(layout.variant);
      }
      const declaredSettings = new Set((manifest.settings ?? []).map((field) => field.key));
      for (const match of code.matchAll(/api\.settings\.(?:get|set)\(['"]([^'"]+)/g)) {
        expect(declaredSettings.has(match[1])).toBe(true);
      }
      for (const match of code.matchAll(/location:\s*['"]([^'"]+)/g)) {
        expect(['audio-view', 'track-menu']).toContain(match[1]);
      }
    }
  });

  it('keeps the network allowlist of examples limited to what they document', async () => {
    const dir = resolve(__dirname, '../../../../resources/plugins-examples');
    const examples = await listPluginExamples(dir);
    const withNetwork = examples
      .filter((example) => (example.permissions.network?.allow ?? []).length > 0)
      .map((example) => example.id)
      .sort();
    // Tylko dwa przykłady typu lookup komunikują się z siecią, oba przez HTTPS.
    expect(withNetwork).toEqual(['hello', 'metadata-lookup']);
    for (const example of examples) {
      for (const pattern of example.permissions.network?.allow ?? []) {
        expect(pattern.startsWith('https://')).toBe(true);
        expect(pattern.endsWith('/*')).toBe(true);
      }
    }
  });
});
