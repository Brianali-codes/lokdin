#pragma once
#include <oboe/Oboe.h>
#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include "BiquadFilter.h"
#include "PcmRingBuffer.h"
#include "AdvancedDspModules.h"

namespace lokdin {

constexpr int32_t kMaxBands = 64;
constexpr int32_t kVisualizerSize = 64;

struct FilterBank {
    std::array<BiquadCoeffs, kMaxBands> bands{};
    int32_t activeCount = 0;
};

class StereoReverb {
public:
    void reset() noexcept {
        for (auto& b : combBufL_) b.fill(0.0f);
        for (auto& b : combBufR_) b.fill(0.0f);
        combIdxL_.fill(0);
        combIdxR_.fill(0);
        combLpL_.fill(0.0);
        combLpR_.fill(0.0);
    }

    void process(double& l, double& r, float roomSize, float damping, float wetMix, float width) noexcept {
        if (wetMix <= 0.001f) return;

        const double fb = 0.28 + static_cast<double>(roomSize) * 0.66;
        const double damp1 = static_cast<double>(damping) * 0.45;
        const double damp2 = 1.0 - damp1;
        const double inMono = (l + r) * 0.015;

        double outL = 0.0;
        double outR = 0.0;

        for (size_t i = 0; i < 4; ++i) {
            const size_t lenL = kCombLensL[i];
            const size_t idxL = combIdxL_[i];
            const double delayedL = static_cast<double>(combBufL_[i][idxL]);
            combLpL_[i] = delayedL * damp2 + combLpL_[i] * damp1;
            combBufL_[i][idxL] = static_cast<float>(inMono + combLpL_[i] * fb);
            combIdxL_[i] = (idxL + 1) % lenL;
            outL += delayedL;

            const size_t lenR = kCombLensR[i];
            const size_t idxR = combIdxR_[i];
            const double delayedR = static_cast<double>(combBufR_[i][idxR]);
            combLpR_[i] = delayedR * damp2 + combLpR_[i] * damp1;
            combBufR_[i][idxR] = static_cast<float>(inMono + combLpR_[i] * fb);
            combIdxR_[i] = (idxR + 1) % lenR;
            outR += delayedR;
        }

        const double w1 = static_cast<double>(wetMix) * (static_cast<double>(width) * 0.5 + 0.5);
        const double w2 = static_cast<double>(wetMix) * ((1.0 - static_cast<double>(width)) * 0.5);
        const double dry = 1.0 - static_cast<double>(wetMix) * 0.5;

        const double finalL = l * dry + outL * w1 + outR * w2;
        const double finalR = r * dry + outR * w1 + outL * w2;
        l = finalL;
        r = finalR;
    }

private:
    static constexpr std::array<size_t, 4> kCombLensL = {1116, 1188, 1277, 1356};
    static constexpr std::array<size_t, 4> kCombLensR = {1139, 1211, 1300, 1379};

    std::array<std::array<float, 1400>, 4> combBufL_{};
    std::array<std::array<float, 1400>, 4> combBufR_{};
    std::array<size_t, 4> combIdxL_{};
    std::array<size_t, 4> combIdxR_{};
    std::array<double, 4> combLpL_{};
    std::array<double, 4> combLpR_{};
};

class LokdinDspEngine : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
public:
    bool start(int32_t requestedSampleRate = 0);
    bool startWithOptions(
        int32_t requestedSampleRate,
        int32_t audioApi,
        bool exclusive,
        int32_t bufferBurstMultiplier
    );
    void stop();

    // Gain & Transport
    void setPreampDb(float db) noexcept;
    void setReplayGainDb(float db) noexcept;
    void setHeadroomDb(float db) noexcept;
    void setLimiterEnabled(bool enabled) noexcept;
    void setTestToneEnabled(bool enabled) noexcept;
    void setMutedFade(bool muted) noexcept;
    void setSoftwareVolume(float linearGain) noexcept;
    void setFadeRamp(float targetGain, float durationMs, int32_t curveType) noexcept;
    void triggerCrossfade(float durationMs, int32_t curveType) noexcept;

