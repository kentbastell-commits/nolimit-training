import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 850 }]) {
  test(`calendar exercise history preserves the workout at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(new Date("2026-11-30T12:00:00+08:00"));
    await page.addInitScript(() => localStorage.setItem("nl_public_lang", "en"));
    const client = { id: "CL-9001", clientCode: "CL-9001", name: "QA Athlete", initials: "QA", status: "Active", clientType: "Online Coaching", tags: [], categories: [], languagePreference: "English" };
    const exercise = { recordId: "EX-QA-ROW", exerciseId: "EX-QA-ROW", exerciseName: "Cable Row", category: "Strength", equipment: "Cable", status: "Active" };
    const log = { exerciseId: exercise.exerciseId, exerciseName: exercise.exerciseName, actualWeight: "42.5", actualReps: "8", date: "2026-11-25", setNumber: "1", assignedWorkoutId: "AW-RECENT", completed: true };
    const logs = [
      { ...log, recordId: "WL-1" },
      { ...log, recordId: "WL-2", setNumber: "2", actualWeight: "45", actualReps: "6" },
      { ...log, recordId: "WL-3", date: "2026-11-20", exerciseId: "", exerciseName: "Cable Row - Left", actualWeight: "35", assignedWorkoutId: "AW-OLDER" },
      { ...log, recordId: "WL-4", actualWeight: "999", exerciseId: "EX-DIFFERENT" },
      { ...log, recordId: "WL-5", actualWeight: "998", completed: false },
      { ...log, recordId: "WL-6", actualWeight: "997", date: "2026-12-02" },
    ];
    await page.route("**/api/**", route => {
      const request = route.request();
      const url = new URL(request.url());
      const endpoint = url.pathname.split("/").pop();
      if (endpoint === "clientLog") return route.fulfill({ status: 204 });
      if (request.method() !== "GET") throw Error(`Unexpected write to ${endpoint}`);
      if (endpoint === "workoutHistory") {
        return route.fulfill({ json: { logs: url.searchParams.get("clientCode") === client.clientCode ? logs : [], history: [] } });
      }
      const data: Record<string, unknown> = {
        clients: { clients: [client] }, coaches: { coaches: [] }, programs: { programs: [] }, teams: { teams: [] },
        workouts: { workouts: [] }, exercises: { exercises: [exercise] }, coachDrafts: { drafts: [] },
        calendarDrafts: { items: [], version: "qa" }, calendarSessions: { items: [] },
        coachingReview: { states: [] }, notifications: { notifications: [] }, contentAssignments: { assignments: [] },
        contentResponses: { responses: [] }, athleteMetrics: { metrics: [] }, workoutComments: { comments: [] },
        clientMessages: { messages: [] }, programmingBlocks: { blocks: [] }, subscriptions: { subscriptions: [] },
      };
      return route.fulfill({ json: data[endpoint || ""] || {} });
    });

    await page.goto("/?view=coach&page=Clients");
    await page.getByRole("button", { name: "Calendar: QA Athlete", exact: true }).click();
    await page.locator(".calendarAddButton").filter({ visible: true }).first().click();
    await page.getByRole("button", { name: "New workout", exact: true }).click();
    const builder = page.getByRole("dialog", { name: "Edit workout for QA Athlete" });
    await expect(builder).toBeVisible();
    await builder.getByRole("button", { name: "+ Add Exercise", exact: true }).first().click();
    await page.locator(".builderExercisePickCard").filter({ hasText: exercise.exerciseName }).click();

    const options = page.getByRole("button", { name: `More options for ${exercise.exerciseName}` });
    await options.click();
    await page.getByRole("button", { name: "Exercise History", exact: true }).click();
    const history = page.getByRole("dialog", { name: "Exercise History" });
    await expect(history.getByText("QA Athlete", { exact: true })).toBeVisible();
    await expect(history.getByRole("cell", { name: "42.5 kg" })).toBeVisible();
    await expect(history.getByRole("cell", { name: "45 kg" })).toBeVisible();
    await expect(history.getByText(/99[789] kg/)).toHaveCount(0);
    await history.getByText("2026-11-20", { exact: true }).click();
    await expect(history.getByRole("cell", { name: "35 kg" })).toBeVisible();
    await expect(history.getByText("Left", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(history).toHaveCount(0);
    await expect(options).toBeFocused();
    await expect(builder).toBeVisible();
  });
}
