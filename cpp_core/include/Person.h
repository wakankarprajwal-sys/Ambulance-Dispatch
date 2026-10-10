/**
 * Person.h — Abstract base class for all human actors in the system.
 *
 * OOPS Concepts Demonstrated:
 *   - Abstract class (pure virtual methods)
 *   - Encapsulation (private data, public getters)
 *   - Abstraction (interface for all person types)
 *   - Constructors and virtual destructor
 */

#ifndef PERSON_H
#define PERSON_H

#include <string>
#include <iostream>

class Person {
protected:
    int    id;
    std::string name;
    std::string phone;
    std::string email;

public:
    // Constructor
    Person(int id, const std::string& name,
           const std::string& phone = "",
           const std::string& email = "");

    // Virtual destructor — ensures proper cleanup in derived classes
    virtual ~Person() = default;

    // Getters (Encapsulation)
    int         getId()    const { return id;    }
    std::string getName()  const { return name;  }
    std::string getPhone() const { return phone; }
    std::string getEmail() const { return email; }

    // Setters
    void setPhone(const std::string& p) { phone = p; }
    void setEmail(const std::string& e) { email = e; }

    // Pure virtual — every subclass must implement getRole()
    virtual std::string getRole() const = 0;

    // Virtual display — can be overridden (Runtime Polymorphism)
    virtual void display() const;

    // Overloaded == operator (Operator Overloading)
    bool operator==(const Person& other) const { return id == other.id; }

    // Friend function for stream output (Operator Overloading)
    friend std::ostream& operator<<(std::ostream& os, const Person& p);
};

#endif // PERSON_H
