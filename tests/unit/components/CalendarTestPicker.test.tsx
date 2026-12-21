import { describe, expect, it, vi, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import "../../../src/i18n";
import CalendarTestPicker from "../../../src/CalendarTestPicker";
import { assignedTest, libraryChoices, resolveTestTemplate } from "../../../src/calendarTests";

const library = libraryChoices([
  { testId: "TST-1", testName: "Finger MVC · Tindeq", testNameCn: "指力测试", category: "Strength",
    protocol: "Choose one", protocolCn: "二选一", resultUnit: "kgf", resultMetric: "Force" },
  { testId: "TST-2", testName: "Archived", status: "Archived" },
] as any);
const battery = { ...library[0], name: "My battery", nameCn: "我的组合", testTemplateId: "TT-1" };
const props = { library, batteries: [battery], busy: false, loading: false, query: "", onQuery: vi.fn(), onChoose: vi.fn() };

afterEach(() => vi.unstubAllGlobals());

describe("Calendar test selection", () => {
  it("offers individual tests without any batteries or a visit to Tests", () => {
    render(<CalendarTestPicker {...props} batteries={[]} />);
    expect(screen.queryByText("Archived")).toBeNull();
    fireEvent.click(screen.getByText("Finger MVC · Tindeq"));
    expect(props.onChoose).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ instructions: "Choose one", instructionsCn: "二选一", unit: "kgf" })],
    }));
  });

  it("keeps batteries available and searches both groups in either language", () => {
    const { rerender } = render(<CalendarTestPicker {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /My Test Batteries/ }));
    fireEvent.click(screen.getByText("My battery"));
    expect(props.onChoose).toHaveBeenCalledWith(battery);
    rerender(<CalendarTestPicker {...props} query="tindEQ mvc" />);
    expect(screen.getByText("My battery")).toBeInTheDocument();
    expect(screen.getByText("Finger MVC · Tindeq")).toBeInTheDocument();
    rerender(<CalendarTestPicker {...props} query="指力测试" />);
    expect(screen.getByText("Finger MVC · Tindeq")).toBeInTheDocument();
    rerender(<CalendarTestPicker {...props} query="unknown" />);
    expect(screen.getByText("No tests match your search.")).toBeInTheDocument();
  });

  it("resolves only individual tests and prefers the exact assigned version over same-name items", async () => {
    const post = vi.fn().mockResolvedValue({ok:true, json: async () => ({ success:true, testTemplateId:"TEST-LIB-1" })});
    vi.stubGlobal("fetch", post);
    expect(await resolveTestTemplate(battery.testTemplateId)).toBe("TT-1");
    expect(post).not.toHaveBeenCalled();
    const id = await resolveTestTemplate(library[0].testTemplateId);
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ libraryTestId: "TST-1" });
    const copy = { ...battery, testTemplateId:id };
    expect(assignedTest([battery, copy], id, battery.name)).toBe(copy);
  });
});
