import type { IdeaLabInspectResult } from "@/brain/evaluation/idea-lab.types";

export const OBJECTIVE_REQUIRED_MESSAGE =
  "Please select what you want this topic to accomplish.";

export function plainError(
  message: string,
  inspect: IdeaLabInspectResult | null
): string {
  if (/csv|shape|cells|row/i.test(message)) {
    return "The CSV structure is invalid. Open Test Inspector for details.";
  }
  if (inspect?.parseError || /fixture|read|ENOENT/i.test(message)) {
    return "The Zynava fixture could not be read. Open Test Inspector for details.";
  }
  return message;
}