    // 64-Band EQ & Tone
    void updateBand(
        int32_t index, FilterType type, double freqHz, double gainDb,
        double q, bool enabled, ChannelMode channel
    ) noexcept;
    void setToneBass(double freqHz, double gainDb, double q, bool enabled) noexcept;
    void setToneTreble(double freqHz, double gainDb, double q, bool enabled) noexcept;

    // Spatial & Reverb
    void setStereoX(float width) noexcept;
    void setMono(bool enabled) noexcept;
    void setBalance(float balance) noexcept;
    void setReverb(bool enabled, float roomSize, float damping, float wetMix, float width) noexcept;

    // Advanced DSP
    void setSubBassSynth(float drive, float subMix, float cutoffHz) noexcept;
    void setAnalogColor(float tubeDrive, float tapeDrive, float exciterMix) noexcept;
    void setMultibandComp(
        float lowThreshDb, float midThreshDb, float highThreshDb,
        float ratio, float makeupDb, float mix
    ) noexcept;
    void setSpatialFx(float crossfeedAmount, float haasMs, bool invertL, bool invertR) noexcept;
    void setLoudness(float amount) noexcept;
    void setOutputHygiene(bool dcBlocker, bool dither) noexcept;
    void setDspBypass(bool bypass, bool loudnessMatched) noexcept;

    // Dual-Deck Ring Buffers
    void pushPcm(const float* samples, int32_t numSamples) noexcept {
        ringBuffer_.write(samples, static_cast<size_t>(numSamples));
    }
    void clearBuffer() noexcept {
        ringBuffer_.clear();
    }
    void pushCrossfadePcm(const float* samples, int32_t numSamples) noexcept {
        crossfadeRingBuffer_.write(samples, static_cast<size_t>(numSamples));
    }
    void clearCrossfadeBuffer() noexcept {
        crossfadeRingBuffer_.clear();
    }

    // Telemetry
    int32_t getNegotiatedSampleRate() const noexcept { return sampleRate_.load(std::memory_order_relaxed); }
    int32_t getActiveAudioApi() const noexcept { return activeAudioApi_.load(std::memory_order_relaxed); }
    void getPeakAndOverload(float out3[3]) noexcept;
    void getVisualizerSamples(float outBuf[kVisualizerSize]) const noexcept;

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream* audioStream,
        void* audioData,
        int32_t numFrames
    ) override;

    void onErrorAfterClose(oboe::AudioStream* oboeStream, oboe::Result error) override;

