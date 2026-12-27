import { logger } from '@shared/logger';
import type { EqBand } from '@renderer/utils/constants/audio';
import {
  applyGraphNightParams,
  computeGraphEqSignature,
  connectEqFilterChain,
  connectGraphChainHead,
  createCoreGraphNodes,
  createEqFilters,
  disconnectAllGraphNodes,
  disconnectGraphSources,
  disconnectQuietly,
  disconnectVideoNodes
} from './audioGraphNodes';

export class AudioGraph {
  audioCtx: AudioContext | null = null;
  analyserNode: AnalyserNode | null = null;
  sourceNode: MediaElementAudioSourceNode | null = null;
  gainNode: GainNode | null = null;
  eqFilters: AudioNode[] = [];
  /** Gain wyjściowy korektora (preamp) — między łańcuchem filtrów a głównym gainNode. */
  preampNode: GainNode | null = null;
  /** Węzeł odsłuchu — pozwala spiąć kanały do mono (kontrola fazy). */
  monitorNode: GainNode | null = null;
  eqMono = false;
  /**
   * Tryb nocny: kompresor dynamiki + podbicie dialogów. Węzły są na stałe w łańcuchu,
   * a przełączenie zmienia tylko ich parametry (neutralne = brak wpływu) — bez przebudowy
   * grafu i bez trzasków.
   */
  nightCompressor: DynamicsCompressorNode | null = null;
  nightMakeup: GainNode | null = null;
  nightDialogueEq: BiquadFilterNode | null = null;
  nightEnabled = false;
  /**
   * Kompensacja opóźnienia dźwięku: `DelayNode` opóźnia ścieżkę audio względem obrazu.
   * Węzeł jest na stałe w łańcuchu; przy zerze opóźnienie jest neutralne.
   */
  delayNode: DelayNode | null = null;
  audioDelayMs = 0;
  /** Ostatnio ustawione pasma — nakładane na filtry także przy (od)tworzeniu kontekstu. */
  eqBands: readonly EqBand[] = [];
  eqEnabled = true;
  eqPreampDb = 0;
  videoSourceNode: MediaElementAudioSourceNode | null = null;
  videoGainNode: GainNode | null = null;
  videoSourceEl: HTMLVideoElement | null = null;
  /** WebAudio pozwala utworzyć tylko jedno źródło na element; cache pozwala je
   * odpiąć i podpiąć ponownie bez `InvalidStateError`. */
  private videoSourceCache = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
  eqChainBuilt = false;
  /** Sygnatura ostatnio zbudowanego łańcucha — patrz `computeGraphEqSignature`. */
  private eqSignature = '';

  ensureContext(): void {
    if (this.audioCtx) return;
    // Odtwarzacz mediów, nie instrument — `playback` daje większy bufor kosztem
    // opóźnienia wejścia, co realnie zmniejsza zużycie CPU/energii.
    this.audioCtx = new AudioContext({ latencyHint: 'playback' });
    const nodes = createCoreGraphNodes(this.audioCtx);
    this.analyserNode = nodes.analyserNode;
    this.gainNode = nodes.gainNode;
    this.preampNode = nodes.preampNode;
    this.monitorNode = nodes.monitorNode;
    this.nightCompressor = nodes.nightCompressor;
    this.nightMakeup = nodes.nightMakeup;
    this.nightDialogueEq = nodes.nightDialogueEq;
    this.delayNode = nodes.delayNode;
    this.setEqPreamp(this.eqPreampDb);
    this.setEqMono(this.eqMono);
    this.applyNightParams();
    this.setAudioDelayMs(this.audioDelayMs);
  }

  ensureEqChain(): void {
    this.ensureContext();
    if (this.eqChainBuilt) return;
    this.rebuildEqFilters();
    this.preampNode!.connect(this.nightCompressor!);
    this.nightCompressor!.connect(this.nightMakeup!);
    this.nightMakeup!.connect(this.nightDialogueEq!);
    this.nightDialogueEq!.connect(this.delayNode!);
    this.delayNode!.connect(this.gainNode!);
    this.gainNode!.connect(this.monitorNode!);
    this.monitorNode!.connect(this.analyserNode!);
    this.analyserNode!.connect(this.audioCtx!.destination);
    this.eqChainBuilt = true;
  }

