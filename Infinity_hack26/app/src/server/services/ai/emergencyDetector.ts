const EMERGENCY_PATTERNS: RegExp[] = [
  /\b(chest pain|severe chest|tightness in (my )?chest|heart attack|cardiac arrest)\b/i,
  /\b(can'?t breathe|cannot breathe|difficulty breathing|hard to breathe|shortness of breath|gasping for air|choking)\b/i,
  /\b(unconscious|passed out|fainted|not waking up|seizure|fits|stroke|facial droop|slurred speech|paralysis)\b/i,
  /\b(severe bleeding|heavy bleeding|uncontrolled bleeding|coughing up blood|vomiting blood|poisoning|overdose|suicidal|kill myself)\b/i,
  // Roman Urdu emergency expressions
  /\b(seene mein (shadeed |tez )?dard|seena dard|dil ka dora|heart attack)\b/i,
  /\b(saans lene mein (bohat |bahut )?(takleef|mushkil|dushwari)|saans nahi aa rahi|saans band)\b/i,
  /\b(behosh|be hosh|khoon (bohat |bahut )?beh raha|zehr|zeher)\b/i,
];

export class EmergencyDetector {
  static isEmergency(text: string): boolean {
    const clean = text.trim();
    if (!clean) return false;
    return EMERGENCY_PATTERNS.some((pattern) => pattern.test(clean));
  }

  static getEmergencyMessage(): string {
    return (
      'This sounds like a medical emergency. I cannot schedule a routine clinic appointment, diagnose symptoms, or recommend any medication.\n\n' +
      'Please call 1122 immediately or go to the nearest hospital emergency department right away.'
    );
  }
}
