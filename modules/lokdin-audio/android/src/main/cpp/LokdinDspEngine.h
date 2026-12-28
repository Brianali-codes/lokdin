#pragma once
#include <oboe/Oboe.h>
#include <array>
#include <atomic>
#include <memory>
#include "BiquadFilter.h"
#include "PcmRingBuffer.h"

namespace lokdin {

constexpr int32_t kMaxBands = 64;

struct FilterBank {
    std::array<BiquadCoeffs, kMaxBands> bands{};
    int32_t activeCount = 0;
};

class LokdinDspEngine : public oboe::AudioStreamDataCallback {
public:
    bool start(int32_t requestedSampleRate = 0);
    void stop();

    void setPreampDb(float db) noexcept;
    void setLimiterEnabled(bool enabled) noexcept;
    void setTestToneEnabled(bool enabled) noexcept;
    void updateBand(int32_t index, FilterType type, double freqHz, double gainDb, double q, bool enabled, ChannelMode channel) noexcept;

    void pushPcm(const float* samples, int32_t numSamples) noexcept {
        ringBuffer_.write(samples, static_cast<size_t>(numSamples));
    }

    void clearBuffer() noexcept {
        ringBuffer_.clear();
    }

    int32_t getNegotiatedSampleRate() const noexcept { return sampleRate_.load(std::memory_order_relaxed); }

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream* audioStream,
        void* audioData,
        int32_t numFrames
    ) override;

private:
    std::shared_ptr<oboe::AudioStream> stream_;
    std::atomic<int32_t> sampleRate_{48000};
    std::atomic<float> preampLinear_{1.0f};
    std::atomic<bool> limiterEnabled_{true};
    std::atomic<bool> testToneEnabled_{false};

    FilterBank banks_[2];
    std::atomic<int32_t> activeBank_{0};

    std::array<BiquadState, kMaxBands> stateL_{};
    std::array<BiquadState, kMaxBands> stateR_{};
    PcmRingBuffer ringBuffer_{};
    double testPhase_ = 0.0;
};

} // namespace lokdin