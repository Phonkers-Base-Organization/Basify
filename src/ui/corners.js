// Radius of an element inside a rounded card, based on the distance between their edges. Close to the edge the
// corners are concentric, further away they keep half the card's radius, and far away the element's own radius is used.
export function getInnerRadius(cardRadius, distance, ownRadius = cardRadius) {
  const half = cardRadius / 2;
  if (distance <= half) return cardRadius - distance;
  if (distance <= cardRadius * 1.25) return half;
  if (distance >= cardRadius * 2) return ownRadius;
  const progress = (distance - cardRadius * 1.25) / (cardRadius * 0.75);
  return half + (ownRadius - half) * progress;
}
