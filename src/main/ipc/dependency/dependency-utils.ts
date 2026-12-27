export type { BinTool, YtdlpChannel, ResolvedBinary } from './dependency-catalog';
export {
  toolFileName,
  ytdlpBinaryName,
  YTDLP_CHANNEL,
  YTDLP_PINNED_VERSION,
  ytdlpDownloadUrl,
  ytdlpShaUrl,
  ffmpegDownloadUrl,
  ffmpegSha256,
  ffmpegKind,
  ffmpegProbeUrl,
  ffmpegProbeSha256,
  whichInPath,
  resolveBinary,
  getMkvExtractCandidates
} from './dependency-catalog';
export type { PkgManager } from './dependency-pkg';
export {
  detectPkgManagers,
  inferPkgManager,
  pkgInstallCommand,
  pkgUninstallCommand,
  needsSudo
} from './dependency-pkg';
