#include <jni.h>
#include "LokdinDspEngine.h"

static lokdin::LokdinDspEngine gEngine;

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeStart(JNIEnv*, jobject, jint sampleRate) {
    return gEngine.start(sampleRate) ? JNI_TRUE : JNI_FALSE;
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
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetLimiter(JNIEnv*, jobject, jboolean enabled) {
    gEngine.setLimiterEnabled(enabled == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeSetTestTone(JNIEnv*, jobject, jboolean enabled) {
    gEngine.setTestToneEnabled(enabled == JNI_TRUE);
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

JNIEXPORT jint JNICALL
Java_com_lokdin_audio_LokdinNativeBridge_nativeGetSampleRate(JNIEnv*, jobject) {
    return gEngine.getNegotiatedSampleRate();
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