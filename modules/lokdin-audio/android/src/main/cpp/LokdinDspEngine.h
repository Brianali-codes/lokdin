#pragma once
#include <oboe/Oboe.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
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

/* -------------------------------------------------------------------------- */
/* STUDIO SCHROEDER / FREEVERB STEREO REVERB (4 Combs + 2 All-Pass / Channel) */
/* -------------------------------------------------------------------------- */
class StereoReverb {
public:
    void reset() noexcept {
        for (auto& b : combBufL_) b.fill(0.0f);
        for (auto& b : combBufR_) b.fill(0.0f);
        for (auto& b : apBufL_) b.fill(0.0f);
        for (auto& b : apBufR_) b.fill(0.0f);
        combIdxL_.fill(0);
        combIdxR_.fill(0);
        combLpL_.fill(0.0);
        combLpR_.fill(0.0);
        apIdxL_.fill(0);
        apIdxR_.fill(0);
        hpStateL_ = 0.0;
        hpStateR_ = 0.0;
    }

    void process(
        double& l, double& r, double sampleRate,
        float roomSize, float damping, double wetMix, float width
    ) noexcept {
        if (wetMix <= 0.0005) return;

        // 120 Hz input high-pass keeps sub-bass clean and prevents muddy tails
        const double sr = std::max(8000.0, sampleRate);
        const double hpAlpha = 1.0 - std::exp(-2.0 * M_PI * 120.0 / sr);
        hpStateL_ += hpAlpha * (l - hpStateL_);
        hpStateR_ += hpAlpha * (r - hpStateR_);
        const double cleanL = l - hpStateL_;
        const double cleanR = r - hpStateR_;

        const double fb = 0.50 + static_cast<double>(roomSize) * 0.44; // 0.50..0.94
        const double damp1 = 0.10 + static_cast<double>(damping) * 0.65;
        const double damp2 = 1.0 - damp1;

        // Proper gain staging (0.22 instead of 0.015) with subtle stereo feed
        const double inL = (cleanL * 0.72 + cleanR * 0.28) * 0.22;
        const double inR = (cleanR * 0.72 + cleanL * 0.28) * 0.22;

        double sumL = 0.0;
        double sumR = 0.0;

        // 4 Parallel Low-Pass Feedback Comb Filters per channel
        for (size_t i = 0; i < 4; ++i) {
            const size_t lenL = kCombLensL[i];
            const size_t idxL = combIdxL_[i];
            const double delL = static_cast<double>(combBufL_[i][idxL]);
            combLpL_[i] = delL * damp2 + combLpL_[i] * damp1;
            combBufL_[i][idxL] = static_cast<float>(inL + combLpL_[i] * fb);
            combIdxL_[i] = (idxL + 1) % lenL;
            sumL += delL;

            const size_t lenR = kCombLensR[i];
            const size_t idxR = combIdxR_[i];
            const double delR = static_cast<double>(combBufR_[i][idxR]);
            combLpR_[i] = delR * damp2 + combLpR_[i] * damp1;
            combBufR_[i][idxR] = static_cast<float>(inR + combLpR_[i] * fb);
            combIdxR_[i] = (idxR + 1) % lenR;
            sumR += delR;
        }

        // 2 Cascaded Schroeder All-Pass Diffusers per channel for silky density
        double diffL = sumL;
        double diffR = sumR;
        constexpr double kApGain = 0.5;
        for (size_t i = 0; i < 2; ++i) {
            const size_t lenL = kApLensL[i];
            const size_t idxL = apIdxL_[i];
            const double bufOutL = static_cast<double>(apBufL_[i][idxL]);
            const double outL = -diffL + bufOutL;
            apBufL_[i][idxL] = static_cast<float>(diffL + bufOutL * kApGain);
            apIdxL_[i] = (idxL + 1) % lenL;
            diffL = outL;

            const size_t lenR = kApLensR[i];
            const size_t idxR = apIdxR_[i];
            const double bufOutR = static_cast<double>(apBufR_[i][idxR]);
            const double outR = -diffR + bufOutR;
            apBufR_[i][idxR] = static_cast<float>(diffR + bufOutR * kApGain);
            apIdxR_[i] = (idxR + 1) % lenR;
            diffR = outR;
        }

        const double w1 = wetMix * (static_cast<double>(width) * 0.5 + 0.5);
        const double w2 = wetMix * ((1.0 - static_cast<double>(width)) * 0.5);
        const double dry = 1.0 - wetMix * 0.42;

        const double finalL = l * dry + diffL * w1 + diffR * w2;
        const double finalR = r * dry + diffR * w1 + diffL * w2;
        l = finalL;
        r = finalR;
    }

private:
    static constexpr std::array<size_t, 4> kCombLensL = {1116, 1188, 1277, 1356};
    static constexpr std::array<size_t, 4> kCombLensR = {1139, 1211, 1300, 1379};
    static constexpr std::array<size_t, 2> kApLensL = {556, 441};
    static constexpr std::array<size_t, 2> kApLensR = {579, 464};

