// Extracted from App.tsx (monolith split) — JSX verbatim; props threaded.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { labelInk, safeLabelColor, tagInk } from "./workoutPresentation";
import "./WorkoutIdentityPanel.css";
import { localizePrescriptionValue } from "./prescriptionDisplay";
import { stripLocalizedExerciseMeta, exercisePrescription, formatPaceSecPerKm, parsePaceToSecPerKm, reconcileCardioActuals } from "./appCore";
import "./WorkoutPlayerModal.css";
import { BookmarkPlus, Check, ChevronLeft, ChevronRight, ClipboardList, Clock3, Dumbbell, Film, HeartPulse, MessageSquare, MoreVertical, Play, RefreshCw, Shuffle, SquarePen, Target, Timer, Trash2, Trophy, Waves, X } from "lucide-react";
import { getDisplayTaskStatus, isDirectMediaUrl, makeExerciseLabel, parseExerciseNotes, toMediaCdnUrl, uploadThumbUrl, videoThumbnail } from "./appCore";
import ContentWatermark from "./ContentWatermark";
import VideoWatermark from "./VideoWatermark";
import WorkoutNotes from "./WorkoutNotes";
import { CalendarDraftBadge } from "./CalendarDraftControls";

// Category → colourful icon for the player header (mirrors PortalHome).
const CAT_ICON: Record<string, any> = {
  "wcol-strength": Dumbbell,
  "wcol-cardio": HeartPulse,
  "wcol-mobility": Waves,
  "wcol-skill": Target,
  "wcol-test": Trophy,
  "wcol-purple": ClipboardList,
};
const catIcon = (cc?: string) => CAT_ICON[cc || ""] || Dumbbell;