  /**
   * (Prze)budowuje IIR-y z bieżących pasm i łączy [źródło/wideo] → filtry → preamp.
   * `IIRFilterNode` ma stałe współczynniki, więc każda ZMIANA pasma wymaga przebudowy
   * (krótkie, jednorazowe rozłączenie łańcucha). Nie jest to jednak potrzebne przy
   * zwykłym przełączeniu utworu — dlatego `connectSource` tylko podłącza głowę łańcucha.
   */
  private rebuildEqFilters(): void {
    // Wywoływane tylko po `ensureContext()` (ensureEqChain) albo gdy łańcuch
    // już istnieje (setEqBands), więc kontekst jest zawsze dostępny.
    const ctx = this.audioCtx!;
    for (const f of this.eqFilters) disconnectQuietly(f);
    disconnectQuietly(this.sourceNode);
    disconnectQuietly(this.videoGainNode);
    this.eqFilters = createEqFilters(ctx, this.eqBands, this.eqEnabled);
    connectEqFilterChain(this.eqFilters, this.preampNode);
    this.eqSignature = computeGraphEqSignature(this.eqBands, this.eqEnabled, ctx.sampleRate ?? 0);
    connectGraphChainHead(this);
  }

  connectSource(el: HTMLAudioElement): void {
    this.ensureContext();
    if (!this.sourceNode) {
      this.sourceNode = this.audioCtx!.createMediaElementSource(el);
    } else {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ok
      }
    }

