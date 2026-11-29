export function formatTemp(tempF: number): string {
  return `${Math.round(tempF)}°`;
}

export function formatMph(mph: number): string {
  return `${Math.round(mph)} mph`;
}

export function formatInHg(hpa: number): string {
  return `${(hpa * 0.029529983071445).toFixed(2)} inHg`;
}

export function formatScore(score: number): string {
  return String(Math.round(score));
}

export function ratingLabel(rating: "good" | "fair" | "poor"): string {
  if (rating === "good") return "Good";
  if (rating === "fair") return "Fair";
  return "Poor";
}
