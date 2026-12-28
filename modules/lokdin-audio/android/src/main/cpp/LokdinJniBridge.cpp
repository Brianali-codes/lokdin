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
Java_com_lokdin_audio_LokdinNativeBridge_nativeUpdateBand(
    JNIEnv*, jobject,
    jint index, jint type, jdouble freqHz, jdouble gainDb, jdouble q, jboolean enabled, jint channel
) {
    gEngine.updateBand(
        index,
        static_cast<lokdin::FilterType>(type),
        freqHz,
        gainDb,
        q,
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
    float peakL = 0.0f, peakR = 0.0f;
    bool overloaded = false;
    gEngine.readPeakTelemetry(peakL, peakR, overloaded);

    jfloatArray arr = env->NewFloatArray(3);
    if (arr != nullptr) {
        jfloat vals[3] = { peakL, peakR, overloaded ? 1.0f : 0.0f };
        env->SetFloatArrayRegion(arr, 0, 3, vals);
    }
    return arr;
}

JNIEXPORT jfloatArray JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetVisualizerSamples(JNIEnv* env, jobject) {
    float samples[lokdin::kVisualizerSize];
    gEngine.readVisualizerSamples(samples);

    jfloatArray arr = env->NewFloatArray(lokdin::kVisualizerSize);
    if (arr != nullptr) {
        env->SetFloatArrayRegion(arr, 0, lokdin::kVisualizerSize, samples);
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

} // extern "C"