    if (!this.eqChainBuilt) {
      this.ensureEqChain();
    } else {
      // Ten sam łańcuch filtrów — wystarczy podłączyć głowę (bez alokacji węzłów IIR).
      connectGraphChainHead(this);
    }
  }

  // Odłącza wszystkie węzły źródłowe od grafu bez rozbierania reszty
  // łańcucha (gain/analyser/destination pozostają podłączone). Używane przy bezpośrednim
  // odtwarzaniu strumienia: cross-origin element mediów bez CORS przepuszczony przez graf
  // zostałby skażony (cisza), więc musi grać natywnie na wyjściu.
  disconnectSourceNode(): void {
    disconnectGraphSources(this);
  }

  disconnectNodes(): void {
    disconnectAllGraphNodes(this);
  }

  connectVideoElement(videoEl: HTMLVideoElement, initialVolume = 1): void {
    this.ensureContext();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch (e) {
        logger.warn('audioEngine', 'connectVideoElement: source disconnect failed', e);
      }
    }

    if (this.videoSourceNode) {
      if (this.videoSourceEl === videoEl) {
        // Ten sam element, nowe źródło — przywróć głośność. Gain mógł zostać
        // wyzerowany przez transkodowanie audio poprzedniego utworu i bez tego
        // resetu kolejne wideo grałoby bez dźwięku.
        if (this.videoGainNode) {
          this.videoGainNode.gain.value = initialVolume;
        }
        // Element jest podpięty do grafu, więc jego własne `volume` mnożyłoby
        // gain (v²). Głośność ustawiamy wyłącznie na GainNode.
        videoEl.volume = 1;
        return;
      }
      this.disconnectVideoElement();
    }

    // ensureContext() na wejściu gwarantuje kontekst.
    const ctx = this.audioCtx!;
    const cached = this.videoSourceCache.get(videoEl);
    this.videoSourceNode =
      cached && cached.context === ctx ? cached : ctx.createMediaElementSource(videoEl);
    this.videoSourceCache.set(videoEl, this.videoSourceNode);
    this.videoGainNode = ctx.createGain();
    this.videoSourceEl = videoEl;
    videoEl.volume = 1;

    this.ensureEqChain();
    if (this.videoSourceNode) this.videoSourceNode.connect(this.videoGainNode!);
    connectGraphChainHead(this);

    this.videoGainNode.gain.value = initialVolume;
  }

  disconnectVideoElement(): void {
    disconnectVideoNodes(this);

    if (!this.sourceNode) return;
    // Węzeł wideo zniknął razem ze swoją krawędzią; źródło audio nadal wisi na łańcuchu,
    // ale podłączamy głowę ponownie (idempotentnie), bo mogło zostać odłączone.
    connectGraphChainHead(this);
  }

  setVideoVolume(v: number): void {
    // Element jest podpięty do grafu, więc `videoEl.volume` mnożyłby gain
    // (v²). Jedynym źródłem prawdy jest GainNode.
    if (this.videoGainNode) {
      this.videoGainNode.gain.value = v;
    }
  }

  /** Ustawia pasma i (prze)budowuje łańcuch IIR; nadmiarowe sloty stają się neutralne. */
  setEqBands(bands: readonly EqBand[]): void {
    this.eqBands = bands;
    if (!this.eqChainBuilt) return;
    // Pomijamy przebudowę, gdy nic się nie zmieniło (np. ponowne ustawienie tych samych
    // pasm z UI) — alokacja nowych IIR-ów i trzaski były zbędne.
    const signature = computeGraphEqSignature(
      this.eqBands,
      this.eqEnabled,
      this.audioCtx?.sampleRate ?? 0
    );
    if (signature === this.eqSignature) return;
    this.rebuildEqFilters();
  }

  /** Preamp: płaski gain wyjściowy korektora (dB). */
  setEqPreamp(db: number): void {
    this.eqPreampDb = db;
    if (this.preampNode) this.preampNode.gain.value = Math.pow(10, db / 20);
  }

  /** Włącz/wyłącz korektor bez utraty pasm (bypass = wszystkie filtry neutralne). */
  setEqEnabled(enabled: boolean): void {
    this.eqEnabled = enabled;
    this.setEqBands(this.eqBands);
  }

  /** Odsłuch mono: spina kanały (channelCount 1) — do kontroli fazy/zgodności. */
  setEqMono(on: boolean): void {
    this.eqMono = on;
    if (!this.monitorNode) return;
    this.monitorNode.channelCount = on ? 1 : 2;
    this.monitorNode.channelCountMode = 'explicit';
    this.monitorNode.channelInterpretation = 'speakers';
  }

  /** Tryb nocny: kompresja dynamiki — ciche dialogi głośniej, efekty/eksplozje ciszej. */
  setNightMode(on: boolean): void {
    this.nightEnabled = on;
    this.applyNightParams();
  }

  /** Wyłączony tryb = parametry neutralne (łańcuch zostaje, ale nic nie zmienia). */
  private applyNightParams(): void {
    applyGraphNightParams(this, this.nightEnabled);
  }

  /**
   * Kompensacja opóźnienia dźwięku (ms). Dodatnie = dźwięk PÓŹNIEJ niż obraz
   * (naprawia ścieżkę audio, która ucieka do przodu). `HTMLMediaElement` nie pozwala
   * odtworzyć dźwięku wcześniej niż obraz, więc zakres jest dodatni.
   */
  setAudioDelayMs(ms: number): void {
    this.audioDelayMs = Math.max(0, Math.min(500, Math.round(ms) || 0));
    if (this.delayNode) this.delayNode.delayTime.value = this.audioDelayMs / 1000;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }
  getAudioContext(): AudioContext | null {
    return this.audioCtx;
  }

  isContextRunning(): boolean {
    return this.audioCtx?.state === 'running';
  }

  async suspendContext(): Promise<void> {
    if (this.audioCtx && this.audioCtx.state === 'running') {
      await this.audioCtx.suspend();
    }
  }

  resumeContext(): void {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  async closeContext(): Promise<void> {
    if (this.audioCtx) {
      await this.audioCtx.close();
      this.audioCtx = null;
    }
    // Wyzeruj wszystkie węzły: bez tego kolejne `connectSource` po ponownym użyciu
    // singletona sięgnęłoby po węzeł z zamkniętego kontekstu (błąd / brak dźwięku).
    this.analyserNode = null;
    this.sourceNode = null;
    this.gainNode = null;
    this.eqFilters = [];
    this.preampNode = null;
    this.monitorNode = null;
    this.videoSourceNode = null;
    this.videoGainNode = null;
    this.videoSourceEl = null;
    this.nightCompressor = null;
    this.nightMakeup = null;
    this.nightDialogueEq = null;
    this.delayNode = null;
    this.eqChainBuilt = false;
    this.eqSignature = '';
  }
}