    std::array<std::array<float, 1400>, 4> combBufL_{};
    std::array<std::array<float, 1400>, 4> combBufR_{};
    std::array<size_t, 4> combIdxL_{};
    std::array<size_t, 4> combIdxR_{};
    std::array<double, 4> combLpL_{};
    std::array<double, 4> combLpR_{};

    std::array<std::array<float, 600>, 2> apBufL_{};
    std::array<std::array<float, 600>, 2> apBufR_{};
    std::array<size_t, 2> apIdxL_{};
    std::array<size_t, 2> apIdxR_{};

    double hpStateL_ = 0.0;
    double hpStateR_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* TRANSPARENT MASTERING PEAK LIMITER (100% Linear below -0.5 dBFS)           */
/* -------------------------------------------------------------------------- */
class MasteringLimiter {
public:
    void reset() noexcept {
        gain_ = 1.0;
    }

    inline void process(double& l, double& r, double sampleRate) noexcept {
        constexpr double kCeiling = 0.944; // -0.5 dBFS transparent knee
        const double peak = std::max(std::abs(l), std::abs(r));
        const double targetGain = peak > kCeiling ? (kCeiling / peak) : 1.0;

        const double sr = std::max(8000.0, sampleRate);
        if (targetGain < gain_) {
            const double atk = 1.0 - std::exp(-1.0 / (sr * 0.0003)); // 0.3ms fast attack
            gain_ += atk * (targetGain - gain_);
        } else {
            const double rel = 1.0 - std::exp(-1.0 / (sr * 0.065)); // 65ms transparent release
            gain_ += rel * (targetGain - gain_);
        }

        l *= gain_;
        r *= gain_;

        // Safety soft-knee only above 0.985 so hardware DAC never hard-clips
        constexpr double kHardKnee = 0.985;
        if (std::abs(l) > kHardKnee) {
            const double s = l > 0.0 ? 1.0 : -1.0;
            l = s * (kHardKnee + (1.0 - kHardKnee) * std::tanh((std::abs(l) - kHardKnee) / (1.0 - kHardKnee)));
        }
        if (std::abs(r) > kHardKnee) {
            const double s = r > 0.0 ? 1.0 : -1.0;
            r = s * (kHardKnee + (1.0 - kHardKnee) * std::tanh((std::abs(r) - kHardKnee) / (1.0 - kHardKnee)));
        }
    }

private:
    double gain_ = 1.0;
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
    // curveType: 0=Linear, 1=EqualPower, 2=Exponential
    void setFadeRamp(float targetGain, float durationMs, int32_t curveType) noexcept;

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

    // Ring Buffers (Main + Overlapping Crossfade Deck)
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
    void triggerCrossfade(float durationMs, int32_t curveType) noexcept;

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
    std::shared_ptr<oboe::AudioStream> stream_;
    std::mutex eqWriteMutex_; // Only locked on JNI/UI write thread, NEVER on audio thread

    std::atomic<int32_t> sampleRate_{48000};
    std::atomic<int32_t> activeAudioApi_{0}; // 0=Auto, 1=AAudio, 2=OpenSLES
    std::atomic<int32_t> lastReqSampleRate_{0};
    std::atomic<int32_t> lastAudioApi_{0};
    std::atomic<bool> lastExclusive_{false};
    std::atomic<int32_t> lastBurstMult_{2};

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
    std::atomic<float> reverbRoom_{0.52f};
    std::atomic<float> reverbDamp_{0.45f};
    std::atomic<float> reverbWet_{0.28f};
    std::atomic<float> reverbWidth_{0.85f};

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
    MasteringLimiter limiter_{};
    TpdfDither dither_{};

    // Ring buffers & crossfade state
    PcmRingBuffer ringBuffer_{};
    PcmRingBuffer crossfadeRingBuffer_{};
    std::atomic<bool> crossfadeActive_{false};
    std::atomic<bool> crossfadeResetReq_{false};
    std::atomic<float> crossfadeDurationMs_{3000.0f};
    std::atomic<int32_t> crossfadeCurveType_{1};
    double crossfadeProgress_ = 1.0;

    // Audio-thread smoothing & playback state
    double testPhase_ = 0.0;
    double fadeGain_ = 1.0;
    double fadeProgress_ = 1.0;
    double lastDryL_ = 0.0;
    double lastDryR_ = 0.0;
    double dryRms_ = 0.01;
    double wetRms_ = 0.01;

    double smMasterGain_ = 1.0;
    double smSwVol_ = 1.0;
    double smStereoWidth_ = 1.0;
    double smBalL_ = 1.0;
    double smBalR_ = 1.0;
    double smRevWet_ = 0.0;

    // Lock-free Telemetry
    std::atomic<float> peakL_{0.0f};
    std::atomic<float> peakR_{0.0f};
    std::atomic<bool> overloaded_{false};
    std::array<std::atomic<float>, kVisualizerSize> visualizerTap_{};
};

} // namespace lokdin