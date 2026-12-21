import type { SavedTestTemplate } from "./appCore";
import type { LibraryTestDTO } from "../server/db/repositories/testLibrary";
import { libraryTestItem, isLibrarySnapshot } from "./libraryTestItem";

const pendingPrefix = "library:";
export const isLibraryChoice = (id: string) => id.startsWith(pendingPrefix);

// A preview is local. No template or assignment is written until the coach chooses it.
export function libraryChoices(tests: LibraryTestDTO[]): SavedTestTemplate[] {
  return tests.filter(t => t.testId && t.testName && t.status !== "Archived").map(t => {
    const id = pendingPrefix + t.testId;
    return {
      recordId: id, testTemplateId: id, name: t.testName, nameCn: t.testNameCn,
      category: t.category, description: "", status: "Active", createdAt: "",
      items: [{ ...libraryTestItem(t), testItemId: t.testId, testTemplateId: id, order: "1" }],
    };
  });
}

export async function resolveTestTemplate(id: string) {
  if (!isLibraryChoice(id)) return id;
  const response = await fetch("/api/testTemplates", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ libraryTestId: id.slice(pendingPrefix.length) }),
  });
  const data = await response.json();
  if (!response.ok || !data.success || !data.testTemplateId) {
    throw new Error(data.error || "Could not prepare this test.");
  }
  return String(data.testTemplateId);
}

export function assignedTest(tests: SavedTestTemplate[], id: string, name: string) {
  return tests.find(t => t.testTemplateId === id || t.recordId === id)
    ?? (isLibrarySnapshot(id) ? undefined : tests.find(t => t.name === name && !isLibrarySnapshot(t.testTemplateId)));
}
