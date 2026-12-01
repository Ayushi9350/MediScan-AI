// ==================== CONFIG ====================
// Reference clinical ranges used to cross-check whatever the AI returns,
// so the AI can never silently override an established medical fact.
const REFERENCE_RANGES = {
  "hemoglobin":        { low: 12.0,  high: 16.5,  unit: "g/dL" },
  "wbc":               { low: 4000,  high: 11000, unit: "/uL" },
  "rbc":               { low: 4.2,   high: 5.9,   unit: "mill/uL" },
  "platelets":         { low: 150000,high: 450000,unit: "/uL" },
  "glucose_fasting":   { low: 70,    high: 100,   unit: "mg/dL" },
  "glucose_random":    { low: 70,    high: 140,   unit: "mg/dL" },
  "hba1c":             { low: 4.0,   high: 5.6,   unit: "%" },
  "total_cholesterol": { low: 0,     high: 200,   unit: "mg/dL" },
  "ldl":               { low: 0,     high: 100,   unit: "mg/dL" },
  "hdl":               { low: 40,    high: 999,   unit: "mg/dL" },
  "triglycerides":     { low: 0,     high: 150,   unit: "mg/dL" },
  "creatinine":        { low: 0.6,   high: 1.3,   unit: "mg/dL" },
  "urea":              { low: 7,     high: 20,    unit: "mg/dL" },
  "sodium":            { low: 135,   high: 145,   unit: "mmol/L" },
  "potassium":         { low: 3.5,   high: 5.1,   unit: "mmol/L" },
  "alt":               { low: 7,     high: 56,    unit: "U/L" },
  "ast":               { low: 10,    high: 40,    unit: "U/L" },
  "bilirubin_total":   { low: 0.1,   high: 1.2,   unit: "mg/dL" },
  "tsh":               { low: 0.4,   high: 4.0,   unit: "mIU/L" },
  "vitamin_d":         { low: 30,    high: 100,   unit: "ng/mL" },
  "vitamin_b12":       { low: 200,   high: 900,   unit: "pg/mL" },
  "calcium":           { low: 8.5,   high: 10.5,  unit: "mg/dL" },
  "iron":              { low: 60,    high: 170,   unit: "ug/dL" },
  "ferritin":          { low: 20,    high: 250,   unit: "ng/mL" },
  "blood_pressure_systolic":  { low: 90, high: 120, unit: "mmHg" },
  "blood_pressure_diastolic": { low: 60, high: 80,  unit: "mmHg" },
  "heart_rate":        { low: 60,    high: 100,   unit: "bpm" },
  "spo2":              { low: 95,    high: 100,   unit: "%" },
  "bmi":               { low: 18.5,  high: 24.9,  unit: "kg/m2" },
  "uric_acid":         { low: 3.5,   high: 7.2,   unit: "mg/dL" }
};

const APP_CONFIG = {
  appName: "MediScan-AI",
  geminiModel: "gemini-2.5-flash",
  geminiEmbedModel: "text-embedding-004",
  ragChunkTokens: 300,
  ragChunkOverlap: 50,
  ragTopK: 3,
  ragSimilarityThreshold: 0.5,
  chatMemoryWindow: 6,
  rateLimitMs: 5000
};
