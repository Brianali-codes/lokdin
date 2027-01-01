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

    lastReqSampleRate_.store(requestedSampleRate, std::memory_order_relaxed);
    lastAudioApi_.store(audioApi, std::memory_order_relaxed);
    lastExclusive_.store(exclusive, std::memory_order_relaxed);
    lastBurstMult_.store(std::max(2, std::min(8, bufferBurstMultiplier)), std::memory_order_relaxed);

    oboe::AudioStreamBuilder builder;
    builder.setDirection(oboe::Direction::Output)
        ->setFormat(oboe::AudioFormat::Float)
        ->setChannelCount(oboe::ChannelCount::Stereo)
        ->setUsage(oboe::Usage::Media)
        ->setContentType(oboe::ContentType::Music)
        ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
        ->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Best)
        ->setSharingMode(exclusive ? oboe::SharingMode::Exclusive : oboe::SharingMode::Shared)
        ->setDataCallback(this)
        ->setErrorCallback(this);

    if (requestedSampleRate > 0) {
        builder.setSampleRate(requestedSampleRate);
    }

    if (audioApi == 1) {
        builder.setAudioApi(oboe::AudioApi::AAudio);
    } else if (audioApi == 2) {
        builder.setAudioApi(oboe::AudioApi::OpenSLES);
    }

    oboe::Result result = builder.openStream(stream_);
    if (result != oboe::Result::OK || !stream_) {
        // Fallback to Shared + PerformanceMode::None if device rejects LowLatency/Exclusive
        builder.setSharingMode(oboe::SharingMode::Shared)
            ->setPerformanceMode(oboe::PerformanceMode::None);
        result = builder.openStream(stream_);
        if (result != oboe::Result::OK || !stream_) {
            return false;
        }
    }

    const int32_t burst = stream_->getFramesPerBurst();
    if (burst > 0) {
        const int32_t mult = std::max(2, std::min(8, bufferBurstMultiplier));
        stream_->setBufferSizeInFrames(burst * mult);
    }

    sampleRate_.store(stream_->getSampleRate(), std::memory_order_relaxed);
    const auto api = stream_->getAudioApi();
    activeAudioApi_.store(
        api == oboe::AudioApi::AAudio ? 1 : (api == oboe::AudioApi::OpenSLES ? 2 : 0),
        std::memory_order_relaxed
    );

    dcBlocker_.reset();
    subBass_.reset();
    colorizer_.reset();
    multibandComp_.reset();
    spatialFx_.reset();
    reverb_.reset();
    limiter_.reset();
    for (auto& s : stateL_) s.reset();
    for (auto& s : stateR_) s.reset();
    bassStateL_.reset();
    bassStateR_.reset();
    trebleStateL_.reset();
    trebleStateR_.reset();
    loudLowL_.reset();
    loudLowR_.reset();
    loudHighL_.reset();
    loudHighR_.reset();

    return stream_->requestStart() == oboe::Result::OK;
}

void LokdinDspEngine::stop() {
    if (stream_) {
        stream_->requestStop();
        stream_->close();
        stream_.reset();
    }
}

