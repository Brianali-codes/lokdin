#pragma once
#include <atomic>
#include <array>
#include <cstddef>
#include <cstdint>

namespace lokdin {

// Single-Producer Single-Consumer lock-free ring buffer (power-of-two capacity)
// 65,536 floats = ~682ms stereo @ 48kHz (~341ms @ 96kHz)
constexpr size_t kRingCapacity = 65536;
constexpr size_t kRingMask = kRingCapacity - 1;

class PcmRingBuffer {
public:
    size_t write(const float* src, size_t count) noexcept {
        const size_t tail = tail_.load(std::memory_order_relaxed);
        const size_t head = head_.load(std::memory_order_acquire);
        const size_t available = kRingCapacity - (tail - head);
        const size_t toWrite = count < available ? count : available;

        for (size_t i = 0; i < toWrite; ++i) {
            buffer_[(tail + i) & kRingMask] = src[i];
        }

        tail_.store(tail + toWrite, std::memory_order_release);
        return toWrite;
    }

    size_t read(float* dst, size_t count) noexcept {
        const size_t head = head_.load(std::memory_order_relaxed);
        const size_t tail = tail_.load(std::memory_order_acquire);
        const size_t available = tail - head;
        const size_t toRead = count < available ? count : available;

        for (size_t i = 0; i < toRead; ++i) {
            dst[i] = buffer_[(head + i) & kRingMask];
        }

        head_.store(head + toRead, std::memory_order_release);
        return toRead;
    }

    void clear() noexcept {
        // Safe to call when stream is flushed/seeked
        const size_t tail = tail_.load(std::memory_order_acquire);
        head_.store(tail, std::memory_order_release);
    }

private:
    std::array<float, kRingCapacity> buffer_{};
    std::atomic<size_t> head_{0};
    std::atomic<size_t> tail_{0};
};

} // namespace lokdin