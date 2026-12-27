import { runCommand } from '../../utils/exec';
import type { BinTool } from './dependency-catalog';

export type PkgManager = 'winget' | 'choco' | 'scoop' | 'brew' | 'apt' | 'dnf' | 'pacman';

function installPackageName(tool: BinTool): string {
  switch (tool) {
    case 'ffmpeg':
    case 'ffprobe':
      return 'ffmpeg';
    case 'yt-dlp':
      return 'yt-dlp';
    case 'mkvextract':
      return 'mkvtoolnix';
  }
}

async function commandExists(cmd: string): Promise<boolean> {
  try {
    await runCommand(cmd, ['--version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

const PKG_MANAGER_CMDS: Record<PkgManager, string> = {
  winget: 'winget',
  choco: 'choco',
  scoop: 'scoop',
  brew: 'brew',
  apt: 'apt-get',
  dnf: 'dnf',
  pacman: 'pacman'
};

// Wszystkie dostępne menedżery pakietów dla platformy, w kolejności preferencji.
export async function detectPkgManagers(
  platform: NodeJS.Platform = process.platform
): Promise<PkgManager[]> {
  const order: PkgManager[] =
    platform === 'win32'
      ? ['winget', 'choco', 'scoop']
      : platform === 'darwin'
        ? ['brew']
        : ['apt', 'dnf', 'pacman'];
  const available: PkgManager[] = [];
  for (const m of order) {
    if (await commandExists(PKG_MANAGER_CMDS[m])) available.push(m);
  }
  return available;
}

// Wnioskuje menedżera pakietów ze rozwiązanej ścieżki binarki (choco/winGet/scoop/brew
// instalują binarki w charakterystycznych lokalizacjach).
export function inferPkgManager(binPath: string | null): PkgManager | null {
  if (!binPath) return null;
  const p = binPath.toLowerCase().replace(/\\/g, '/');
  if (p.includes('chocolatey') || p.includes('choco/')) return 'choco';
  if (p.includes('winget')) return 'winget';
  if (p.includes('scoop')) return 'scoop';
  if (p.includes('homebrew') || p.includes('cellar')) return 'brew';
  return null;
}

interface PkgCommand {
  /** Pełna czytelna dla człowieka linia komend (dla komunikatów błędów / podpowiedzi). */
  cmd: string;
  /** Tablica argv gotowa dla spawn — bez shella, bez powierzchni do wstrzyknięć. */
  argv: string[];
}

function joinCmd(argv: string[]): string {
  return argv.join(' ');
}

function wingetInstallId(tool: BinTool): string {
  if (tool === 'ffmpeg' || tool === 'ffprobe') return 'Gyan.FFmpeg';
  if (tool === 'mkvextract') return 'MoritzBunkus.MKVToolNix';
  return 'yt-dlp.yt-dlp';
}

export function pkgInstallCommand(pkgManager: PkgManager, tool: BinTool): PkgCommand {
  const pkg = installPackageName(tool);
  let argv: string[];
  switch (pkgManager) {
    case 'winget':
      // --accept-source-agreements + --disable-interactivity nie pozwalają winget
      // zatrzymać się na niewidocznym pytaniu, gdy uruchamiany bez TTY (sam --silent
      // tłumi tylko UI instalatora, nie pytania o zgodę).
      argv = [
        'winget',
        'install',
        '--id',
        wingetInstallId(tool),
        '-e',
        '--silent',
        '--accept-package-agreements',
        '--accept-source-agreements',
        '--disable-interactivity'
      ];
      break;
    case 'choco':
      argv = ['choco', 'install', pkg, '-y', '--no-progress'];
      break;
    case 'scoop':
      argv = ['scoop', 'install', pkg];
      break;
    case 'brew':
      argv = ['brew', 'install', pkg];
      break;
    case 'apt':
      argv = ['sudo', '-n', 'apt-get', 'install', '-y', pkg];
      break;
    case 'dnf':
      argv = ['sudo', '-n', 'dnf', 'install', '-y', pkg];
      break;
    case 'pacman':
      argv = ['sudo', '-n', 'pacman', '-S', '--noconfirm', pkg];
      break;
  }
  return { cmd: joinCmd(argv), argv };
}

export function pkgUninstallCommand(pkgManager: PkgManager, tool: BinTool): PkgCommand {
  const pkg = installPackageName(tool);
  let argv: string[];
  switch (pkgManager) {
    case 'winget':
      argv = ['winget', 'uninstall', '--id', wingetInstallId(tool)];
      break;
    case 'choco':
      argv = ['choco', 'uninstall', pkg, '-y'];
      break;
    case 'scoop':
      argv = ['scoop', 'uninstall', pkg];
      break;
    case 'brew':
      argv = ['brew', 'uninstall', pkg];
      break;
    case 'apt':
      argv = ['sudo', '-n', 'apt-get', 'remove', '-y', pkg];
      break;
    case 'dnf':
      argv = ['sudo', '-n', 'dnf', 'remove', '-y', pkg];
      break;
    case 'pacman':
      argv = ['sudo', '-n', 'pacman', '-R', '--noconfirm', pkg];
      break;
  }
  return { cmd: joinCmd(argv), argv };
}

/** True, gdy komendy menedżera wymagają podniesionych uprawnień (sudo -n). */
export function needsSudo(pkgManager: PkgManager): boolean {
  return pkgManager === 'apt' || pkgManager === 'dnf' || pkgManager === 'pacman';
}
