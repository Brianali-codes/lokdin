#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

namespace lokdin {

/* -------------------------------------------------------------------------- */
/* 1. 5 Hz DC OFFSET BLOCKER (Protects headroom & driver excursion)           */
/* -------------------------------------------------------------------------- */
class DcBlocker {
public:
    void reset() noexcept {
        x1L_ = y1L_ = x1R_ = y1R_ = 0.0;
    }

    void process(double& l, double& r, double sampleRate) noexcept {
        const double rCoeff = 1.0 - (2.0 * M_PI * 5.0 / std::max(8000.0, sampleRate));
        const double outL = l - x1L_ + rCoeff * y1L_;
        x1L_ = l;
        y1L_ = outL;
        l = outL;

        const double outR = r - x1R_ + rCoeff * y1R_;
        x1R_ = r;
        y1R_ = outR;
        r = outR;
    }

private:
    double x1L_ = 0.0, y1L_ = 0.0;
    double x1R_ = 0.0, y1R_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* 2. PSYCHOACOUSTIC SUB-BASS & HARMONIC SYNTHESIZER                          */
/* -------------------------------------------------------------------------- */
class SubBassSynth {
public:
    void reset() noexcept {
        lpState_ = 0.0;
        hpState_ = 0.0;
        prevSub_ = 0.0;
        subEnv_ = 0.0;
    }

    // drive: 0..1 (harmonic punch), subMix: 0..1 (wet blend), cutoffHz: 40..120
    void process(double& l, double& r, double sampleRate, float drive, float subMix, float cutoffHz) noexcept {
        if (subMix <= 0.001f) return;

        const double sr = std::max(8000.0, sampleRate);
        const double mono = (l + r) * 0.5;

        // 1-pole LPF to isolate sub-bass energy
        const double fc = std::max(35.0, std::min(140.0, static_cast<double>(cutoffHz)));
        const double alphaLp = 1.0 - std::exp(-2.0 * M_PI * fc / sr);
        lpState_ += alphaLp * (mono - lpState_);

        // 25 Hz HPF to strip DC/infrasonic mud
        const double alphaHp = 1.0 - std::exp(-2.0 * M_PI * 25.0 / sr);
        hpState_ += alphaHp * (lpState_ - hpState_);
        const double subClean = lpState_ - hpState_;

        // Envelope follower for tight punch
        const double absSub = std::abs(subClean);
        const double envCoeff = absSub > subEnv_ ? 0.01 : 0.0005;
        subEnv_ += envCoeff * (absSub - subEnv_);

        // Generate warm 2nd + 3rd harmonics so small IEMs/speakers feel deep sub-bass
        const double d = 1.0 + static_cast<double>(drive) * 4.5;
        const double harmonic = std::tanh(subClean * d) - (0.35 * subClean);
        const double punch = subClean * (1.0 + subEnv_ * 1.5);

        const double wet = (punch * 0.65 + harmonic * 0.55) * static_cast<double>(subMix);
        l += wet;
        r += wet;
        prevSub_ = subClean;
    }

private:
    double lpState_ = 0.0;
    double hpState_ = 0.0;
    double prevSub_ = 0.0;
    double subEnv_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* 3. ANALOG WARMTH (TUBE / TAPE) + AURAL EXCITER ("AIR")                     */
/* -------------------------------------------------------------------------- */
class AnalogColorizer {
public:
    void reset() noexcept {
        exciterLpL_ = exciterLpR_ = 0.0;
        tapeLpL_ = tapeLpR_ = 0.0;
    }

