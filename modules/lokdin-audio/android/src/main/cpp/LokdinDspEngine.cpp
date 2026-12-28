#include "LokdinDspEngine.h"
#include <algorithm>
#include <cmath>

namespace lokdin {

bool LokdinDspEngine::start(int32_t requestedSampleRate) {
    return startWithOptions(requestedSampleRate, 0, false, 2);
}

bool LokdinDspEngine::startWithOptions(
    int32_t requestedSampleRate,
    int32_t audioApi,
    bool exclusive,
    int32_t bufferBurstMultiplier
) {
    stop();

    oboe::AudioStreamBuilder builder;
    builder.setDirection(oboe::Direction::Output)
           ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
           ->setSharingMode(exclusive ? oboe::SharingMode::Exclusive : oboe::SharingMode::Shared)
           ->setFormat(oboe::AudioFormat::Float)
           ->setChannelCount(oboe::ChannelCount::Stereo)
           ->setDataCallback(this);

    if (audioApi == 1) {
        builder.setAudioApi(oboe::AudioApi::AAudio);
    } else if (audioApi == 2) {
        builder.setAudioApi(oboe::AudioApi::OpenSLES);
    } else {
        builder.setAudioApi(oboe::AudioApi::Unspecified);
    }

    if (requestedSampleRate > 0) {
        builder.setSampleRate(requestedSampleRate);
    }

    if (builder.openStream(stream_) != oboe::Result::OK) {
        // Fallback to shared Unspecified if exclusive/specific API was rejected by HAL
        builder.setSharingMode(oboe::SharingMode::Shared)
               ->setAudioApi(oboe::AudioApi::Unspecified);
        if (builder.openStream(stream_) != oboe::Result::OK) {
            return false;
        }
    }

    const int32_t burst = stream_->getFramesPerBurst();
    const int32_t mult = std::max(1, std::min(8, bufferBurstMultiplier));
    if (burst > 0) {
        stream_->setBufferSizeInFrames(burst * mult);
    }

    sampleRate_.store(stream_->getSampleRate(), std::memory_order_relaxed);
    const auto negotiatedApi = stream_->getAudioApi();
    activeAudioApi_.store(
        negotiatedApi == oboe::AudioApi::AAudio ? 1 :
        (negotiatedApi == oboe::AudioApi::OpenSLES ? 2 : 0),
        std::memory_order_relaxed
    );

    reverb_.reset();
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

void LokdinDspEngine::setReplayGainDb(float db) noexcept {
    const float clamped = std::max(-24.0f, std::min(24.0f, db));
    replayGainLinear_.store(std::pow(10.0f, clamped / 20.0f), std::memory_order_relaxed);
}

void LokdinDspEngine::setHeadroomDb(float db) noexcept {
    const float clamped = std::max(-12.0f, std::min(0.0f, db));
    headroomLinear_.store(std::pow(10.0f, clamped / 20.0f), std::memory_order_relaxed);
}

void LokdinDspEngine::setLimiterEnabled(bool enabled) noexcept {
    limiterEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setTestToneEnabled(bool enabled) noexcept {
    testToneEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setMutedFade(bool muted) noexcept {
    targetFade_.store(muted ? 0.0f : 1.0f, std::memory_order_relaxed);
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

void LokdinDspEngine::setToneBass(double freqHz, double gainDb, double q, bool enabled) noexcept {
    const int32_t current = activeBank_.load(std::memory_order_acquire);
    const int32_t next = 1 - current;

    banks_[next] = banks_[current];
    banks_[next].bassTone = computeBiquad(
        FilterType::LowShelf,
        static_cast<double>(sampleRate_.load(std::memory_order_relaxed)),
        freqHz,
        gainDb,
        q,
        enabled,
        ChannelMode::LR
    );
    activeBank_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setToneTreble(double freqHz, double gainDb, double q, bool enabled) noexcept {
    const int32_t current = activeBank_.load(std::memory_order_acquire);
    const int32_t next = 1 - current;

    banks_[next] = banks_[current];
    banks_[next].trebleTone = computeBiquad(
        FilterType::HighShelf,
        static_cast<double>(sampleRate_.load(std::memory_order_relaxed)),
        freqHz,
        gainDb,
        q,
        enabled,
        ChannelMode::LR
    );
    activeBank_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setStereoX(float width) noexcept {
    stereoWidth_.store(std::max(0.0f, std::min(2.0f, width)), std::memory_order_relaxed);
}

void LokdinDspEngine::setMono(bool enabled) noexcept {
    monoEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setBalance(float balance) noexcept {
    balance_.store(std::max(-1.0f, std::min(1.0f, balance)), std::memory_order_relaxed);
}

void LokdinDspEngine::setReverb(bool enabled, float roomSize, float damping, float wetMix, float width) noexcept {
    reverbEnabled_.store(enabled, std::memory_order_relaxed);
    reverbRoom_.store(std::max(0.0f, std::min(1.0f, roomSize)), std::memory_order_relaxed);
    reverbDamp_.store(std::max(0.0f, std::min(1.0f, damping)), std::memory_order_relaxed);
    reverbWet_.store(std::max(0.0f, std::min(1.0f, wetMix)), std::memory_order_relaxed);
    reverbWidth_.store(std::max(0.0f, std::min(1.0f, width)), std::memory_order_relaxed);
}

void LokdinDspEngine::readPeakTelemetry(float& peakL, float& peakR, bool& overloaded) noexcept {
    peakL = peakL_.exchange(0.0f, std::memory_order_relaxed);
    peakR = peakR_.exchange(0.0f, std::memory_order_relaxed);
    overloaded = overloaded_.exchange(false, std::memory_order_relaxed);
}

void LokdinDspEngine::readVisualizerSamples(float* out64) const noexcept {
    for (int32_t i = 0; i < kVisualizerSize; ++i) {
        out64[i] = visSamples_[i].load(std::memory_order_relaxed);
    }
}

oboe::DataCallbackResult LokdinDspEngine::onAudioReady(
    oboe::AudioStream* audioStream,
    void* audioData,
    int32_t numFrames
) {
    auto* out = static_cast<float*>(audioData);
    const double totalGain =
        static_cast<double>(preampLinear_.load(std::memory_order_relaxed)) *
        static_cast<double>(replayGainLinear_.load(std::memory_order_relaxed)) *
        static_cast<double>(headroomLinear_.load(std::memory_order_relaxed));

    const bool useLimiter = limiterEnabled_.load(std::memory_order_relaxed);
    const bool tone = testToneEnabled_.load(std::memory_order_relaxed);
    const int32_t sr = sampleRate_.load(std::memory_order_relaxed);
    const FilterBank& bank = banks_[activeBank_.load(std::memory_order_acquire)];

    const double stereoW = static_cast<double>(stereoWidth_.load(std::memory_order_relaxed));
    const bool isMono = monoEnabled_.load(std::memory_order_relaxed);
    const double bal = static_cast<double>(balance_.load(std::memory_order_relaxed));
    const double balGainL = bal > 0.0 ? (1.0 - bal) : 1.0;
    const double balGainR = bal < 0.0 ? (1.0 + bal) : 1.0;

    const bool useReverb = reverbEnabled_.load(std::memory_order_relaxed);
    const float revRoom = reverbRoom_.load(std::memory_order_relaxed);
    const float revDamp = reverbDamp_.load(std::memory_order_relaxed);
    const float revWet = reverbWet_.load(std::memory_order_relaxed);
    const float revWidth = reverbWidth_.load(std::memory_order_relaxed);

    const double fadeTarget = static_cast<double>(targetFade_.load(std::memory_order_relaxed));
    const double fadeStep = 1.0 / std::max(1.0, static_cast<double>(sr) * 0.008); // ~8ms micro-fade
    const double phaseInc = 2.0 * M_PI * 440.0 / static_cast<double>(sr);

    float localPeakL = 0.0f;
    float localPeakR = 0.0f;
    bool localOverload = false;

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

        // 1. Gain stage (Preamp * ReplayGain * No-DVC Headroom)
        sampleL *= totalGain;
        sampleR *= totalGain;

        // 2. Dedicated Bass & Treble Tone Knobs
        if (bank.bassTone.enabled) {
            sampleL = processBiquad(sampleL, bank.bassTone, bassStateL_);
            sampleR = processBiquad(sampleR, bank.bassTone, bassStateR_);
        }
        if (bank.trebleTone.enabled) {
            sampleL = processBiquad(sampleL, bank.trebleTone, trebleStateL_);
            sampleR = processBiquad(sampleR, bank.trebleTone, trebleStateR_);
        }

        // 3. Up to 64-band Parametric / Graphic EQ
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

        // 4. StereoX (Mid-Side Expansion) or True Mono
        if (isMono) {
            const double m = (sampleL + sampleR) * 0.5;
            sampleL = m;
            sampleR = m;
        } else if (std::abs(stereoW - 1.0) > 1e-4) {
            const double mid = (sampleL + sampleR) * 0.5;
            const double side = (sampleL - sampleR) * 0.5 * stereoW;
            sampleL = mid + side;
            sampleR = mid - side;
        }

        // 5. Reverb / Room Simulation
        if (useReverb) {
            reverb_.process(sampleL, sampleR, revRoom, revDamp, revWet, revWidth);
        }

        // 6. L/R Balance + Micro-fade
        if (currentFade_ < fadeTarget) {
            currentFade_ = std::min(fadeTarget, currentFade_ + fadeStep);
        } else if (currentFade_ > fadeTarget) {
            currentFade_ = std::max(fadeTarget, currentFade_ - fadeStep);
        }

        sampleL *= balGainL * currentFade_;
        sampleR *= balGainR * currentFade_;

        // 7. Overload check & Soft Limiter
        if (std::abs(sampleL) > 1.0 || std::abs(sampleR) > 1.0) {
            localOverload = true;
        }
        if (useLimiter) {
            sampleL = std::tanh(sampleL);
            sampleR = std::tanh(sampleR);
        } else {
            sampleL = std::max(-1.0, std::min(1.0, sampleL));
            sampleR = std::max(-1.0, std::min(1.0, sampleR));
        }

        const float fL = static_cast<float>(sampleL);
        const float fR = static_cast<float>(sampleR);
        out[i * 2]     = fL;
        out[i * 2 + 1] = fR;

        localPeakL = std::max(localPeakL, std::abs(fL));
        localPeakR = std::max(localPeakR, std::abs(fR));

        if ((i & 3) == 0) {
            visSamples_[visWriteIdx_].store((fL + fR) * 0.5f, std::memory_order_relaxed);
            visWriteIdx_ = (visWriteIdx_ + 1) & (kVisualizerSize - 1);
        }
    }

    // Publish peak & overload atomically
    float prevL = peakL_.load(std::memory_order_relaxed);
    if (localPeakL > prevL) peakL_.store(localPeakL, std::memory_order_relaxed);
    float prevR = peakR_.load(std::memory_order_relaxed);
    if (localPeakR > prevR) peakR_.store(localPeakR, std::memory_order_relaxed);
    if (localOverload) overloaded_.store(true, std::memory_order_relaxed);

    return oboe::DataCallbackResult::Continue;
}

} // namespace lokdin