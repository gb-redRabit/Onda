import { watch } from 'vue';
import type { MediaFile } from '@renderer/types/media';
import { audioEngine } from '@renderer/modules/audioEngine';
import { ensureLocalVideoAudio } from '@renderer/composables/useAudioPlayer';
import { logger } from '@shared/logger';
import { useVideoSource, type VideoPlayerContext } from './useVideoSource';
import { useVideoSubtitles } from './useVideoSubtitles';
import { useVideoPiP } from './useVideoPiP';
import { setPlayerVideoElement } from '@renderer/utils/playerVideoElement';

export function useVideoPlayer(ctx: VideoPlayerContext) {
  const { player, settings, pip, notify } = ctx;

  const subtitles = useVideoSubtitles(player);
  const source = useVideoSource(ctx, subtitles.onVideoReady);
  const { videoRef } = source;
  // Rejestr dla seeka z Core/`useAudioPlayer`: tylko ten element jest
  // odtwarzaczem, a nie przypadkowa animowana okładka.
  watch(videoRef, (element) => setPlayerVideoElement(element), { immediate: true });
  const pipCtrl = useVideoPiP(
    player,
    settings,
    pip,
    () => videoRef.value,
    source.getTrackSrc,
    subtitles.syncSubtitlesWithPiP
  );

  subtitles.registerSubtitleWatcher();

  function init(track: MediaFile | null) {
    if (track?.type === 'video') {
      ensureLocalVideoAudio();
      // Element montuje się przez `:ref="onVideoRef"`, które samo wywołuje
      // setupVideo. Tutaj tylko przygotowujemy audio i stan PiP — bez drugiego
      // równoległego ładowania tego samego źródła. Napisy do PiP ładujemy
      // dopiero przy włączeniu PiP (togglePiP), nie przy każdym wideo.
      if (player.pipActive) {
        pipCtrl.updatePiPSubtitles(track, true);
      }
    }
  }

  function destroy() {
    audioEngine.disconnectVideoElement();
    audioEngine.disconnectSecondaryAudio();
    setPlayerVideoElement(null);
    if (videoRef.value) {
      videoRef.value.pause();
      videoRef.value.removeAttribute('src');
      videoRef.value.load();
    }
    subtitles.destroySubtitles();
  }

  watch(
    () => player.currentTrack,
    (track, oldTrack) => {
      source.onTrackChanged(track, oldTrack);
      if (track?.type === 'video' && oldTrack?.type === 'video' && track.path !== oldTrack.path) {
        subtitles.resetSubtitlesForTrack();
      }
      if (!track || track.type !== 'video') return;

      ensureLocalVideoAudio();
      source.setupVideo(track);

      if (player.pipActive) {
        pipCtrl.updatePiPSubtitles(track, true);
        videoRef.value?.pause();
        player.isPlaying = false;
      }

      const title = track.metadata?.title || track.name;
      const artist = track.metadata?.artist;
      notify(artist ? `${artist} - ${title}` : title, 2500);
    },
    {
      flush: 'post'
    }
  );

  watch(
    () => player.isPlaying,
    (playing) => {
      if (!videoRef.value || player.currentTrack?.type !== 'video') return;
      if (player.pipActive) {
        videoRef.value.pause();
        audioEngine.pauseSecondaryAudio();
        return;
      }
      if (playing) {
        // Chromium już odrzucił źródło (np. AVI) — fallback transkodowania
        // wznowi obraz po `canplay`; samo `play()` tylko logowało NotSupportedError.
        if (!videoRef.value.error) {
          videoRef.value.play().catch((e) => logger.warn('video', 'play rejected', e));
        }
        audioEngine.playSecondaryAudio();
      } else {
        videoRef.value.pause();
        audioEngine.pauseSecondaryAudio();
      }
    }
  );

  watch(
    () => settings.playback.playbackSpeed,
    (speed) => {
      if (videoRef.value) videoRef.value.playbackRate = speed;
    }
  );

  watch([() => player.volume, () => player.isMuted], () => {
    if (!videoRef.value) return;
    if (audioEngine.hasSecondaryAudio) {
      audioEngine.setVideoVolume(0);
      audioEngine.setVolume(player.isMuted ? 0 : player.volume);
    } else {
      audioEngine.setVideoVolume(player.isMuted ? 0 : player.volume);
    }
  });

  return {
    videoRef,
    videoFilterStyle: source.videoFilterStyle,
    onVideoRef: source.onVideoRef,
    togglePiP: pipCtrl.togglePiP,
    syncSubtitlesWithPiP: subtitles.syncSubtitlesWithPiP,
    init,
    destroy
  };
}
