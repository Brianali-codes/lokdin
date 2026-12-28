#pragma once
#include <oboe/Oboe.h>
#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include "BiquadFilter.h"
#include "PcmRingBuffer.h"

namespace lokdin {

constexpr int32_t kMaxBands = 64;
constexpr int32_t kVisualizerSize = 64;

struct FilterBank {
    std::array<BiquadCoeffs, kMaxBands> bands{};
    BiquadCoeffs bassTone{};
    BiquadCoeffs trebleTone{};
    int32_t activeCount = 0;
};

// Fixed-size, zero-allocation stereo Schroeder/Freeverb-style reverb
class StereoReverb {
public:
    void reset() noexcept {
        for (auto& c : combL_) c.clear();
        for (auto& c : combR_) c.clear();
        for (auto& a : apL_) a.clear();
        for (auto& a : apR_) a.clear();
    }

    void process(double& l, double& r, float roomSize, float damping, float wet, float width) noexcept {
        const float input = static_cast<float>((l + r) * 0.015);
        const float fb = 0.70f + std::max(0.0f, std::min(1.0f, roomSize)) * 0.28f;
        const float damp1 = std::max(0.0f, std::min(0.95f, damping)) * 0.4f;
        const float damp2 = 1.0f - damp1;

        float outL = 0.0f;
        float outR = 0.0f;

        for (int i = 0; i < 4; ++i) {
            outL += combL_[i].process(input, fb, damp1, damp2);
            outR += combR_[i].process(input, fb, damp1, damp2);
        }

        for (int i = 0; i < 2; ++i) {
            outL = apL_[i].process(outL);
            outR = apR_[i].process(outR);
        }

        const float w = std::max(0.0f, std::min(1.0f, width));
        const float wet1 = wet * (w * 0.5f + 0.5f);
        const float wet2 = wet * ((1.0f - w) * 0.5f);
        const float dry = 1.0f - wet * 0.4f;

        l = l * dry + static_cast<double>(outL * wet1 + outR * wet2);
        r = r * dry + static_cast<double>(outR * wet1 + outL * wet2);
    }

private:
    template <size_t N>
    struct Comb {
        std::array<float, N> buf{};
        size_t idx = 0;
        float store = 0.0f;

        void clear() noexcept {
            buf.fill(0.0f);
            idx = 0;
            store = 0.0f;
        }

        float process(float in, float fb, float damp1, float damp2) noexcept {
            const float out = buf[idx];
            store = (out * damp2) + (store * damp1);
            buf[idx] = in + (store * fb);
            if (++idx >= N) idx = 0;
            return out;
        }
    };

    template <size_t N>
    struct Allpass {
        std::array<float, N> buf{};
        size_t idx = 0;

        void clear() noexcept {
            buf.fill(0.0f);
            idx = 0;
        }

        float process(float in) noexcept {
            const float bufOut = buf[idx];
            const float out = -in + bufOut;
            buf[idx] = in + (bufOut * 0.5f);
            if (++idx >= N) idx = 0;
            return out;
        }
    };

    Comb<1116> combL0_; Comb<1188> combL1_; Comb<1277> combL2_; Comb<1356> combL3_;
    Comb<1139> combR0_; Comb<1211> combR1_; Comb<1300> combR2_; Comb<1379> combR3_;
    Allpass<556> apL0_; Allpass<441> apL1_;
    Allpass<579> apR0_; Allpass<464> apR1_;

    // Lightweight fixed-buffer wrappers for uniform indexing
    struct CombDyn {
        static constexpr size_t kMax = 1400;
        std::array<float, kMax> buf{};
        size_t len = 1116;
        size_t idx = 0;
        float store = 0.0f;

        void clear() noexcept { buf.fill(0.0f); idx = 0; store = 0.0f; }

        float process(float in, float fb, float damp1, float damp2) noexcept {
            const float out = buf[idx];
            store = (out * damp2) + (store * damp1);
            buf[idx] = in + (store * fb);
            if (++idx >= len) idx = 0;
            return out;
        }
    };

    struct AllpassDyn {
        static constexpr size_t kMax = 600;
        std::array<float, kMax> buf{};
        size_t len = 556;
        size_t idx = 0;

        void clear() noexcept { buf.fill(0.0f); idx = 0; }

        float process(float in) noexcept {
            const float bufOut = buf[idx];
            const float out = -in + bufOut;
            buf[idx] = in + (bufOut * 0.5f);
            if (++idx >= len) idx = 0;
            return out;
        }
    };