    // tubeDrive: 0..1, tapeDrive: 0..1, exciterMix: 0..1
    void process(double& l, double& r, double sampleRate, float tubeDrive, float tapeDrive, float exciterMix) noexcept {
        const double sr = std::max(8000.0, sampleRate);

        // Asymmetric Triode Tube Warmth (even-order harmonics)
        if (tubeDrive > 0.001f) {
            const double d = 1.0 + static_cast<double>(tubeDrive) * 3.0;
            const double mix = static_cast<double>(tubeDrive) * 0.55;
            const auto shapeTube = [d](double x) noexcept {
                const double biased = x * d + 0.12;
                const double sat = std::tanh(biased) - std::tanh(0.12);
                return sat / std::max(1.0, d * 0.65);
            };
            l = l * (1.0 - mix) + shapeTube(l) * mix;
            r = r * (1.0 - mix) + shapeTube(r) * mix;
        }

        // Magnetic Tape Saturation + gentle 14 kHz head roll-off
        if (tapeDrive > 0.001f) {
            const double d = 1.0 + static_cast<double>(tapeDrive) * 2.4;
            const double alpha = 1.0 - std::exp(-2.0 * M_PI * 14000.0 / sr);
            tapeLpL_ += alpha * (l - tapeLpL_);
            tapeLpR_ += alpha * (r - tapeLpR_);
            const double mix = static_cast<double>(tapeDrive) * 0.5;
            l = l * (1.0 - mix) + (std::tanh(tapeLpL_ * d) / std::tanh(d)) * mix;
            r = r * (1.0 - mix) + (std::tanh(tapeLpR_ * d) / std::tanh(d)) * mix;
        }

        // High-Frequency Aural Exciter (> 3.8 kHz harmonic air)
        if (exciterMix > 0.001f) {
            const double alpha = 1.0 - std::exp(-2.0 * M_PI * 3800.0 / sr);
            exciterLpL_ += alpha * (l - exciterLpL_);
            exciterLpR_ += alpha * (r - exciterLpR_);
            const double hiL = l - exciterLpL_;
            const double hiR = r - exciterLpR_;
            const double airL = std::tanh(hiL * 3.5) * 0.4;
            const double airR = std::tanh(hiR * 3.5) * 0.4;
            const double m = static_cast<double>(exciterMix) * 0.45;
            l += airL * m;
            r += airR * m;
        }
    }

private:
    double exciterLpL_ = 0.0, exciterLpR_ = 0.0;
    double tapeLpL_ = 0.0, tapeLpR_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* 4. 3-BAND MULTIBAND COMPRESSOR (LOW / MID / HIGH DYNAMICS)                 */
/* -------------------------------------------------------------------------- */
class MultibandCompressor {
public:
    void reset() noexcept {
        lpLowL_ = lpLowR_ = lpHighL_ = lpHighR_ = 0.0;
        envLow_ = envMid_ = envHigh_ = 0.0;
    }

    // thresholdDb: -40..0, ratio: 1..12, makeupDb: -6..12, mix: 0..1 (parallel OTT)
    void process(
        double& l, double& r, double sampleRate,
        float lowThreshDb, float midThreshDb, float highThreshDb,
        float ratio, float makeupDb, float mix
    ) noexcept {
        if (mix <= 0.001f) return;

        const double sr = std::max(8000.0, sampleRate);
        const double aLow = 1.0 - std::exp(-2.0 * M_PI * 250.0 / sr);
        const double aHigh = 1.0 - std::exp(-2.0 * M_PI * 3500.0 / sr);

        lpLowL_ += aLow * (l - lpLowL_);
        lpLowR_ += aLow * (r - lpLowR_);
        lpHighL_ += aHigh * (l - lpHighL_);
        lpHighR_ += aHigh * (r - lpHighR_);

        const double lowL = lpLowL_, lowR = lpLowR_;
        const double midL = lpHighL_ - lpLowL_, midR = lpHighR_ - lpLowR_;
        const double highL = l - lpHighL_, highR = r - lpHighR_;

        const double safeRatio = std::max(1.0, static_cast<double>(ratio));
        const double makeup = std::pow(10.0, static_cast<double>(makeupDb) / 20.0);

        const auto compressBand = [safeRatio, sr](double bL, double bR, double& env, float threshDb) noexcept {
            const double peak = std::max(std::abs(bL), std::abs(bR));
            const double atk = 1.0 - std::exp(-1.0 / (sr * 0.005));
            const double rel = 1.0 - std::exp(-1.0 / (sr * 0.080));
            env += (peak > env ? atk : rel) * (peak - env);

            const double envDb = 20.0 * std::log10(std::max(1e-7, env));
            if (envDb <= static_cast<double>(threshDb)) return 1.0;
            const double overDb = envDb - static_cast<double>(threshDb);
            const double reducedDb = overDb * (1.0 - 1.0 / safeRatio);
            return std::pow(10.0, -reducedDb / 20.0);
        };

        const double gLow = compressBand(lowL, lowR, envLow_, lowThreshDb);
        const double gMid = compressBand(midL, midR, envMid_, midThreshDb);
        const double gHigh = compressBand(highL, highR, envHigh_, highThreshDb);

        const double wetL = (lowL * gLow + midL * gMid + highL * gHigh) * makeup;
        const double wetR = (lowR * gLow + midR * gMid + highR * gHigh) * makeup;

        const double m = std::max(0.0, std::min(1.0, static_cast<double>(mix)));
        l = l * (1.0 - m) + wetL * m;
        r = r * (1.0 - m) + wetR * m;
    }

private:
    double lpLowL_ = 0.0, lpLowR_ = 0.0;
    double lpHighL_ = 0.0, lpHighR_ = 0.0;
    double envLow_ = 0.0, envMid_ = 0.0, envHigh_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* 5. BS2B HEADPHONE CROSSFEED + HAAS 3D WIDENER                              */
/* -------------------------------------------------------------------------- */
class SpatialProcessor {
public:
    static constexpr size_t kMaxDelaySamples = 6144; // >30ms @ 192kHz

