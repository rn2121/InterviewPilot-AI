import type {
  AudioPlaybackLifecycle,
  AvatarVisemeShape,
} from '@/services/interviewPlatformContracts';
import type { InterviewAvatarGender } from '@/types';

const VISEME_SEQUENCE: AvatarVisemeShape[] = ['small', 'medium', 'wide', 'round', 'medium'];

export interface TTSPlaybackParams {
  text: string;
  turnId: string;
  avatarGender: InterviewAvatarGender;
  onStart?: () => void;
  onLifecycleChange?: (lifecycle: AudioPlaybackLifecycle) => void;
  onCadence?: (energy: number, viseme: AvatarVisemeShape) => void;
}

export interface TTSPlaybackResult {
  completed: boolean;
  interrupted: boolean;
  chunksSpoken: number;
  totalChunks: number;
  error?: string;
}

export interface ITTSPlaybackAdapter {
  isSupported(): boolean;
  /** True ONLY if playback goes through WebRTC/AudioContext covered by browser AEC */
  readonly supportsAcousticBargeIn: boolean;
  speak(params: TTSPlaybackParams): Promise<TTSPlaybackResult>;
  stop(): void;
}

/**
 * Strips light Markdown syntax (backticks, bold markers) without changing content,
 * then splits multi-sentence AI responses into ordered speech chunks (<= 170 chars)
 * so EVERY sentence plays completely and Chromium's ~15s SpeechSynthesis stall bug
 * can NEVER cut off long explanations mid-sentence.
 */
export function splitTextIntoOrderedSentences(rawText: string, maxChunkLen = 170): string[] {
  const cleaned = rawText
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  // Split preserving sentence-ending punctuation
  const rawSentences = cleaned.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [cleaned];
  const chunks: string[] = [];

  for (const rawSentence of rawSentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (sentence.length <= maxChunkLen) {
      chunks.push(sentence);
      continue;
    }

    // Sub-split very long sentences cleanly at clause boundaries (, ; : —)
    const clauses = sentence.split(/(?<=[,;:\u2014])\s+/);
    let buffer = '';
    for (const clause of clauses) {
      if (!buffer) {
        buffer = clause;
      } else if (buffer.length + 1 + clause.length <= maxChunkLen) {
        buffer = `${buffer} ${clause}`;
      } else {
        chunks.push(buffer.trim());
        buffer = clause;
      }
    }
    if (buffer.trim()) {
      // Hard word-boundary split ONLY if a single clause exceeds maxChunkLen
      if (buffer.length <= maxChunkLen) {
        chunks.push(buffer.trim());
      } else {
        const words = buffer.trim().split(' ');
        let wordBuf = '';
        for (const word of words) {
          if (!wordBuf) {
            wordBuf = word;
          } else if (wordBuf.length + 1 + word.length <= maxChunkLen) {
            wordBuf = `${wordBuf} ${word}`;
          } else {
            chunks.push(wordBuf);
            wordBuf = word;
          }
        }
        if (wordBuf) chunks.push(wordBuf);
      }
    }
  }

  return chunks;
}

function selectPreferredBrowserVoice(
  voices: SpeechSynthesisVoice[],
  gender: InterviewAvatarGender
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = english.length > 0 ? english : voices;
  const femaleHints = [
    'samantha',
    'victoria',
    'karen',
    'moira',
    'zira',
    'aria',
    'google us english',
    'female',
  ];
  const maleHints = ['daniel', 'alex', 'fred', 'david', 'guy', 'rishi', 'arthur', 'male'];
  const hints = gender === 'female' ? femaleHints : maleHints;
  for (const hint of hints) {
    const match = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }
  return pool[0] ?? null;
}

/**
 * Reliable Sentence-Queued Browser SpeechSynthesis Playback Engine.
 *
 * Fixes ALL four browser SpeechSynthesis reliability bugs:
 * 1. Strong utterance reference (`this.activeUtterance`) prevents Chrome/Safari GC drops.
 * 2. Ordered sentence queue plays EVERY sentence sequentially, preventing Chrome's ~15s freeze.
 * 3. Async post-`cancel()` yield prevents Chrome's synchronous `cancel()+speak()` drop race.
 * 4. Caches voices on `voiceschanged` and distinguishes stream-enqueued vs. playback-completed.
 *
 * Acoustic Note:
 * `supportsAcousticBargeIn` is strictly `false` because OS-level `window.speechSynthesis`
 * bypasses WebRTC Acoustic Echo Cancellation (`echoCancellation: true`), so running raw
 * mic RMS barge-in during SpeechSynthesis would cause the AI to interrupt itself on speakers!
 */
