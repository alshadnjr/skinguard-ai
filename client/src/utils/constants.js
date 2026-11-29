export const PAGES = [
  { path: "/", label: "Home" },
  { path: "/detect", label: "Skin Disease Detection" },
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
  NONE: "No suspicious lesion or wound detected. Maintain routine sun protection and monitor for any new or changing spots.",
  RETAKE: "Image quality is insufficient for a reliable assessment. Please retake following the camera guidance tips.",
  "NOT ASSESSED": "We could not reliably assess this image – please retake a close-up, or have the area checked by a clinician if you are concerned.",
  LOW: "Continue monitoring and seek medical advice if changes occur.",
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

