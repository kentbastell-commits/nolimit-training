// Same prescription for a battery, a one-off calendar test and a program day.
type LibraryItem = {
  testId: string;
  testName: string;
  testNameCn?: string | null;
  category?: string | null;
  resultMetric?: string | null;
  resultUnit?: string | null;
  calculation?: string | null;
  protocol?: string | null;
  protocolCn?: string | null;
};

const metricMap: Record<string, string> = {
  Load: "Weight", Time: "Time", Distance: "Distance", Reps: "Reps",
  Height: "Height", Watts: "Power", Force: "Power", Score: "Score",
};
const calculationMap: Record<string, string> = {
  "e1RM (Epley)": "Epley 1RM",
  "MAS (m/s)": "Max Aerobic Speed (m/s)",
  "Pace (min/km)": "Run Pace (min/km)",
  "Relative (per kg)": "Relative Strength (x BW)",
  RSI: "Reactive Strength Index (RSI)",
};

export function libraryTestItem(test: LibraryItem) {
  const metric = test.resultMetric || "";
  const calculation = test.calculation || "";
  return {
    testId: test.testId,
    testName: test.testName,
    testNameCn: test.testNameCn || "",
    instructions: test.protocol || "",
    instructionsCn: test.protocolCn || "",
    // A direct result in seconds or metres needs one number. The legacy
    // Time/Distance types open the two-input pace form for calculated tests.
    metricType: (metric === "Time" || metric === "Distance") && (!calculation || calculation === "None")
      ? "Score" : metricMap[metric] || "Score",
    unit: test.resultUnit || "score",
    createsMetric: Boolean(calculation && calculation !== "None"),
    metricName: test.testName,
    metricUnit: test.resultUnit || "",
    calculationMethod: calculationMap[calculation] || "Direct Value",
    inputUnit: "",
  };
}

// Persisted IDs are immutable snapshots, separate from coach-authored batteries.
export const librarySnapshotPrefix = "TEST-LIB-";
export const isLibrarySnapshot = (id: string) => id.startsWith(librarySnapshotPrefix);