export class SentenceQueuedSpeechSynthesisAdapter implements ITTSPlaybackAdapter {
  readonly supportsAcousticBargeIn = false;

  private playbackGeneration = 0;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private cadenceTimer: ReturnType<typeof setInterval> | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private activeChunkWatchdog: ReturnType<typeof setTimeout> | null = null;
  private activeCancelReject: (() => void) | null = null;

  constructor() {
    if (this.isSupported()) {
      this.cachedVoices = window.speechSynthesis.getVoices();
      const handleVoicesChanged = () => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          this.cachedVoices = window.speechSynthesis.getVoices();
        }
      };
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
      } else {
        window.speechSynthesis.onvoiceschanged = handleVoicesChanged;
      }
    }
  }

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  async speak(params: TTSPlaybackParams): Promise<TTSPlaybackResult> {
    this.stop();
    const myGen = ++this.playbackGeneration;

    const chunks = splitTextIntoOrderedSentences(params.text);
    if (chunks.length === 0) {
      return { completed: true, interrupted: false, chunksSpoken: 0, totalChunks: 0 };
    }

    const emitLifecycle = (
      completedChunks: number,
      activeChunkText: string | null,
      audioPlaybackCompleted: boolean
    ) => {
      params.onLifecycleChange?.({
        turnId: params.turnId,
        generationCompleted: true,
        audioStreamCompleted: true, // Full ordered queue received
        audioPlaybackCompleted,
        totalChunks: chunks.length,
        completedChunks,
        activeChunkText,
        source: this.isSupported() ? 'browser_speech_synthesis' : 'none',
      });
    };

    emitLifecycle(0, chunks[0], false);

    // If browser TTS is genuinely unavailable, do NOT fake playback with an arbitrary long delay;
    // return cleanly with unsupported notice so transcript remains readable and listening resumes.
    if (!this.isSupported()) {
      emitLifecycle(chunks.length, null, true);
      return {
        completed: true,
        interrupted: false,
        chunksSpoken: 0,
        totalChunks: chunks.length,
        error: 'Browser speech synthesis is unavailable here. Read the interviewer question in the transcript.',
      };
    }

    // Eliminate Chrome/macOS synchronous cancel() -> speak() race:
    // ONLY cancel and yield briefly if a prior OS utterance was still active or pending.
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        await this.delay(70, myGen);
      }
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch {
      // ignore synthesis reset quirk
    }

    if (this.playbackGeneration !== myGen) {
      return { completed: false, interrupted: true, chunksSpoken: 0, totalChunks: chunks.length };
    }

    const voices =
      this.cachedVoices.length > 0 ? this.cachedVoices : window.speechSynthesis.getVoices();
    if (voices.length > 0) this.cachedVoices = voices;
    const preferredVoice = selectPreferredBrowserVoice(voices, params.avatarGender);

    params.onStart?.();
    this.startCadence(myGen, params.onCadence);
    this.startChromeResumeKeepAlive(myGen);

    let chunksSpoken = 0;
    let lastError: string | undefined;

    try {
      for (let idx = 0; idx < chunks.length; idx++) {
        if (this.playbackGeneration !== myGen) {
          return {
            completed: false,
            interrupted: true,
            chunksSpoken,
            totalChunks: chunks.length,
          };
        }

        const chunk = chunks[idx];
        emitLifecycle(chunksSpoken, chunk, false);

        const chunkRes = await this.speakSingleChunk({
          chunk,
          gen: myGen,
          gender: params.avatarGender,
          voice: preferredVoice,
          onCadence: params.onCadence,
        });

        if (this.playbackGeneration !== myGen) {
          return {
            completed: false,
            interrupted: true,
            chunksSpoken,
            totalChunks: chunks.length,
          };
        }

        if (chunkRes.error) {
          lastError = chunkRes.error;
          // Autoplay or hard synthesis failure: abort remaining queue cleanly so we recover to listening
          if (chunkRes.fatal) {
            break;
          }
        }

        chunksSpoken += 1;
        emitLifecycle(chunksSpoken, chunks[idx + 1] ?? null, false);
      }
    } finally {
      if (this.playbackGeneration === myGen) {
        this.clearAllTimers();
        this.activeUtterance = null;
      }
    }

    const completed = this.playbackGeneration === myGen && chunksSpoken === chunks.length;
    if (this.playbackGeneration === myGen) {
      emitLifecycle(chunksSpoken, null, true);
    }

    return {
      completed,
      interrupted: this.playbackGeneration !== myGen,
      chunksSpoken,
      totalChunks: chunks.length,
      error: lastError,
    };
  }

  stop(): void {
    this.playbackGeneration += 1;
    this.clearAllTimers();
    this.activeUtterance = null;

    if (this.activeCancelReject) {
      const cancelFn = this.activeCancelReject;
      this.activeCancelReject = null;
      cancelFn();
    }

    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore browser cancel quirk
      }
    }
  }

  private speakSingleChunk(opts: {
    chunk: string;
    gen: number;
    gender: InterviewAvatarGender;
    voice: SpeechSynthesisVoice | null;
    onCadence?: (energy: number, viseme: AvatarVisemeShape) => void;
  }): Promise<{ ok: boolean; error?: string; fatal?: boolean }> {
    return new Promise((resolve) => {
      if (this.playbackGeneration !== opts.gen) {
        resolve({ ok: false });
        return;
      }

      let settled = false;
      const done = (res: { ok: boolean; error?: string; fatal?: boolean }) => {
        if (settled) return;
        settled = true;
        if (this.activeChunkWatchdog !== null) {
          clearTimeout(this.activeChunkWatchdog);
          this.activeChunkWatchdog = null;
        }
        this.activeCancelReject = null;
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        resolve(res);
      };

      const utterance = new SpeechSynthesisUtterance(opts.chunk);
      utterance.lang = 'en-US';
      utterance.rate = 1.0;
      utterance.pitch = opts.gender === 'female' ? 1.06 : 0.94;
      if (opts.voice) {
        utterance.voice = opts.voice;
      }

      // Strong reference prevents Chrome/Safari GC from silently discarding the utterance mid-speech!
      this.activeUtterance = utterance;
      this.activeCancelReject = () => done({ ok: false });

      let boundaryTick = 0;
      utterance.onboundary = () => {
        if (this.playbackGeneration !== opts.gen) return;
        boundaryTick += 1;
        opts.onCadence?.(
          0.62 + ((boundaryTick * 17) % 36) / 100,
          VISEME_SEQUENCE[boundaryTick % VISEME_SEQUENCE.length]
        );
      };

      utterance.onend = () => {
        done({ ok: true });
      };

      utterance.onerror = (evt) => {
        const errCode = (evt as unknown as { error?: string }).error ?? 'synthesis_failed';
        if (
          errCode === 'canceled' ||
          errCode === 'interrupted' ||
          this.playbackGeneration !== opts.gen
        ) {
          done({ ok: false });
          return;
        }
        if (errCode === 'not-allowed') {
          done({
            ok: false,
            fatal: true,
            error:
              'Browser blocked automatic audio playback. Click Replay or unmute audio to allow interviewer voice.',
          });
          return;
        }
        done({
          ok: false,
          fatal: false,
          error: `Browser voice output hiccup (${errCode}). Live transcript remains complete.`,
        });
      };

      // Generous per-sentence safety watchdog (NEVER replaces `onend`; ONLY recovers hung OS TTS)
      const watchdogMs = Math.min(28000, Math.max(12000, opts.chunk.length * 165));
      this.activeChunkWatchdog = setTimeout(() => {
        if (this.playbackGeneration !== opts.gen) {
          done({ ok: false });
          return;
        }
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        done({ ok: true });
      }, watchdogMs);

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        done({
          ok: false,
          fatal: true,
          error: 'Could not start browser speech synthesis. Read the question in the live transcript.',
        });
      }
    });
  }

  private startCadence(
    gen: number,
    onCadence?: (energy: number, viseme: AvatarVisemeShape) => void
  ): void {
    if (this.cadenceTimer !== null) clearInterval(this.cadenceTimer);
    let step = 0;
    this.cadenceTimer = setInterval(() => {
      if (this.playbackGeneration !== gen) return;
      step += 1;
      onCadence?.(
        0.42 + ((step * 23) % 50) / 100,
        VISEME_SEQUENCE[step % VISEME_SEQUENCE.length]
      );
    }, 190);
  }

  private startChromeResumeKeepAlive(gen: number): void {
    if (this.keepAliveTimer !== null) clearInterval(this.keepAliveTimer);
    // Chromium occasionally auto-pauses speechSynthesis after ~10s; gently resume if unexpectedly paused.
    this.keepAliveTimer = setInterval(() => {
      if (this.playbackGeneration !== gen || !this.isSupported()) return;
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // ignore
      }
    }, 4000);
  }

  private clearAllTimers(): void {
    if (this.cadenceTimer !== null) {
      clearInterval(this.cadenceTimer);
      this.cadenceTimer = null;
    }
    if (this.keepAliveTimer !== null) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    if (this.activeChunkWatchdog !== null) {
      clearTimeout(this.activeChunkWatchdog);
      this.activeChunkWatchdog = null;
    }
  }

  private delay(ms: number, gen: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.activeCancelReject = () => {
        clearTimeout(timer);
        resolve();
      };
      if (this.playbackGeneration !== gen) {
        clearTimeout(timer);
        resolve();
      }
    });
  }
}

