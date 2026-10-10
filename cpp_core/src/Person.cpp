#include "../include/Person.h"
#include <iostream>

Person::Person(int id, const std::string& name,
               const std::string& phone,
               const std::string& email)
    : id(id), name(name), phone(phone), email(email) {}

void Person::display() const {
    std::cout << "[" << getRole() << "] ID=" << id
              << " Name=" << name;
    if (!phone.empty()) std::cout << " Phone=" << phone;
    std::cout << "\n";
}

std::ostream& operator<<(std::ostream& os, const Person& p) {
    os << p.getRole() << "(" << p.id << ", " << p.name << ")";
    return os;
}
