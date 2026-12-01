import { dialog, type MessageBoxOptions } from 'electron';
import { mainMessages } from '../i18n-main';

/**
 * Ostrzega, że passkeys/Windows Hello nie działają w embedded Chromium.
 * Zwraca true, gdy użytkownik chce kontynuować logowanie hasłem.
 *
 * Wersja synchroniczna jest celowa: okno logowania powstaje od razu po decyzji,
 * więc dotychczasowa, synchroniczna kolejność startu logowania się nie zmienia.
 */
export function confirmEmbeddedGoogleLogin(): boolean {
  const messages = mainMessages();
  const options: MessageBoxOptions = {
    type: 'info',
    title: messages.googleLoginTitle,
    message: messages.googleLoginMessage,
    detail: messages.googleLoginDetail,
    buttons: [messages.googleLoginContinue, messages.googleLoginCancel],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  };
  return dialog.showMessageBoxSync(options) === 0;
}
