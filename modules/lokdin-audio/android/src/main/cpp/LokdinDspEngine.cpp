#include "LokdinDspEngine.h"
#include <algorithm>
#include <cmath>

namespace lokdin {

bool LokdinDspEngine::start(int32_t requestedSampleRate) {
    stop();

    oboe::AudioStreamBuilder builder;
    builder.setDirection(oboe::Direction::Output)
           ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
           ->setSharingMode(oboe::SharingMode::Shared)
           ->setFormat(oboe::AudioFormat::Float)
           ->setChannelCount(oboe::ChannelCount::Stereo)
           ->setDataCallback(this);

    if (requestedSampleRate > 0) {
        builder.setSampleRate(requestedSampleRate);
    }

    if (builder.openStream(stream_) != oboe::Result::OK) {
        return false;
    }

    sampleRate_.store(stream_->getSampleRate(), std::memory_order_relaxed);
    return stream_->requestStart() == oboe::Result::OK;
}

void LokdinDspEngine::stop() {
    if (stream_) {
        stream_->requestStop();
        stream_->close();
        stream_.reset();
    }
}

void LokdinDspEngine::setPreampDb(float db) noexcept {
    const float clamped = std::max(-24.0f, std::min(24.0f, db));
    preampLinear_.store(std::pow(10.0f, clamped / 20.0f), std::memory_order_relaxed);
}

void LokdinDspEngine::setLimiterEnabled(bool enabled) noexcept {
    limiterEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setTestToneEnabled(bool enabled) noexcept {
    testToneEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::updateBand(
    int32_t index, FilterType type, double freqHz, double gainDb, double q, bool enabled, ChannelMode channel
) noexcept {
    if (index < 0 || index >= kMaxBands) return;

    const int32_t current = activeBank_.load(std::memory_order_acquire);
    const int32_t next = 1 - current;

    banks_[next] = banks_[current];
    banks_[next].bands[index] = computeBiquad(
        type,
        static_cast<double>(sampleRate_.load(std::memory_order_relaxed)),
        freqHz,
        gainDb,
        q,
        enabled,
        channel
    );
    if (index + 1 > banks_[next].activeCount) {
        banks_[next].activeCount = index + 1;
    }

    activeBank_.store(next, std::memory_order_release);
}

oboe::DataCallbackResult LokdinDspEngine::onAudioReady(
    oboe::AudioStream* audioStream,
    void* audioData,
    int32_t numFrames
) {
    auto* out = static_cast<float*>(audioData);
    const float preamp = preampLinear_.load(std::memory_order_relaxed);
    const bool useLimiter = limiterEnabled_.load(std::memory_order_relaxed);
    const bool tone = testToneEnabled_.load(std::memory_order_relaxed);
    const int32_t sr = sampleRate_.load(std::memory_order_relaxed);
    const FilterBank& bank = banks_[activeBank_.load(std::memory_order_acquire)];
    const double phaseInc = 2.0 * M_PI * 440.0 / static_cast<double>(sr);

    for (int32_t i = 0; i < numFrames; ++i) {
        float stereoFrame[2] = {0.0f, 0.0f};
        double sampleL = 0.0;
        double sampleR = 0.0;

        if (tone) {
            sampleL = 0.25 * std::sin(testPhase_);
            sampleR = sampleL;
            testPhase_ += phaseInc;
            if (testPhase_ >= 2.0 * M_PI) testPhase_ -= 2.0 * M_PI;
        } else if (ringBuffer_.read(stereoFrame, 2) == 2) {
            sampleL = static_cast<double>(stereoFrame[0]);
            sampleR = static_cast<double>(stereoFrame[1]);
        }

        sampleL *= preamp;
        sampleR *= preamp;

        for (int32_t b = 0; b < bank.activeCount; ++b) {
            const auto& c = bank.bands[b];
            if (!c.enabled) continue;
            if (c.channel == ChannelMode::LR || c.channel == ChannelMode::LeftOnly) {
                sampleL = processBiquad(sampleL, c, stateL_[b]);
            }
            if (c.channel == ChannelMode::LR || c.channel == ChannelMode::RightOnly) {
                sampleR = processBiquad(sampleR, c, stateR_[b]);
            }
        }

        if (useLimiter) {
            sampleL = std::tanh(sampleL);
            sampleR = std::tanh(sampleR);
        }

        out[i * 2]     = static_cast<float>(sampleL);
        out[i * 2 + 1] = static_cast<float>(sampleR);
    }

    return oboe::DataCallbackResult::Continue;
}

} // namespace lokdin