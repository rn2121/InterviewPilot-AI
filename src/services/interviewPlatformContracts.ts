import type {
  Difficulty,
  InterviewAvatarGender,
  InterviewConfig,
  InterviewReport,
  InterviewTranscriptQuestionType,
  ProgrammingLanguage,
} from '@/types';

/**
 * Future Backend Integration Contracts for InterviewPilot AI.
 *
 * The current frontend milestone ships with deterministic client-side simulation
 * implementations so the full interview experience works without external APIs.
 * When connecting production services (LLM interviewer, Whisper/Cloud STT,
 * ElevenLabs/Cloud TTS, WebSocket gateway, Judge0/sandbox runner, and rubric
 * evaluator), implement these interfaces without changing UI components.
 */

export type DSAInterviewStageId =
  | 'WELCOME'
  | 'INTRODUCTION'
  | 'BACKGROUND_CONVERSATION'
  | 'CODING_ROUND_INTRODUCTION'
  | 'PROBLEM_REVEAL'
  | 'PROBLEM_CLARIFICATION'
  | 'APPROACH_DISCUSSION'
  | 'CODING'
  | 'TESTING_AND_DEBUGGING'
  | 'COMPLEXITY_DISCUSSION'
  | 'INTERVIEW_CLOSING';

export interface CodeTestCase {
  id: string;
  label: string;
  input: string;
  expectedOutput: string;
  explanation?: string;
  isHidden?: boolean;
}

export interface CodeTestCaseOutcome {
  testCaseId: string;
  label: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  runtimeMs: number;
  isHidden?: boolean;
}

export type CodeExecutionStatus =
  | 'Idle'
  | 'Running'
  | 'Accepted'
  | 'Wrong Answer'
  | 'Compilation Error'
  | 'Runtime Error';

export interface CodeExecutionRequest {
  problemId: string;
  language: ProgrammingLanguage;
  sourceCode: string;
  testCases: CodeTestCase[];
  starterSignatureHints?: string[];
  mode: 'run' | 'submit';
}

export interface CodeExecutionResult {
  status: CodeExecutionStatus;
  compiled: boolean;
  compilerMessage?: string;
  errorLine?: number;
  stdout: string;
  runtimeMs: number;
  memoryMb: number;
  passedCount: number;
  totalCount: number;
  caseResults: CodeTestCaseOutcome[];
  executedAt: string;
  isSimulated: boolean;
  disclaimer: string;
}

export interface CodeSnapshot {
  id: string;
  timestamp: string;
  language: ProgrammingLanguage;
  code: string;
  action: 'Run' | 'Submit' | 'Manual Save';
  status: CodeExecutionStatus;
  passedSummary: string;
}

/* -------------------------------------------------------------------------- */
/* 1. Real-Time LLM Interviewer Service Interface                             */
/* -------------------------------------------------------------------------- */

export interface StartInterviewSessionRequest {
  config: InterviewConfig;
  problemId: string;
  interviewerName: string;
  avatarGender: InterviewAvatarGender;
}

export interface CandidateTurnRequest {
  sessionId: string;
  currentStage: DSAInterviewStageId;
  candidateMessage: string;
  latestCode?: string;
  latestExecution?: CodeExecutionResult | null;
}

export interface CodeReviewFollowUpRequest {
  sessionId: string;
  problemId: string;
  language: ProgrammingLanguage;
  sourceCode: string;
  executionResult: CodeExecutionResult;
}

export interface InterviewerTurnResponse {
  sessionId: string;
  stage: DSAInterviewStageId;
  interviewerMessage: string;
  coachHint?: string;
  shouldAdvanceStage?: boolean;
  nextStage?: DSAInterviewStageId;
  isSimulated: boolean;
}

export interface ILLMInterviewerService {
  startSession(request: StartInterviewSessionRequest): Promise<InterviewerTurnResponse>;
  sendCandidateTurn(request: CandidateTurnRequest): Promise<InterviewerTurnResponse>;
  requestCodeReviewFollowUp(request: CodeReviewFollowUpRequest): Promise<InterviewerTurnResponse>;
  /** Dynamic structured conversational turn generation (real backend LLM or DEMO contextual engine) */
  generateDynamicTurn?(request: DynamicInterviewerTurnRequest): Promise<StructuredAIInterviewerResponse>;
}

