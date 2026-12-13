import type { Criterion } from "../contracts";

// Conservative English-language evidence guard, not a semantic proof engine.
// Unrecognized phrasing stays unknown for review instead of implying a match.
export function explicitGeography(criterion: Criterion, excerpts: string[]) {
  if (criterion.id !== "geography") return true;
  const headquarters = criterion.label.startsWith("Headquartered in ");
  const prefix = headquarters ? "Headquartered in " : "Serves customers in ";
  if (!criterion.label.startsWith(prefix)) return false;
  const target = criterion.label.slice(prefix.length).trim().toLowerCase();
  const aliases: Record<string, string[]> = {
    "united kingdom": ["united kingdom", "uk", "u.k."],
    uk: ["united kingdom", "uk", "u.k."],
    "united states": ["united states", "usa", "us", "u.s."],
    usa: ["united states", "usa", "us", "u.s."],
  };
  const places = aliases[target] ?? [target];
  const escape = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const place = `(?:${places.map(escape).join("|")})`;
  const location = new RegExp(`(?<![a-z])${place}(?![a-z])`, "i");
  const areaList = `(?:[a-z][a-z ,'-]{0,50} (?:and|&) (?:the )?)?`;
  return excerpts.some((excerpt) =>
    excerpt.split(/[!\n]|\.(?=\s+[A-Z])/).some((sentence) => {
      if (
        !location.test(sentence) ||
        /\b(not|never|no longer|don't|doesn't|do not|does not)\b/i.test(
          sentence,
        )
      )
        return false;
      if (headquarters)
        return new RegExp(
          `\\b(?:headquarters|headquartered|head office|principal office)\\s+(?:(?:is|are)\\s+)?(?:(?:located|based)\\s+)?in\\s+(?:the\\s+)?${place}(?![a-z])`,
          "i",
        ).test(sentence);
      // Require a service/customer relationship, not merely "UK accountants" or an address.
      return (
        new RegExp(
          `\\b(?:customers?|clients?|businesses|organisations|organizations)\\s+(?:(?:across|throughout|in|within)\\s+(?:the\\s+)?${areaList})?${place}(?![a-z])`,
          "i",
        ).test(sentence) ||
        new RegExp(
          `(?<![a-z])${place}\\s+(?:customers?|clients?|businesses|organisations|organizations)\\b`,
          "i",
        ).test(sentence) ||
        new RegExp(
          `\\b(?:serves?|serving|services?|accounting|bookkeeping|payroll)\\b[^.!?]{0,100}\\b(?:in|across|throughout|within)\\s+(?:the\\s+)?${areaList}${place}(?![a-z])`,
          "i",
        ).test(sentence)
      );
    }),
  );
}
