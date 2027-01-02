// Each `@public` value is used by apps/mobile, which Up.computer keeps outside
// the pnpm workspace.
export {
  /** @public */
  VoiceInputController,
  resolveVoiceInputState,
  retriesKeptDictation,
  MICROPHONE_PERMISSION_ERROR,
  /** @public */
  voiceInputBlocksSubmission,
  type VoiceDraftSnapshot,
  type VoiceInputControllerDependencies,
  type VoiceInputErrorCode,
  type VoiceInputFailure,
  type VoiceInputPhase,
  type VoiceInputState,
  type VoiceRecorder,
  type VoiceRecordingHandler,
  type VoiceRecorderStatus,
} from "./controller.ts";
export {
  cancelEnvironmentSpeechModelDownload,
  downloadEnvironmentSpeechModel,
  getEnvironmentSpeechModels,
  getCloudSpeechKeys,
  getCloudSpeechModels,
  requireCloudSpeechKey,
  setCloudSpeechKey,
  startOpenRouterSignIn,
  finishOpenRouterSignIn,
  getOpenRouterSignInStatus,
  transcribeCloudPcm,
  getEnvironmentSpeechStatus,
  getEnvironmentSpeechStreamUrl,
  getSpeechModelDownloadOutcome,
  /** @public */
  installEnvironmentSpeechModel,
  linkEnvironmentSpeechModels,
  postProcessEnvironmentTranscript,
  removeEnvironmentSpeechModel,
  selectEnvironmentSpeechModel,
  prewarmEnvironmentSpeech,
  unloadEnvironmentSpeechModel,
  transcribeEnvironmentPcm,
  updateEnvironmentSpeechAcceleration,
  updateEnvironmentSpeechModelUnloadTimeout,
} from "./environment.ts";
export {
  activeAudioChoice,
  AudioChoice,
  AudioDestination,
  AudioGrant,
  pendingAudioGrant,
  VOICE_AUDIO_GRANT_STORAGE_KEY,
  voiceAudioGrantSavedKey,
  voiceDestinationDisconnected,
} from "./destination.ts";
export { openSpeechStream } from "./stream.ts";
export {
  /** @public */
  VoiceTranscriptionError,
  keepUnlessRefused,
  voiceConnectionLost,
  /** @public */
  throwIfVoiceTranscriptionAborted,
  type PreparedVoiceTranscription,
  type VoiceStreamingSession,
  type VoiceTranscriber,
  type VoiceTranscriptionErrorCode,
  type VoiceTranscriptionOptions,
} from "./transcription.ts";

export {
  cancelSpeechSynthesisModelDownload,
  downloadSpeechSynthesisModel,
  getSpeechSynthesisModels,
  getSpeechSynthesisTimings,
  isSpeechModelBusyError,
  speechModelDownloadErrorDetail,
  speakSpeechMath,
  linkSpeechSynthesisModels,
  prepareSpeechSynthesis,
  removeSpeechSynthesisModel,
  startSpeechSynthesis,
  stopSpeechSynthesis,
} from "./environment.ts";
