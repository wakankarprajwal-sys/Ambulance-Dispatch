"""
Database Seeder for Emergency Ambulance Dispatch System (Python Port)
Idempotently seeds Staff, 70 Drivers, 70 Ambulances, 10 Hospitals, Facilities.
Matches C++ Seeder.cpp and frontend ambulanceSimulation.ts fleet layout exactly.
"""

try:
    from .database import Database
    from .auth import AuthService
except ImportError:
    from database import Database
    from auth import AuthService

HUBS = [
    {"name": "KEM Hospital, Rasta Peth",           "lat": 18.5179, "lng": 73.8553},
    {"name": "Sassoon Hospital, Pune Station",     "lat": 18.5289, "lng": 73.8553},
    {"name": "Ruby Hall Clinic, Sassoon Rd",       "lat": 18.5025, "lng": 73.9165},
    {"name": "Jehangir Hospital, Bund Garden",     "lat": 18.5285, "lng": 73.8741},
    {"name": "Deenanath Mangeshkar, Erandwane",    "lat": 18.5122, "lng": 73.8293},
    {"name": "Sahyadri Hospital, Deccan",          "lat": 18.5144, "lng": 73.8378},
    {"name": "Poona Hospital, Sadashiv Peth",      "lat": 18.5108, "lng": 73.8465},
    {"name": "Bharati Hospital, Dhankawadi",       "lat": 18.4575, "lng": 73.8508},
    {"name": "Noble Hospital, Hadapsar",           "lat": 18.5032, "lng": 73.9312},
    {"name": "Aundh District Hospital",            "lat": 18.5627, "lng": 73.8058},
    {"name": "Hinjewadi IT Park Hub",              "lat": 18.5912, "lng": 73.7381},
    {"name": "Kothrud Standby Depot",              "lat": 18.5074, "lng": 73.8077},
    {"name": "Shivajinagar Bus Station Hub",       "lat": 18.5314, "lng": 73.8446},
    {"name": "Swargate Bus Terminal Post",         "lat": 18.5018, "lng": 73.8586},
    {"name": "Viman Nagar / Phoenix Hub",          "lat": 18.5679, "lng": 73.9143},
    {"name": "Kharadi EON Free Zone Standby",      "lat": 18.5516, "lng": 73.9535},
    {"name": "Wakad Bridge Chowk Post",            "lat": 18.5987, "lng": 73.7634},
    {"name": "Pimpri YCM Hospital Bay",            "lat": 18.6279, "lng": 73.8009},
    {"name": "Chinchwad Station Trauma Post",      "lat": 18.6385, "lng": 73.7925},
    {"name": "Bhosari MIDC Emergency Hub",         "lat": 18.6186, "lng": 73.8438},
    {"name": "Nigdi Pradhikaran Standby",          "lat": 18.6534, "lng": 73.7712},
    {"name": "Kondhwa Khurd Junction Depot",       "lat": 18.4682, "lng": 73.8895},
    {"name": "Camp East MG Road Post",             "lat": 18.5167, "lng": 73.8791},
    {"name": "Baner Balewadi High St Depot",       "lat": 18.5590, "lng": 73.7788},
    {"name": "Wagholi Highway Trauma Standby",     "lat": 18.5802, "lng": 73.9789}
]

DEPOTS = [
    {"lat": 18.5362, "lng": 73.8946}, # Koregaon Park Workshop Depot
    {"lat": 18.5912, "lng": 73.7381}, # Hinjewadi Fleet Depot
    {"lat": 18.5018, "lng": 73.8586}, # Swargate Maintenance Bay
    {"lat": 18.6279, "lng": 73.8009}  # Pimpri Central Service Station
]

FIRST_NAMES = [
    "Rahul","Suresh","Vijay","Ganesh","Anil","Pradeep","Nitin","Sunil","Amol","Sandip",
    "Mahesh","Rohan","Kiran","Deepak","Vikas","Datta","Tanaji","Sachin","Nilesh","Yogesh",
    "Ajit","Pravin","Santosh","Dhananjay","Kailash","Balasaheb","Ashok","Tushar","Mangesh","Omkar",
    "Swapnil","Ravindra","Avinash","Sanjay","Babu","Gorakh","Shrikant","Vinod","Anand","Hemant",
    "Suraj","Chetan","Vishal","Abhijit","Akshay","Sagar","Prashant","Mayur","Rohit","Sumit",
    "Sharad","Dilip","Pramod","Arun","Subhash","Pandurang","Bhagwan","Dattatray","Shankar","Namdeo",
    "Baban","Maruti","Vitthal","Gajanan","Sudhir","Satish","Ramesh","Chandrakant","Popat","Rajendra"
]

