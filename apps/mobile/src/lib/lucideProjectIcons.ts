import {
  resolveLucideIconName,
  resolveLucideIconNode,
  sameLucideIcon,
} from "@t3tools/client-runtime/lucide-icons";

export type LucideProjectIconElement =
  | readonly ["p", string]
  | readonly ["p", string, 1]
  | readonly ["c", number, number, number]
  | readonly ["c", number, number, number, 1]
  | readonly ["r", number, number, number, number]
  | readonly ["r", number, number, number, number, number | undefined]
  | readonly ["r", number, number, number, number, number | undefined, number | undefined]
  | readonly ["l", number, number, number, number]
  | readonly ["e", number, number, number, number]
  | readonly ["pg", string]
  | readonly ["pl", string];

const elementCache = new Map<string, ReadonlyArray<LucideProjectIconElement>>();

function optionalNumber(value: string | number | undefined): number | undefined {
  return value === undefined ? undefined : Number(value);
}

function toProjectIconElements(
  node: NonNullable<ReturnType<typeof resolveLucideIconNode>>,
): ReadonlyArray<LucideProjectIconElement> {
  const elements: LucideProjectIconElement[] = [];
  for (const [tag, attrs] of node) {
    switch (tag) {
      case "path":
        if (typeof attrs.d === "string") {
          elements.push(attrs.fill === "currentColor" ? ["p", attrs.d, 1] : ["p", attrs.d]);
        }
        break;
      case "circle":
        elements.push(
          attrs.fill === "currentColor"
            ? ["c", Number(attrs.cx), Number(attrs.cy), Number(attrs.r), 1]
            : ["c", Number(attrs.cx), Number(attrs.cy), Number(attrs.r)],
        );
        break;
      case "rect": {
        const rx = optionalNumber(attrs.rx);
        const ry = optionalNumber(attrs.ry);
        if (ry !== undefined) {
          elements.push([
            "r",
            Number(attrs.x ?? 0),
            Number(attrs.y ?? 0),
            Number(attrs.width),
            Number(attrs.height),
            rx,
            ry,
          ]);
        } else if (rx !== undefined) {
          elements.push([
            "r",
            Number(attrs.x ?? 0),
            Number(attrs.y ?? 0),
            Number(attrs.width),
            Number(attrs.height),
            rx,
          ]);
        } else {
          elements.push([
            "r",
            Number(attrs.x ?? 0),
            Number(attrs.y ?? 0),
            Number(attrs.width),
            Number(attrs.height),
          ]);
        }
        break;
      }
      case "line":
        elements.push([
          "l",
          Number(attrs.x1),
          Number(attrs.y1),
          Number(attrs.x2),
          Number(attrs.y2),
        ]);
        break;
      case "ellipse":
        elements.push([
          "e",
          Number(attrs.cx),
          Number(attrs.cy),
          Number(attrs.rx),
          Number(attrs.ry),
        ]);
        break;
      case "polygon":
        if (typeof attrs.points === "string") elements.push(["pg", attrs.points]);
        break;
      case "polyline":
        if (typeof attrs.points === "string") elements.push(["pl", attrs.points]);
        break;
    }
  }
  return elements;
}

export function resolveLucideProjectIconName(name: string): string | null {
  return resolveLucideIconName(name);
}

export function sameLucideProjectIcon(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return sameLucideIcon(left, right);
}

export function resolveLucideProjectIconElements(
  name: string,
): ReadonlyArray<LucideProjectIconElement> | null {
  const resolved = resolveLucideIconName(name);
  if (resolved === null) return null;
  const cached = elementCache.get(resolved);
  if (cached !== undefined) return cached;
  const node = resolveLucideIconNode(resolved);
  if (node === null) return null;
  const elements = toProjectIconElements(node);
  elementCache.set(resolved, elements);
  return elements;
}