void LokdinDspEngine::onErrorAfterClose(oboe::AudioStream*, oboe::Result error) {
    if (error == oboe::Result::ErrorDisconnected) {
        startWithOptions(
            lastReqSampleRate_.load(std::memory_order_relaxed),
            lastAudioApi_.load(std::memory_order_relaxed),
            lastExclusive_.load(std::memory_order_relaxed),
            lastBurstMult_.load(std::memory_order_relaxed)
        );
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
    const float clamped = std::max(-24.0f, std::min(0.0f, db));
    headroomLinear_.store(std::pow(10.0f, clamped / 20.0f), std::memory_order_relaxed);
}

void LokdinDspEngine::setLimiterEnabled(bool enabled) noexcept {
    limiterEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setTestToneEnabled(bool enabled) noexcept {
    testToneEnabled_.store(enabled, std::memory_order_relaxed);
}

void LokdinDspEngine::setMutedFade(bool muted) noexcept {
    mutedFade_.store(muted, std::memory_order_relaxed);
    fadeTarget_.store(muted ? 0.0f : 1.0f, std::memory_order_relaxed);
    fadeDurationMs_.store(10.0f, std::memory_order_relaxed);
}

void LokdinDspEngine::setFadeRamp(float targetGain, float durationMs, int32_t curveType) noexcept {
    fadeTarget_.store(std::max(0.0f, std::min(1.0f, targetGain)), std::memory_order_relaxed);
    fadeDurationMs_.store(std::max(2.0f, std::min(12000.0f, durationMs)), std::memory_order_relaxed);
    fadeCurveType_.store(std::max(0, std::min(2, curveType)), std::memory_order_relaxed);
}

void LokdinDspEngine::triggerCrossfade(float durationMs, int32_t curveType) noexcept {
    if (durationMs <= 10.0f) {
        crossfadeActive_.store(false, std::memory_order_relaxed);
        return;
    }
    crossfadeDurationMs_.store(std::max(100.0f, std::min(12000.0f, durationMs)), std::memory_order_relaxed);
    crossfadeCurveType_.store(std::max(0, std::min(2, curveType)), std::memory_order_relaxed);
    crossfadeResetReq_.store(true, std::memory_order_release);
    crossfadeActive_.store(true, std::memory_order_release);
}

void LokdinDspEngine::setSoftwareVolume(float linearGain) noexcept {
    softwareVolume_.store(std::max(0.0f, std::min(1.0f, linearGain)), std::memory_order_relaxed);
}

void LokdinDspEngine::updateBand(
    int32_t index, FilterType type, double freqHz, double gainDb,
    double q, bool enabled, ChannelMode channel
) noexcept {
    if (index < 0 || index >= kMaxBands) return;

    std::lock_guard<std::mutex> lock(eqWriteMutex_);
    const int32_t cur = activeBank_.load(std::memory_order_acquire);
    const int32_t next = 1 - cur;
    banks_[next] = banks_[cur];

    const double sr = static_cast<double>(sampleRate_.load(std::memory_order_relaxed));
    banks_[next].bands[index] = computeBiquad(type, sr, freqHz, gainDb, q, enabled, channel);

    // Recompute exact highest active band index so disabled tail bands cost zero CPU
    int32_t count = 0;
    for (int32_t i = kMaxBands - 1; i >= 0; --i) {
        if (banks_[next].bands[i].enabled) {
            count = i + 1;
            break;
        }
    }
    banks_[next].activeCount = count;
    activeBank_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setToneBass(double freqHz, double gainDb, double q, bool enabled) noexcept {
    std::lock_guard<std::mutex> lock(eqWriteMutex_);
    const int32_t next = 1 - activeBass_.load(std::memory_order_acquire);
    bassCoeffs_[next] = computeBiquad(
        FilterType::LowShelf,
        static_cast<double>(sampleRate_.load(std::memory_order_relaxed)),
        freqHz, gainDb, q, enabled, ChannelMode::LR
    );
    activeBass_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setToneTreble(double freqHz, double gainDb, double q, bool enabled) noexcept {
    std::lock_guard<std::mutex> lock(eqWriteMutex_);
    const int32_t next = 1 - activeTreble_.load(std::memory_order_acquire);
    trebleCoeffs_[next] = computeBiquad(
        FilterType::HighShelf,
        static_cast<double>(sampleRate_.load(std::memory_order_relaxed)),
        freqHz, gainDb, q, enabled, ChannelMode::LR
    );
    activeTreble_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setStereoX(float width) noexcept {
    stereoX_.store(std::max(0.0f, std::min(2.5f, width)), std::memory_order_relaxed);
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

void LokdinDspEngine::setSubBassSynth(float drive, float subMix, float cutoffHz) noexcept {
    subDrive_.store(std::max(0.0f, std::min(1.0f, drive)), std::memory_order_relaxed);
    subMix_.store(std::max(0.0f, std::min(1.0f, subMix)), std::memory_order_relaxed);
    subCutoffHz_.store(std::max(35.0f, std::min(140.0f, cutoffHz)), std::memory_order_relaxed);
}

void LokdinDspEngine::setAnalogColor(float tubeDrive, float tapeDrive, float exciterMix) noexcept {
    tubeDrive_.store(std::max(0.0f, std::min(1.0f, tubeDrive)), std::memory_order_relaxed);
    tapeDrive_.store(std::max(0.0f, std::min(1.0f, tapeDrive)), std::memory_order_relaxed);
    exciterMix_.store(std::max(0.0f, std::min(1.0f, exciterMix)), std::memory_order_relaxed);
}

void LokdinDspEngine::setMultibandComp(
    float lowThreshDb, float midThreshDb, float highThreshDb,
    float ratio, float makeupDb, float mix
) noexcept {
    compLowThresh_.store(std::max(-40.0f, std::min(0.0f, lowThreshDb)), std::memory_order_relaxed);
    compMidThresh_.store(std::max(-40.0f, std::min(0.0f, midThreshDb)), std::memory_order_relaxed);
    compHighThresh_.store(std::max(-40.0f, std::min(0.0f, highThreshDb)), std::memory_order_relaxed);
    compRatio_.store(std::max(1.0f, std::min(12.0f, ratio)), std::memory_order_relaxed);
    compMakeupDb_.store(std::max(-6.0f, std::min(12.0f, makeupDb)), std::memory_order_relaxed);
    compMix_.store(std::max(0.0f, std::min(1.0f, mix)), std::memory_order_relaxed);
}

void LokdinDspEngine::setSpatialFx(float crossfeedAmount, float haasMs, bool invertL, bool invertR) noexcept {
    crossfeedAmt_.store(std::max(0.0f, std::min(1.0f, crossfeedAmount)), std::memory_order_relaxed);
    haasMs_.store(std::max(-30.0f, std::min(30.0f, haasMs)), std::memory_order_relaxed);
    invertL_.store(invertL, std::memory_order_relaxed);
    invertR_.store(invertR, std::memory_order_relaxed);
}

void LokdinDspEngine::setLoudness(float amount) noexcept {
    std::lock_guard<std::mutex> lock(eqWriteMutex_);
    const double amt = std::max(0.0, std::min(1.0, static_cast<double>(amount)));
    const double sr = static_cast<double>(sampleRate_.load(std::memory_order_relaxed));
    const int32_t next = 1 - activeLoudness_.load(std::memory_order_acquire);
    const bool en = amt > 0.005;

    loudLowCoeffs_[next] = computeBiquad(FilterType::LowShelf, sr, 95.0, amt * 7.5, 0.707, en, ChannelMode::LR);
    loudHighCoeffs_[next] = computeBiquad(FilterType::HighShelf, sr, 9500.0, amt * 4.5, 0.707, en, ChannelMode::LR);
    activeLoudness_.store(next, std::memory_order_release);
}

void LokdinDspEngine::setOutputHygiene(bool dcBlocker, bool dither) noexcept {
    dcBlockerEnabled_.store(dcBlocker, std::memory_order_relaxed);
    ditherEnabled_.store(dither, std::memory_order_relaxed);
}

void LokdinDspEngine::setDspBypass(bool bypass, bool loudnessMatched) noexcept {
    dspBypass_.store(bypass, std::memory_order_relaxed);
    loudnessMatchedBypass_.store(loudnessMatched, std::memory_order_relaxed);
}

void LokdinDspEngine::getPeakAndOverload(float out3[3]) noexcept {
    out3[0] = peakL_.exchange(0.0f, std::memory_order_relaxed);
    out3[1] = peakR_.exchange(0.0f, std::memory_order_relaxed);
    out3[2] = overloaded_.exchange(false, std::memory_order_relaxed) ? 1.0f : 0.0f;
}

void LokdinDspEngine::getVisualizerSamples(float outBuf[kVisualizerSize]) const noexcept {
    for (int32_t i = 0; i < kVisualizerSize; ++i) {
        outBuf[i] = visualizerTap_[i].load(std::memory_order_relaxed);
    }
}

oboe::DataCallbackResult LokdinDspEngine::onAudioReady(
    oboe::AudioStream* audioStream,
    void* audioData,
    int32_t numFrames
) {
    auto* out = static_cast<float*>(audioData);
    const double sr = static_cast<double>(audioStream->getSampleRate());
    const double smoothAlpha = 1.0 - std::exp(-1.0 / std::max(1.0, sr * 0.008)); // 8ms click-free smoothing

    // Snapshot atomic targets once per callback
    const double targetMasterGain =
        static_cast<double>(preampLinear_.load(std::memory_order_relaxed)) *
        static_cast<double>(replayGainLinear_.load(std::memory_order_relaxed)) *
        static_cast<double>(headroomLinear_.load(std::memory_order_relaxed));
    const double targetSwVol = static_cast<double>(softwareVolume_.load(std::memory_order_relaxed));
    const bool useLimiter = limiterEnabled_.load(std::memory_order_relaxed);
    const bool tone = testToneEnabled_.load(std::memory_order_relaxed);

    const double targetFade = static_cast<double>(fadeTarget_.load(std::memory_order_relaxed));
    const double fadeMs = static_cast<double>(fadeDurationMs_.load(std::memory_order_relaxed));
    const int32_t fadeCurve = fadeCurveType_.load(std::memory_order_relaxed);
    const double fadeStep = 1.0 / std::max(1.0, sr * (fadeMs * 0.001));

    const FilterBank& bank = banks_[activeBank_.load(std::memory_order_acquire)];
    const BiquadCoeffs& bassC = bassCoeffs_[activeBass_.load(std::memory_order_acquire)];
    const BiquadCoeffs& trebleC = trebleCoeffs_[activeTreble_.load(std::memory_order_acquire)];
    const int32_t loudIdx = activeLoudness_.load(std::memory_order_acquire);
    const BiquadCoeffs& loudLowC = loudLowCoeffs_[loudIdx];
    const BiquadCoeffs& loudHighC = loudHighCoeffs_[loudIdx];

    const double targetStereoW = static_cast<double>(stereoX_.load(std::memory_order_relaxed));
    const bool mono = monoEnabled_.load(std::memory_order_relaxed);
    const double bal = static_cast<double>(balance_.load(std::memory_order_relaxed));
    const double targetBalL = bal > 0.0 ? (1.0 - bal) : 1.0;
    const double targetBalR = bal < 0.0 ? (1.0 + bal) : 1.0;

    const bool revOn = reverbEnabled_.load(std::memory_order_relaxed);
    const float revRoom = reverbRoom_.load(std::memory_order_relaxed);
    const float revDamp = reverbDamp_.load(std::memory_order_relaxed);
    const double targetRevWet = revOn ? static_cast<double>(reverbWet_.load(std::memory_order_relaxed)) : 0.0;
    const float revWidth = reverbWidth_.load(std::memory_order_relaxed);

    const float subDrive = subDrive_.load(std::memory_order_relaxed);
    const float subMix = subMix_.load(std::memory_order_relaxed);
    const float subCut = subCutoffHz_.load(std::memory_order_relaxed);

    const float tubeD = tubeDrive_.load(std::memory_order_relaxed);
    const float tapeD = tapeDrive_.load(std::memory_order_relaxed);
    const float excMix = exciterMix_.load(std::memory_order_relaxed);

    const float cLow = compLowThresh_.load(std::memory_order_relaxed);
    const float cMid = compMidThresh_.load(std::memory_order_relaxed);
    const float cHigh = compHighThresh_.load(std::memory_order_relaxed);
    const float cRatio = compRatio_.load(std::memory_order_relaxed);
    const float cMakeup = compMakeupDb_.load(std::memory_order_relaxed);
    const float cMix = compMix_.load(std::memory_order_relaxed);

    const float cfAmt = crossfeedAmt_.load(std::memory_order_relaxed);
    const float haas = haasMs_.load(std::memory_order_relaxed);
    const bool invL = invertL_.load(std::memory_order_relaxed);
    const bool invR = invertR_.load(std::memory_order_relaxed);

    const bool useDc = dcBlockerEnabled_.load(std::memory_order_relaxed);
    const bool useDither = ditherEnabled_.load(std::memory_order_relaxed);
    const bool bypass = dspBypass_.load(std::memory_order_relaxed);
    const bool matchBypass = loudnessMatchedBypass_.load(std::memory_order_relaxed);

    if (crossfadeResetReq_.exchange(false, std::memory_order_acquire)) {
        crossfadeProgress_ = 0.0;
    }
    bool xfActive = crossfadeActive_.load(std::memory_order_acquire);
    const double xfMs = static_cast<double>(crossfadeDurationMs_.load(std::memory_order_relaxed));
    const int32_t xfCurve = crossfadeCurveType_.load(std::memory_order_relaxed);
    const double xfStep = 1.0 / std::max(1.0, sr * (xfMs * 0.001));

    const double phaseInc = 2.0 * M_PI * 440.0 / sr;
    float localPeakL = 0.0f;
    float localPeakR = 0.0f;
    bool localOverload = false;
    const int32_t vizStep = std::max(1, numFrames / kVisualizerSize);

    for (int32_t i = 0; i < numFrames; ++i) {
        // Per-sample parameter smoothing (zero zipper noise)
        smMasterGain_ += smoothAlpha * (targetMasterGain - smMasterGain_);
        smSwVol_ += smoothAlpha * (targetSwVol - smSwVol_);
        smStereoWidth_ += smoothAlpha * (targetStereoW - smStereoWidth_);
        smBalL_ += smoothAlpha * (targetBalL - smBalL_);
        smBalR_ += smoothAlpha * (targetBalR - smBalR_);
        smRevWet_ += smoothAlpha * (targetRevWet - smRevWet_);

        float stereoFrame[2] = {0.0f, 0.0f};
        double dryL = 0.0, dryR = 0.0;

        if (tone) {
            dryL = 0.25 * std::sin(testPhase_);
            dryR = dryL;
            testPhase_ += phaseInc;
            if (testPhase_ >= 2.0 * M_PI) testPhase_ -= 2.0 * M_PI;
        } else if (ringBuffer_.read(stereoFrame, 2) == 2) {
            dryL = static_cast<double>(stereoFrame[0]);
            dryR = static_cast<double>(stereoFrame[1]);
            lastDryL_ = dryL;
            lastDryR_ = dryR;
        } else {
            // Smooth underrun decay prevents audible clicks/pops
            lastDryL_ *= 0.96;
            lastDryR_ *= 0.96;
            dryL = lastDryL_;
            dryR = lastDryR_;
        }

        // True Overlapping Dual-Deck Crossfade
        if (!tone && xfActive) {
            float xfFrame[2] = {0.0f, 0.0f};
            double outL = 0.0, outR = 0.0;
            if (crossfadeRingBuffer_.read(xfFrame, 2) == 2) {
                outL = static_cast<double>(xfFrame[0]);
                outR = static_cast<double>(xfFrame[1]);
            }

            const double t = std::min(1.0, crossfadeProgress_);
            double gainIn = t;
            double gainOut = 1.0 - t;
            if (xfCurve == 1) {
                gainIn = std::sin(t * (M_PI * 0.5));
                gainOut = std::cos(t * (M_PI * 0.5));
            } else if (xfCurve == 2) {
                gainIn = t * t;
                gainOut = (1.0 - t) * (1.0 - t);
            }

            dryL = dryL * gainIn + outL * gainOut;
            dryR = dryR * gainIn + outR * gainOut;

            crossfadeProgress_ += xfStep;
            if (crossfadeProgress_ >= 1.0) {
                xfActive = false;
                crossfadeActive_.store(false, std::memory_order_relaxed);
                crossfadeRingBuffer_.clear();
            }
        }

        if (useDc) {
            dcBlocker_.process(dryL, dryR, sr);
        }

        const double drySq = 0.5 * (dryL * dryL + dryR * dryR);
        dryRms_ += 0.0004 * (drySq - dryRms_);

        double l = dryL * smMasterGain_;
        double r = dryR * smMasterGain_;

        // 1. 64-Band Parametric / Graphic EQ (LR, Left, Right, Mid, Side)
        for (int32_t b = 0; b < bank.activeCount; ++b) {
            const auto& c = bank.bands[b];
            if (!c.enabled) continue;
            if (c.channel == ChannelMode::LR) {
                l = processBiquad(l, c, stateL_[b]);
                r = processBiquad(r, c, stateR_[b]);
            } else if (c.channel == ChannelMode::LeftOnly) {
                l = processBiquad(l, c, stateL_[b]);
            } else if (c.channel == ChannelMode::RightOnly) {
                r = processBiquad(r, c, stateR_[b]);
            } else if (c.channel == ChannelMode::MidOnly) {
                double mid = (l + r) * 0.5;
                const double side = (l - r) * 0.5;
                mid = processBiquad(mid, c, stateL_[b]);
                l = mid + side;
                r = mid - side;
            } else if (c.channel == ChannelMode::SideOnly) {
                const double mid = (l + r) * 0.5;
                double side = (l - r) * 0.5;
                side = processBiquad(side, c, stateR_[b]);
                l = mid + side;
                r = mid - side;
            }
        }

        // 2. Tone Shelves + Fletcher-Munson Loudness
        if (bassC.enabled) {
            l = processBiquad(l, bassC, bassStateL_);
            r = processBiquad(r, bassC, bassStateR_);
        }
        if (trebleC.enabled) {
            l = processBiquad(l, trebleC, trebleStateL_);
            r = processBiquad(r, trebleC, trebleStateR_);
        }
        if (loudLowC.enabled) {
            l = processBiquad(l, loudLowC, loudLowL_);
            r = processBiquad(r, loudLowC, loudLowR_);
            l = processBiquad(l, loudHighC, loudHighL_);
            r = processBiquad(r, loudHighC, loudHighR_);
        }

        // 3. Psychoacoustic Sub-Bass Harmonic Synth
        subBass_.process(l, r, sr, subDrive, subMix, subCut);

        // 4. 3-Band Multiband Compressor
        multibandComp_.process(l, r, sr, cLow, cMid, cHigh, cRatio, cMakeup, cMix);

        // 5. Analog Tube / Tape / Aural Exciter
        colorizer_.process(l, r, sr, tubeD, tapeD, excMix);

        // 6. StereoX Mid-Side Expansion
        if (std::abs(smStereoWidth_ - 1.0) > 0.001) {
            const double mid = (l + r) * 0.5;
            const double side = (l - r) * 0.5 * smStereoWidth_;
            l = mid + side;
            r = mid - side;
        }

        // 7. BS2B Crossfeed, Haas 3D Widener & Phase Flip
        spatialFx_.process(l, r, sr, cfAmt, haas, invL, invR);

        // 8. Mono & L/R Balance
        if (mono) {
            const double m = (l + r) * 0.5;
            l = m;
            r = m;
        } else {
            l *= smBalL_;
            r *= smBalR_;
        }

        // 9. Studio Schroeder Stereo Reverb (smooth wet fade)
        if (smRevWet_ > 0.0005) {
            reverb_.process(l, r, sr, revRoom, revDamp, smRevWet_, revWidth);
        }

        // Track wet RMS for Loudness-Matched A/B Bypass
        const double wetSq = 0.5 * (l * l + r * r);
        wetRms_ += 0.0004 * (wetSq - wetRms_);

        if (bypass) {
            double matchGain = 1.0;
            if (matchBypass && dryRms_ > 1e-8) {
                matchGain = std::max(0.25, std::min(4.0, std::sqrt(wetRms_ / dryRms_)));
            }
            l = dryL * matchGain;
            r = dryR * matchGain;
        }

        // 10. Transparent Mastering Peak Limiter & Overload Detection
        if (std::abs(l) > 0.99 || std::abs(r) > 0.99) {
            localOverload = true;
        }
        if (useLimiter) {
            limiter_.process(l, r, sr);
        }

        // 11. Click-Free Micro-Fade + Software Volume + TPDF Dither
        if (fadeProgress_ < targetFade) fadeProgress_ = std::min(targetFade, fadeProgress_ + fadeStep);
        else if (fadeProgress_ > targetFade) fadeProgress_ = std::max(targetFade, fadeProgress_ - fadeStep);

        double shapedFade = fadeProgress_;
        if (fadeCurve == 1) {
            shapedFade = std::sin(fadeProgress_ * (M_PI * 0.5));
        } else if (fadeCurve == 2) {
            shapedFade = fadeProgress_ * fadeProgress_;
        }
        fadeGain_ = shapedFade;

        l *= fadeGain_ * smSwVol_;
        r *= fadeGain_ * smSwVol_;

        if (useDither) {
            l += dither_.nextNoise();
            r += dither_.nextNoise();
        }

        const float outL = static_cast<float>(l);
        const float outR = static_cast<float>(r);
        out[i * 2] = outL;
        out[i * 2 + 1] = outR;

        localPeakL = std::max(localPeakL, std::abs(outL));
        localPeakR = std::max(localPeakR, std::abs(outR));

        if (i % vizStep == 0) {
            const int32_t slot = i / vizStep;
            if (slot < kVisualizerSize) {
                visualizerTap_[slot].store((outL + outR) * 0.5f, std::memory_order_relaxed);
            }
        }
    }

    float prevL = peakL_.load(std::memory_order_relaxed);
    if (localPeakL > prevL) peakL_.store(localPeakL, std::memory_order_relaxed);
    float prevR = peakR_.load(std::memory_order_relaxed);
    if (localPeakR > prevR) peakR_.store(localPeakR, std::memory_order_relaxed);
    if (localOverload) overloaded_.store(true, std::memory_order_relaxed);

    return oboe::DataCallbackResult::Continue;
}

} // namespace lokdin