LAST_NAMES = [
    "Patil","Jadhav","Kulkarni","Shinde","Pawar","Joshi","More","Gaikwad","Shirole","Salunkhe",
    "Thorat","Tambe","Jagtap","Nalawade","Bhosale","Shelar","Kamble","Daundkar","Chorghe","Ghule",
    "Deshmukh","Chavan","Kale","Wagh","Sawant","Mane","Babar","Kadam","Ghadge","Ingle"
]

TYPES = ["ALS","BLS","MICU","ALS","BLS","PATIENT_TRANSPORT"]

def get_equipment_for_type(t: str) -> str:
    if t == "MICU":
        return "Full ICU Suite, Multipara, Ventilator, Defibrillator"
    if t == "ALS":
        return "Oxygen, Cardiac Defibrillator, 12-Lead ECG, Ventilator"
    if t == "PATIENT_TRANSPORT":
        return "En-route Patient Monitoring, Oxygen, Emergency Resuscitation"
    return "Oxygen, First Aid Kit, Stretcher, Splints"

def seed_database(db: Database):
    # Check if already seeded
    users = db.query("SELECT COUNT(*) as n FROM staff_users;")
    if users and users[0]["n"] > 0:
        # Check fleet size
        ambs = db.query("SELECT COUNT(*) as n FROM ambulances;")
        if ambs and ambs[0]["n"] >= 70:
            return
        seed_fleet_expansion(db)
        return

    print("[Seeder] Initializing sample data...")
    # Staff
    h_admin = AuthService.hash_password("admin123")
    h_disp = AuthService.hash_password("dispatch123")
    db.create_staff_user("admin", h_admin, "System Admin", "ADMIN")
    db.create_staff_user("dispatch", h_disp, "Dispatcher Kavita", "DISPATCHER")
    db.create_staff_user("dispatch2", h_disp, "Dispatcher Ramesh", "DISPATCHER")

    # Initial 6 Drivers
    initial_drivers = [
        {"name": "Rahul Patil",    "phone": "9876543201", "lic": "MH12-DRV-001", "user": "driver_rahul",   "pass": "driver123", "lat": 18.5308, "lng": 73.8475},
        {"name": "Suresh Jadhav",  "phone": "9876543202", "lic": "MH12-DRV-002", "user": "driver_suresh",  "pass": "driver123", "lat": 18.5074, "lng": 73.8077},
        {"name": "Vijay Kulkarni", "phone": "9876543203", "lic": "MH12-DRV-003", "user": "driver_vijay",   "pass": "driver123", "lat": 18.5089, "lng": 73.9260},
        {"name": "Ganesh Shinde",  "phone": "9876543204", "lic": "MH12-DRV-004", "user": "driver_ganesh",  "pass": "driver123", "lat": 18.5590, "lng": 73.7868},
        {"name": "Anil Pawar",     "phone": "9876543205", "lic": "MH12-DRV-005", "user": "driver_anil",    "pass": "driver123", "lat": 18.6298, "lng": 73.7997},
        {"name": "Manoj Desai",    "phone": "9876543206", "lic": "MH12-DRV-006", "user": "driver_manoj",   "pass": "driver123", "lat": 18.5362, "lng": 73.8946},
    ]
    for d in initial_drivers:
        did = db.create_driver(d["name"], d["phone"], d["lic"])
        db.update_driver_location(did, d["lat"], d["lng"])
        db.create_driver_account(d["user"], AuthService.hash_password(d["pass"]), did)

    # Initial 6 Ambulances
    initial_ambs = [
        {"code": "AMB-001", "veh": "MH12-AB-1001", "type": "ALS",  "lat": 18.5308, "lng": 73.8475, "node": "N01", "equip": "Oxygen,Defibrillator,IV Medications,Ventilator,12-Lead ECG", "drv_lic": "MH12-DRV-001"},
        {"code": "AMB-002", "veh": "MH12-AB-1002", "type": "BLS",  "lat": 18.5074, "lng": 73.8077, "node": "N03", "equip": "Oxygen,First Aid Kit,Stretcher,AED,Pulse Oximeter",        "drv_lic": "MH12-DRV-002"},
        {"code": "AMB-003", "veh": "MH12-AB-1003", "type": "ALS",  "lat": 18.5089, "lng": 73.9260, "node": "N04", "equip": "Oxygen,Defibrillator,IV Medications,Ventilator",         "drv_lic": "MH12-DRV-003"},
        {"code": "AMB-004", "veh": "MH12-AB-1004", "type": "MICU", "lat": 18.5590, "lng": 73.7868, "node": "N05", "equip": "ICU Monitor,Ventilator,Infusion Pump,Defibrillator,Drug Kit", "drv_lic": "MH12-DRV-004"},
        {"code": "AMB-005", "veh": "MH12-AB-1005", "type": "BLS",  "lat": 18.6298, "lng": 73.7997, "node": "N06", "equip": "Oxygen,First Aid Kit,Stretcher,AED",                     "drv_lic": "MH12-DRV-005"},
        {"code": "AMB-006", "veh": "MH12-AB-1006", "type": "ALS",  "lat": 18.5362, "lng": 73.8946, "node": "N10", "equip": "Oxygen,Defibrillator,IV Medications",                     "drv_lic": "MH12-DRV-006"},
    ]
    for a in initial_ambs:
        aid = db.create_ambulance(a["code"], a["veh"], a["type"], a["lat"], a["lng"], a["node"], a["equip"])
        drows = db.query("SELECT id FROM drivers WHERE license_number=?;", (a["drv_lic"],))
        if drows and aid > 0:
            db.assign_ambulance_to_driver(drows[0]["id"], aid)

    # Mark AMB-006 as MAINTENANCE
    db.update_ambulance_status("AMB-006", "MAINTENANCE")
    d6 = db.query("SELECT id FROM drivers WHERE license_number='MH12-DRV-006';")
    if d6:
        db.update_driver_status(d6[0]["id"], "OFF_DUTY")

    # Hospitals (10 Pune centers)
    hospitals = [
        {"id": "HSP-001", "name": "KEM Hospital & Research Centre", "address": "489 Rasta Peth Pune", "lat": 18.5179, "lng": 73.8553, "node": "H01", "phone": "020-26128000",
         "fac": [("Emergency Ward", 8, 20), ("ICU", 3, 12), ("General Ward", 25, 65)]},
        {"id": "HSP-002", "name": "Sassoon General Hospital", "address": "Jai Prakash Narayan Rd Pune", "lat": 18.5289, "lng": 73.8553, "node": "H02", "phone": "020-26128001",
         "fac": [("Emergency Ward", 12, 35), ("Trauma ICU", 5, 20), ("General Ward", 25, 120)]},
        {"id": "HSP-003", "name": "Ruby Hall Clinic", "address": "40 Sassoon Rd Pune", "lat": 18.5025, "lng": 73.9165, "node": "H03", "phone": "020-66455555",
         "fac": [("Emergency Ward", 6, 18), ("Cardiac ICU", 4, 14), ("General Ward", 18, 70)]},
        {"id": "HSP-004", "name": "Jehangir Hospital", "address": "32 Sassoon Rd Pune", "lat": 18.5285, "lng": 73.8741, "node": "H04", "phone": "020-66819999",
         "fac": [("Emergency Ward", 4, 15), ("Critical Care ICU", 2, 10), ("General Ward", 15, 50)]},
        {"id": "HSP-005", "name": "Deenanath Mangeshkar Hospital", "address": "Erandwane Pune", "lat": 18.5122, "lng": 73.8293, "node": "H05", "phone": "020-49156666",
         "fac": [("Emergency Ward", 6, 22), ("Super Speciality ICU", 4, 16), ("General Ward", 20, 80)]},
        {"id": "HSP-006", "name": "Sahyadri Super Speciality Hospital", "address": "Karve Rd Deccan Gymkhana Pune", "lat": 18.5144, "lng": 73.8378, "node": "H06", "phone": "020-67213000",
         "fac": [("Emergency Ward", 7, 16), ("Neuro ICU", 3, 10), ("General Ward", 17, 55)]},
        {"id": "HSP-007", "name": "Poona Hospital and Research Centre", "address": "27 Sadashiv Peth Alka Talkies Pune", "lat": 18.5108, "lng": 73.8465, "node": "H07", "phone": "020-66096000",
         "fac": [("Emergency Ward", 4, 14), ("Medical ICU", 2, 8), ("General Ward", 12, 45)]},
        {"id": "HSP-008", "name": "Bharati Hospital & Medical College", "address": "Pune-Satara Rd Dhankawadi Katraj", "lat": 18.4575, "lng": 73.8508, "node": "H08", "phone": "020-40555555",
         "fac": [("Emergency Ward", 10, 30), ("Surgical ICU", 5, 18), ("General Ward", 32, 110)]},
        {"id": "HSP-009", "name": "Noble Hospital & Research Centre", "address": "153 Magarpatta City Rd Hadapsar", "lat": 18.5032, "lng": 73.9312, "node": "H09", "phone": "020-66285000",
         "fac": [("Emergency Ward", 6, 20), ("Intensive Care ICU", 3, 12), ("General Ward", 18, 60)]},
        {"id": "HSP-010", "name": "Aundh District Hospital", "address": "Near Ambedkar Chowk Aundh Pune", "lat": 18.5627, "lng": 73.8058, "node": "H10", "phone": "020-27276358",
         "fac": [("Emergency Ward", 8, 25), ("Civil Hospital ICU", 3, 10), ("General Ward", 24, 90)]},
    ]
    for h in hospitals:
        hid = db.create_hospital(h["id"], h["name"], h["address"], h["lat"], h["lng"], h["node"], h["phone"])
        if hid > 0:
            for fac_name, avail, total in h["fac"]:
                db.add_hospital_facility(hid, fac_name, avail, total)

    # Expand to 70 fleet
    seed_fleet_expansion(db)
    print("[Seeder] Full seed complete (70 Ambulances, 70 Drivers, 10 Hospitals).")