/**
 * Production Streaming Audio Playback Queue (for ElevenLabs / OpenAI / Server TTS).
 *
 * Accepts incremental binary audio chunks (ArrayBuffer/Blob), preserves strict FIFO order,
 * plays them back-to-back via HTMLAudioElement without discarding remaining chunks, and
 * distinguishes `audioStreamCompleted` from `audioPlaybackCompleted`.
 */
export class StreamingAudioChunkPlaybackQueue {
  private queue: Array<{ blob: Blob; url: string }> = [];
  private activeAudio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private streamFinished = false;
  private playbackGeneration = 0;
  private completionWaiters: Array<() => void> = [];

  enqueueChunk(chunk: Blob | ArrayBuffer, mimeType = 'audio/mpeg'): void {
    const blob = chunk instanceof Blob ? chunk : new Blob([chunk], { type: mimeType });
    const url = URL.createObjectURL(blob);
    this.queue.push({ blob, url });
    if (!this.isPlaying) {
      void this.drainQueue(this.playbackGeneration);
    }
  }

  markStreamCompleted(): void {
    this.streamFinished = true;
    if (!this.isPlaying && this.queue.length === 0) {
      this.resolveCompletionWaiters();
    }
  }

  waitForPlaybackCompletion(): Promise<void> {
    if (this.streamFinished && !this.isPlaying && this.queue.length === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.completionWaiters.push(resolve);
    });
  }

  stop(): void {
    this.playbackGeneration += 1;
    this.streamFinished = true;
    this.isPlaying = false;
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    for (const item of this.queue) {
      URL.revokeObjectURL(item.url);
    }
    this.queue = [];
    this.resolveCompletionWaiters();
  }

  private async drainQueue(gen: number): Promise<void> {
    this.isPlaying = true;
    while (this.queue.length > 0 && this.playbackGeneration === gen) {
      const next = this.queue.shift()!;
      await new Promise<void>((resolve) => {
        const audio = new Audio(next.url);
        this.activeAudio = audio;
        const finish = () => {
          audio.onended = null;
          audio.onerror = null;
          URL.revokeObjectURL(next.url);
          if (this.activeAudio === audio) this.activeAudio = null;
          resolve();
        };
        audio.onended = finish;
        audio.onerror = finish;
        void audio.play().catch(finish);
      });
    }
    if (this.playbackGeneration === gen) {
      this.isPlaying = false;
      if (this.streamFinished && this.queue.length === 0) {
        this.resolveCompletionWaiters();
      }
    }
  }

  private resolveCompletionWaiters(): void {
    const waiters = this.completionWaiters;
    this.completionWaiters = [];
    for (const w of waiters) w();
  }
}
