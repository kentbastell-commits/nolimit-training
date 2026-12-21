// Tests — physical-test library, redesigned into the light system (board, search,
// category cards → test cards → detail slide-over). Category colors come from
// testVisuals tone vars; all copy via t(). Creating/editing hands off to the
// Physical Test Builder (onCreateTest/onEditTest/onDuplicateTest) — untouched.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Copy,
  FlaskConical,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import "./CoachTestsPage.css";
import type { SavedTestTemplate } from "./appCore";
import TestInstructions from "./TestInstructions";
import PortalToApp from "./PortalToApp";
import { TEST_CALCULATIONS, calculationFor } from "./testCalculations";
import {
  TEST_CATEGORIES,
  normalizeTestCategory,
  testCategoryLabelKey,
  testCategoryToneStyle,
} from "./testVisuals";

const EASE = [0.16, 1, 0.3, 1] as const;

export default function CoachTestsPage(props: { [key: string]: any }) {
  const {
    savedTestTemplates,
    testTemplatesLoading,
    loadTestTemplates,
    testLibraryTests,
    testLibraryLoading,
    loadTestLibrary,
    onCreateTest,
    onEditTest,
    onDuplicateTest,
    deleteSavedTestTemplate,
    testBatteryModalOpen,
    setTestBatteryModalOpen,
    testTemplateName,
    setTestTemplateName,
    testTemplateCategory,
    setTestTemplateCategory,
    testItems,
    setTestItems,
    saveTestTemplate,
    savingTestTemplate,
    editingTestTemplate,
    libraryExercises,
    loadExerciseLibrary,
    notify,
  } = props;

  const { t, i18n } = useTranslation();
  const reduce = useReducedMotion();
  // "library" = the canonical Test Library (1RM tests per exercise, energy
  // systems…); "batteries" = the coach's own saved test templates.
  const [mode, setMode] = useState<"library" | "batteries">("library");
  const [category, setCategory] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLibId, setSelectedLibId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Live calculator inputs for the open canonical test (keyed by input key).
  const [calcValues, setCalcValues] = useState<Record<string, string>>({});
  // "Create Test" modal (writes a canonical test to the Test Library).
  const [createTestOpen, setCreateTestOpen] = useState(false);
  const [ctForm, setCtForm] = useState<Record<string, string>>({});
  const [ctHigher, setCtHigher] = useState(true);
  const [ctSaving, setCtSaving] = useState(false);
  const [ctExerciseQuery, setCtExerciseQuery] = useState("");
  // Battery modal: search box for picking canonical tests.
  const [batteryPickQuery, setBatteryPickQuery] = useState("");
  const zh = (i18n.language || "").startsWith("zh");

  const setCt = (key: string, value: string) =>
    setCtForm((prev) => ({ ...prev, [key]: value }));

  const openCreateTest = () => {
    setCtForm({ metric: "Load", unit: "kg", calculation: "None" });
    setCtHigher(true);
    setCtExerciseQuery("");
    setCreateTestOpen(true);
    if (!(libraryExercises || []).length) void loadExerciseLibrary?.();
  };

  const submitCreateTest = async () => {
    if (!String(ctForm.name || "").trim()) {
      notify?.(t("testsCtNeedName"), "error");
      return;
    }
    // Typed-but-not-clicked linked exercise: typing resets the id, so a coach
    // who typed the full name and saved got an unlinked test with no warning.
    // Resolve an exact (case-insensitive) name match; otherwise warn once.
    let linkedExerciseRecordId = ctForm.linkedExerciseRecordId || "";
    if (!linkedExerciseRecordId && ctExerciseQuery.trim()) {
      const typed = ctExerciseQuery.trim().toLowerCase();
      const match = (libraryExercises || []).find(
        (ex: any) => String(ex.exerciseName || "").trim().toLowerCase() === typed
      );
      if (match) {
        linkedExerciseRecordId = match.recordId || match.exerciseId;
      } else {
        notify?.(
          "Linked exercise not matched — pick it from the suggestions. Creating the test without a link.",
          "info"
        );
      }
    }
    setCtSaving(true);
    try {
      const response = await fetch("/api/testLibrary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testName: ctForm.name,
          category: ctForm.category || "Other",
          resultMetric: ctForm.metric || "",
          resultUnit: ctForm.unit || "",
          calculation: ctForm.calculation || "None",
          higherIsBetter: ctHigher,
          protocol: ctForm.protocol || "",
          protocolCn: ctForm.protocolCn || "",
          linkedExerciseRecordId,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        notify?.(data.message || "Could not create test.", "error");
        return;
      }
      notify?.(t("testsCtCreated"), "success");
      setCreateTestOpen(false);
      void loadTestLibrary(true);
    } catch (error) {
      console.error(error);
      notify?.("Could not create test.", "error");
    } finally {
      setCtSaving(false);
    }
  };

  // Map a canonical test onto a battery item (the shape the battery save
  // API already stores).
  const METRIC_MAP: Record<string, string> = {
    Load: "Weight", Time: "Time", Distance: "Distance", Reps: "Reps",
    Height: "Height", Watts: "Power", Force: "Power", Score: "Score",
  };
  const CALC_MAP: Record<string, string> = {
    "e1RM (Epley)": "Epley 1RM",
    "MAS (m/s)": "Max Aerobic Speed (m/s)",
    "Pace (min/km)": "Run Pace (min/km)",
    "Relative (per kg)": "Relative Strength (x BW)",
    RSI: "Reactive Strength Index (RSI)",
  };
  const addTestToBattery = (test: any) => {
    setTestItems((current: any[]) => [
      ...current,
      {
        id: `T${current.length + 1}`,
        testId: test.testId,
        testName: test.testName,
        testNameCn: test.testNameCn || "",
        instructions: test.protocol || "",
        instructionsCn: test.protocolCn || "",
        // Time opens the distance + pace form. A timed hold needs seconds only.
        metricType: test.resultMetric === "Time" && test.resultUnit === "s" && /\bhold\b/i.test(test.testName)
          ? "Score"
          : METRIC_MAP[test.resultMetric] || "Score",
        unit: test.resultUnit || "score",
        createsMetric: Boolean(
          test.calculation && test.calculation !== "None"
        ),
        metricName: test.testName,
        metricUnit: test.resultUnit || "",
        calculationMethod: CALC_MAP[test.calculation] || "Direct Value",
        inputUnit: "",
      },
    ]);
  };

  useEffect(() => {
    void loadTestTemplates();
    void loadTestLibrary(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeTests: SavedTestTemplate[] = useMemo(
    () =>
      (savedTestTemplates || []).filter(
        (test: SavedTestTemplate) => test.status !== "Archived"
      ),
    [savedTestTemplates]
  );

  // ---- canonical library ----
  const libTests: any[] = useMemo(
    () =>
      (testLibraryTests || []).filter((test: any) => test.status !== "Archived"),
    [testLibraryTests]
  );
  const libByCategory = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const test of libTests) {
      const key = normalizeTestCategory(test.category);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(test);
    }
    return TEST_CATEGORIES.filter((key) => groups.has(key)).map(
      (key) => [key, groups.get(key)!] as const
    );
  }, [libTests]);
  const libSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return libTests.filter(
      (test: any) =>
        (test.testName || "").toLowerCase().includes(q) ||
        (test.testNameCn || "").includes(query.trim()) ||
        (test.linkedExerciseName || "").toLowerCase().includes(q) ||
        (test.category || "").toLowerCase().includes(q)
    );
  }, [query, libTests]);
  const selectedLib =
    libTests.find(
      (test: any) => test.testId === selectedLibId || test.recordId === selectedLibId
    ) || null;

  const byCategory = useMemo(() => {
    const groups = new Map<string, SavedTestTemplate[]>();
    for (const test of activeTests) {
      const key = normalizeTestCategory(test.category);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(test);
    }
    return TEST_CATEGORIES.filter((key) => groups.has(key)).map(
      (key) => [key, groups.get(key)!] as const
    );
  }, [activeTests]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return activeTests.filter(
      (test) =>
        (test.name || "").toLowerCase().includes(q) ||
        (test.nameCn || "").includes(query.trim()) ||
        test.items.some((item) => (item.testName || "").toLowerCase().includes(q))
    );
  }, [query, activeTests]);

  const selected =
    activeTests.find(
      (test) => test.testTemplateId === selectedId || test.recordId === selectedId
    ) || null;

  const categoryLabel = (value: string) => t(testCategoryLabelKey(value));

  // ---- board metrics (all derived) ----
  const totalTests = activeTests.length;
  const catCount = byCategory.length;
  const itemCount = activeTests.reduce((sum, tst) => sum + tst.items.length, 0);
  const metricCount = activeTests.reduce(
    (sum, tst) => sum + tst.items.filter((it) => it.createsMetric).length,
    0
  );

  const renderTestCard = (test: SavedTestTemplate) => (
    <button
      type="button"
      className="ctpTestCard"
      key={test.recordId}
      style={testCategoryToneStyle(test.category)}
      onClick={() => setSelectedId(test.testTemplateId || test.recordId)}
    >
      <strong>{test.name || test.testTemplateId || t("testsUntitled")}</strong>
      <span className="ctpTestCardCat">{categoryLabel(test.category || "")}</span>
      <em>{t("testsItemCount", { count: test.items.length })}</em>
    </button>
  );

  const renderLibCard = (test: any) => (
    <button
      type="button"
      className="ctpTestCard"
      key={test.recordId}
      style={testCategoryToneStyle(test.category)}
      onClick={() => {
        setCalcValues({});
        setSelectedLibId(test.testId || test.recordId);
      }}
    >
      <strong>{zh && test.testNameCn ? test.testNameCn : test.testName}</strong>
      <span className="ctpTestCardCat">{categoryLabel(test.category || "")}</span>
      <em>
        {[test.resultMetric, test.resultUnit].filter(Boolean).join(" · ")}
        {test.linkedExerciseName ? ` · ${test.linkedExerciseName}` : ""}
      </em>
    </button>
  );

  const inCategory = !query.trim() && !!category;
  const searching = !!query.trim();
  const libraryMode = mode === "library";

  return (
    <div className="ctpPage">
      {/* header */}
      <div className="ctpHead">
        <div>
          <span className="ctpEyebrow">
            <FlaskConical size={14} /> {t("testsEyebrow")}
          </span>
          <h1>{t("testsPageTitle")}</h1>
          <p>{t("testsPageSub")}</p>
        </div>
        <button
          type="button"
          className="ctpNewBtn"
          onClick={() =>
            mode === "library" ? openCreateTest() : onCreateTest()
          }
        >
          <Plus size={17} />{" "}
          {mode === "library" ? t("testsNewTest") : t("testsNewBattery")}
        </button>
      </div>

      {/* board */}
      <div className="ctpBoard">
        <div className="ctpBoardDark">
          <div className="ctpBoardGlow" />
          <span className="ctpBoardEyebrow">{t("testsLibrary")}</span>
          <div className="ctpBoardBig">
            <span>{mode === "library" ? libTests.length : totalTests}</span>
            <small>{t("testsProtocolsReady")}</small>
          </div>
          <div className="ctpBoardBreak">
            <span>
              <strong>
                {mode === "library" ? libByCategory.length : catCount}
              </strong>{" "}
              {t("testsCategoriesLabel")}
            </span>
            <span>
              <strong>{mode === "library" ? libTests.length : itemCount}</strong>{" "}
              {t("testsItemsLabel")}
            </span>
          </div>
        </div>
        <div className="ctpBoardLight">
          <span className="ctpBoardEyebrowLight">{t("testsCreatesMetricsTitle")}</span>
          <div className="ctpBoardBig">
            <span className="ctpBoardBigDark">
              {mode === "library"
                ? libTests.filter(
                    (test: any) =>
                      test.calculation && test.calculation !== "None"
                  ).length
                : metricCount}
            </span>
            <small>{t("testsTrackedOverTime")}</small>
          </div>
          <p>{t("testsMetricsHint")}</p>
        </div>
      </div>

      {/* library / batteries toggle */}
      <div className="ctpModeToggle">
        <button
          type="button"
          className={libraryMode ? "active" : ""}
          onClick={() => {
            setMode("library");
            setCategory(null);
            setQuery("");
          }}
        >
          {t("testsLibTab")}
        </button>
        <button
          type="button"
          className={!libraryMode ? "active" : ""}
          onClick={() => {
            setMode("batteries");
            setCategory(null);
            setQuery("");
          }}
        >
          {t("testsMineTab")}
        </button>
      </div>

      {/* search */}
      <div className="ctpSearch">
        <Search size={16} />
        <input
          placeholder={t("testsSearchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* content — canonical library */}
      {libraryMode &&
        (testLibraryLoading && libTests.length === 0 ? (
          <p className="ctpMuted">{t("testsLibLoading")}</p>
        ) : searching ? (
          libSearchResults.length === 0 ? (
            <p className="ctpMuted">{t("testsNoMatches")}</p>
          ) : (
            <div className="ctpGrid">{libSearchResults.map(renderLibCard)}</div>
          )
        ) : inCategory ? (
          <>
            <button
              type="button"
              className="ctpBack"
              onClick={() => setCategory(null)}
            >
              <ArrowLeft size={15} /> {t("testsAllCategories")}
            </button>
            <h2
              className="ctpCategoryTitle"
              style={testCategoryToneStyle(category!)}
            >
              {categoryLabel(category!)}
            </h2>
            <div className="ctpGrid">
              {(libByCategory.find(([key]) => key === category)?.[1] || []).map(
                renderLibCard
              )}
            </div>
          </>
        ) : (
          <div className="ctpGrid">
            {libByCategory.map(([key, list]) => (
              <button
                type="button"
                className="ctpCatCard"
                key={key}
                style={testCategoryToneStyle(key)}
                onClick={() => setCategory(key)}
              >
                <span className="ctpCatIcon">
                  <FlaskConical size={18} />
                </span>
                <strong>{categoryLabel(key)}</strong>
                <span className="ctpCatCount">
                  {t("testsCount", { count: list.length })}
                </span>
              </button>
            ))}
          </div>
        ))}

      {/* content — coach's saved test batteries */}
      {!libraryMode && (testTemplatesLoading && activeTests.length === 0 ? (
        <p className="ctpMuted">{t("testsLoading")}</p>
      ) : searching ? (
        searchResults.length === 0 ? (
          <p className="ctpMuted">{t("testsNoMatches")}</p>
        ) : (
          <div className="ctpGrid">{searchResults.map(renderTestCard)}</div>
        )
      ) : inCategory ? (
        <>
          <button
            type="button"
            className="ctpBack"
            onClick={() => setCategory(null)}
          >
            <ArrowLeft size={15} /> {t("testsAllCategories")}
          </button>
          <h2
            className="ctpCategoryTitle"
            style={testCategoryToneStyle(category!)}
          >
            {categoryLabel(category!)}
          </h2>
          <div className="ctpGrid">
            {(byCategory.find(([key]) => key === category)?.[1] || []).map(
              renderTestCard
            )}
          </div>
        </>
      ) : activeTests.length === 0 ? (
        <div className="ctpEmpty">
          <p className="ctpEmptyTitle">{t("testsNoneYet")}</p>
        </div>
      ) : (
        <div className="ctpGrid">
          {byCategory.map(([key, list]) => (
            <button
              type="button"
              className="ctpCatCard"
              key={key}
              style={testCategoryToneStyle(key)}
              onClick={() => setCategory(key)}
            >
              <span className="ctpCatIcon">
                <FlaskConical size={18} />
              </span>
              <strong>{categoryLabel(key)}</strong>
              <span className="ctpCatCount">
                {t("testsCount", { count: list.length })}
              </span>
            </button>
          ))}
        </div>
      ))}

      {/* canonical-test detail slide-over */}
      <AnimatePresence>
        {selectedLib && (
          <motion.div
            className="ctpSlideScrim"
            onClick={() => setSelectedLibId(null)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="ctpSlide"
              onClick={(e) => e.stopPropagation()}
              initial={reduce ? { opacity: 0 } : { x: "100%" }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "100%" }}
              transition={{ duration: 0.26, ease: EASE }}
            >
              <div
                className="ctpSlideHeader"
                style={testCategoryToneStyle(selectedLib.category)}
              >
                <div className="ctpSlideClose">
                  <button type="button" onClick={() => setSelectedLibId(null)}>
                    <X size={17} />
                  </button>
                </div>
                <span className="ctpBadge">
                  {categoryLabel(selectedLib.category || "")}
                </span>
                <h2>
                  {zh && selectedLib.testNameCn
                    ? selectedLib.testNameCn
                    : selectedLib.testName}
                </h2>
                {(zh ? selectedLib.testName : selectedLib.testNameCn) && (
                  <p>{zh ? selectedLib.testName : selectedLib.testNameCn}</p>
                )}
              </div>

              <div className="ctpSlideBody">
                <div className="ctpLibFacts">
                  <div className="ctpLibFact">
                    <span>{t("testsLibMeasures")}</span>
                    <strong>
                      {[selectedLib.resultMetric, selectedLib.resultUnit]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </strong>
                  </div>
                  {selectedLib.calculation &&
                    selectedLib.calculation !== "None" && (
                      <div className="ctpLibFact">
                        <span>{t("testsLibCalc")}</span>
                        <strong>{selectedLib.calculation}</strong>
                      </div>
                    )}
                  {selectedLib.linkedExerciseName && (
                    <div className="ctpLibFact">
                      <span>{t("testsLibLinked")}</span>
                      <strong>{selectedLib.linkedExerciseName}</strong>
                    </div>
                  )}
                  <div className="ctpLibFact">
                    <span>{selectedLib.testId}</span>
                    <strong>
                      {selectedLib.higherIsBetter
                        ? t("testsLibHigher")
                        : t("testsLibLower")}
                    </strong>
                  </div>
                </div>

                {(() => {
                  const calc = calculationFor(selectedLib.calculation);
                  if (!calc) return null;
                  const numeric: Record<string, number> = {};
                  calc.inputs.forEach((input) => {
                    numeric[input.key] = parseFloat(calcValues[input.key] || "");
                  });
                  const result = calc.compute(numeric);
                  return (
                    <div className="ctpCalc">
                      <div className="ctpItemsLabel">{t("testsLibTryCalc")}</div>
                      <div className="ctpCalcInputs">
                        {calc.inputs.map((input) => (
                          <label className="ctpCalcField" key={input.key}>
                            <span>{zh ? input.labelZh : input.labelEn}</span>
                            <input
                              inputMode="decimal"
                              placeholder={input.placeholder}
                              value={calcValues[input.key] || ""}
                              onChange={(e) =>
                                setCalcValues((prev) => ({
                                  ...prev,
                                  [input.key]: e.target.value,
                                }))
                              }
                            />
                          </label>
                        ))}
                      </div>
                      {result ? (
                        <div className="ctpCalcResult">
                          <strong>{result.display}</strong>
                          {(zh ? result.detailZh : result.detailEn) && (
                            <small>
                              {zh ? result.detailZh : result.detailEn}
                            </small>
                          )}
                        </div>
                      ) : (
                        <p className="ctpCalcHint">{t("testsLibCalcHint")}</p>
                      )}
                    </div>
                  );
                })()}

                <div className="ctpItemsLabel">{t("testsLibProtocol")}</div>
                <div className="ctpLibProtocol">
                  <TestInstructions text={zh
                    ? selectedLib.protocolCn || selectedLib.protocol
                    : selectedLib.protocol || selectedLib.protocolCn} />
                </div>
                {selectedLib.protocol && selectedLib.protocolCn && (
                  <div className="ctpLibProtocol ctpLibProtocolAlt">
                    <TestInstructions text={zh ? selectedLib.protocol : selectedLib.protocolCn} />
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* detail slide-over */}
      <AnimatePresence>
        {selected && (
          <motion.div
            className="ctpSlideScrim"
            onClick={() => setSelectedId(null)}
            initial={reduce ? { opacity: 0 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="ctpSlide"
              onClick={(e) => e.stopPropagation()}
              initial={reduce ? { opacity: 0 } : { x: "100%" }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "100%" }}
              transition={{ duration: 0.26, ease: EASE }}
            >
              <div
                className="ctpSlideHeader"
                style={testCategoryToneStyle(selected.category)}
              >
                <div className="ctpSlideClose">
                  <button type="button" onClick={() => setSelectedId(null)}>
                    <X size={17} />
                  </button>
                </div>
                <span className="ctpBadge">
                  {categoryLabel(selected.category || "")}
                </span>
                <h2>{selected.name || selected.testTemplateId}</h2>
                {selected.description && <p>{selected.description}</p>}
              </div>

              <div className="ctpSlideBody">
                <div className="ctpItemsLabel">
                  {t("testsItemsTitle")}{" "}
                  <span>· {selected.items.length}</span>
                </div>
                <div className="ctpItemList">
                  {selected.items.map((item, index) => (
                    <div
                      className="ctpItemRow"
                      key={item.recordId || index}
                      style={testCategoryToneStyle(selected.category)}
                    >
                      <span className="ctpItemOrder">{index + 1}</span>
                      <strong className="ctpItemName">
                        {item.testName || t("testsUntitled")}
                      </strong>
                      <span className="ctpItemMeta">
                        {[item.metricType, item.unit].filter(Boolean).join(" · ")}
                      </span>
                      {item.createsMetric && (
                        <span className="ctpItemMetric">
                          {t("testsCreatesMetric")}
                          {item.metricName ? `: ${item.metricName}` : ""}
                        </span>
                      )}
                    </div>
                  ))}
                  {selected.items.length === 0 && (
                    <p className="ctpMuted">{t("testsNoItems")}</p>
                  )}
                </div>

                <div className="ctpSlideFoot">
                  <button
                    type="button"
                    className="ctpGoldBtn"
                    onClick={() => onEditTest(selected)}
                  >
                    <Pencil size={15} /> {t("testsEdit")}
                  </button>
                  <button
                    type="button"
                    className="ctpGhostBtn"
                    onClick={() => onDuplicateTest(selected)}
                  >
                    <Copy size={15} /> {t("testsDuplicate")}
                  </button>
                  <button
                    type="button"
                    className="ctpGhostBtn ctpDangerBtn"
                    onClick={() =>
                      void Promise.resolve(
                        deleteSavedTestTemplate(selected)
                      ).then(() => setSelectedId(null))
                    }
                  >
                    <Trash2 size={15} /> {t("testsDelete")}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---- Create Test modal (canonical Test Library) ---- */}
      {createTestOpen && (
        <PortalToApp>
          <div
            className="createProgramOverlay"
            onClick={() => setCreateTestOpen(false)}
          >
            <div
              className="createProgramModal libPickModal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="createProgramHeader">
                <div>
                  <span className="eyebrow">{t("testsLibTab")}</span>
                  <h3>{t("testsNewTest")}</h3>
                </div>
                <button
                  type="button"
                  className="iconActionButton"
                  title="Close"
                  onClick={() => setCreateTestOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="createProgramBody ctpModalBody">
                <div className="ctpModalGrid">
                  <label>
                    <span>{t("testsCtName")}</span>
                    <input
                      value={ctForm.name || ""}
                      onChange={(e) => setCt("name", e.target.value)}
                      placeholder="1RM Test — Incline Bench Press"
                    />
                  </label>
                  <label>
                    <span>{t("testsCategoryLabel")}</span>
                    <select
                      value={ctForm.category || "Other"}
                      onChange={(e) => setCt("category", e.target.value)}
                    >
                      {TEST_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {categoryLabel(category)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>{t("testsLibMeasures")}</span>
                    <select
                      value={ctForm.metric || "Load"}
                      onChange={(e) => setCt("metric", e.target.value)}
                    >
                      {["Load", "Time", "Distance", "Reps", "Height", "Watts", "Force", "Score"].map(
                        (metricOption) => (
                          <option key={metricOption} value={metricOption}>
                            {metricOption}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                  <label>
                    <span>{t("testsCtUnit")}</span>
                    <input
                      value={ctForm.unit || ""}
                      onChange={(e) => setCt("unit", e.target.value)}
                      placeholder="kg, s, m, cm, N..."
                    />
                  </label>
                  <label>
                    <span>{t("testsLibCalc")}</span>
                    <select
                      value={ctForm.calculation || "None"}
                      onChange={(e) => setCt("calculation", e.target.value)}
                    >
                      <option value="None">None</option>
                      {Object.keys(TEST_CALCULATIONS).map((calcName) => (
                        <option key={calcName} value={calcName}>
                          {calcName}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="ctpModalCheck">
                  <input
                    type="checkbox"
                    checked={ctHigher}
                    onChange={(e) => setCtHigher(e.target.checked)}
                  />
                  <span>{t("testsLibHigher")}</span>
                </label>
                <label className="ctpModalWide">
                  <span>{t("testsCtLinked")}</span>
                  <input
                    value={ctExerciseQuery}
                    onChange={(e) => {
                      setCtExerciseQuery(e.target.value);
                      setCt("linkedExerciseRecordId", "");
                    }}
                    placeholder={t("testsCtLinkedHint")}
                  />
                  {ctExerciseQuery.trim() &&
                    !ctForm.linkedExerciseRecordId && (
                      <div className="ctpModalPickList">
                        {(libraryExercises || [])
                          .filter((exercise: any) =>
                            (exercise.exerciseName || "")
                              .toLowerCase()
                              .includes(ctExerciseQuery.trim().toLowerCase())
                          )
                          .slice(0, 6)
                          .map((exercise: any) => (
                            <button
                              type="button"
                              key={exercise.recordId}
                              onClick={() => {
                                setCt(
                                  "linkedExerciseRecordId",
                                  exercise.recordId
                                );
                                setCtExerciseQuery(exercise.exerciseName);
                              }}
                            >
                              {exercise.exerciseName}
                            </button>
                          ))}
                      </div>
                    )}
                </label>
                <label className="ctpModalWide">
                  <span>{t("testsLibProtocol")} (EN)</span>
                  <textarea
                    value={ctForm.protocol || ""}
                    onChange={(e) => setCt("protocol", e.target.value)}
                    placeholder="Warm-up, execution, scoring, stop criteria..."
                  />
                </label>
                <label className="ctpModalWide">
                  <span>{t("testsLibProtocol")} (中文)</span>
                  <textarea
                    value={ctForm.protocolCn || ""}
                    onChange={(e) => setCt("protocolCn", e.target.value)}
                    placeholder="热身、执行要点、计分方式、终止标准…"
                  />
                </label>
              </div>
              <div className="createProgramFooter">
                <button
                  type="button"
                  className="outlineButton"
                  onClick={() => setCreateTestOpen(false)}
                >
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  className="goldButton"
                  disabled={ctSaving}
                  onClick={() => void submitCreateTest()}
                >
                  {ctSaving ? t("saving") : t("testsCtSave")}
                </button>
              </div>
            </div>
          </div>
        </PortalToApp>
      )}

      {/* ---- Test Battery builder modal (picks from the Test Library) ---- */}
      {testBatteryModalOpen && (
        <PortalToApp>
          <div
            className="createProgramOverlay"
            onClick={() => setTestBatteryModalOpen(false)}
          >
            <div
              className="createProgramModal libPickModal ctpBatteryModal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="createProgramHeader">
                <div>
                  <span className="eyebrow">{t("testsMineTab")}</span>
                  <h3>
                    {editingTestTemplate
                      ? t("testsBatteryEdit")
                      : t("testsNewBattery")}
                  </h3>
                </div>
                <button
                  type="button"
                  className="iconActionButton"
                  title="Close"
                  onClick={() => setTestBatteryModalOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="createProgramBody ctpModalBody">
                <div className="ctpModalGrid">
                  <label>
                    <span>{t("testsCtBatteryName")}</span>
                    <input
                      value={testTemplateName}
                      onChange={(e) => setTestTemplateName(e.target.value)}
                      placeholder="Return-to-sport screen, Power profile..."
                    />
                  </label>
                  <label>
                    <span>{t("testsCategoryLabel")}</span>
                    <select
                      value={testTemplateCategory}
                      onChange={(e) => setTestTemplateCategory(e.target.value)}
                    >
                      {TEST_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {categoryLabel(category)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="ctpItemsLabel">
                  {t("testsBatteryItems")}{" "}
                  <span>· {(testItems || []).length}</span>
                </div>
                {(testItems || []).length === 0 ? (
                  <p className="ctpCalcHint">{t("testsBatteryEmpty")}</p>
                ) : (
                  <div className="ctpBatteryItems">
                    {(testItems || []).map((item: any, index: number) => (
                      <div className="ctpBatteryItem" key={`${item.id}-${index}`}>
                        <span className="ctpBatteryBadge">{index + 1}</span>
                        <span className="ctpBatteryInfo">
                          <strong>{item.testName}</strong>
                          <small>
                            {[item.metricType, item.unit]
                              .filter(Boolean)
                              .join(" · ")}
                            {item.calculationMethod &&
                            item.calculationMethod !== "Direct Value"
                              ? ` · ${item.calculationMethod}`
                              : ""}
                          </small>
                        </span>
                        <button
                          type="button"
                          className="iconActionButton"
                          title="Remove"
                          onClick={() =>
                            setTestItems((current: any[]) =>
                              current.filter((_, i) => i !== index)
                            )
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="ctpItemsLabel">{t("testsBatteryPick")}</div>
                <input
                  className="libPickSearch"
                  value={batteryPickQuery}
                  onChange={(e) => setBatteryPickQuery(e.target.value)}
                  placeholder={t("testsSearchPlaceholder")}
                />
                <div className="ctpBatteryPickList">
                  {libTests
                    .filter((test: any) => {
                      const q = batteryPickQuery.trim().toLowerCase();
                      if (!q) return true;
                      return `${test.testName} ${test.testNameCn || ""} ${test.category}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .slice(0, 30)
                    .map((test: any) => (
                      <button
                        type="button"
                        className="ctpBatteryPickRow"
                        key={test.recordId}
                        onClick={() => addTestToBattery(test)}
                      >
                        <span className="ctpBatteryInfo">
                          <strong>
                            {zh && test.testNameCn
                              ? test.testNameCn
                              : test.testName}
                          </strong>
                          <small>
                            {[categoryLabel(test.category), test.resultMetric, test.resultUnit]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <Plus size={16} />
                      </button>
                    ))}
                </div>
              </div>
              <div className="createProgramFooter">
                <button
                  type="button"
                  className="outlineButton"
                  onClick={() => setTestBatteryModalOpen(false)}
                >
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  className="goldButton"
                  disabled={savingTestTemplate}
                  onClick={() =>
                    void Promise.resolve(saveTestTemplate()).then(
                      (saved: any) => {
                        if (saved) setTestBatteryModalOpen(false);
                      }
                    )
                  }
                >
                  {savingTestTemplate
                    ? t("saving")
                    : editingTestTemplate
                      ? t("testsBatteryUpdate")
                      : t("testsBatterySave")}
                </button>
              </div>
            </div>
          </div>
        </PortalToApp>
      )}
    </div>
  );
}