def seed_fleet_expansion(db: Database):
    # Group A: AMB-007 to AMB-046 (AVAILABLE at hubs)
    for i in range(7, 47):
        amb_code = f"AMB-{i:03d}"
        if db.get_ambulance_by_code(amb_code):
            continue
        veh_num = f"MH12-AB-{1000 + i}"
        first = FIRST_NAMES[(i - 1) % len(FIRST_NAMES)]
        last = LAST_NAMES[(i - 1) % len(LAST_NAMES)]
        drv_name = f"{first} {last}"
        drv_usr = f"driver_{first.lower()}"
        drv_lic = f"MH12-DRV-{i:03d}"
        drv_phone = f"98765{43000 + i:05d}"

        hi = (i - 1) % len(HUBS)
        lat_off = (((i * 7) % 11) - 5) * 0.0006
        lng_off = (((i * 13) % 11) - 5) * 0.0006
        lat = HUBS[hi]["lat"] + lat_off
        lng = HUBS[hi]["lng"] + lng_off
        node = f"N{i % 50 + 1:02d}"
        t = TYPES[(i - 1) % len(TYPES)]

        aid = db.create_ambulance(amb_code, veh_num, t, lat, lng, node, get_equipment_for_type(t))
        did = db.create_driver(drv_name, drv_phone, drv_lic)
        db.update_driver_location(did, lat, lng)
        try:
            db.create_driver_account(drv_usr, AuthService.hash_password("driver123"), did)
        except Exception:
            pass
        if aid > 0 and did > 0:
            db.assign_ambulance_to_driver(did, aid)

    # Group B: AMB-047 to AMB-066 (TRANSPORTING active missions)
    for i in range(47, 67):
        amb_code = f"AMB-{i:03d}"
        if db.get_ambulance_by_code(amb_code):
            continue
        veh_num = f"MH12-AB-{1000 + i}"
        hi = (i - 47) % len(HUBS)
        lat = HUBS[hi]["lat"] + ((i * 3) % 7 - 3) * 0.0008
        lng = HUBS[hi]["lng"] + ((i * 5) % 7 - 3) * 0.0008
        node = f"N{i % 50 + 1:02d}"
        t = "MICU" if i % 3 == 0 else ("ALS" if i % 2 == 0 else "BLS")

        aid = db.create_ambulance(amb_code, veh_num, t, lat, lng, node, "En-route Patient Monitoring, Oxygen, Emergency Resuscitation")
        if aid > 0:
            db.update_ambulance_status(amb_code, "TRANSPORTING")
            first = FIRST_NAMES[(i - 1) % len(FIRST_NAMES)]
            last = LAST_NAMES[(i - 1) % len(LAST_NAMES)]
            did = db.create_driver(f"{first} {last}", f"98765{43000 + i:05d}", f"MH12-DRV-{i}")
            db.update_driver_location(did, lat, lng)
            try:
                db.create_driver_account(f"driver_sim_{i}", AuthService.hash_password("driver123"), did)
            except Exception:
                pass
            if did > 0:
                db.update_driver_status(did, "ON_DUTY")
                db.assign_ambulance_to_driver(did, aid)

    # Group C: AMB-067 to AMB-070 (MAINTENANCE at depots)
    for i in range(67, 71):
        amb_code = f"AMB-{i:03d}"
        if db.get_ambulance_by_code(amb_code):
            continue
        veh_num = f"MH12-AB-{1000 + i}"
        di = (i - 67) % len(DEPOTS)
        lat = DEPOTS[di]["lat"]
        lng = DEPOTS[di]["lng"]
        node = f"N{i % 50 + 1:02d}"

        aid = db.create_ambulance(amb_code, veh_num, "BLS", lat, lng, node, "Under Maintenance")
        if aid > 0:
            db.update_ambulance_status(amb_code, "MAINTENANCE")
            try:
                db.execute("INSERT INTO maintenance_records (ambulance_id, description) VALUES (?, 'Scheduled Fleet Servicing');", (aid,))
            except Exception:
                pass
