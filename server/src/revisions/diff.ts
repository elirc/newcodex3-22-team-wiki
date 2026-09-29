import { diffLines } from "diff";

export type DiffPart = {
  kind: "added" | "removed" | "unchanged";
  value: string;
};

export function diffMarkdown(previous: string, next: string): DiffPart[] {
  return diffLines(previous, next).map((part) => ({
    kind: part.added ? "added" : part.removed ? "removed" : "unchanged",
    value: part.value
  }));
}
