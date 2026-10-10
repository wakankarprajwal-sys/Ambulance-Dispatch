/**
 * LinkedList.h — Doubly linked list for trip history records.
 *
 * DATA STRUCTURE: Doubly Linked List
 *
 * WHY USED:
 *   Trip history is a sequential log — records are appended at the end
 *   and traversed in order. A linked list allows O(1) append and
 *   does not require pre-allocated contiguous memory, unlike arrays.
 *   Doubly linked allows reverse traversal (recent trips first).
 *
 * OPERATIONS:
 *   pushBack()    — O(1)
 *   pushFront()   — O(1)
 *   popBack()     — O(1)
 *   popFront()    — O(1)
 *   find()        — O(n)
 *   remove()      — O(n) search + O(1) delete
 *   size()        — O(1)
 *
 * PROJECT USAGE:
 *   Each ambulance/driver maintains a LinkedList<TripRecord>
 *   for its trip history. Also used as a status-change log within trips.
 */

#ifndef LINKED_LIST_H
#define LINKED_LIST_H

#include <stdexcept>
#include <functional>
#include <iostream>

template <typename T>
class LinkedList {
private:
    struct Node {
        T     data;
        Node* prev;
        Node* next;
        explicit Node(const T& d) : data(d), prev(nullptr), next(nullptr) {}
    };

    Node*  head;
    Node*  tail;
    size_t count;

public:
    LinkedList() : head(nullptr), tail(nullptr), count(0) {}

    // Copy constructor (deep copy)
    LinkedList(const LinkedList& other) : head(nullptr), tail(nullptr), count(0) {
        Node* cur = other.head;
        while (cur) { pushBack(cur->data); cur = cur->next; }
    }

    // Move constructor
    LinkedList(LinkedList&& other) noexcept
        : head(other.head), tail(other.tail), count(other.count) {
        other.head = other.tail = nullptr; other.count = 0;
    }

    ~LinkedList() { clear(); }

    void pushBack(const T& value) {
        Node* n = new Node(value);
        if (!tail) { head = tail = n; }
        else { n->prev = tail; tail->next = n; tail = n; }
        ++count;
    }

    void pushFront(const T& value) {
        Node* n = new Node(value);
        if (!head) { head = tail = n; }
        else { n->next = head; head->prev = n; head = n; }
        ++count;
    }

    void popBack() {
        if (!tail) throw std::underflow_error("List is empty");
        Node* n = tail;
        tail = tail->prev;
        if (tail) tail->next = nullptr; else head = nullptr;
        delete n; --count;
    }

    void popFront() {
        if (!head) throw std::underflow_error("List is empty");
        Node* n = head;
        head = head->next;
        if (head) head->prev = nullptr; else tail = nullptr;
        delete n; --count;
    }

    T& front() {
        if (!head) throw std::underflow_error("List is empty");
        return head->data;
    }
    T& back() {
        if (!tail) throw std::underflow_error("List is empty");
        return tail->data;
    }
    const T& front() const { if (!head) throw std::underflow_error("List is empty"); return head->data; }
    const T& back()  const { if (!tail) throw std::underflow_error("List is empty"); return tail->data; }

    // Find first element matching predicate
    T* find(std::function<bool(const T&)> pred) {
        Node* cur = head;
        while (cur) { if (pred(cur->data)) return &cur->data; cur = cur->next; }
        return nullptr;
    }

    // Remove first element matching predicate
    bool remove(std::function<bool(const T&)> pred) {
        Node* cur = head;
        while (cur) {
            if (pred(cur->data)) {
                if (cur->prev) cur->prev->next = cur->next; else head = cur->next;
                if (cur->next) cur->next->prev = cur->prev; else tail = cur->prev;
                delete cur; --count; return true;
            }
            cur = cur->next;
        }
        return false;
    }

    // Traverse with callback
    void forEach(std::function<void(const T&)> fn) const {
        Node* cur = head;
        while (cur) { fn(cur->data); cur = cur->next; }
    }

    void forEachReverse(std::function<void(const T&)> fn) const {
        Node* cur = tail;
        while (cur) { fn(cur->data); cur = cur->prev; }
    }

    void clear() {
        while (head) { Node* n = head; head = head->next; delete n; }
        tail = nullptr; count = 0;
    }

    size_t size()  const { return count;        }
    bool   empty() const { return count == 0;   }

    // Iterator support
    class Iterator {
        Node* cur;
    public:
        explicit Iterator(Node* n) : cur(n) {}
        T&         operator*()  { return cur->data; }
        Iterator&  operator++() { cur = cur->next; return *this; }
        bool       operator!=(const Iterator& o) const { return cur != o.cur; }
    };
    Iterator begin() const { return Iterator(head); }
    Iterator end()   const { return Iterator(nullptr); }
};

#endif // LINKED_LIST_H