private:
    std::mutex streamMutex_;
    std::shared_ptr<oboe::AudioStream> stream_;
    std::atomic<int32_t> sampleRate_{48000};
    std::atomic<int32_t> activeAudioApi_{0};

    // Remembered stream options for seamless Bluetooth/headphone reconnect
    std::atomic<int32_t> lastReqSampleRate_{0};
    std::atomic<int32_t> lastAudioApi_{0};
    std::atomic<bool> lastExclusive_{false};
    std::atomic<int32_t> lastBurstMult_{4};

    // Gain & Transport
    std::atomic<float> preampLinear_{1.0f};
    std::atomic<float> replayGainLinear_{1.0f};
    std::atomic<float> headroomLinear_{1.0f};
    std::atomic<float> softwareVolume_{1.0f};
    std::atomic<bool> limiterEnabled_{true};
    std::atomic<bool> testToneEnabled_{false};
    std::atomic<bool> mutedFade_{false};
    std::atomic<float> fadeTarget_{1.0f};
    std::atomic<float> fadeDurationMs_{12.0f};
    std::atomic<int32_t> fadeCurveType_{1};

    // Double-buffered 64-band EQ
    FilterBank banks_[2];
    std::atomic<int32_t> activeBank_{0};
    std::array<BiquadState, kMaxBands> stateL_{};
    std::array<BiquadState, kMaxBands> stateR_{};

    // Double-buffered Tone shelves
    BiquadCoeffs bassCoeffs_[2];
    std::atomic<int32_t> activeBass_{0};
    BiquadState bassStateL_{}, bassStateR_{};

    BiquadCoeffs trebleCoeffs_[2];
    std::atomic<int32_t> activeTreble_{0};
    BiquadState trebleStateL_{}, trebleStateR_{};

    // Fletcher-Munson Loudness shelves
    BiquadCoeffs loudLowCoeffs_[2];
    BiquadCoeffs loudHighCoeffs_[2];
    std::atomic<int32_t> activeLoudness_{0};
    BiquadState loudLowL_{}, loudLowR_{}, loudHighL_{}, loudHighR_{};

    // Spatial & Reverb atomics
    std::atomic<float> stereoX_{1.0f};
    std::atomic<bool> monoEnabled_{false};
    std::atomic<float> balance_{0.0f};
    std::atomic<bool> reverbEnabled_{false};
    std::atomic<float> reverbRoom_{0.42f};
    std::atomic<float> reverbDamp_{0.55f};
    std::atomic<float> reverbWet_{0.22f};
    std::atomic<float> reverbWidth_{0.80f};

    // Advanced DSP atomics
    std::atomic<float> subDrive_{0.0f};
    std::atomic<float> subMix_{0.0f};
    std::atomic<float> subCutoffHz_{75.0f};

    std::atomic<float> tubeDrive_{0.0f};
    std::atomic<float> tapeDrive_{0.0f};
    std::atomic<float> exciterMix_{0.0f};

    std::atomic<float> compLowThresh_{-18.0f};
    std::atomic<float> compMidThresh_{-18.0f};
    std::atomic<float> compHighThresh_{-18.0f};
    std::atomic<float> compRatio_{3.0f};
    std::atomic<float> compMakeupDb_{0.0f};
    std::atomic<float> compMix_{0.0f};

    std::atomic<float> crossfeedAmt_{0.0f};
    std::atomic<float> haasMs_{0.0f};
    std::atomic<bool> invertL_{false};
    std::atomic<bool> invertR_{false};

    std::atomic<bool> dcBlockerEnabled_{true};
    std::atomic<bool> ditherEnabled_{true};
    std::atomic<bool> dspBypass_{false};
    std::atomic<bool> loudnessMatchedBypass_{true};

    // Audio-thread-only DSP instances
    DcBlocker dcBlocker_{};
    SubBassSynth subBass_{};
    AnalogColorizer colorizer_{};
    MultibandCompressor multibandComp_{};
    SpatialProcessor spatialFx_{};
    StereoReverb reverb_{};
    TpdfDither dither_{};

    // Dual-Deck Ring Buffers & Crossfade State
    PcmRingBuffer ringBuffer_{};
    PcmRingBuffer crossfadeRingBuffer_{};
    std::atomic<bool> crossfadeActive_{false};
    std::atomic<bool> crossfadeResetReq_{false};
    std::atomic<float> crossfadeDurationMs_{3000.0f};
    std::atomic<int32_t> crossfadeCurveType_{1};
    double crossfadeProgress_ = 1.0;

    double testPhase_ = 0.0;
    double fadeGain_ = 1.0;
    double fadeProgress_ = 1.0;
    double lastDryL_ = 0.0;
    double lastDryR_ = 0.0;
    double dryRms_ = 0.01;
    double wetRms_ = 0.01;

    // Lock-free Telemetry
    std::atomic<float> peakL_{0.0f};
    std::atomic<float> peakR_{0.0f};
    std::atomic<bool> overloaded_{false};
    std::array<std::atomic<float>, kVisualizerSize> visualizerTap_{};
};

} // namespace lokdin