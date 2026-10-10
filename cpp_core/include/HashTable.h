/**
 * HashTable.h — Open-addressing hash table for O(1) emergency record lookup.
 *
 * DATA STRUCTURE: Hash Table (Open Addressing with Linear Probing)
 *
 * WHY USED:
 *   The system needs to retrieve an emergency record by its unique ID
 *   (e.g., "EMG-20241009-001") instantly. A hash table provides average
 *   O(1) lookup, insert, and delete — far better than searching a list.
 *
 * OPERATIONS:
 *   insert()  — Average O(1), Worst O(n)
 *   lookup()  — Average O(1), Worst O(n)
 *   remove()  — Average O(1), Worst O(n)
 *   size()    — O(1)
 *
 * PROJECT USAGE:
 *   EmergencyManagementSystem maintains a HashTable<EmergencyRequest*>
 *   keyed by emergency ID string.
 */

#ifndef HASH_TABLE_H
#define HASH_TABLE_H

#include <string>
#include <vector>
#include <functional>
#include <stdexcept>
#include <iostream>

template <typename V>
class HashTable {
private:
    struct Entry {
        std::string key;
        V           value;
        bool        occupied;   // true = slot has a live entry
        bool        deleted;    // true = tombstone (for linear probing)

        Entry() : occupied(false), deleted(false) {}
    };

    std::vector<Entry> table;
    size_t             count;
    size_t             capacity;
    float              loadFactorThreshold;

    // ── Hash function (FNV-1a, 32-bit compatible) ───────────────────────────
    size_t hash(const std::string& key) const {
        unsigned int h = 2166136261u;  // FNV-1a 32-bit offset basis
        for (unsigned char c : key) {
            h ^= static_cast<unsigned int>(c);
            h *= 16777619u;            // FNV-1a 32-bit prime
        }
        return static_cast<size_t>(h) % capacity;
    }

    // ── Resize and rehash when load factor exceeded ─────────────────────────
    void rehash() {
        size_t newCap = capacity * 2 + 1;
        std::vector<Entry> oldTable = std::move(table);
        table.assign(newCap, Entry());
        capacity = newCap;
        count    = 0;
        for (auto& e : oldTable) {
            if (e.occupied && !e.deleted) {
                insertInternal(e.key, e.value);
            }
        }
    }

    void insertInternal(const std::string& key, const V& value) {
        size_t idx = hash(key);
        while (table[idx].occupied && !table[idx].deleted &&
               table[idx].key != key) {
            idx = (idx + 1) % capacity;
        }
        table[idx].key      = key;
        table[idx].value    = value;
        table[idx].occupied = true;
        table[idx].deleted  = false;
        ++count;
    }

public:
    explicit HashTable(size_t initialCapacity = 64, float loadFactor = 0.7f)
        : table(initialCapacity), count(0), capacity(initialCapacity),
          loadFactorThreshold(loadFactor) {}

    void insert(const std::string& key, const V& value) {
        if (static_cast<float>(count) / capacity >= loadFactorThreshold) rehash();
        size_t idx = hash(key);
        while (table[idx].occupied && !table[idx].deleted &&
               table[idx].key != key) {
            idx = (idx + 1) % capacity;
        }
        if (!table[idx].occupied || table[idx].deleted) {
            ++count;
        }
        table[idx].key      = key;
        table[idx].value    = value;
        table[idx].occupied = true;
        table[idx].deleted  = false;
    }

    // Returns pointer to value, or nullptr if not found
    V* lookup(const std::string& key) {
        size_t idx  = hash(key);
        size_t start = idx;
        do {
            if (!table[idx].occupied && !table[idx].deleted) return nullptr;
            if (table[idx].occupied && !table[idx].deleted &&
                table[idx].key == key) {
                return &table[idx].value;
            }
            idx = (idx + 1) % capacity;
        } while (idx != start);
        return nullptr;
    }

    const V* lookup(const std::string& key) const {
        size_t idx   = hash(key);
        size_t start = idx;
        do {
            if (!table[idx].occupied && !table[idx].deleted) return nullptr;
            if (table[idx].occupied && !table[idx].deleted &&
                table[idx].key == key) {
                return &table[idx].value;
            }
            idx = (idx + 1) % capacity;
        } while (idx != start);
        return nullptr;
    }

    bool remove(const std::string& key) {
        size_t idx   = hash(key);
        size_t start = idx;
        do {
            if (!table[idx].occupied && !table[idx].deleted) return false;
            if (table[idx].occupied && !table[idx].deleted &&
                table[idx].key == key) {
                table[idx].deleted = true;
                --count;
                return true;
            }
            idx = (idx + 1) % capacity;
        } while (idx != start);
        return false;
    }

    bool   contains(const std::string& key) const { return lookup(key) != nullptr; }
    size_t size()     const { return count;    }
    bool   empty()    const { return count==0; }
    size_t getCapacity() const { return capacity; }

    // Iterate over all live entries
    std::vector<std::pair<std::string, V>> entries() const {
        std::vector<std::pair<std::string, V>> result;
        for (const auto& e : table) {
            if (e.occupied && !e.deleted) result.emplace_back(e.key, e.value);
        }
        return result;
    }

    void printStats() const {
        std::cout << "HashTable: size=" << count
                  << " capacity=" << capacity
                  << " load=" << (float)count/capacity << "\n";
    }
};

#endif // HASH_TABLE_H
