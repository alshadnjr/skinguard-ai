// shortcut: these figures are copied from ml-service/models/metrics_report.json; update them if the model is retrained.
export const DEMO_WARNING =
  "Student demo, not a health tool. In its saved test the AI model was right on only 26.7% of 30 images and missed all 4 melanomas. Do not use any result here to decide about your skin. If a spot worries you, see a doctor, whatever this app says.";

export const PAGES = [
  { path: "/", label: "Home" },
  { path: "/detect", label: "Skin Image Demo" },
  { path: "/wound", label: "Wound Monitoring" },
  { path: "/history", label: "Analysis History" },
  { path: "/about", label: "About Project" }
];

export const STAGES = [
  ["Haemostasis", "Stopping bleeding"],
  ["Inflammation", "Clearing bacteria and damaged tissue"],
  ["Proliferation", "Formation of new tissue and new skin"],
  ["Remodelling", "Strengthening and maturation of scar tissue"]
];

export const SIGNS = [
  "Wound does not heal",
  "Repeated bleeding",
  "Persistent redness",
  "Crusting",
  "Increasing wound size",
  "Reopening after healing"
];

export const NEXT = {
  NONE: "The demo did not find a spot in this photo. That does not mean your skin is healthy. See a doctor about any spot that worries you.",
  RETAKE: "Image quality is insufficient for a reliable assessment. Please retake following the camera guidance tips.",
  "NOT ASSESSED": "We could not reliably assess this image – please retake a close-up, or have the area checked by a clinician if you are concerned.",
  LOW: "A low demo score does not mean a spot is safe. See a doctor about any spot that worries you.",
  MODERATE: "Some unusual visual characteristics are present. Evaluation by a dermatologist is recommended.",
  HIGH: "Potentially concerning visual characteristics were detected. Prompt medical assessment by a dermatologist is recommended."
};

export const fmt = (d) => {
  if (!d) return "";
  try {
    return new Date(d).toLocaleString();
  } catch {
    return String(d);
  }
};

export const esc = (s) => String(s ?? "");

