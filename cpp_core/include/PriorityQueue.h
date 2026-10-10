/**
 * PriorityQueue.h — Template min-heap priority queue.
 *
 * DATA STRUCTURE: Priority Queue (Min-Heap)
 *
 * WHY USED:
 *   Emergency requests must be processed in order of urgency.
 *   A priority queue ensures the most critical request is always
 *   served first, regardless of arrival order.
 *
 * OPERATIONS:
 *   push()    — O(log n) — insert an element
 *   top()     — O(1)     — view highest-priority element
 *   pop()     — O(log n) — remove highest-priority element
 *   size()    — O(1)
 *   empty()   — O(1)
 *
 * PROJECT USAGE:
 *   EmergencyManagementSystem uses PriorityQueue<EmergencyRequest*>
 *   with a comparator that ranks by severity DESC, then waiting time ASC.
 *
 * OOPS: Template class — generic, reusable across types.
 */

#ifndef PRIORITY_QUEUE_H
#define PRIORITY_QUEUE_H

#include <vector>
#include <stdexcept>
#include <functional>

template <typename T>
class PriorityQueue {
private:
    std::vector<T>             heap;
    std::function<bool(const T&, const T&)> comparator;
    // comparator(a, b) returns true if a has HIGHER priority than b

    // ── Heap helpers ────────────────────────────────────────────────
    void heapifyUp(int idx) {
        while (idx > 0) {
            int parent = (idx - 1) / 2;
            if (comparator(heap[idx], heap[parent])) {
                std::swap(heap[idx], heap[parent]);
                idx = parent;
            } else break;
        }
    }

    void heapifyDown(int idx) {
        int n = static_cast<int>(heap.size());
        while (true) {
            int left  = 2 * idx + 1;
            int right = 2 * idx + 2;
            int best  = idx;
            if (left  < n && comparator(heap[left],  heap[best])) best = left;
            if (right < n && comparator(heap[right], heap[best])) best = right;
            if (best == idx) break;
            std::swap(heap[idx], heap[best]);
            idx = best;
        }
    }

public:
    // Default constructor — max-heap by default (use std::less for min-heap)
    explicit PriorityQueue(std::function<bool(const T&, const T&)> cmp =
        [](const T& a, const T& b){ return a > b; })
        : comparator(cmp) {}

    void push(const T& item) {
        heap.push_back(item);
        heapifyUp(static_cast<int>(heap.size()) - 1);
    }

    const T& top() const {
        if (heap.empty()) throw std::runtime_error("PriorityQueue is empty");
        return heap[0];
    }

    void pop() {
        if (heap.empty()) throw std::runtime_error("PriorityQueue is empty");
        heap[0] = heap.back();
        heap.pop_back();
        if (!heap.empty()) heapifyDown(0);
    }

    bool   empty() const { return heap.empty(); }
    size_t size()  const { return heap.size();  }

    // Rebuild heap after external modification — O(n)
    void rebuild() {
        int n = static_cast<int>(heap.size());
        for (int i = n / 2 - 1; i >= 0; --i) heapifyDown(i);
    }

    // Access underlying container (for iteration)
    const std::vector<T>& data() const { return heap; }
};

#endif // PRIORITY_QUEUE_H