/* -------------------------------------------------------------------------- */
/* 1b. Structured AI Question Response, Memory Context & Orchestrator         */
/* -------------------------------------------------------------------------- */

export type ConversationFlowState =
  | 'greeting'
  | 'probing'
  | 'deep_dive'
  | 'coding'
  | 'reviewing_code'
  | 'wrapping_up'
  | 'completed';

export type CandidateAnswerVerdict =
  | 'strong'
  | 'partial'
  | 'unclear'
  | 'incorrect'
  | 'not_applicable';

export interface CandidateAnswerAssessment {
  verdict: CandidateAnswerVerdict;
  technicalAccuracyNote: string;
  conceptsDemonstrated: string[];
  missingOrMisunderstoodConcepts: string[];
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Strict structured response returned by the AI interviewer (validated via Zod
 * before any UI rendering). Never carries executable code or privileged commands.
 */
export interface StructuredAIInterviewerResponse {
  interviewerMessage: string;
  question: string;
  questionType: InterviewTranscriptQuestionType;
  topic: string;
  difficulty: Difficulty;
  expectedConcepts: string[];
  followUpReason: string;
  candidateAnswerAssessment: CandidateAnswerAssessment;
  nextInterviewStage: string;
  requiresCandidateResponse: boolean;
  conversationState: ConversationFlowState;
  /** Validated structured emotion & facial expression directive for real-time digital human */
  expressionDirective?: StructuredAIExpressionDirective;
  coachHint?: string;
  isDemoMode: boolean;
}

export interface SanitizedCodeExecutionContext {
  problemTitle: string;
  problemStatement: string;
  language: ProgrammingLanguage;
  sourceCode: string;
  action?: 'run' | 'submit' | 'snapshot';
  /** Only authorized public execution summary — NEVER includes hidden test case answers */
  executionSummary?: {
    status: CodeExecutionStatus;
    compiled: boolean;
    compilerMessage?: string;
    errorLine?: number;
    passedCount: number;
    totalCount: number;
    runtimeMs: number;
    /** Strictly non-hidden sample test case outcomes only */
    publicCaseOutcomes: Array<{
      label: string;
      input: string;
      passed: boolean;
    }>;
  } | null;
}

export interface AskedQuestionRecord {
  id: string;
  question: string;
  normalizedKey: string;
  topic: string;
  questionType: InterviewTranscriptQuestionType;
  difficulty: Difficulty;
  stage: string;
  expectedConcepts: string[];
  askedAt: string;
}

export interface CandidateAnswerRecord {
  id: string;
  questionId: string | null;
  topic: string;
  stage: string;
  answerText: string;
  assessment: CandidateAnswerAssessment;
  answeredAt: string;
}

export interface CodingAttemptRecord {
  id: string;
  language: ProgrammingLanguage;
  action: 'run' | 'submit' | 'snapshot';
  status: CodeExecutionStatus;
  passedCount: number;
  totalCount: number;
  detectedPatterns: string[];
  timestamp: string;
}

export interface InterviewMemoryContext {
  sessionId: string;
  candidateName: string;
  interviewerName: string;
  avatarGender: InterviewAvatarGender;
  config: InterviewConfig;
  currentStage: string;
  currentDifficulty: Difficulty;
  conversationState: ConversationFlowState;
  remainingMinutes: number;
  turnCount: number;
  consecutiveStruggles: number;
  activeTopic: string;
  activeChainId: string | null;
  activeChainStep: number;
  questionsAsked: AskedQuestionRecord[];
  answersReceived: CandidateAnswerRecord[];
  topicsCovered: string[];
  conceptsUnderstood: string[];
  conceptsMisunderstood: string[];
  followUpQuestions: string[];
  candidateStrengths: string[];
  knowledgeGaps: string[];
  codingAttempts: CodingAttemptRecord[];
  uncoveredAssessmentAreas: string[];
  latestProblemContext?: {
    problemId: string;
    title: string;
    scenarioTitle?: string;
    realWorldBackground?: string;
    statement: string;
    difficulty: Difficulty;
  };
}

/**
 * Bounded context payload sent to the LLM interviewer to avoid unbounded token growth.
 */
export interface BoundedInterviewPromptContext {
  sessionId: string;
  candidateName: string;
  interviewerName: string;
  role: InterviewConfig['role'];
  experience: InterviewConfig['experience'];
  category: InterviewConfig['type'];
  currentStage: string;
  currentDifficulty: Difficulty;
  remainingMinutes: number;
  activeTopic: string;
  topicsCovered: string[];
  uncoveredAssessmentAreas: string[];
  conceptsUnderstood: string[];
  conceptsMisunderstood: string[];
  candidateStrengths: string[];
  knowledgeGaps: string[];
  recentTurns: Array<{
    question: string;
    answer: string;
    verdict: CandidateAnswerVerdict;
    topic: string;
  }>;
  askedQuestionKeys: string[];
  codeContext?: SanitizedCodeExecutionContext;
}

export interface DynamicInterviewerTurnRequest {
  eventType: 'opening' | 'candidate_answer' | 'code_execution' | 'wrap_up';
  memory: InterviewMemoryContext;
  boundedContext: BoundedInterviewPromptContext;
  candidateMessage?: string;
  codeContext?: SanitizedCodeExecutionContext;
}

export interface IInterviewContextService {
  createSession(params: {
    sessionId: string;
    candidateName: string;
    interviewerName: string;
    avatarGender: InterviewAvatarGender;
    config: InterviewConfig;
    problemContext?: InterviewMemoryContext['latestProblemContext'];
  }): InterviewMemoryContext;
  getContext(sessionId: string): InterviewMemoryContext | null;
  recordInterviewerResponse(
    sessionId: string,
    response: StructuredAIInterviewerResponse,
    chainMeta?: { chainId: string | null; chainStep: number }
  ): InterviewMemoryContext;
  recordCandidateAnswer(
    sessionId: string,
    answerText: string,
    assessment: CandidateAnswerAssessment
  ): InterviewMemoryContext;
  recordCodingAttempt(
    sessionId: string,
    attempt: CodingAttemptRecord
  ): InterviewMemoryContext;
  updateRemainingMinutes(sessionId: string, remainingMinutes: number): void;
  hasAskedSimilarQuestion(sessionId: string, question: string): boolean;
  buildBoundedPromptContext(
    sessionId: string,
    codeContext?: SanitizedCodeExecutionContext,
    maxRecentTurns?: number
  ): BoundedInterviewPromptContext;
  clearSession(sessionId: string): void;
}

export interface IInterviewOrchestrator {
  readonly isRealAIConfigured: boolean;
  readonly engineModeLabel: string;
  startInterview(params: {
    sessionId: string;
    candidateName: string;
    interviewerName: string;
    avatarGender: InterviewAvatarGender;
    config: InterviewConfig;
    problemContext?: InterviewMemoryContext['latestProblemContext'];
  }): Promise<{
    response: StructuredAIInterviewerResponse;
    memory: InterviewMemoryContext;
  }>;
  submitCandidateAnswer(params: {
    sessionId: string;
    candidateMessage: string;
    remainingMinutes: number;
    codeContext?: SanitizedCodeExecutionContext;
    turnIdempotencyKey?: string;
  }): Promise<{
    duplicateIgnored?: boolean;
    response: StructuredAIInterviewerResponse | null;
    memory: InterviewMemoryContext | null;
  }>;
  handleCodeEvent(params: {
    sessionId: string;
    problemTitle: string;
    problemStatement: string;
    language: ProgrammingLanguage;
    sourceCode: string;
    action: 'run' | 'submit' | 'snapshot';
    executionResult?: CodeExecutionResult | null;
    remainingMinutes: number;
  }): Promise<{
    response: StructuredAIInterviewerResponse | null;
    memory: InterviewMemoryContext | null;
  }>;
  getMemory(sessionId: string): InterviewMemoryContext | null;
  evaluateCompletedInterview(params: {
    sessionId: string;
    durationSpentMinutes: number;
    finalCode?: string;
    finalLanguage?: ProgrammingLanguage;
  }): Promise<InterviewReport>;
  disposeSession(sessionId: string): void;
}

/* -------------------------------------------------------------------------- */
/* 2. Speech-to-Text (STT) Service Interface                                  */
/* -------------------------------------------------------------------------- */

export interface SpeechRecognitionOptions {
  language?: string;
  continuous?: boolean;
  interimResults?: boolean;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onError?: (errorCode: string, message: string) => void;
}

export interface TranscriptChunk {
  text: string;
  confidence?: number;
  isFinal: boolean;
  isSimulatedOrBrowserLocal: boolean;
}

export interface ISpeechToTextService {
  isSupported(): boolean;
  startListening(options: SpeechRecognitionOptions): Promise<void>;
  stopListening(): void;
  transcribeAudioBlob?(audio: Blob, language?: string): Promise<TranscriptChunk>;
}

/* -------------------------------------------------------------------------- */
/* 3. Text-to-Speech (TTS) Service Interface                                  */
/* -------------------------------------------------------------------------- */

export interface SpeakRequest {
  text: string;
  voiceGender: InterviewAvatarGender;
  rate?: number;
  pitch?: number;
  language?: string;
  /** Optional word-boundary hook used to drive avatar speaking/lip cadence */
  onWordBoundary?: (charIndex: number, elapsedTimeMs?: number) => void;
}

export interface ITextToSpeechService {
  isSupported(): boolean;
  speak(request: SpeakRequest): Promise<void>;
  stop(): void;
  synthesizeAudioBuffer?(request: SpeakRequest): Promise<ArrayBuffer>;
}

/* -------------------------------------------------------------------------- */
/* 3b. Local Media Devices Service Interface (Camera, Mic & Audio Analysis)   */
/* -------------------------------------------------------------------------- */

export type MediaDeviceKind = 'videoinput' | 'audioinput' | 'audiooutput';

export interface MediaDeviceOption {
  deviceId: string;
  kind: MediaDeviceKind;
  label: string;
}

export type MediaErrorCode =
  | 'permission_denied'
  | 'device_not_found'
  | 'device_in_use'
  | 'unsupported_browser'
  | 'unknown';

export interface MediaAcquireResult {
  ok: boolean;
  stream: MediaStream | null;
  errorCode?: MediaErrorCode;
  errorMessage?: string;
}

export interface AudioLevelMonitorHandle {
  stop: () => void;
}

export interface IMediaDeviceService {
  isSupported(): boolean;
  enumerateDevices(): Promise<MediaDeviceOption[]>;
  requestMediaStream(constraints: {
    video: boolean | MediaTrackConstraints;
    audio: boolean | MediaTrackConstraints;
  }): Promise<MediaAcquireResult>;
  stopMediaStream(stream: MediaStream | null): void;
  startAudioLevelMonitor(
    stream: MediaStream,
    onLevel: (normalizedLevel0To100: number) => void
  ): AudioLevelMonitorHandle;
}

/* -------------------------------------------------------------------------- */
/* 3c. Video Session & WebRTC Signaling Architecture Contract                 */
/* -------------------------------------------------------------------------- */

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface WebRTCSignalingConfig {
  /** WebSocket / HTTPS signaling server URL (required for real remote human video calls) */
  signalingEndpoint?: string;
  iceServers: IceServerConfig[];
  roomToken?: string;
}

export type VideoSessionMode =
  | 'local_ai_simulation'
  | 'ai_avatar_stream'
  | 'webrtc_peer_call';

export type VideoConnectionQuality = 'local_only' | 'excellent' | 'good' | 'degraded' | 'offline';

export interface VideoSessionSnapshot {
  sessionId: string;
  mode: VideoSessionMode;
  connected: boolean;
  isRemotePeerConnected: boolean;
  quality: VideoConnectionQuality;
  localVideoActive: boolean;
  localAudioActive: boolean;
  statusLabel: string;
}

export interface IVideoSessionService {
  readonly mode: VideoSessionMode;
  connect(params: {
    sessionId: string;
    candidateId: string;
    localStream: MediaStream | null;
    webrtcConfig?: WebRTCSignalingConfig;
  }): Promise<VideoSessionSnapshot>;
  attachLocalStream(stream: MediaStream | null): void;
  setTrackEnabled(kind: 'audio' | 'video', enabled: boolean): void;
  getSnapshot(): VideoSessionSnapshot;
  disconnect(): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* 3d. Real-Time AI Avatar & Lip-Sync Provider Interface                      */
/* -------------------------------------------------------------------------- */

export type AvatarVisemeShape = 'rest' | 'small' | 'medium' | 'wide' | 'round';

export interface AvatarLipSyncFrame {
  viseme: AvatarVisemeShape;
  intensity: number; // 0..1
  timestampMs: number;
}

export interface IAIAvatarProvider {
  readonly providerType: 'static_portrait_reactive' | 'realtime_video_avatar';
  isStreamingSupported(): boolean;
  subscribeLipSync?(listener: (frame: AvatarLipSyncFrame) => void): () => void;
  attachRemoteVideoElement?(element: HTMLVideoElement | null): void;
  dispose(): void;
}

/* -------------------------------------------------------------------------- */
/* 3e. Continuous Hands-Free Voice Conversation & VAD Contracts               */
/* -------------------------------------------------------------------------- */

export type VoiceConversationState =
  | 'INITIALIZING'
  | 'AI_THINKING'
  | 'AI_SPEAKING'
  | 'WAITING_FOR_CANDIDATE'
  | 'CANDIDATE_SPEAKING'
  | 'PROCESSING_CANDIDATE_RESPONSE'
  | 'RECOVERING'
  | 'INTERVIEW_ENDED'
  | 'ERROR';

export interface AudioPlaybackLifecycle {
  turnId: string;
  generationCompleted: boolean;
  audioStreamCompleted: boolean;
  audioPlaybackCompleted: boolean;
  totalChunks: number;
  completedChunks: number;
  activeChunkText: string | null;
  source: 'webrtc_avatar' | 'streaming_audio_queue' | 'browser_speech_synthesis' | 'none';
}

export interface VoiceDiagnosticLogEntry {
  timestamp: string;
  event: string;
  state: VoiceConversationState;
  turnId?: string;
  detail?: string;
}

export type VoiceActivityEventType =
  | 'speech_start'
  | 'natural_pause'
  | 'speech_end'
  | 'long_silence'
  | 'barge_in'
  | 'energy';

export interface VoiceActivityEvent {
  type: VoiceActivityEventType;
  timestampMs: number;
  rms: number;
  normalizedLevel: number; // 0..100
  noiseFloor: number;
  speechDurationMs?: number;
  silenceDurationMs?: number;
}

export interface VADConfig {
  /** Minimum RMS above adaptive noise floor to detect speech start (default: 0.026) */
  speechThreshold?: number;
  /** Higher RMS above noise floor required to interrupt WebRTC-AEC AI audio (default: 0.075) */
  bargeInThreshold?: number;
  /** Consecutive ms of speech energy before emitting speech_start (default: 160ms) */
  minSpeechTriggerMs?: number;
  /** Consecutive ms of higher speech energy during WebRTC-AEC playback to trigger barge-in (default: 300ms) */
  bargeInHoldMs?: number;
  /** Short pause indicator threshold — NEVER submits turn (default: 700ms) */
  naturalPauseMs?: number;
  /** Sustained post-speech silence required to finalize candidate turn (default: 2000ms) */
  endOfTurnSilenceMs?: number;
  /** Minimum actual speech duration before end-of-turn silence can finalize (default: 300ms) */
  minSpeechDurationMs?: number;
  /** Extended silence while waiting for candidate to begin speaking (default: 15000ms) */
  longSilenceMs?: number;
  /** Frame sampling interval in ms when bound to browser MediaStream (default: 50ms) */
  sampleIntervalMs?: number;
}

export interface IVoiceActivityDetectionService {
  readonly isActive: boolean;
  readonly isCandidateSpeechActive: boolean;
  start(stream: MediaStream | null, config?: VADConfig): Promise<void>;
  /** Deterministic frame injection hook for automated tests and custom AudioWorklet pipelines */
  feedAudioFrame(rms: number, timestampMs?: number): void;
  setInterviewerSpeaking(speaking: boolean, options?: { allowAcousticBargeIn?: boolean }): void;
  setMuted(muted: boolean): void;
  resetTurnState(): void;
  updateConfig(partial: Partial<VADConfig>): void;
  subscribe(listener: (event: VoiceActivityEvent) => void): () => void;
  stop(): void;
}

export type ContinuousRecognitionErrorCode =
  | 'permission_denied'
  | 'device_unavailable'
  | 'network_error'
  | 'recognition_error'
  | 'provider_timeout'
  | 'unsupported_browser'
  | 'aborted';

export interface ContinuousSpeechTranscriptUpdate {
  interimText: string;
  accumulatedFinalText: string;
  combinedText: string;
  isFinalChunk: boolean;
  confidence?: number;
  provider: 'browser_web_speech' | 'streaming_websocket_stt';
}

export interface ContinuousSpeechRecognitionCallbacks {
  language?: string;
  onTranscriptUpdate: (update: ContinuousSpeechTranscriptUpdate) => void;
  onStatusChange?: (status: 'idle' | 'listening' | 'restarting' | 'error') => void;
  onError?: (code: ContinuousRecognitionErrorCode, message: string, recoverable: boolean) => void;
}

export interface IContinuousSpeechRecognitionService {
  readonly providerKind: 'browser_web_speech' | 'streaming_websocket_stt';
  isSupported(): boolean;
  isListening(): boolean;
  start(callbacks: ContinuousSpeechRecognitionCallbacks): Promise<boolean>;
  pause(): void;
  resume(): Promise<boolean>;
  /** Flushes pending final recognition results cleanly (waiting briefly for cloud STT commit) */
  flushFinalTranscript?(maxWaitMs?: number): Promise<string>;
  /** Consumes and clears accumulated turn transcript cleanly after VAD end-of-turn */
  consumeAccumulatedTranscript(): string;
  peekAccumulatedTranscript(): string;
  clearTranscriptBuffer(): void;
  stop(): void;
  dispose(): void;
}

/* -------------------------------------------------------------------------- */
/* 3f. Real-Time Photorealistic Streaming Avatar & Session Manager Contracts  */
/* -------------------------------------------------------------------------- */

export type AvatarConnectionState =
  | 'INITIALIZING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'SPEAKING'
  | 'LISTENING'
  | 'THINKING'
  | 'RECONNECTING'
  | 'DISCONNECTED'
  | 'FAILED';

export type AvatarExpressionState =
  | 'idle'
  | 'speaking'
  | 'listening'
  | 'candidate_speaking'
  | 'thinking'
  | 'generating';

export type AvatarProviderKind =
  | 'tavus_cvi_webrtc'
  | 'heygen_liveavatar_webrtc'
  | 'custom_webrtc_avatar'
  | 'demo_fallback';

/**
 * Exact 11 Context-Aware Facial Expression States driven by conversation context
 * and validated LLM emotion metadata (never randomly cycled).
 */
export type InterviewerExpressionId =
  | 'GREETING'
  | 'SPEAKING'
  | 'LISTENING'
  | 'THINKING'
  | 'CURIOUS'
  | 'SURPRISED'
  | 'HAPPY'
  | 'SERIOUS'
  | 'DISAPPOINTED_OR_CONCERNED'
  | 'ENCOURAGING'
  | 'FAREWELL';

export type InterviewerEmotionId =
  | 'warm'
  | 'curious'
  | 'surprised'
  | 'happy'
  | 'serious'
  | 'concerned'
  | 'encouraging'
  | 'neutral';

export type InterviewerSpeakingStyle =
  | 'warm_welcoming'
  | 'professional_and_natural'
  | 'analytical_focused'
  | 'supportive_reassuring'
  | 'calm_closing';

export type InterviewerConversationalIntent =
  | 'greeting'
  | 'technical_follow_up'
  | 'clarification'
  | 'encouragement'
  | 'misconception_probe'
  | 'praise_and_escalate'
  | 'problem_reveal'
  | 'code_review'
  | 'complexity_probe'
  | 'farewell';

export interface StructuredAIExpressionDirective {
  spoken_text: string;
  conversational_intent: InterviewerConversationalIntent;
  emotion: InterviewerEmotionId;
  expression: InterviewerExpressionId;
  speaking_style: InterviewerSpeakingStyle;
  response_context: string;
  next_interview_stage: string;
}

/**
 * Exact 11-State Real-Time Avatar Session Lifecycle.
 */
export type AvatarSessionLifecycleState =
  | 'INITIALIZING'
  | 'REQUESTING_PERMISSIONS'
  | 'CONNECTING_AVATAR'
  | 'AVATAR_READY'
  | 'INTERVIEWER_SPEAKING'
  | 'CANDIDATE_LISTENING'
  | 'PROCESSING_RESPONSE'
  | 'AVATAR_THINKING'
  | 'RECOVERING_CONNECTION'
  | 'INTERVIEW_ENDED'
  | 'ERROR';

export type ProviderExpressionSupportLevel =
  | 'native_api_event'
  | 'mapped_closest_emotion'
  | 'context_cue_only'
  | 'unsupported_fallback';

export interface ProviderExpressionMapping {
  expression: InterviewerExpressionId;
  emotion: InterviewerEmotionId;
  providerEmotionValue: string | null;
  providerContextCue: string;
  supportLevel: ProviderExpressionSupportLevel;
  description: string;
}

export interface AvatarSessionGrant {
  provider: Exclude<AvatarProviderKind, 'demo_fallback'>;
  interviewId: string;
  sessionId: string;
  providerConversationId: string;
  /** Short-lived Daily room URL or WebRTC connection URL issued by backend (no API keys!) */
  conversationUrl?: string;
  sessionToken?: string;
  avatarId: string;
  personaId?: string;
  sdpOffer?: string;
  iceServers?: IceServerConfig[];
  controlEndpointUrl?: string;
  expiresAt?: string;
  supportedExpressions?: InterviewerExpressionId[];
}

export interface IAvatarProviderAdapter {
  readonly provider: AvatarProviderKind;
  readonly displayName: string;
  readonly isLiveVideoProvider: boolean;
  mapExpression(
    expression: InterviewerExpressionId,
    emotion: InterviewerEmotionId
  ): ProviderExpressionMapping;
  connect(grant: AvatarSessionGrant): Promise<{
    videoStream: MediaStream | null;
    audioStream: MediaStream | null;
  }>;
  speak(
    text: string,
    options?: {
      turnId?: string;
      expressionMapping?: ProviderExpressionMapping;
    }
  ): Promise<void>;
  interrupt(): Promise<void>;
  applyExpression(mapping: ProviderExpressionMapping): Promise<void>;
  enterListeningMode(): Promise<void>;
  attachMediaElements(videoEl: HTMLVideoElement | null, audioEl?: HTMLAudioElement | null): void;
  getRemoteVideoStream(): MediaStream | null;
  getRemoteAudioStream(): MediaStream | null;
  subscribeEvents(
    listener: (event: {
      type:
        | 'connected'
        | 'speaking_started'
        | 'speaking_stopped'
        | 'reconnecting'
        | 'disconnected'
        | 'error';
      detail?: string;
    }) => void
  ): () => void;
  disconnect(): Promise<void>;
}

export interface AvatarSessionBootstrapResponse {
  provider: Exclude<AvatarProviderKind, 'demo_fallback'>;
  sessionId: string;
  /** Short-lived provider session token issued strictly by backend — never a permanent API key */
  sessionToken: string;
  avatarId: string;
  sdpOffer?: string;
  iceServers?: IceServerConfig[];
  controlEndpointUrl?: string;
  websocketUrl?: string;
  expiresAt?: string;
}

export interface RealTimeAvatarSessionConfig {
  interviewSessionId: string;
  avatarGender: InterviewAvatarGender;
  personaName: string;
  personaAvatarId: string;
  language?: string;
  /** Optional backend endpoint that exchanges auth for short-lived HeyGen/Tavus session credentials */
  sessionApiUrl?: string;
}

export interface RealTimeAvatarSnapshot {
  provider: AvatarProviderKind;
  providerDisplayName?: string;
  isLiveVideoProvider: boolean;
  isLiveVideoConnected: boolean;
  hasActiveVideoTrack: boolean;
  connectionState: AvatarConnectionState;
  lifecycleState?: AvatarSessionLifecycleState;
  expressionState: AvatarExpressionState;
  activeExpression?: InterviewerExpressionId;
  activeEmotion?: InterviewerEmotionId;
  expressionSupportLevel?: ProviderExpressionSupportLevel;
  expressionDescription?: string;
  configurationNotice?: string | null;
  errorMessage: string | null;
  statusLabel: string;
  lipSyncSource: 'webrtc_provider_stream' | 'demo_audio_cadence';
}

export interface IRealTimeAvatarService {
  readonly provider: AvatarProviderKind;
  readonly isLiveVideoProvider: boolean;
  initializeSession(config: RealTimeAvatarSessionConfig): Promise<void>;
  connect(): Promise<MediaStream | null>;
  speak(
    text: string,
    options?: {
      turnId?: string;
      voiceGender?: InterviewAvatarGender;
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<void>;
  interrupt(): Promise<void>;
  setExpression(expression: AvatarExpressionState): void;
  applyExpressionDirective?(directive: StructuredAIExpressionDirective): Promise<void>;
  attachMediaElements?(videoEl: HTMLVideoElement | null, audioEl?: HTMLAudioElement | null): void;
  getRemoteStream(): MediaStream | null;
  getSnapshot(): RealTimeAvatarSnapshot;
  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void;
  reconnect(): Promise<MediaStream | null>;
  disconnect(): Promise<void>;
}

export interface IAvatarSessionManager {
  startSession(config: Omit<RealTimeAvatarSessionConfig, 'personaAvatarId'>): Promise<RealTimeAvatarSnapshot>;
  speak(
    text: string,
    options?: {
      turnId?: string;
      voiceGender?: InterviewAvatarGender;
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<{
    handledByLiveAvatar: boolean;
  }>;
  interrupt(): Promise<void>;
  syncExpression(expression: AvatarExpressionState): void;
  applyExpressionDirective?(directive: StructuredAIExpressionDirective): Promise<void>;
  attachVideoElement(element: HTMLVideoElement | null): void;
  attachAudioElement?(element: HTMLAudioElement | null): void;
  getRemoteStream(): MediaStream | null;
  getSnapshot(): RealTimeAvatarSnapshot;
  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void;
  reconnect(): Promise<RealTimeAvatarSnapshot>;
  endSession(): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* 4. WebSocket Real-Time Interview Transport Interface                       */
/* -------------------------------------------------------------------------- */

export type InterviewSocketConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export type InterviewSocketEvent =
  | { type: 'session.started'; sessionId: string; timestamp: string }
  | { type: 'interviewer.speaking'; isSpeaking: boolean }
  | { type: 'interviewer.message'; stage: DSAInterviewStageId; content: string }
  | { type: 'candidate.transcript'; content: string; isFinal: boolean }
  | { type: 'code.snapshot'; language: ProgrammingLanguage; code: string }
  | { type: 'stage.changed'; stage: DSAInterviewStageId }
  | { type: 'session.ended'; reason: 'completed' | 'candidate_left' | 'timeout' };

export interface IInterviewWebSocketClient {
  connect(sessionId: string, authToken?: string): Promise<void>;
  disconnect(): void;
  sendEvent(event: InterviewSocketEvent): void;
  subscribe(listener: (event: InterviewSocketEvent) => void): () => void;
  getState(): InterviewSocketConnectionState;
}

/* -------------------------------------------------------------------------- */
/* 5. Secure Code Execution Service Interface (Judge0 / Sandbox Ready)        */
/* -------------------------------------------------------------------------- */

export interface ICodeExecutionService {
  runCode(request: CodeExecutionRequest): Promise<CodeExecutionResult>;
  submitCode(request: CodeExecutionRequest): Promise<CodeExecutionResult>;
}

/* -------------------------------------------------------------------------- */
/* 6. AI Interview Evaluation & Scorecard Service Interface                   */
/* -------------------------------------------------------------------------- */

export interface InterviewEvaluationRequest {
  config: InterviewConfig;
  problemTitle: string;
  problemDifficulty: Difficulty;
  candidateMessages: string[];
  finalCode: string;
  finalLanguage: ProgrammingLanguage;
  executionHistory: CodeExecutionResult[];
  completedStages: DSAInterviewStageId[];
  durationSpentMinutes: number;
}

export interface IInterviewEvaluationService {
  evaluateSession(request: InterviewEvaluationRequest): Promise<InterviewReport>;
}