export default function WorkoutPlayerModal({
  getLabelColorClass,
  t,
  canRepeatPreviousWorkoutSet,
  checkAndSaveWorkoutSet,
  checkedWorkoutPageItems,
  clientReviewMode,
  coachReviewMode,
  deleteWorkout,
  detailsLoading,
  editingWorkoutDate,
  formNoteBusy,
  formVideoBusy,
  formVideoInputRef,
  formVideoSentIds,
  getWorkoutGroupBounds,
  getWorkoutGroupIndexes,
  getWorkoutGroupRoundCount,
  goToFocusExercise,
  handleFocusTouchEnd,
  handleFocusTouchStart,
  i18n,
  isClientPortal,
  // Coach live mode: a coach running this athlete's session beside them. The
  // caller passes isClientPortal=true as well, so the athlete's logging UI
  // renders; `coachLive` then swaps the athlete-only wording and extras.
  coachLive,
  coachLiveClientName,
  coachLiveRetro,
  coachLiveDateLabel,
  removeWorkoutSet,
  editCoachLivePlan,
  startCoachLive,
  openResultsSheet,
  formVideoPct,
  isExerciseFullyLogged,
  isPremiumClient,
  isSetComplete,
  isWarmupSection,
  lastLoggedWeight,
  latestReadiness,
  localizeDefaultSection,
  localizeRestValue,
  localizeText,
  localizedExerciseName,
  localizedWorkoutName,
  openWorkoutActionMenuId,
  openWorkoutExerciseFromGlance,
  openWorkoutProgramInBuilder,
  openWorkoutFinish,
  reviewCalendarDraft,
  saveSessionToLibrary,
  closeWorkoutPlayer,
  originalExercisesRef,
  paceZh,
  resetWodState,
  resolvePrescribedHr,
  resolvePrescribedLoad,
  resolvePrescribedPace,
  restTimer,
  saveWorkout,
  savingWorkout,
  sectionAccentColor,
  selectedWorkout,
  setAlternatePickerExercise,
  setEditingWorkoutDate,
  setFormVideoExercise,
  sendCoachNote,
  skipExerciseSets,
  setHistoryExerciseName,
  setLogs,
  setOpenWorkoutActionMenuId,
  setRestTimer,
  setTechnicalCueExercise,
  setWodRounds,
  setWodTimer,
  setWorkoutFocusMode,
  setWorkoutFocusSetRound,
  setWorkoutLoggingStarted,
  setWorkoutSubmissionNote,
  setWorkoutVideoOverlay,
  startRestTimer,
  toggleWorkoutReviewed,
  repeatPreviousWorkoutSet,
  updateSetLog,
  updateSetLogMany,
  unskipExerciseSets,
  setExerciseSkipReason,
  addWorkoutSet,
  updateWorkoutDate,
  updatingWorkoutDate,
  useMobileWorkoutRows,
  vibrate,
  weightUnit,
  wodElapsedMs,
  wodRounds,
  wodTimer,
  workoutDetails,
  workoutFocusIndex,
  workoutFocusMode,
  workoutFocusSetRound,
  workoutGroupTitle,
  workoutLoggingStarted,
  workoutDraftStatus,
  workoutSetCheckKey,
  workoutSubmissionNote,
}: { [key: string]: any }) {
  const draftPreview = Boolean(selectedWorkout?.isDraft);
  // Inline per-exercise note-to-coach + skip state (replaces the old kebab
  // overlay that rendered BEHIND the z-2000 player and broke it on phones).
  const [noteOpenFor, setNoteOpenFor] = useState<string>("");
  // Self-hosted videos play INLINE in the focus card (Kent: no popup);
  // keyed by exercise index so navigating exercises collapses the player.
  const [inlineVideoIndex, setInlineVideoIndex] = useState<number | null>(null);
  // "Other" skip reason in progress: the note row collects the custom text.
  const [pendingOtherSkip, setPendingOtherSkip] = useState<string>("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [noteSentFor, setNoteSentFor] = useState<string[]>([]);
  // occurrence id -> reason label ("" while choosing)
  const [skippedExercises, setSkippedExercises] = useState<Record<string, string>>({});

  // Prevent the screen dimming during a live session. The browser can release
  // a wake lock when the tab is backgrounded, so reacquire it on return.
  useEffect(() => {
    if (!isClientPortal || coachReviewMode || clientReviewMode) return;
    type ScreenWakeLock = { released?: boolean; release: () => Promise<void> };
    type WakeLockNavigator = Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<ScreenWakeLock> };
    };
    let sentinel: ScreenWakeLock | null = null;
    let disposed = false;
    const acquire = async () => {
      if (disposed || sentinel || document.visibilityState !== "visible") return;
      try {
        sentinel = await (navigator as WakeLockNavigator).wakeLock?.request(
          "screen"
        ) || null;
        // The modal may have unmounted while request() was pending; a lock
        // resolved after cleanup would otherwise never be released.
        if (disposed) {
          void sentinel?.release().catch(() => {});
          sentinel = null;
        }
      } catch {
        // Wake Lock is best-effort (unsupported, low battery, or permission).
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        sentinel = null;
        void acquire();
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [clientReviewMode, coachReviewMode, isClientPortal]);

  const advanceFromWorkoutInput = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = Array.from(
      event.currentTarget
        .closest(".exerciseSetRows")
        ?.querySelectorAll<HTMLInputElement>("input:not([disabled])") || []
    );
    const current = inputs.indexOf(event.currentTarget);
    const next = current >= 0 ? inputs[current + 1] : null;
    if (next) {
      next.focus();
      next.select();
    } else {
      event.currentTarget.blur();
    }
  };

  return (
    <>
          <div
            className={`workout-modal-overlay${
              // Coach view: scope the portal's light player theme onto this
              // overlay so coaches see the workout exactly as athletes do
              // (the ~100 .clientPortalApp player rules apply via descent).
              isClientPortal ? " clientWorkoutPlayerOverlay" : " clientPortalApp"
            }${coachLive ? " clientPortalApp coachLiveOverlay" : ""}`}
          >
            {isClientPortal && !coachLive && <ContentWatermark />}
            <div
              className={`workout-modal${
                coachReviewMode ? " coachReviewModal" : ""
              }${isClientPortal ? " clientWorkoutPlayerModal" : ""}${
                isClientPortal && workoutLoggingStarted
                  ? " clientWorkoutPlayerActive"
                  : ""
              }`}
            >
              <div className="modal-header">
                <div>
                  <h2>
                    {isClientPortal && selectedWorkout?.colorClass && (
                      <span
                        className={`wcatBadge ${selectedWorkout.colorClass}`}
                        aria-hidden="true"
                      >
                        {(() => {
                          const Icon = catIcon(selectedWorkout.colorClass);
                          return <Icon size={22} aria-hidden="true" />;
                        })()}
                      </span>
                    )}
                    {localizedWorkoutName(selectedWorkout)}
                  </h2>
                  {coachReviewMode && (
                    <span className="coachReviewBadge">
                      {paceZh ? "审阅模式" : "Review mode"}
                    </span>
                  )}
                  {coachLive && (
                    <span className="coachReviewBadge coachLiveBadge">
                      {t(coachLiveRetro ? "coachLiveBadgePast" : "coachLiveBadge", { name: coachLiveClientName })}
                    </span>
                  )}
                  <div className="workoutHeaderMeta">
                    <CalendarDraftBadge draft={draftPreview} />
                    <span>
                      {t("week")} {selectedWorkout.week} • {t("day")} {selectedWorkout.day}
                    </span>
                    <span>
                      {t(
                        getDisplayTaskStatus(
                          selectedWorkout.completionStatus,
                          selectedWorkout.scheduledDate
                        ).toLowerCase()
                      )}
                    </span>
                    {!isClientPortal && (
                      <>
                    <label className="headerDateControl">
                      <input
                        type="date"
                        value={editingWorkoutDate}
                        onChange={(e) => setEditingWorkoutDate(e.target.value)}
                      />
                    </label>
                    <button
                      className="miniMoveWorkoutButton"
                      onClick={updateWorkoutDate}
                      disabled={updatingWorkoutDate || !editingWorkoutDate}
                    >
                      {updatingWorkoutDate ? t("saving") : t("move")}
                    </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="modalHeaderActions">
                  {!isClientPortal && selectedWorkout.programId && (selectedWorkout.assignedWorkoutId || selectedWorkout.id?.startsWith("AW-")) && saveSessionToLibrary && <button type="button" className="iconActionButton wpmBuilderBtn" onClick={() => saveSessionToLibrary(selectedWorkout)} title={paceZh ? "保存为可重复使用的训练课" : "Save a reusable session"} aria-label={paceZh ? "保存训练课" : "Save session"}><BookmarkPlus size={16} aria-hidden="true" /><span>{paceZh ? "保存训练课" : "Save session"}</span></button>}
                  {!isClientPortal && selectedWorkout.programId && (
                  <button
                    className="iconActionButton wpmBuilderBtn"
                    disabled={selectedWorkout.completionStatus === "Completed" || Boolean(selectedWorkout.workoutLogs)}
                    onClick={() => openWorkoutProgramInBuilder(selectedWorkout)}
                    title={t(selectedWorkout.completionStatus === "Completed" || selectedWorkout.workoutLogs ? "sessionAlreadyStarted" : "editInBuilder")}
                    aria-label={t("editInBuilder")}
                  >
                    <SquarePen size={16} aria-hidden="true" />
                    <span>{t("editInBuilderShort")}</span>
                  </button>
                  )}
                  {!isClientPortal && (
                  <button
                    className="iconActionButton dangerIconButton"
                    onClick={() => deleteWorkout(selectedWorkout)}
                    title={t("deleteWorkout")}
                    aria-label={t("deleteWorkout")}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                  )}

                  <button
                    className="drawerClose"
                    onClick={closeWorkoutPlayer}
                  >
                    <X size={28} strokeWidth={3} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="modal-body">
                {detailsLoading && <p>{t("loadingWorkouts")}</p>}

                {/* Coach console, unfinished published session: one tap turns
                    this bare form into the athlete's own player, run by the
                    coach beside them. */}
                {!detailsLoading &&
                  !isClientPortal &&
                  !coachReviewMode &&
                  !draftPreview &&
                  startCoachLive &&
                  workoutDetails.length > 0 && (
                    <div className="coachLiveStart">
                      <button type="button" className="goldButton coachLiveStartBtn" onClick={startCoachLive}>
                        <Play size={18} fill="currentColor" aria-hidden="true" />
                        {t(coachLiveRetro ? "coachLiveStartPast" : "coachLiveStart")}
                      </button>
                      <p>{t(coachLiveRetro ? "coachLiveStartPastHint" : "coachLiveStartHint", { name: coachLiveClientName, date: coachLiveDateLabel })}</p>
                    </div>
                  )}

                {!detailsLoading &&
                  workoutDetails.length > 0 &&
                  (!isClientPortal || !workoutLoggingStarted) && (
                  <section className="workoutGlancePanel">
                    <h3>{t("atAGlance")}</h3>
                    {coachLive && openResultsSheet && (
                      <div className="coachLivePlanEdit">
                        <button type="button" className="outlineButton" onClick={openResultsSheet}>{t("rsOpenSheet")}</button>
                        <small>{t("rsOpenSheetHint")}</small>
                      </div>
                    )}
                    {coachLive && editCoachLivePlan && (
                      <div className="coachLivePlanEdit">
                        <button type="button" className="outlineButton" onClick={editCoachLivePlan}>{t("coachLiveEditPlan")}</button>
                        <small>{t("coachLiveEditPlanHint")}</small>
                      </div>
                    )}
                    {isClientPortal &&
                      (() => {
                        const score = latestReadiness();
                        if (score === null || score > 55) return null;
                        const pct = score < 40 ? 10 : 5;
                        return (
                          <div className="readinessAdviceBanner">
                            {paceZh
                              ? `今日恢复度 ${score} — 建议负荷降低约 ${pct}%，重质量不硬撑。`
                              : `Readiness ${score} today — consider dropping loads ~${pct}%. Quality over grinding.`}
                          </div>
                        );
                      })()}
                    {/* Session-level coach notes (from the builder's Session
                        Notes) — shown to the athlete above the exercise list. */}
                    {selectedWorkout?.coachNotes?.trim() && (
                      <WorkoutNotes key={selectedWorkout.id} title={t("workoutSessionInstructions")} notes={i18n.language.startsWith("zh") ? selectedWorkout.coachNotesCn || selectedWorkout.coachNotes : selectedWorkout.coachNotes} />
                    )}
                    {isClientPortal && !workoutLoggingStarted && (
                      <p className="workoutGlanceIntro">
                        {t("selectFirstExercise")}
                      </p>
                    )}

                    {workoutDetails.map((exercise: any, index: any) => {
                      const meta = { ...parseExerciseNotes(exercise.notes), ...(exercise.labelColor ? { labelColor: exercise.labelColor } : {}), ...(exercise.exerciseTag ? { exerciseTag: exercise.exerciseTag, exerciseTagCn: exercise.exerciseTagCn } : {}) };
                      const previousMeta =
                        index > 0
                          ? parseExerciseNotes(workoutDetails[index - 1].notes)
                          : null;
                      const sectionName = meta.sectionName || "Main";
                      const sectionNameDisplay = exercise.sectionNameCn
                        ? localizeText(sectionName, exercise.sectionNameCn)
                        : localizeDefaultSection(sectionName);
                      const showSectionHeader =
                        !previousMeta ||
                        sectionName !== (previousMeta.sectionName || "Main");
                      const inCircuit =
                        meta.groupType === "Circuit" && Boolean(meta.groupName);
                      const isCircuitStart =
                        inCircuit &&
                        (!previousMeta ||
                          previousMeta.groupType !== "Circuit" ||
                          previousMeta.groupName !== meta.groupName);
                      const prescription = exercisePrescription(exercise, paceZh).summary;
                      const circuitRounds = isCircuitStart ? Math.max(1, ...getWorkoutGroupIndexes(index).map((i: number) => exercisePrescription(workoutDetails[i], paceZh).sets)) : 0;
                      const accessoryLabel = meta.accessoryParentLabel
                        ? paceZh
                          ? `${meta.accessoryParentLabel} 的辅助动作`
                          : `Accessory for ${meta.accessoryParentLabel}`
                        : paceZh
                        ? "辅助动作"
                        : "Accessory";
                      const prescriptionDetails = [
                        prescription,
                        exercise.tempo ? `${t("tempo")} ${exercise.tempo}` : "",
                        exercise.rest
                          ? `${t("rest")} ${localizeRestValue(exercise.rest)}`
                          : "",
                      ].filter(Boolean);

                      return (
                        <div key={`${exercise.id}-glance`}>
                          {showSectionHeader && (
                            <h4
                              className="workoutGlanceSection"
                              style={{
                                ["--sectionAccent" as string]:
                                  safeLabelColor(meta.sectionColor) || sectionAccentColor(sectionName),
                              } as React.CSSProperties}
                            >
                              {sectionNameDisplay}
                            </h4>
                          )}

                          {isCircuitStart && (
                            <div className="workoutGlanceCircuitHeader">
                              <RefreshCw size={13} aria-hidden="true" />
                              <span>
                                {meta.groupMode
                                  ? paceZh
                                    ? `${meta.groupMode} · ${meta.groupMinutes || "12"} 分钟`
                                    : `${meta.groupMode} · ${meta.groupMinutes || "12"} min`
                                  : paceZh
                                    ? `循环 · ${circuitRounds} 轮`
                                    : `Circuit · ${circuitRounds} rounds`}
                              </span>
                            </div>
                          )}

                          <button
                            className={`workoutGlanceRow ${
                              meta.isAccessory ? "accessoryGlanceRow" : ""
                            }${inCircuit ? " circuitGlanceRow" : ""}`}
                            type="button"
                            onClick={() => openWorkoutExerciseFromGlance(index)}
                          >
                            <span
                              className={`exerciseLabelBadge ${
                                isWarmupSection(sectionName)
                                  ? "exerciseLabelBadgeWarmup"
                                  : getLabelColorClass(
                                      meta.exerciseLabel,
                                      sectionName
                                    )
                              }${
                                (meta.labelColor || meta.sectionColor)
                                  ? " labelCustomHex"
                                  : ""
                              }`}
                              style={
                                (meta.labelColor || meta.sectionColor)
                                  ? ({
                                      "--section-custom": safeLabelColor(meta.labelColor || meta.sectionColor),
                                      color: labelInk(meta.labelColor || meta.sectionColor),
                                    } as React.CSSProperties)
                                  : undefined
                              }
                            >
                              {meta.exerciseLabel || (isWarmupSection(sectionName)
                                ? index + 1 : makeExerciseLabel(index))}
                            </span>
                            <span>
                              <strong>{localizedExerciseName(exercise)}</strong>{meta.exerciseTag && <span className="workoutExerciseTag" style={{color:tagInk(meta.labelColor || meta.sectionColor)}}>{paceZh && meta.exerciseTagCn || meta.exerciseTag}</span>}
                              {meta.isAccessory && (
                                <em className="exerciseAccessoryInline">
                                  {accessoryLabel}
                                </em>
                              )}
                              <small>{prescriptionDetails.join(" • ")}</small>
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </section>
                )}

                {!detailsLoading && isClientPortal && workoutLoggingStarted && (
                  <button
                    className="outlineButton workoutGlanceBackButton"
                    onClick={() => setWorkoutLoggingStarted(false)}
                  >
                    {t("backToAtAGlance")}
                  </button>
                )}

                {!detailsLoading &&
                  isClientPortal &&
                  workoutLoggingStarted &&
                  workoutDetails.length > 0 &&
                  (() => {
                    const focusBounds = getWorkoutGroupBounds(workoutFocusIndex);
                    const focusGroupIndexes = focusBounds.indexes;
                    const isGroupedFocus = focusGroupIndexes.length > 1;
                    const roundCount = getWorkoutGroupRoundCount(focusGroupIndexes);
                    const focusEx = workoutDetails[workoutFocusIndex];
                    // Circuits count grouped passes as "rounds"; supersets keep "sets".
                    const focusIsCircuit =
                      isGroupedFocus &&
                      focusEx &&
                      parseExerciseNotes(focusEx.notes).groupType === "Circuit";
                    const focusIds = new Set(
                      focusGroupIndexes
                        .map((index: any) => workoutDetails[index]?.exerciseId)
                        .filter(Boolean)
                    );
                    const focusLogs =
                      isGroupedFocus && focusIds.size
                        ? setLogs.filter((log: any) => focusIds.has(log.exerciseId))
                        : focusEx
                        ? setLogs.filter(
                            (log: any) => log.exerciseId === focusEx.exerciseId
                          )
                        : [];
                    const completedSets = focusLogs.filter(isSetComplete).length;
                    const totalSets = Math.max(focusLogs.length, completedSets);
                    const completedExercises = workoutDetails.filter((ex: any) =>
                      isExerciseFullyLogged(ex.exerciseId)
                    ).length;
                    const exerciseProgress =
                      ((focusBounds.end + 1) / workoutDetails.length) * 100;
                    return (
                      <section className="workoutPlayerProgress">
                        <button
                          type="button"
                          className="workoutPlayerBannerBack"
                          onClick={() => setWorkoutLoggingStarted(false)}
                          aria-label={t("backToAtAGlance")}
                        >
                          <ChevronLeft size={24} />
                        </button>
                        <div className="workoutPlayerProgressContent">
                          <div className="workoutPlayerProgressTop">
                            <span>
                              {paceZh ? "动作" : "Exercise"}{" "}
                              {isGroupedFocus
                                ? `${focusBounds.start + 1}-${focusBounds.end + 1}`
                                : workoutFocusIndex + 1}
                              /{workoutDetails.length}
                            </span>
                            <strong>{localizedWorkoutName(selectedWorkout)}</strong>
                          </div>
                          <div
                            className="workoutPlayerProgressTrack"
                            aria-hidden="true"
                          >
                            <span style={{ width: `${exerciseProgress}%` }} />
                          </div>
                          <div className="workoutPlayerProgressMeta">
                            <span>
                              {paceZh ? "当前动作" : "Current"}:{" "}
                              {focusEx ? localizedExerciseName(focusEx) : "--"}
                            </span>
                            <span>
                              {isGroupedFocus
                                ? focusIsCircuit
                                  ? paceZh
                                    ? `第 ${workoutFocusSetRound}/${roundCount} 轮`
                                    : `Round ${workoutFocusSetRound}/${roundCount}`
                                  : `${paceZh ? "第" : "Set "} ${workoutFocusSetRound}/${roundCount}`
                                : `${completedSets}/${totalSets || "--"} ${
                                    paceZh ? "组" : "sets"
                                  }`}
                            </span>
                            <span>
                              {completedExercises}/{workoutDetails.length}{" "}
                              {paceZh ? "完成" : "done"}
                            </span>
                          </div>
                          {workoutDraftStatus !== "idle" &&
                            !coachReviewMode &&
                            !clientReviewMode && (
                              <div
                                className={`workoutDraftStatus workoutDraftStatus--${workoutDraftStatus}`}
                                role={
                                  workoutDraftStatus === "error"
                                    ? "alert"
                                    : "status"
                                }
                              >
                                {workoutDraftStatus === "error"
                                  ? paceZh
                                    ? "未能保存"
                                    : "Not saved"
                                  : paceZh
                                    ? "已存本机"
                                    : "Saved on device"}
                              </div>
                            )}
                        </div>
                      </section>
                    );
                  })()}

                {restTimer && (
                  <div
                    className={`restTimerWidget ${
                      restTimer.remaining === 0 ? "restTimerDone" : ""
                    }`}
                  >
                    <div className="restTimerLabel">
                      {restTimer.remaining === 0
                        ? paceZh
                          ? "继续训练！"
                          : "GO!"
                        : paceZh
                        ? "休息"
                        : "REST"}
                      {restTimer.label ? ` · ${restTimer.label}` : ""}
                    </div>
                    <div className="restTimerTime">
                      {Math.floor(restTimer.remaining / 60)}:
                      {String(restTimer.remaining % 60).padStart(2, "0")}
                    </div>
                    <div className="restTimerControls">
                      <button
                        type="button"
                        onClick={() =>
                          setRestTimer((rt: any) =>
                            rt ? { ...rt, remaining: rt.remaining + 15, running: true } : rt
                          )
                        }
                      >
                        +15s
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRestTimer((rt: any) =>
                            rt && rt.remaining > 0 ? { ...rt, running: !rt.running } : rt
                          )
                        }
                      >
                        {restTimer.running
                          ? paceZh
                            ? "暂停"
                            : "Pause"
                          : paceZh
                          ? "继续"
                          : "Resume"}
                      </button>
                      <button type="button" onClick={() => setRestTimer(null)}>
                        {paceZh ? "关闭" : "Done"}
                      </button>
                    </div>
                  </div>
                )}

                {!detailsLoading &&
                  (!isClientPortal || workoutLoggingStarted) &&
                  workoutDetails.map((exercise: any, index: any) => {
                    const focusGroupIndexes =
                      isClientPortal && workoutFocusMode
                        ? getWorkoutGroupIndexes(workoutFocusIndex)
                        : [];
                    // Focus player: in the client portal, render one exercise at
                    // a time, or the whole superset/circuit when the active
                    // exercise is grouped. The "View all" toggle falls back to
                    // the full scrolling list.
                    if (
                      isClientPortal &&
                      workoutFocusMode &&
                      !focusGroupIndexes.includes(index)
                    ) {
                      return null;
                    }
                    const exerciseLogs = setLogs.filter((log: any) =>
                      log.occurrenceId
                        ? log.occurrenceId === exercise.id
                        : log.exerciseId === exercise.exerciseId
                    );
                    const isGroupedFocus =
                      isClientPortal &&
                      workoutFocusMode &&
                      focusGroupIndexes.length > 1;
                    const groupRoundCount = isGroupedFocus
                      ? getWorkoutGroupRoundCount(focusGroupIndexes)
                      : 1;
                    const visibleExerciseLogs = isGroupedFocus
                      ? exerciseLogs.filter(
                          (log: any) => Number(log.setNumber) === workoutFocusSetRound
                        )
                      : exerciseLogs;
                    const meta = { ...parseExerciseNotes(exercise.notes), ...(exercise.labelColor ? { labelColor: exercise.labelColor } : {}), ...(exercise.exerciseTag ? { exerciseTag: exercise.exerciseTag, exerciseTagCn: exercise.exerciseTagCn } : {}) };
                    const previousMeta =
                      index > 0
                        ? parseExerciseNotes(workoutDetails[index - 1].notes)
                        : null;
                    const sectionName = meta.sectionName || "Main";
                    const sectionNameDisplay = exercise.sectionNameCn
                      ? localizeText(sectionName, exercise.sectionNameCn)
                      : localizeDefaultSection(sectionName);
                    const showSectionHeader =
                      isClientPortal && workoutFocusMode
                        ? false
                        : !previousMeta ||
                          sectionName !== (previousMeta.sectionName || "Main");
                    // When the athlete has swapped in an alternate, the coach's
                    // slot note was written for the original exercise, so show
                    // the alternate's own library cue instead.
                    const swappedOriginal = originalExercisesRef.current.find(
                      (o: any) => o.id === exercise.id
                    );
                    const isSwappedAlternate =
                      !!swappedOriginal &&
                      swappedOriginal.exerciseId !== exercise.exerciseId;
                    const coachingNotes = isSwappedAlternate
                      ? localizeText(
                          // Strip EN meta lines too — the alternate's library
                          // cues can carry "Tracking:/Unilateral:" headers.
                          stripLocalizedExerciseMeta(exercise.cueNotes || ""),
                          stripLocalizedExerciseMeta(exercise.cueNotesCn || "")
                        )
                      : localizeText(
                          meta.coachingNotes,
                          stripLocalizedExerciseMeta(exercise.notesCn || "")
                        );
                    const exerciseVideoUrl = localizeText(
                      exercise.videoUrl || "",
                      exercise.videoUrlCn || ""
                    );
                    const exerciseThumb =
                      videoThumbnail(exerciseVideoUrl) ||
                      uploadThumbUrl(exerciseVideoUrl);
                    const isTimedCircuit =
                      meta.groupType === "Circuit" && !!meta.groupMode;
                    const rawFocusGroupTitle =
                      isClientPortal &&
                      workoutFocusMode &&
                      (focusGroupIndexes.length > 1 ||
                        (isTimedCircuit && focusGroupIndexes.length === 1)) &&
                      focusGroupIndexes[0] === index
                        ? workoutGroupTitle(meta) ||
                          `Superset ${
                            meta.exerciseLabel ||
                            makeExerciseLabel(focusGroupIndexes[0])
                          }`
                        : "";
                    // Translate the "Superset"/"Circuit" word in the group title
                    // when the portal is in Chinese (the label letter stays).
                    const focusGroupTitle =
                      paceZh && rawFocusGroupTitle
                        ? rawFocusGroupTitle
                            .replace(/superset/gi, "超级组")
                            .replace(/circuit/gi, "循环")
                        : rawFocusGroupTitle;
                    const accessoryLabel = meta.accessoryParentLabel
                      ? paceZh
                        ? `${meta.accessoryParentLabel} 的辅助动作`
                        : `Accessory for ${meta.accessoryParentLabel}`
                      : paceZh
                      ? "辅助动作"
                      : "Accessory";

                    const focusSwipe =
                      isClientPortal && workoutFocusMode
                        ? {
                            onTouchStart: handleFocusTouchStart,
                            onTouchEnd: (e: React.TouchEvent) =>
                              handleFocusTouchEnd(e, workoutDetails.length),
                          }
                        : {};
                    const visiblePageLogs =
                      isClientPortal && workoutFocusMode
                        ? focusGroupIndexes.flatMap((exerciseIndex: any) => {
                            const focusExercise = workoutDetails[exerciseIndex];
                            if (!focusExercise) return [];
                            return setLogs.filter(
                              (log: any) =>
                                log.exerciseId === focusExercise.exerciseId &&
                                (!isGroupedFocus ||
                                  Number(log.setNumber) === workoutFocusSetRound)
                            );
                          })
                        : visibleExerciseLogs;

                    return (
                      <div key={exercise.id} {...focusSwipe}>
                        {focusGroupTitle && (
                          <div className="workoutPlayerGroupHeader">
                            <span>
                              {meta.groupType === "Circuit" && meta.groupMode
                                ? `${meta.groupMode} · ${meta.groupMinutes || "12"} min`
                                : meta.groupType === "Circuit"
                                  ? paceZh
                                    ? `第 ${workoutFocusSetRound}/${groupRoundCount} 轮`
                                    : `Round ${workoutFocusSetRound}/${groupRoundCount}`
                                  : paceZh
                                    ? `第 ${workoutFocusSetRound}/${groupRoundCount} 组`
                                    : `Set ${workoutFocusSetRound}/${groupRoundCount}`}
                            </span>
                            <strong>{focusGroupTitle}</strong>
                          </div>
                        )}
                        {(focusGroupTitle ||
                          (isClientPortal &&
                            !workoutFocusMode &&
                            getWorkoutGroupIndexes(index)[0] === index)) &&
                          meta.groupType === "Circuit" &&
                          meta.groupMode &&
                          (() => {
                            // The shared clock belongs to one circuit; any
                            // other timed block renders a fresh zeroed card.
                            const ownsTimer =
                              !wodTimer.groupId ||
                              wodTimer.groupId === exercise.id;
                            const groupElapsedMs = ownsTimer ? wodElapsedMs : 0;
                            const groupRounds = ownsTimer ? wodRounds : 0;
                            const claimTimer = () => {
                              setWodTimer({
                                running: true,
                                startedAt: Date.now(),
                                accumulatedMs: 0,
                                groupId: exercise.id,
                              });
                              setWodRounds(0);
                            };
                            const capMs =
                              (Number(meta.groupMinutes) || 12) * 60000;
                            const remainMs = Math.max(0, capMs - groupElapsedMs);
                            const mm = Math.floor(remainMs / 60000);
                            const ss = Math.floor((remainMs % 60000) / 1000);
                            const minuteNow = Math.min(
                              Number(meta.groupMinutes) || 12,
                              Math.floor(groupElapsedMs / 60000) + 1
                            );
                            const timeUp = remainMs <= 0;
                            return (
                              <div
                                className={`wodTimerCard${timeUp ? " timeUp" : ""}`}
                              >
                                <div className="wodTimerClock">
                                  {timeUp
                                    ? paceZh
                                      ? "时间到！"
                                      : "TIME!"
                                    : `${mm}:${String(ss).padStart(2, "0")}`}
                                </div>
                                {meta.groupMode === "EMOM" && !timeUp && (
                                  <div className="wodTimerMinute">
                                    {paceZh
                                      ? `第 ${minuteNow}/${meta.groupMinutes || "12"} 分钟`
                                      : `Minute ${minuteNow}/${meta.groupMinutes || "12"}`}
                                  </div>
                                )}
                                <div className="wodTimerActions">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!ownsTimer) {
                                        claimTimer();
                                        return;
                                      }
                                      setWodTimer((t: any) =>
                                        t.running
                                          ? {
                                              ...t,
                                              running: false,
                                              startedAt: 0,
                                              accumulatedMs:
                                                t.accumulatedMs +
                                                (Date.now() - t.startedAt),
                                            }
                                          : {
                                              ...t,
                                              running: true,
                                              startedAt: Date.now(),
                                              groupId: exercise.id,
                                            }
                                      );
                                    }}
                                  >
                                    {ownsTimer && wodTimer.running
                                      ? paceZh
                                        ? "暂停"
                                        : "Pause"
                                      : paceZh
                                        ? "开始"
                                        : "Start"}
                                  </button>
                                  <button type="button" onClick={resetWodState}>
                                    {paceZh ? "重置" : "Reset"}
                                  </button>
                                </div>
                                {meta.groupMode === "AMRAP" && (
                                  <div className="wodRoundsCounter">
                                    <span>{paceZh ? "完成轮数" : "Rounds done"}</span>
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!ownsTimer) return;
                                          setWodRounds((r: any) => Math.max(0, r - 1));
                                        }}
                                      >
                                        −
                                      </button>
                                      <strong>{groupRounds}</strong>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!ownsTimer) {
                                            claimTimer();
                                            setWodTimer((t: any) => ({
                                              ...t,
                                              running: false,
                                            }));
                                            setWodRounds(1);
                                            vibrate(16);
                                            return;
                                          }
                                          setWodRounds((r: any) => r + 1);
                                          vibrate(16);
                                        }}
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        {showSectionHeader && (
                          <h4
                            className="workoutSectionHeading"
                            style={{
                              ["--sectionAccent" as string]:
                                safeLabelColor(meta.sectionColor) || sectionAccentColor(sectionName),
                            } as React.CSSProperties}
                          >
                            {sectionNameDisplay}
                          </h4>
                        )}

                        <div
                          className={`exercise-card workoutLogExerciseCard ${
                            meta.isAccessory ? "accessoryWorkoutLogExerciseCard" : ""
                          }${
                            isClientPortal &&
                            workoutFocusMode &&
                            focusGroupIndexes.length > 1
                              ? " workoutFocusGroupExercise"
                              : ""
                          }`}
                          style={{
                            ["--sectionAccent" as string]:
                              safeLabelColor(meta.sectionColor) || sectionAccentColor(sectionName),
                          } as React.CSSProperties}
                          id={`workout-exercise-${index}`}
                        >
                        {isClientPortal && workoutFocusMode && exerciseVideoUrl && (
                          inlineVideoIndex === index &&
                          isDirectMediaUrl(exerciseVideoUrl) ? (
                            <VideoWatermark>
                              <video
                                className="workoutExerciseInlineVideo"
                                src={toMediaCdnUrl(exerciseVideoUrl)}
                                poster={exerciseThumb || undefined}
                                controls
                                autoPlay
                                muted
                                playsInline
                                preload="metadata"
                              />
                            </VideoWatermark>
                          ) : (
                          <button
                            type="button"
                            className={`workoutExerciseMedia${
                              exerciseThumb ? "" : " workoutExerciseMediaEmpty"
                            }`}
                            onClick={() =>
                              isDirectMediaUrl(exerciseVideoUrl)
                                ? setInlineVideoIndex(index)
                                : setWorkoutVideoOverlay({
                                    url: exerciseVideoUrl,
                                    title: localizedExerciseName(exercise),
                                  })
                            }
                            style={
                              exerciseThumb
                                ? ({
                                    "--mediaThumb": `url("${exerciseThumb}")`,
                                  } as React.CSSProperties)
                                : undefined
                            }
                            aria-label={`Open video for ${exercise.exerciseName}`}
                          >
                            <span className="workoutExerciseMediaPlay">
                              <Play size={28} fill="currentColor" aria-hidden="true" />
                            </span>
                            <span className="workoutExerciseMediaLabel">
                              {paceZh ? "播放视频" : "Watch video"}
                            </span>
                          </button>
                          )
                        )}
                        {/* Surfaced from the ⋮ menu — Kent couldn't find it
                            there. Premium (coached) athletes only. */}
                        {isClientPortal &&
                          workoutFocusMode &&
                          isPremiumClient() &&
                          !clientReviewMode && (
                            <button
                              type="button"
                              className="wpmFilmBtn"
                              disabled={formVideoBusy}
                              onClick={() => {
                                setFormVideoExercise({
                                  exerciseId: exercise.exerciseId,
                                  exerciseName: exercise.exerciseName,
                                });
                                formVideoInputRef.current?.click();
                              }}
                            >
                              <Film size={15} aria-hidden="true" />
                              {coachLive
                                ? formVideoBusy
                                  ? t("coachLiveFilmUploading", { pct: formVideoPct || 0 })
                                  : formVideoSentIds.includes(exercise.exerciseId)
                                    ? t("coachLiveFilmSaved")
                                    : t("coachLiveFilm")
                                : formVideoSentIds.includes(exercise.exerciseId)
                                ? paceZh
                                  ? "已发送给教练 ✓"
                                  : "Sent to coach ✓"
                                : paceZh
                                  ? "拍一组给教练点评"
                                  : "Film a set for coach review"}
                            </button>
                          )}
                        <div className="exerciseTitleRow workoutExerciseHeader">
                          <div className="workoutExerciseTitle">
                            <span
                              className={`exerciseLabelBadge ${
                                isWarmupSection(sectionName)
                                  ? "exerciseLabelBadgeWarmup"
                                  : getLabelColorClass(
                                      meta.exerciseLabel,
                                      sectionName
                                    )
                              }${
                                (meta.labelColor || meta.sectionColor)
                                  ? " labelCustomHex"
                                  : ""
                              }`}
                              style={
                                (meta.labelColor || meta.sectionColor)
                                  ? ({
                                      "--section-custom": safeLabelColor(meta.labelColor || meta.sectionColor),
                                      color: labelInk(meta.labelColor || meta.sectionColor),
                                    } as React.CSSProperties)
                                  : undefined
                              }
                            >
                              {meta.exerciseLabel || (isWarmupSection(sectionName)
                                ? index + 1 : makeExerciseLabel(index))}
                            </span>
                            <div>
                              <h3>{localizedExerciseName(exercise)}</h3>{meta.exerciseTag && <span className="workoutExerciseTag" style={{color:tagInk(meta.labelColor || meta.sectionColor)}}>{paceZh && meta.exerciseTagCn || meta.exerciseTag}</span>}
                              {meta.isAccessory && (
                                <em className="exerciseAccessoryInline">
                                  {accessoryLabel}
                                </em>
                              )}
                            </div>
                          </div>

                          <div className="workoutExerciseActions workoutExerciseActionsMenu">
                            <button
                              className="iconActionButton workoutActionMenuTrigger"
                              type="button"
                              onClick={() =>
                                setOpenWorkoutActionMenuId((current: any) =>
                                  current === exercise.id ? "" : exercise.id
                                )
                              }
                              title={t("more")}
                              aria-label={`Open actions for ${exercise.exerciseName}`}
                            >
                              <MoreVertical size={20} aria-hidden="true" />
                            </button>

                            {localizeText(exercise.videoUrl || "", exercise.videoUrlCn || "") && (
                              <button
                                className="iconActionButton"
                                type="button"
                                onClick={() =>
                                  setWorkoutVideoOverlay({
                                    url: localizeText(
                                      exercise.videoUrl || "",
                                      exercise.videoUrlCn || ""
                                    ),
                                    title: localizedExerciseName(exercise),
                                  })
                                }
                                title={t("video")}
                                aria-label={`Open video for ${exercise.exerciseName}`}
                              >
                                <Play size={18} fill="currentColor" aria-hidden="true" />
                              </button>
                            )}

                            {exercise.longVideoUrl && (
                              <button
                                className="iconActionButton"
                                type="button"
                                onClick={() =>
                                  setWorkoutVideoOverlay({
                                    url: exercise.longVideoUrl || "",
                                    title: localizedExerciseName(exercise),
                                  })
                                }
                                title={paceZh ? "详细讲解" : "In-depth video"}
                                aria-label={`Open in-depth video for ${exercise.exerciseName}`}
                              >
                                <Film size={18} aria-hidden="true" />
                              </button>
                            )}

                            <button
                              className="iconActionButton"
                              onClick={() =>
                                setTechnicalCueExercise({
                                  recordId: exercise.id,
                                  exerciseId: exercise.exerciseId,
                                  exerciseName: exercise.exerciseName,
                                  exerciseNameCn: exercise.exerciseNameCn,
                                  videoUrl: exercise.videoUrl || "",
                                  videoUrlCn: exercise.videoUrlCn,
                                  category: exercise.category || "",
                                  categoryCn: exercise.categoryCn,
                                  equipment: exercise.equipment || "",
                                  equipmentCn: exercise.equipmentCn,
                                  movementPattern: exercise.movementPattern || "",
                                  movementPatternCn: exercise.movementPatternCn,
                                  technicalInstructionsCn:
                                    exercise.technicalInstructionsCn,
                                  coachingCuesCn: exercise.coachingCuesCn,
                                  commonMistakesCn: exercise.commonMistakesCn,
                                  notes: exercise.cueNotes || "",
                                  notesCn: exercise.cueNotesCn,
                                  targetMuscles: exercise.targetMuscles || [],
                                  status: "Active",
                                })
                              }
                              type="button"
                              title={t("technicalForm")}
                              aria-label={`View technical form for ${exercise.exerciseName}`}
                            >
                              <ClipboardList size={18} aria-hidden="true" />
                            </button>

                            <button
                              className="iconActionButton"
                              onClick={() =>
                                setHistoryExerciseName(exercise.exerciseName)
                              }
                              type="button"
                              title={t("history")}
                              aria-label={`View history for ${exercise.exerciseName}`}
                            >
                              <Clock3 size={18} aria-hidden="true" />
                            </button>

                            {exercise.rest && (
                              <button
                                className="iconActionButton restTimerTrigger"
                                type="button"
                                title={t("rest")}
                                aria-label={`Start rest timer for ${exercise.exerciseName}`}
                                onClick={() =>
                                  startRestTimer(
                                    exercise.rest,
                                    localizedExerciseName(exercise)
                                  )
                                }
                              >
                                <Timer size={18} aria-hidden="true" />
                              </button>
                            )}

                            {openWorkoutActionMenuId === exercise.id && (
                              <div className="workoutActionMenu">
                                {(exercise.alternateExercises || []).length >
                                  0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenWorkoutActionMenuId("");
                                      setAlternatePickerExercise(exercise);
                                    }}
                                  >
                                    <Shuffle size={16} aria-hidden="true" />
                                    <span>
                                      {paceZh
                                        ? "替代动作"
                                        : "Alternate Exercises"}
                                    </span>
                                  </button>
                                )}

                                {exerciseVideoUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenWorkoutActionMenuId("");
                                      setWorkoutVideoOverlay({
                                        url: exerciseVideoUrl,
                                        title: localizedExerciseName(exercise),
                                      });
                                    }}
                                  >
                                    <Play size={16} fill="currentColor" aria-hidden="true" />
                                    <span>{t("video")}</span>
                                  </button>
                                )}

                                {exercise.longVideoUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenWorkoutActionMenuId("");
                                      setWorkoutVideoOverlay({
                                        url: exercise.longVideoUrl || "",
                                        title: localizedExerciseName(exercise),
                                      });
                                    }}
                                  >
                                    <Film size={16} aria-hidden="true" />
                                    <span>{paceZh ? "In-depth" : "In-depth video"}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWorkoutActionMenuId("");
                                    setTechnicalCueExercise({
                                      recordId: exercise.id,
                                      exerciseId: exercise.exerciseId,
                                      exerciseName: exercise.exerciseName,
                                      exerciseNameCn: exercise.exerciseNameCn,
                                      videoUrl: exercise.videoUrl || "",
                                      videoUrlCn: exercise.videoUrlCn,
                                      category: exercise.category || "",
                                      categoryCn: exercise.categoryCn,
                                      equipment: exercise.equipment || "",
                                      equipmentCn: exercise.equipmentCn,
                                      movementPattern: exercise.movementPattern || "",
                                      movementPatternCn: exercise.movementPatternCn,
                                      technicalInstructionsCn:
                                        exercise.technicalInstructionsCn,
                                      coachingCuesCn: exercise.coachingCuesCn,
                                      commonMistakesCn: exercise.commonMistakesCn,
                                      notes: exercise.cueNotes || "",
                                      notesCn: exercise.cueNotesCn,
                                      targetMuscles: exercise.targetMuscles || [],
                                      status: "Active",
                                    });
                                  }}
                                >
                                  <ClipboardList size={16} aria-hidden="true" />
                                  <span>{t("technicalForm")}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWorkoutActionMenuId("");
                                    setHistoryExerciseName(exercise.exerciseName);
                                  }}
                                >
                                  <Clock3 size={16} aria-hidden="true" />
                                  <span>{t("history")}</span>
                                </button>

                                {exercise.rest && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenWorkoutActionMenuId("");
                                      startRestTimer(
                                        exercise.rest,
                                        localizedExerciseName(exercise)
                                      );
                                    }}
                                  >
                                    <Timer size={16} aria-hidden="true" />
                                    <span>{t("rest")}</span>
                                  </button>
                                )}

                                {isPremiumClient() && (
                                  <button
                                    type="button"
                                    disabled={formVideoBusy}
                                    onClick={() => {
                                      setOpenWorkoutActionMenuId("");
                                      setFormVideoExercise({
                                        exerciseId: exercise.exerciseId,
                                        exerciseName: exercise.exerciseName,
                                      });
                                      formVideoInputRef.current?.click();
                                    }}
                                  >
                                    <Film size={16} aria-hidden="true" />
                                    <span>
                                      {formVideoSentIds.includes(
                                        exercise.exerciseId
                                      )
                                        ? paceZh
                                          ? "已发送 ✓"
                                          : "Sent ✓"
                                        : paceZh
                                          ? "动作视频"
                                          : "Form check"}
                                    </span>
                                  </button>
                                )}

                                {isClientPortal &&
                                  !coachReviewMode &&
                                  !clientReviewMode && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenWorkoutActionMenuId("");
                                        if (skippedExercises[exercise.id] !== undefined) {
                                          // Undo: un-skip (values were cleared;
                                          // athlete re-enters what they did)
                                          setSkippedExercises((cur) => {
                                            const next = { ...cur };
                                            delete next[exercise.id];
                                            return next;
                                          });
                                          unskipExerciseSets(exercise.id || exercise.exerciseId);
                                        } else {
                                          skipExerciseSets(
                                            exercise.id || exercise.exerciseId
                                          );
                                          setSkippedExercises((cur) => ({
                                            ...cur,
                                            [exercise.id]: "",
                                          }));
                                        }
                                      }}
                                    >
                                      <X size={16} aria-hidden="true" />
                                      <span>
                                        {skippedExercises[exercise.id] !== undefined
                                          ? paceZh
                                            ? "撤销跳过"
                                            : "Undo skip"
                                          : paceZh
                                            ? "跳过此动作"
                                            : "Skip exercise"}
                                      </span>
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        </div>

                        {(() => {
                          const prescription = exercisePrescription(exercise, paceZh);
                          const isCardioEx = prescription.mode !== "reps";
                          return (
                            <div className="workoutPrescriptionGrid">
                              <span>
                                <strong>{t("sets")}</strong>
                                {prescription.sets || "--"}
                              </span>
                              <span>
                                <strong>
                                  {prescription.mode === "time"
                                    ? t("time")
                                    : prescription.mode === "distance"
                                      ? t("distance")
                                      : t("reps")}
                                </strong>
                                {prescription.target}
                              </span>
                              {!isCardioEx && exercise.tempo && (
                                <span>
                                  <strong>{t("tempo")}</strong>
                                  {exercise.tempo}
                                </span>
                              )}
                              <span>
                                <strong>{t("rest")}</strong>
                                {exercise.rest
                                  ? localizeRestValue(exercise.rest)
                                  : "--"}
                              </span>
                            </div>
                          );
                        })()}

                        {coachingNotes && (
                          <WorkoutNotes key={exercise.id} title={t("workoutSetupExecution")} notes={coachingNotes} />
                        )}

                        <div className="setLogHeader">
                          <span>{t("set")}</span>
                          <span>{t("actualReps")}</span>
                          <span>{t("weight")}</span>
                          <span>{t("time")}</span>
                          <span>{t("distance")}</span>
                        </div>

                        <div className="exerciseLoggingArea">
                          <fieldset className="exerciseSetRows" disabled={draftPreview}>
                        {visibleExerciseLogs.map((log: any) => {
                          const globalIndex = setLogs.findIndex(
                            (item: any) =>
                              item.exerciseId === log.exerciseId &&
                              (item.occurrenceId || "") ===
                                (log.occurrenceId || "") &&
                              item.setNumber === log.setNumber &&
                              item.side === log.side
                          );
                          const showWeightInputs = log.trackingType === "Weight" || Boolean(log.trackingFields?.length);
                          const showTimeInput = log.trackingType === "Time" && !showWeightInputs;
                          const showDistanceInput = log.trackingType === "Distance";
                          const showPaceInput = log.trackingType === "Pace";
                          const sideLabel =
                            log.side === "Right"
                              ? t("right")
                              : log.side === "Left"
                              ? t("left")
                              : log.side;
                          const setComplete = isSetComplete(log);
                          const setChecked = checkedWorkoutPageItems.includes(
                            workoutSetCheckKey(log)
                          );

                          return (
                            <div
                              className={`${
                                useMobileWorkoutRows
                                  ? "setLogRow mobileSetLogRow"
                                  : "desktopWorkoutSetRow"
                              }${setComplete ? " setLogRowComplete" : ""}`}
                              key={`${log.occurrenceId || log.exerciseId}-${log.setNumber}-${log.side || "both"}`}
                            >
                              <div
                                className={
                                  useMobileWorkoutRows
                                    ? "setBanner"
                                    : "desktopWorkoutSetLabel"
                                }
                              >
                                <strong>
                                  {useMobileWorkoutRows
                                    ? log.setNumber
                                    : t("setNo", { number: log.setNumber })}
                                  {sideLabel ? ` · ${sideLabel}` : ""}
                                </strong>
                                {setComplete && (
                                  <Check
                                    className="setCompleteCheck"
                                    size={16}
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              {showWeightInputs && (() => {
                                // Bodyweight movement: coach programmed "BW" as
                                // the load → show BW, leave reps as an open field.
                                const isBW = /^(bw|body\s*weight|bodyweight)$/i.test(
                                  String(log.prescribedLoad || "").trim()
                                );
                                const target = isBW
                                  ? null
                                  : resolvePrescribedLoad(
                                      log.prescribedPercent,
                                      log.prescribedLoad,
                                      String(log.exerciseName || "").split(" - ")[0]
                                    );
                                const fields =
                                  log.trackingFields && log.trackingFields.length
                                    ? log.trackingFields
                                    : ["Weight", "Reps"];
                                const renderField = (f: string) => {
                                  if (f === "Weight") {
                                    return isBW ? (
                                      <div className="setLogStatic" key="w">
                                        <span>{t("weight")}</span>
                                        <strong>
                                          {i18n.language === "zh" ? "自重" : "BW"}
                                        </strong>
                                      </div>
                                    ) : (
                                      <label className="setLogField" key="w">
                                        <span>
                                          {t("weight")} ({weightUnit})
                                        </span>
                                        <input
                                          inputMode="decimal"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualWeight}
                                          placeholder={
                                            lastLoggedWeight(log) || weightUnit
                                          }
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualWeight",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  if (f === "Reps") {
                                    return (
                                      <label className="setLogField" key="r">
                                        <span>{t("actualReps")}</span>
                                        <input
                                          inputMode="numeric"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualReps}
                                          placeholder={localizePrescriptionValue(log.prescribedReps, paceZh, "reps")}
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualReps",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  if (f === "Time") {
                                    return (
                                      <label className="setLogField" key="time">
                                        <span>
                                          {paceZh ? "时间" : "Time"}
                                          {log.prescribedTime
                                            ? ` (${localizePrescriptionValue(log.prescribedTime, paceZh, "time")})`
                                            : ""}
                                        </span>
                                        <input
                                          inputMode="text"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualTime}
                                          placeholder={
                                            localizePrescriptionValue(log.prescribedTime, paceZh, "time") ||
                                            (paceZh ? "秒" : "30 s")
                                          }
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualTime",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  if (f === "Distance") {
                                    return (
                                      <label className="setLogField" key="dist">
                                        <span>
                                          {paceZh ? "距离 (米)" : "Distance (m)"}
                                          {log.prescribedDistance
                                            ? ` (${log.prescribedDistance})`
                                            : ""}
                                        </span>
                                        <input
                                          inputMode="decimal"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualDistance}
                                          placeholder={
                                            log.prescribedDistance ||
                                            (paceZh ? "米" : "m")
                                          }
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualDistance",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  if (f === "RPE") {
                                    return (
                                      <label className="setLogField" key="rpe">
                                        <span>
                                          RPE
                                          {log.prescribedRpe
                                            ? ` (${log.prescribedRpe})`
                                            : ""}
                                        </span>
                                        <input
                                          inputMode="decimal"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualRpe}
                                          placeholder="1-10"
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualRpe",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  if (f === "RIR") {
                                    return (
                                      <label className="setLogField" key="rir">
                                        <span>
                                          RIR
                                          {log.prescribedRir
                                            ? ` (${log.prescribedRir})`
                                            : ""}
                                        </span>
                                        <input
                                          inputMode="decimal"
                                          enterKeyHint="next"
                                          onKeyDown={advanceFromWorkoutInput}
                                          value={log.actualRir}
                                          placeholder="0-5"
                                          onChange={(e) =>
                                            updateSetLog(
                                              globalIndex,
                                              "actualRir",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </label>
                                    );
                                  }
                                  return null;
                                };
                                return (
                                  <>
                                    {fields.includes("Weight") &&
                                      (isBW ? (
                                        <div className="setLogStatic setLogTarget setLogTargetResolved">
                                          <span>
                                            {i18n.language === "zh"
                                              ? "负荷"
                                              : "Load"}
                                          </span>
                                          <strong>
                                            {i18n.language === "zh" ? "自重" : "BW"}
                                          </strong>
                                        </div>
                                      ) : target && target.display ? (
                                        <div
                                          className={`setLogStatic setLogTarget${
                                            target.resolved
                                              ? " setLogTargetResolved"
                                              : ""
                                          }`}
                                        >
                                          <span>
                                            {i18n.language === "zh"
                                              ? "目标"
                                              : "Target"}
                                          </span>
                                          <strong>{target.display}</strong>
                                        </div>
                                      ) : null)}
                                    {fields.map(renderField)}
                                  </>
                                );
                              })()}

                              {/* Cardio targets, by prescription method. */}
                              {(showTimeInput || showDistanceInput || showPaceInput) &&
                                (() => {
                                  const zh = i18n.language === "zh";
                                  const mode = log.prescribedIntensityMode || "";
                                  const exName = String(log.exerciseName || "").split(" - ")[0];
                                  const isRun = /run|treadmill|track|jog/i.test(
                                    log.exerciseName
                                  );
                                  const isTread = /treadmill/i.test(log.exerciseName);
                                  const chips: { label: string; value: string }[] = [];

                                  // Pace-tracked sets carry the target pace directly.
                                  if (showPaceInput && log.prescribedReps) {
                                    chips.push({
                                      label: zh ? "目标配速" : "Target pace",
                                      value: log.prescribedReps,
                                    });
                                  }

                                  if (mode === "hr") {
                                    if (log.prescribedIntensityValue)
                                      chips.push({
                                        label: zh ? "目标心率" : "Target HR",
                                        // "130-150" (a range from the builder) reads as 130–150 bpm.
                                        value: `${String(log.prescribedIntensityValue).replace(/\s*-\s*/, "–")} bpm`,
                                      });
                                  } else if (mode === "rpe") {
                                    if (log.prescribedIntensityValue)
                                      chips.push({
                                        label: zh ? "目标RPE" : "Target RPE",
                                        value: `${log.prescribedIntensityValue}/10`,
                                      });
                                  } else if (log.prescribedPercentMas) {
                                    if (isRun) {
                                      const pace = resolvePrescribedPace(
                                        log.prescribedPercentMas,
                                        exName
                                      );
                                      if (pace.display)
                                        chips.push({
                                          label: zh ? "目标配速" : "Target pace",
                                          value: pace.display,
                                        });
                                      if (
                                        isTread &&
                                        pace.resolved &&
                                        Number.isFinite(pace.speedKmh)
                                      )
                                        chips.push({
                                          label: zh ? "跑步机速度" : "Treadmill speed",
                                          value: `${pace.speedKmh.toFixed(1)} km/h`,
                                        });
                                    }
                                    const hr = resolvePrescribedHr(
                                      log.prescribedPercentMas
                                    );
                                    if (hr.display)
                                      chips.push({
                                        label: zh ? "目标心率" : "Target HR",
                                        value: hr.display,
                                      });
                                  }

                                  if (!chips.length) return null;
                                  return chips.map((chip, chipIndex) => (
                                    <div
                                      key={chipIndex}
                                      className="setLogStatic setLogTarget setLogTargetResolved"
                                    >
                                      <span>{chip.label}</span>
                                      <strong>{chip.value}</strong>
                                    </div>
                                  ));
                                })()}

                              {(showTimeInput ||
                                showDistanceInput ||
                                showPaceInput) && (() => {
                                // Any two of time, distance and pace fix the
                                // third (Garmin parity: 6:00 for 1,400 m is
                                // 4:17/km). The field just typed always wins.
                                const writeCardio = (
                                  field: "actualTime" | "actualDistance" | "actualPace",
                                  value: string
                                ) => {
                                  const next = reconcileCardioActuals({ ...log, [field]: value }, field);
                                  updateSetLogMany(globalIndex, next);
                                };
                                return (
                                <>
                                  <label className="setLogField">
                                    <span>
                                      {i18n.language === "zh"
                                        ? "实际距离 (km)"
                                        : "Actual (km)"}
                                    </span>
                                    <input
                                      inputMode="decimal"
                                      enterKeyHint="next"
                                      onKeyDown={advanceFromWorkoutInput}
                                      value={
                                        log.actualDistance
                                          ? String(
                                              Number(log.actualDistance) / 1000
                                            )
                                          : ""
                                      }
                                      placeholder="km"
                                      onChange={(e) => {
                                        const km = e.target.value.replace(
                                          /[^\d.]/g,
                                          ""
                                        );
                                        writeCardio(
                                          "actualDistance",
                                          km
                                            ? String(
                                                Math.round(parseFloat(km) * 1000)
                                              )
                                            : ""
                                        );
                                      }}
                                    />
                                  </label>
                                  {(() => {
                                    const totalSec = Number(log.actualTime) || 0;
                                    const mm = totalSec
                                      ? String(Math.floor(totalSec / 60))
                                      : "";
                                    const ss = totalSec
                                      ? String(totalSec % 60).padStart(2, "0")
                                      : "";
                                    const writeTime = (m: string, s: string) => {
                                      const sec =
                                        (Number(m) || 0) * 60 + (Number(s) || 0);
                                      writeCardio("actualTime", sec ? String(sec) : "");
                                    };
                                    return (
                                      <label className="setLogField">
                                        <span>
                                          {i18n.language === "zh"
                                            ? "实际时间"
                                            : "Actual time"}
                                        </span>
                                        <div className="setLogTimeRow">
                                          <input
                                            inputMode="numeric"
                                            enterKeyHint="next"
                                            onKeyDown={advanceFromWorkoutInput}
                                            value={mm}
                                            placeholder="min"
                                            onChange={(e) =>
                                              writeTime(
                                                e.target.value.replace(/\D/g, ""),
                                                ss
                                              )
                                            }
                                          />
                                          <span>:</span>
                                          <input
                                            inputMode="numeric"
                                            enterKeyHint="done"
                                            onKeyDown={advanceFromWorkoutInput}
                                            value={ss}
                                            placeholder="sec"
                                            onChange={(e) =>
                                              writeTime(
                                                mm,
                                                e.target.value
                                                  .replace(/\D/g, "")
                                                  .slice(0, 2)
                                              )
                                            }
                                          />
                                        </div>
                                      </label>
                                    );
                                  })()}
                                  <label className="setLogField">
                                    <span>{t("actualPace")}</span>
                                    <input
                                      inputMode="numeric"
                                      enterKeyHint="next"
                                      onKeyDown={advanceFromWorkoutInput}
                                      defaultValue={formatPaceSecPerKm(log.actualPace)}
                                      key={`pace-${log.actualPace}`}
                                      placeholder="4:17"
                                      onBlur={(e) =>
                                        writeCardio("actualPace", parsePaceToSecPerKm(e.target.value))
                                      }
                                    />
                                  </label>
                                  <div className="setLogHrRow">
                                    <label className="setLogField">
                                      <span>{t("avgHr")}</span>
                                      <input
                                        inputMode="numeric"
                                        enterKeyHint="next"
                                        onKeyDown={advanceFromWorkoutInput}
                                        value={log.avgHr}
                                        placeholder={t("bpm")}
                                        onChange={(e) =>
                                          updateSetLog(globalIndex, "avgHr", e.target.value.replace(/\D/g, "").slice(0, 3))
                                        }
                                      />
                                    </label>
                                    <label className="setLogField">
                                      <span>{t("maxHr")}</span>
                                      <input
                                        inputMode="numeric"
                                        enterKeyHint="done"
                                        onKeyDown={advanceFromWorkoutInput}
                                        value={log.maxHr}
                                        placeholder={t("bpm")}
                                        onChange={(e) =>
                                          updateSetLog(globalIndex, "maxHr", e.target.value.replace(/\D/g, "").slice(0, 3))
                                        }
                                      />
                                    </label>
                                  </div>
                                </>
                                );
                              })()}

                              {isClientPortal &&
                                !coachReviewMode &&
                                !clientReviewMode &&
                                !setChecked &&
                                canRepeatPreviousWorkoutSet(log) && (
                                  <button
                                    className="setRepeatPreviousButton"
                                    type="button"
                                    onClick={() => repeatPreviousWorkoutSet(log)}
                                  >
                                    <RefreshCw size={14} aria-hidden="true" />
                                    {paceZh ? "同上一组" : "Same as last set"}
                                  </button>
                                )}

                              {isClientPortal && !coachReviewMode && !clientReviewMode && (
                                <button
                                  className={`setSaveCheckButton${
                                    setChecked ? " setSaveCheckButtonDone" : ""
                                  }`}
                                  onClick={() =>
                                    checkAndSaveWorkoutSet(log, visiblePageLogs)
                                  }
                                  type="button"
                                  aria-label={`Save set ${log.setNumber}`}
                                >
                                  <Check size={18} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                          </fieldset>

                        {/* Did more than prescribed: one tap adds set N+1. */}
                        {isClientPortal && !coachReviewMode && !clientReviewMode && !draftPreview && (
                          <button
                            type="button"
                            className="setAddButton"
                            onClick={() => addWorkoutSet(exercise.id || exercise.exerciseId)}
                          >
                            + {t("addSet")}
                          </button>
                        )}
                        {/* Coach live: fewer sets were done than planned. */}
                        {coachLive && removeWorkoutSet && !draftPreview &&
                          new Set(setLogs.filter((l: any) => (l.occurrenceId ? l.occurrenceId === (exercise.id || exercise.exerciseId) : l.exerciseId === (exercise.id || exercise.exerciseId))).map((l: any) => Number(l.setNumber))).size > 1 && (
                          <button
                            type="button"
                            className="setAddButton setRemoveButton"
                            onClick={() => removeWorkoutSet(exercise.id || exercise.exerciseId)}
                          >
                            − {t("coachLiveRemoveSet")}
                          </button>
                        )}

                        {/* Reviewing a saved session (coach or athlete): the
                            skip and its reason come back on the log rows. */}
                        {(coachReviewMode || clientReviewMode) &&
                          (() => {
                            const rows = setLogs.filter(
                              (l: any) => l.exerciseId === exercise.exerciseId && l.skipped
                            );
                            if (!rows.length) return null;
                            return (
                              <div className="exSkipBanner">
                                <strong>
                                  {paceZh ? "运动员已跳过" : "Skipped by athlete"}
                                  {rows[0].skipReason ? ` · ${rows[0].skipReason}` : ""}
                                </strong>
                              </div>
                            );
                          })()}

                        {/* Skipped banner + reason chips */}
                        {isClientPortal &&
                          skippedExercises[exercise.id] !== undefined && (
                            <div className="exSkipBanner">
                              <strong>
                                {paceZh ? "已跳过" : "Skipped"}
                                {skippedExercises[exercise.id]
                                  ? ` · ${skippedExercises[exercise.id]}`
                                  : ""}
                              </strong>
                              {!skippedExercises[exercise.id] && (
                                <div className="exSkipChips">
                                  {(paceZh
                                    ? ["疼痛/不适", "没器械", "没时间", "太疲劳"]
                                    : [
                                        "Pain/discomfort",
                                        "No equipment",
                                        "Out of time",
                                        "Too fatigued",
                                      ]
                                  ).map((reason) => (
                                    <button
                                      key={reason}
                                      type="button"
                                      onClick={() => {
                                        setSkippedExercises((cur) => ({
                                          ...cur,
                                          [exercise.id]: reason,
                                        }));
                                        setExerciseSkipReason(exercise.id || exercise.exerciseId, reason);
                                        // The reason is already on the set rows; a coach
                                        // running the session has nobody to notify.
                                        if (!coachLive) void sendCoachNote(
                                          exercise.exerciseName,
                                          `${
                                            paceZh ? "跳过原因" : "Skipped"
                                          }: ${reason}`
                                        );
                                      }}
                                    >
                                      {reason}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      // Custom reason: collected through the
                                      // inline note row below.
                                      setPendingOtherSkip(exercise.id);
                                      setNoteOpenFor(exercise.id);
                                    }}
                                  >
                                    {paceZh ? "其他…" : "Other…"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                        {/* Inline note to coach — one per exercise */}
                        {isClientPortal && !coachReviewMode && (
                          <div className="exNoteRow">
                            {noteOpenFor === exercise.id ? (
                              <div className="exNoteBox">
                                <textarea
                                  value={noteDrafts[exercise.id] || ""}
                                  onChange={(e) =>
                                    setNoteDrafts((cur) => ({
                                      ...cur,
                                      [exercise.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    pendingOtherSkip === exercise.id
                                      ? paceZh
                                        ? "为什么跳过这个动作？"
                                        : "Why did you skip this exercise?"
                                      : coachLive
                                        ? t("coachLiveNotePlaceholder")
                                        : paceZh
                                        ? "例如：这组感觉轻松 / 左膝有点不适…"
                                        : "e.g. Felt easy / left knee tweaked…"
                                  }
                                />
                                <div className="exNoteActions">
                                  <button
                                    type="button"
                                    className="exNoteCancel"
                                    onClick={() => setNoteOpenFor("")}
                                  >
                                    {paceZh ? "取消" : "Cancel"}
                                  </button>
                                  <button
                                    type="button"
                                    className="exNoteSend"
                                    disabled={
                                      formNoteBusy ||
                                      !(noteDrafts[exercise.id] || "").trim()
                                    }
                                    onClick={() => {
                                      void (async () => {
                                        const raw = (
                                          noteDrafts[exercise.id] || ""
                                        ).trim();
                                        const isOtherSkip =
                                          pendingOtherSkip === exercise.id;
                                        const ok = await sendCoachNote(
                                          exercise.exerciseName,
                                          isOtherSkip
                                            ? `${
                                                paceZh ? "跳过原因" : "Skipped"
                                              }: ${raw}`
                                            : raw
                                        );
                                        if (ok) {
                                          if (isOtherSkip) {
                                            // Banner shows their own words
                                            // (trimmed to fit the chip line).
                                            setSkippedExercises((cur) => ({
                                              ...cur,
                                              [exercise.id]:
                                                raw.length > 40
                                                  ? `${raw.slice(0, 40)}…`
                                                  : raw,
                                            }));
                                            setPendingOtherSkip("");
                                          }
                                          setNoteDrafts((cur) => ({
                                            ...cur,
                                            [exercise.id]: "",
                                          }));
                                          setNoteOpenFor("");
                                          setNoteSentFor((cur) =>
                                            cur.includes(exercise.id)
                                              ? cur
                                              : [...cur, exercise.id]
                                          );
                                        }
                                      })();
                                    }}
                                  >
                                    {coachLive
                                      ? t(formNoteBusy ? "coachLiveNoteSaving" : "coachLiveNoteSave")
                                      : formNoteBusy
                                      ? paceZh
                                        ? "发送中…"
                                        : "Sending…"
                                      : paceZh
                                        ? "发送给教练"
                                        : "Send to coach"}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="exNoteTrigger"
                                onClick={() => setNoteOpenFor(exercise.id)}
                              >
                                <MessageSquare size={14} aria-hidden="true" />
                                {coachLive
                                  ? t(noteSentFor.includes(exercise.id) ? "coachLiveNoteSaved" : "coachLiveNote")
                                  : noteSentFor.includes(exercise.id)
                                  ? paceZh
                                    ? "备注已发送 ✓ — 再写一条"
                                    : "Note sent ✓ — add another"
                                  : paceZh
                                    ? "备注给教练"
                                    : "Note to coach"}
                              </button>
                            )}
                          </div>
                        )}
                        </div>
                        </div>
                      </div>
                    );
                  })}

                {isClientPortal && workoutLoggingStarted && (
                  <button
                    type="button"
                    className="workoutFocusToggle"
                    onClick={() => setWorkoutFocusMode((v: any) => !v)}
                  >
                    {workoutFocusMode
                      ? paceZh
                        ? "查看全部动作"
                        : "View all exercises"
                      : paceZh
                      ? "单个动作模式"
                      : "Focus mode"}
                  </button>
                )}

                {draftPreview ? null : coachReviewMode || clientReviewMode
                  ? selectedWorkout?.clientNotes && (
                      <div className="workoutReviewComment">
                        <span>
                          {clientReviewMode
                            ? paceZh
                              ? "我的训练备注"
                              : "My workout comment"
                            : paceZh
                              ? "运动员备注"
                              : "Athlete comment"}
                        </span>
                        <p>{selectedWorkout.clientNotes}</p>
                      </div>
                    )
                  : (!isClientPortal ||
                      (workoutLoggingStarted &&
                        (!workoutFocusMode ||
                          workoutFocusIndex >= workoutDetails.length - 1))) && (
                      <label className="workoutSubmissionNoteField">
                        <span>{coachLive ? t("coachLiveSessionNote", { name: coachLiveClientName }) : t("workoutComment")}</span>
                        <textarea
                          value={workoutSubmissionNote}
                          onChange={(event) =>
                            setWorkoutSubmissionNote(event.target.value)
                          }
                          placeholder={coachLive ? t("coachLiveSessionNotePlaceholder") : t("workoutCommentPlaceholder")}
                        />
                      </label>
                    )}

                {draftPreview ? (
                  !isClientPortal && <>
                    <p className="workoutDraftPublishHint">{paceZh ? "草稿仅教练可见。检查训练内容后发布，学员才能看到。" : "Only coaches can see this draft. Review and publish it when it is ready for the athlete."}</p>
                    <button type="button" className="goldButton saveWorkoutButton" disabled={detailsLoading} onClick={() => reviewCalendarDraft(selectedWorkout)}>
                      {paceZh ? "查看并发布" : "Review & publish"}
                    </button>
                  </>
                ) : coachReviewMode ? (
                  <label className="coachReviewedToggle">
                    <input
                      type="checkbox"
                      checked={!!selectedWorkout?.coachReviewed}
                      onChange={(e) => void toggleWorkoutReviewed(e.target.checked)}
                    />
                    <span>{paceZh ? "已审阅" : "Coach reviewed"}</span>
                  </label>
                ) : clientReviewMode ? (
                  <div className="workoutReviewBanner">
                    {paceZh
                      ? "已提交 ✓ — 点动作菜单可补发视频或备注给教练。"
                      : "Submitted ✓ — use an exercise menu to send your coach a video or note."}
                  </div>
                ) : (
                  (!isClientPortal ||
                    (workoutLoggingStarted && !workoutFocusMode)) && (
                    <button
                      className="goldButton saveWorkoutButton"
                      onClick={isClientPortal ? openWorkoutFinish : saveWorkout}
                      disabled={savingWorkout}
                    >
                      {savingWorkout
                        ? t("submitting")
                        : isClientPortal
                        ? paceZh
                          ? "完成训练"
                          : "Finish Workout"
                        : t("submitWorkout")}
                    </button>
                  )
                )}

                {isClientPortal &&
                  workoutLoggingStarted &&
                  workoutFocusMode &&
                  workoutDetails.length > 0 &&
                  (() => {
                    const focusBounds = getWorkoutGroupBounds(workoutFocusIndex);
                    const isGroupedFocus = focusBounds.indexes.length > 1;
                    const roundCount = getWorkoutGroupRoundCount(focusBounds.indexes);
                    const isLastExercise =
                      focusBounds.end >= workoutDetails.length - 1;
                    const isLastRound =
                      !isGroupedFocus || workoutFocusSetRound >= roundCount;
                    const isLast = isLastExercise && isLastRound;
                    const previousIndex = Math.max(0, focusBounds.start - 1);
                    const nextIndex = Math.min(
                      workoutDetails.length - 1,
                      focusBounds.end + 1
                    );
                    const focusEx = workoutDetails[workoutFocusIndex];
                    const navIsCircuit =
                      isGroupedFocus &&
                      focusEx &&
                      parseExerciseNotes(focusEx.notes).groupType === "Circuit";
                    const focusIds = new Set(
                      focusBounds.indexes
                        .map((index: any) => workoutDetails[index]?.exerciseId)
                        .filter(Boolean)
                    );
                    const roundLogs = isGroupedFocus
                      ? setLogs.filter(
                          (log: any) =>
                            focusIds.has(log.exerciseId) &&
                            Number(log.setNumber) === workoutFocusSetRound
                        )
                      : [];
                    const focusLogged = isGroupedFocus
                      ? roundLogs.length > 0 && roundLogs.every(isSetComplete)
                      : focusEx
                      ? isExerciseFullyLogged(focusEx.exerciseId)
                      : false;
                    const scrollPlayerTop = () => {
                      window.setTimeout(() => {
                        document
                          .querySelector<HTMLElement>(
                            ".clientWorkoutPlayerModal > .modal-body"
                          )
                          ?.scrollTo({ top: 0, behavior: "smooth" });
                      }, 0);
                    };
                    return (
                      <div className="workoutFocusNav">
                        <button
                          type="button"
                          className="workoutFocusNavBtn"
                          disabled={
                            focusBounds.start === 0 && workoutFocusSetRound === 1
                          }
                          onClick={() => {
                            if (isGroupedFocus && workoutFocusSetRound > 1) {
                              setWorkoutFocusSetRound((round: any) =>
                                Math.max(1, round - 1)
                              );
                              scrollPlayerTop();
                              return;
                            }
                            goToFocusExercise(previousIndex, workoutDetails.length);
                          }}
                        >
                          <ChevronLeft size={18} />
                          {paceZh ? "上一个" : "Prev"}
                        </button>
                        <div
                          className="workoutFocusDots"
                          role="tablist"
                          aria-label={paceZh ? "动作进度" : "Exercise progress"}
                        >
                          {workoutDetails.map((ex: any, i: any) => (
                            <button
                              key={ex.id}
                              type="button"
                              className={`workoutFocusDot${
                                i === workoutFocusIndex
                                  ? " workoutFocusDotActive"
                                  : ""
                              }${
                                isExerciseFullyLogged(ex.exerciseId)
                                  ? " workoutFocusDotDone"
                                  : ""
                              }`}
                              onClick={() =>
                                goToFocusExercise(i, workoutDetails.length)
                              }
                              aria-label={`${
                                paceZh ? "动作" : "Exercise"
                              } ${i + 1}`}
                              aria-selected={i === workoutFocusIndex}
                            />
                          ))}
                        </div>
                        {!isLast ? (
                          <button
                            type="button"
                            className={`workoutFocusNavBtn workoutFocusNavBtnPrimary${
                              focusLogged ? " workoutFocusNavBtnReady" : ""
                            }`}
                            onClick={() => {
                              if (isGroupedFocus && workoutFocusSetRound < roundCount) {
                                setWorkoutFocusSetRound((round: any) =>
                                  Math.min(roundCount, round + 1)
                                );
                                scrollPlayerTop();
                                return;
                              }
                              goToFocusExercise(nextIndex, workoutDetails.length);
                            }}
                          >
                            {isGroupedFocus && workoutFocusSetRound < roundCount
                              ? navIsCircuit
                                ? paceZh
                                  ? "下一轮"
                                  : "Next round"
                                : paceZh
                                  ? "下一组"
                                  : "Next set"
                              : paceZh
                              ? "下一个动作"
                              : "Next exercise"}
                            <ChevronRight size={18} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`workoutFocusNavBtn workoutFocusNavBtnPrimary workoutFocusFinishBtn${
                              focusLogged ? " workoutFocusNavBtnReady" : ""
                            }`}
                            onClick={openWorkoutFinish}
                            disabled={savingWorkout}
                          >
                            {paceZh ? "完成训练" : "Finish Workout"}
                            <Check size={18} />
                          </button>
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>
          </div>


    </>
  );
}