    std::array<CombDyn, 4> combL_{{
        {{}, 1116, 0, 0.0f}, {{}, 1188, 0, 0.0f}, {{}, 1277, 0, 0.0f}, {{}, 1356, 0, 0.0f}
    }};
    std::array<CombDyn, 4> combR_{{
        {{}, 1139, 0, 0.0f}, {{}, 1211, 0, 0.0f}, {{}, 1300, 0, 0.0f}, {{}, 1379, 0, 0.0f}
    }};
    std::array<AllpassDyn, 2> apL_{{
        {{}, 556, 0}, {{}, 441, 0}
    }};
    std::array<AllpassDyn, 2> apR_{{
        {{}, 579, 0}, {{}, 464, 0}
    }};
};

class LokdinDspEngine : public oboe::AudioStreamDataCallback {
public:
    bool start(int32_t requestedSampleRate = 0);
    bool startWithOptions(
        int32_t requestedSampleRate,
        int32_t audioApi,
        bool exclusive,
        int32_t bufferBurstMultiplier
    );
    void stop();

    void setPreampDb(float db) noexcept;
    void setReplayGainDb(float db) noexcept;
    void setHeadroomDb(float db) noexcept;
    void setLimiterEnabled(bool enabled) noexcept;
    void setTestToneEnabled(bool enabled) noexcept;
    void setMutedFade(bool muted) noexcept;

    void updateBand(
        int32_t index,
        FilterType type,
        double freqHz,
        double gainDb,
        double q,
        bool enabled,
        ChannelMode channel
    ) noexcept;

    void setToneBass(double freqHz, double gainDb, double q, bool enabled) noexcept;
    void setToneTreble(double freqHz, double gainDb, double q, bool enabled) noexcept;

    void setStereoX(float width) noexcept;
    void setMono(bool enabled) noexcept;
    void setBalance(float balance) noexcept;
    void setReverb(bool enabled, float roomSize, float damping, float wetMix, float width) noexcept;

    void pushPcm(const float* samples, int32_t numSamples) noexcept {
        ringBuffer_.write(samples, static_cast<size_t>(numSamples));
    }

    void clearBuffer() noexcept {
        ringBuffer_.clear();
    }

    int32_t getNegotiatedSampleRate() const noexcept { return sampleRate_.load(std::memory_order_relaxed); }
    int32_t getActiveAudioApi() const noexcept { return activeAudioApi_.load(std::memory_order_relaxed); }

    void readPeakTelemetry(float& peakL, float& peakR, bool& overloaded) noexcept;
    void readVisualizerSamples(float* out64) const noexcept;

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream* audioStream,
        void* audioData,
        int32_t numFrames
    ) override;

private:
    std::shared_ptr<oboe::AudioStream> stream_;
    std::atomic<int32_t> sampleRate_{48000};
    std::atomic<int32_t> activeAudioApi_{0};

    // Gain staging
    std::atomic<float> preampLinear_{1.0f};
    std::atomic<float> replayGainLinear_{1.0f};
    std::atomic<float> headroomLinear_{1.0f};
    std::atomic<bool> limiterEnabled_{true};
    std::atomic<bool> testToneEnabled_{false};

    // Micro-fade target (1.0 = playing, 0.0 = paused/seeking)
    std::atomic<float> targetFade_{1.0f};
    double currentFade_ = 1.0;

    // Spatial & room params
    std::atomic<float> stereoWidth_{1.0f};
    std::atomic<bool> monoEnabled_{false};
    std::atomic<float> balance_{0.0f};
    std::atomic<bool> reverbEnabled_{false};
    std::atomic<float> reverbRoom_{0.5f};
    std::atomic<float> reverbDamp_{0.5f};
    std::atomic<float> reverbWet_{0.25f};
    std::atomic<float> reverbWidth_{1.0f};

    // Double-buffered lock-free filter bank
    FilterBank banks_[2];
    std::atomic<int32_t> activeBank_{0};

    std::array<BiquadState, kMaxBands> stateL_{};
    std::array<BiquadState, kMaxBands> stateR_{};
    BiquadState bassStateL_{};
    BiquadState bassStateR_{};
    BiquadState trebleStateL_{};
    BiquadState trebleStateR_{};

    StereoReverb reverb_{};
    PcmRingBuffer ringBuffer_{};
    double testPhase_ = 0.0;

    // Lock-free telemetry & visualizer tap
    std::atomic<float> peakL_{0.0f};
    std::atomic<float> peakR_{0.0f};
    std::atomic<bool> overloaded_{false};
    std::array<std::atomic<float>, kVisualizerSize> visSamples_{};
    int32_t visWriteIdx_ = 0;
};

} // namespace lokdin