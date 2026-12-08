import { describe, expect, it } from 'vitest';
import {
  createPinnedLookup,
  isLoopbackHost,
  isNeverPublicAddress,
  isNonPublicAddress,
  privateNetworkAllowedForTarget,
  resolveNetworkTarget
} from '../network-target';

describe('network target validation', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    'fc00::1',
    'fe80::1',
    '::127.0.0.1',
    '::7f00:1',
    '::a9fe:a9fe',
    'fec0::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe'
  ])('classifies %s as non-public', (address) => {
    expect(isNonPublicAddress(address)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
    '::8.8.8.8'
  ])('allows public address %s', (address) => {
    expect(isNonPublicAddress(address)).toBe(false);
  });

  it.each([
    '127.0.0.1',
    '127.1.2.3',
    '0.0.0.0',
    '169.254.169.254',
    '::1',
    'fe80::1',
    'ff00::1',
    '::127.0.0.1',
    '::7f00:1',
    '::a9fe:a9fe',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254'
  ])('classifies %s as never-public even for a caller allowing private networks', (address) => {
    expect(isNeverPublicAddress(address)).toBe(true);
  });

  it('does not treat an IPv4-mapped public address as never-public', () => {
    expect(isNeverPublicAddress('::ffff:8.8.8.8')).toBe(false);
    expect(isNeverPublicAddress('::ffff:808:808')).toBe(false);
    expect(isNeverPublicAddress('::8.8.8.8')).toBe(false);
  });

  it.each([
    '127.0.0.1',
    '[::1]',
    'localhost',
    'app.localhost',
    '::127.0.0.1',
    '::7f00:1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1'
  ])('recognizes loopback host %s', (host) => {
    expect(isLoopbackHost(host)).toBe(true);
  });

  it.each(['8.8.8.8', '::ffff:8.8.8.8', 'example.com'])('does not treat %s as loopback', (host) => {
    expect(isLoopbackHost(host)).toBe(false);
  });

  it('refuses an IPv4-mapped loopback with private networks allowed', async () => {
    await expect(
      resolveNetworkTarget('http://[::ffff:127.0.0.1]:8080/stream', {
        allowPrivateNetwork: true,
        blockLoopback: true
      })
    ).rejects.toThrow('Loopback address is not allowed');
  });

  it.each(['192.168.1.50', '10.0.0.8', '172.16.5.5', 'fc00::1', '8.8.8.8'])(
    'does not treat RFC1918/ULA %s as never-public',
    (address) => {
      expect(isNeverPublicAddress(address)).toBe(false);
    }
  );

  it('refuses loopback and metadata even with private networks allowed', async () => {
    await expect(
      resolveNetworkTarget('http://127.0.0.1:8080/api', {
        allowPrivateNetwork: true,
        blockLoopback: true
      })
    ).rejects.toThrow('Loopback address is not allowed');
    await expect(
      resolveNetworkTarget('http://169.254.169.254/latest/meta-data/', {
        allowPrivateNetwork: true,
        blockLoopback: true
      })
    ).rejects.toThrow('Loopback address is not allowed');
  });

  it('allows a LAN address for a caller that opted into private networks', async () => {
    await expect(
      resolveNetworkTarget('http://192.168.1.50:8000/stream', {
        allowPrivateNetwork: true,
        blockLoopback: true
      })
    ).resolves.toMatchObject({ addresses: [{ address: '192.168.1.50', family: 4 }] });
  });

  it('still rejects a LAN address without the opt-in', async () => {
    await expect(
      resolveNetworkTarget('http://192.168.1.50:8000/stream', { blockLoopback: true })
    ).rejects.toThrow('Private network address is not allowed');
  });

  it('checks a rebinding hostname against the address it actually resolves to', async () => {
    const loopback = async () => [{ address: '127.0.0.1', family: 4 as const }];
    await expect(
      resolveNetworkTarget(
        'https://rebind.example/stream',
        { allowPrivateNetwork: true, blockLoopback: true },
        loopback
      )
    ).rejects.toThrow('Loopback address is not allowed');

    const metadata = async () => [{ address: '169.254.169.254', family: 4 as const }];
    await expect(
      resolveNetworkTarget(
        'https://rebind.example/',
        { allowPrivateNetwork: true, blockLoopback: true },
        metadata
      )
    ).rejects.toThrow('Loopback address is not allowed');
  });

  it('rejects private literal targets unless the source is explicitly trusted', async () => {
    await expect(resolveNetworkTarget('http://127.0.0.1:8080/api')).rejects.toThrow(
      'Private network address is not allowed'
    );
    await expect(
      resolveNetworkTarget('http://127.0.0.1:8080/api', { allowPrivateNetwork: true })
    ).resolves.toMatchObject({ addresses: [{ address: '127.0.0.1', family: 4 }] });
  });

  it('rejects unsupported schemes and URL userinfo', async () => {
    await expect(resolveNetworkTarget('file:///etc/passwd')).rejects.toThrow(
      'Unsupported network protocol'
    );
    await expect(resolveNetworkTarget('https://user:secret@example.com')).rejects.toThrow(
      'Credentials in URL are not allowed'
    );
  });

  it('rejects public DNS names resolving to private addresses', async () => {
    const lookup = async (_hostname: string) => [{ address: '10.0.0.8', family: 4 as const }];
    await expect(
      resolveNetworkTarget('https://attacker.example/image', {}, lookup)
    ).rejects.toThrow('Private network address is not allowed');
  });

  it('allows private redirects only within the source origin explicitly trusted by the user', () => {
    expect(
      privateNetworkAllowedForTarget(
        'http://192.168.1.10:8080/next',
        'http://192.168.1.10:8080',
        true
      )
    ).toBe(true);
    expect(
      privateNetworkAllowedForTarget(
        'http://192.168.1.11:8080/admin',
        'http://192.168.1.10:8080',
        true
      )
    ).toBe(false);
    expect(
      privateNetworkAllowedForTarget(
        'http://192.168.1.10:8080/api',
        'http://192.168.1.10:8080',
        false
      )
    ).toBe(false);
  });

  it('pins DNS answers and honors requested address family', () => {
    const lookup = createPinnedLookup([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 }
    ]);
    const callback = (error: NodeJS.ErrnoException | null, address: string | unknown[]) => {
      expect(error).toBeNull();
      expect(address).toBe('2606:2800:220:1:248:1893:25c8:1946');
    };
    lookup('example.com', { family: 6, hints: 0, all: false, verbatim: true }, callback);
  });

  it('returns every pinned address when the caller asks for all', () => {
    const lookup = createPinnedLookup([
      { address: '1.1.1.1', family: 4 },
      { address: '8.8.8.8', family: 4 }
    ]);
    const addresses: unknown[] = [];
    lookup('example.com', { all: true }, (error, value) => {
      expect(error).toBeNull();
      addresses.push(...(value as unknown[]));
    });

    expect(addresses).toHaveLength(2);
  });

  it('refuses a family with no pinned address', () => {
    const lookup = createPinnedLookup([{ address: '1.1.1.1', family: 4 }]);
    let failure: NodeJS.ErrnoException | null = null;
    lookup('example.com', { family: 6, all: false }, (error) => {
      failure = error;
    });

    expect(failure).toMatchObject({ code: 'ENOTFOUND' });
  });

  it('rejects unsupported protocols and credentials', async () => {
    await expect(resolveNetworkTarget('ftp://example.com/file')).rejects.toThrow(
      'Unsupported network protocol'
    );
    await expect(resolveNetworkTarget('https://user:pass@example.com/')).rejects.toThrow(
      'Credentials in URL are not allowed'
    );
  });

  it('rejects a hostname that resolves to nothing', async () => {
    await expect(
      resolveNetworkTarget('https://empty.example/', {}, async () => [])
    ).rejects.toThrow('Host did not resolve');
  });

  it('resolves hostnames through the injected lookup', async () => {
    const lookup = async (hostname: string) => {
      expect(hostname).toBe('example.com');
      return [{ address: '93.184.216.34', family: 4 as const }];
    };

    await expect(resolveNetworkTarget('https://example.com/x', {}, lookup)).resolves.toMatchObject({
      addresses: [{ address: '93.184.216.34', family: 4 }]
    });
  });

  it('treats malformed mapped addresses and non-IP values as unsafe', () => {
    expect(isNonPublicAddress('::ffff:zzzz:1')).toBe(true);
    expect(isNonPublicAddress('example.com')).toBe(true);
    expect(isNeverPublicAddress('example.com')).toBe(true);
    expect(isLoopbackHost('::ffff:zzzz:1')).toBe(false);
  });
});
