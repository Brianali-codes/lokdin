#include <jni.h>
#include "LokdinDspEngine.h"

static lokdin::LokdinDspEngine gEngine;

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeStart(JNIEnv*, jobject, jint sampleRate) {
    return gEngine.start(sampleRate) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeStartWithOptions(
    JNIEnv*, jobject, jint sampleRate, jint audioApi, jboolean exclusive, jint bufferBurstMultiplier
) {
    return gEngine.startWithOptions(
        sampleRate, audioApi, exclusive == JNI_TRUE, bufferBurstMultiplier
    ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeStop(JNIEnv*, jobject) {
    gEngine.stop();
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetPreampDb(JNIEnv*, jobject, jfloat db) {
    gEngine.setPreampDb(db);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetReplayGainDb(JNIEnv*, jobject, jfloat db) {
    gEngine.setReplayGainDb(db);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetHeadroomDb(JNIEnv*, jobject, jfloat db) {
    gEngine.setHeadroomDb(db);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetLimiter(JNIEnv*, jobject, jboolean enabled) {
    gEngine.setLimiterEnabled(enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetTestTone(JNIEnv*, jobject, jboolean enabled) {
    gEngine.setTestToneEnabled(enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetMutedFade(JNIEnv*, jobject, jboolean muted) {
    gEngine.setMutedFade(muted == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetFadeRamp(
    JNIEnv*, jobject, jfloat targetGain, jfloat durationMs, jint curveType
) {
    gEngine.setFadeRamp(targetGain, durationMs, curveType);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetSoftwareVolume(JNIEnv*, jobject, jfloat linearGain) {
    gEngine.setSoftwareVolume(linearGain);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeUpdateBand(
    JNIEnv*, jobject,
    jint index, jint type, jdouble freqHz, jdouble gainDb, jdouble q, jboolean enabled, jint channel
) {
    gEngine.updateBand(
        index,
        static_cast<lokdin::FilterType>(type),
        freqHz, gainDb, q,
        enabled == JNI_TRUE,
        static_cast<lokdin::ChannelMode>(channel)
    );
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetToneBass(
    JNIEnv*, jobject, jdouble freqHz, jdouble gainDb, jdouble q, jboolean enabled
) {
    gEngine.setToneBass(freqHz, gainDb, q, enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetToneTreble(
    JNIEnv*, jobject, jdouble freqHz, jdouble gainDb, jdouble q, jboolean enabled
) {
    gEngine.setToneTreble(freqHz, gainDb, q, enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetStereoX(JNIEnv*, jobject, jfloat width) {
    gEngine.setStereoX(width);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetMono(JNIEnv*, jobject, jboolean enabled) {
    gEngine.setMono(enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetBalance(JNIEnv*, jobject, jfloat balance) {
    gEngine.setBalance(balance);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetReverb(
    JNIEnv*, jobject, jboolean enabled, jfloat roomSize, jfloat damping, jfloat wetMix, jfloat width
) {
    gEngine.setReverb(enabled == JNI_TRUE, roomSize, damping, wetMix, width);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetSubBassSynth(
    JNIEnv*, jobject, jfloat drive, jfloat subMix, jfloat cutoffHz
) {
    gEngine.setSubBassSynth(drive, subMix, cutoffHz);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetAnalogColor(
    JNIEnv*, jobject, jfloat tubeDrive, jfloat tapeDrive, jfloat exciterMix
) {
    gEngine.setAnalogColor(tubeDrive, tapeDrive, exciterMix);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetMultibandComp(
    JNIEnv*, jobject,
    jfloat lowThreshDb, jfloat midThreshDb, jfloat highThreshDb,
    jfloat ratio, jfloat makeupDb, jfloat mix
) {
    gEngine.setMultibandComp(lowThreshDb, midThreshDb, highThreshDb, ratio, makeupDb, mix);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetSpatialFx(
    JNIEnv*, jobject, jfloat crossfeedAmount, jfloat haasMs, jboolean invertL, jboolean invertR
) {
    gEngine.setSpatialFx(crossfeedAmount, haasMs, invertL == JNI_TRUE, invertR == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetLoudness(JNIEnv*, jobject, jfloat amount) {
    gEngine.setLoudness(amount);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetOutputHygiene(
    JNIEnv*, jobject, jboolean dcBlocker, jboolean dither
) {
    gEngine.setOutputHygiene(dcBlocker == JNI_TRUE, dither == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetDspBypass(
    JNIEnv*, jobject, jboolean bypass, jboolean loudnessMatched
) {
    gEngine.setDspBypass(bypass == JNI_TRUE, loudnessMatched == JNI_TRUE);
}

JNIEXPORT jint JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetSampleRate(JNIEnv*, jobject) {
    return gEngine.getNegotiatedSampleRate();
}

JNIEXPORT jint JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetAudioApi(JNIEnv*, jobject) {
    return gEngine.getActiveAudioApi();
}

JNIEXPORT jfloatArray JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetPeakAndOverload(JNIEnv* env, jobject) {
    float vals[3] = {0.0f, 0.0f, 0.0f};
    gEngine.getPeakAndOverload(vals);
    jfloatArray arr = env->NewFloatArray(3);
    if (arr != nullptr) {
        env->SetFloatArrayRegion(arr, 0, 3, vals);
    }
    return arr;
}

JNIEXPORT jfloatArray JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetVisualizerSamples(JNIEnv* env, jobject) {
    float buf[lokdin::kVisualizerSize];
    gEngine.getVisualizerSamples(buf);
    jfloatArray arr = env->NewFloatArray(lokdin::kVisualizerSize);
    if (arr != nullptr) {
        env->SetFloatArrayRegion(arr, 0, lokdin::kVisualizerSize, buf);
    }
    return arr;
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativePushPcm(JNIEnv* env, jobject, jfloatArray pcm, jint length) {
    if (length <= 0) return;
    jfloat* samples = env->GetFloatArrayElements(pcm, nullptr);
    if (samples != nullptr) {
        gEngine.pushPcm(samples, length);
        env->ReleaseFloatArrayElements(pcm, samples, JNI_ABORT);
    }
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeClearBuffer(JNIEnv*, jobject) {
    gEngine.clearBuffer();
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativePushCrossfadePcm(JNIEnv* env, jobject, jfloatArray pcm, jint length) {
    if (length <= 0) return;
    jfloat* samples = env->GetFloatArrayElements(pcm, nullptr);
    if (samples != nullptr) {
        gEngine.pushCrossfadePcm(samples, length);
        env->ReleaseFloatArrayElements(pcm, samples, JNI_ABORT);
    }
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeClearCrossfadeBuffer(JNIEnv*, jobject) {
    gEngine.clearCrossfadeBuffer();
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeTriggerCrossfade(JNIEnv*, jobject, jfloat durationMs, jint curveType) {
    gEngine.triggerCrossfade(durationMs, curveType);
}

} // extern "C"