    void reset() noexcept {
        bufL_.fill(0.0f);
        bufR_.fill(0.0f);
        writeIdx_ = 0;
        cfLpL_ = cfLpR_ = 0.0;
    }

    // crossfeedAmount: 0..1 (BS2B blend), haasMs: -30..+30 (negative delays L, positive delays R)
    void process(
        double& l, double& r, double sampleRate,
        float crossfeedAmount, float haasMs, bool invertL, bool invertR
    ) noexcept {
        const double sr = std::max(8000.0, sampleRate);

        bufL_[writeIdx_] = static_cast<float>(l);
        bufR_[writeIdx_] = static_cast<float>(r);

        // 1. BS2B Headphone Crossfeed (low-passed opposite channel @ ~260us delay)
        if (crossfeedAmount > 0.001f) {
            const size_t cfDelay = std::min(kMaxDelaySamples - 1, static_cast<size_t>(sr * 0.00026));
            const size_t readIdx = (writeIdx_ + kMaxDelaySamples - cfDelay) % kMaxDelaySamples;
            const double alpha = 1.0 - std::exp(-2.0 * M_PI * 700.0 / sr);

            cfLpL_ += alpha * (static_cast<double>(bufL_[readIdx]) - cfLpL_);
            cfLpR_ += alpha * (static_cast<double>(bufR_[readIdx]) - cfLpR_);

            const double amt = static_cast<double>(crossfeedAmount) * 0.35;
            const double newL = l * (1.0 - amt * 0.3) + cfLpR_ * amt;
            const double newR = r * (1.0 - amt * 0.3) + cfLpL_ * amt;
            l = newL;
            r = newR;
        }

        // 2. Haas 3D Soundstage Widener (micro-delay on one channel)
        if (std::abs(haasMs) > 0.05f) {
            const double clampedMs = std::max(-30.0, std::min(30.0, static_cast<double>(haasMs)));
            const size_t delaySamples = std::min(
                kMaxDelaySamples - 1,
                static_cast<size_t>(std::abs(clampedMs) * 0.001 * sr)
            );
            const size_t readIdx = (writeIdx_ + kMaxDelaySamples - delaySamples) % kMaxDelaySamples;
            if (clampedMs > 0.0) {
                r = static_cast<double>(bufR_[readIdx]);
            } else {
                l = static_cast<double>(bufL_[readIdx]);
            }
        }

        // 3. Polarity / Phase Flip
        if (invertL) l = -l;
        if (invertR) r = -r;

        writeIdx_ = (writeIdx_ + 1) % kMaxDelaySamples;
    }

private:
    std::array<float, kMaxDelaySamples> bufL_{};
    std::array<float, kMaxDelaySamples> bufR_{};
    size_t writeIdx_ = 0;
    double cfLpL_ = 0.0, cfLpR_ = 0.0;
};

/* -------------------------------------------------------------------------- */
/* 6. TPDF DITHERING (24-bit audiophile noise floor hygiene)                  */
/* -------------------------------------------------------------------------- */
class TpdfDither {
public:
    inline double nextNoise() noexcept {
        // Fast lock-free xorshift32
        const double r1 = nextUniform();
        const double r2 = nextUniform();
        // Triangular PDF scaled to 24-bit LSB (~1.19e-7)
        return (r1 - r2) * 1.1920929e-7;
    }

private:
    uint32_t state_ = 0x12345678u;

    inline double nextUniform() noexcept {
        uint32_t x = state_;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        state_ = x;
        return static_cast<double>(x) / 4294967295.0;
    }
};

} // namespace lokdin