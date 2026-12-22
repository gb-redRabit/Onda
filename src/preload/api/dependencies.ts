import type { OndaAPI } from '../../shared/ipc/api';
import { tryInvoke } from '../ipc-transport';

export const dependenciesApi: Pick<
  OndaAPI,
  | 'checkFfmpeg'
  | 'checkFfprobe'
  | 'checkYtdlp'
  | 'checkMkvextract'
  | 'installFfmpeg'
  | 'installYtdlp'
  | 'installMkvextract'
  | 'getDependencyPaths'
  | 'checkUpdateYtdlp'
  | 'updateYtdlp'
  | 'removeYtdlp'
  | 'removeFfmpeg'
  | 'removeFfprobe'
  | 'removeMkvextract'
  | 'cancelDepInstall'
> = {
  checkFfmpeg: () => tryInvoke('dep:checkFfmpeg'),
  checkFfprobe: () => tryInvoke('dep:checkFfprobe'),
  checkYtdlp: () => tryInvoke('dep:checkYtdlp'),
  installFfmpeg: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:installFfmpeg'),
  installYtdlp: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:installYtdlp'),
  checkMkvextract: () => tryInvoke('dep:checkMkvextract'),
  installMkvextract: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:installMkvextract'),
  getDependencyPaths: () => tryInvoke('dep:getPaths'),
  checkUpdateYtdlp: (): Promise<{
    updateAvailable: boolean;
    current: string | null;
    latest: string | null;
  }> => tryInvoke('dep:checkUpdateYtdlp'),
  updateYtdlp: (): Promise<{ success: boolean; error?: string; cancelled?: boolean }> =>
    tryInvoke('dep:updateYtdlp'),
  removeYtdlp: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:removeYtdlp'),
  removeFfmpeg: (): Promise<{ success: boolean; error?: string }> => tryInvoke('dep:removeFfmpeg'),
  removeFfprobe: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:removeFfprobe'),
  removeMkvextract: (): Promise<{ success: boolean; error?: string }> =>
    tryInvoke('dep:removeMkvextract'),
  cancelDepInstall: (tool: string): Promise<boolean> => tryInvoke('dep:cancelInstall', tool)
};
