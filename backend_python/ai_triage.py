"""
AI Emergency Triage Service (Hackathon Superpower)
Provides natural-language symptom analysis, severity scoring,
and ambulance type recommendation using heuristics or LLM APIs.
"""

from typing import Dict, Any

class AITriageService:
    @staticmethod
    def analyze_emergency(description: str) -> Dict[str, Any]:
        """
        Analyzes caller emergency notes to extract:
        - Severity: CRITICAL / HIGH / MEDIUM / LOW
        - Emergency Type: CARDIAC / RESPIRATORY / TRAUMA / STROKE / PEDIATRIC / OTHER
        - Recommended Unit: MICU / ALS / BLS / PATIENT_TRANSPORT
        - First Aid guidance
        """
        text = (description or "").lower()

        # Critical / Cardiac / Stroke symptoms
        if any(w in text for w in ["heart", "chest pain", "cardiac", "heart attack", "unconscious", "collapse", "stopped breathing", "no pulse"]):
            return {
                "emergencyType": "CARDIAC",
                "severity": "CRITICAL",
                "recommendedUnit": "MICU",
                "priorityScore": 95,
                "firstAidAdvice": "Keep patient calm. Do not allow exertion. Administer Aspirin if conscious and not allergic. Start CPR if unresponsive."
            }
        elif any(w in text for w in ["stroke", "paralysis", "slurred speech", "facial droop", "arm weak"]):
            return {
                "emergencyType": "STROKE",
                "severity": "CRITICAL",
                "recommendedUnit": "ALS",
                "priorityScore": 90,
                "firstAidAdvice": "FAST protocol. Note exact time symptoms began. Do NOT give food or liquids. Keep head slightly elevated."
            }
        elif any(w in text for w in ["accident", "bleeding heavily", "fracture", "crash", "trauma", "head injury", "fall from height"]):
            return {
                "emergencyType": "TRAUMA",
                "severity": "HIGH",
                "recommendedUnit": "ALS",
                "priorityScore": 85,
                "firstAidAdvice": "Apply direct firm pressure to bleeding site with clean cloth. Do not move spine or neck unless imminent danger."
            }
        elif any(w in text for w in ["asthma", "breathing", "choking", "gasping", "shortness of breath"]):
            return {
                "emergencyType": "RESPIRATORY",
                "severity": "HIGH",
                "recommendedUnit": "ALS",
                "priorityScore": 80,
                "firstAidAdvice": "Assist with prescribed inhaler/bronchodilator. Keep patient sitting upright in ventilated space."
            }
        elif any(w in text for w in ["child", "baby", "infant", "pediatric"]):
            return {
                "emergencyType": "PEDIATRIC",
                "severity": "HIGH",
                "recommendedUnit": "ALS",
                "priorityScore": 75,
                "firstAidAdvice": "Keep child calm and warm. Monitor airway and breathing continuously."
            }
        else:
            return {
                "emergencyType": "OTHER",
                "severity": "MEDIUM",
                "recommendedUnit": "BLS",
                "priorityScore": 50,
                "firstAidAdvice": "Monitor vital signs and keep comfortable until ambulance arrives."
            }
