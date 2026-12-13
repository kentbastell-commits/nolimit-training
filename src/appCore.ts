// Shared core for the app: domain types, pure helpers, constants, and the
// coach-key fetch patch (module side effect). Extracted verbatim from
// App.tsx as phase A of the monolith split — no behavior changes.
import { blocksPreviewRequest, isAthletePreview } from "./athletePreviewPolicy";
import { coachingDate, coachingToday, calendarDayOffset } from "./coachingCalendar";
import { localizePrescriptionValue } from "./prescriptionDisplay";
import { athletePreviewToken, ATHLETE_SESSION_EXPIRED } from "./athleteSessionClient";
import { persistentCacheStorageKey, PERSISTENT_CACHE_PREFIX } from "./cacheScope";

export type AppMode = "Coach" | "Client";
export type Page =
  | "Clients"
  | "Teams"
  | "Library"
  | "Workouts"
  | "Digital"
  | "Tests"
  | "Check-ins"
  | "Orders"
  | "Review"
  | "Reports"
  | "Revenue"
  | "Coaches";
export type ClientTab = "Home" | "Programs" | "Overview" | "Training" | "Store" | "Coach";
export type CalendarView = "Week" | "Month" | "Full";
export type CalendarDisplayMode = CalendarView;
export type ClientProgramScheduleMode = "Month" | "Week" | "Day";
export type WorkoutPageTab =
  | "Saved Programs"
  | "Program Builder"
  | "Sessions"
  | "Forms";
export type ToastType = "success" | "error" | "info";
export type CheckInFilter = "Due" | "Recent" | "No Check-in" | "All";
export type TrackingType = "Weight" | "Time" | "Distance" | "Pace";
export type ClientBucket =
  | "All Clients"
  | "Active"
  | "Premium"
  | "Online Coaching"
  | "Paused"
  | "Needs Contact"
  | "Needs Programming"
  | "Archived";

export type Toast = {
  id: number;
  type: ToastType;
  message: string;
};

export type CoachAnalytics = {
  summary: {
    totalClients: number;
    activeClients: number;
    premiumClients: number;
    needsProgramming: number;
    needsContact: number;
    totalWorkouts: number;
    completedWorkouts: number;
    missedWorkouts: number;
    inProgressWorkouts: number;
    scheduledWorkouts: number;
    upcomingWorkouts: number;
    overdueWorkouts: number;
    completionRate: number;
  };
  attentionClients: {
    clientId: string;
    name: string;
    status: string;
    overdueWorkouts: number;
    completedWorkouts: number;
    totalWorkouts: number;
    needsProgram: boolean;
    needsContact: boolean;
  }[];
};

export type Client = {
  id: string;
  clientCode: string;
  name: string;
  coachAlias?: string;
  tagColors?: Record<string, string>;
  initials: string;
  activity: string;
  training: string;
  program: string;
  status: string;
  clientType?: string;
  primaryCoach?: string;
  secondaryCoach?: string;
  package?: string;
  subscriptionStatus?: string;
  intakeStatus?: string;
  paymentStatus?: string;
  purchasedProgramId?: string;
  accessStartDate?: string;
  accessEndDate?: string;
  source?: string;
  paymentId?: string;
  email?: string;
  phone?: string;
  coach?: string;
  notes?: string;
  notesEn?: string;
  startDate?: string;
  languagePreference?: string;
  coachQrUrl?: string;
  // Manual performance-metric overrides (per client, optional).
  masKmhOverride?: string;
  hrMaxOverride?: string;
  restingHrOverride?: string;
  zone5kPct?: string;
  zone10kPct?: string;
  zoneThresholdPct?: string;
  zoneEasyPct?: string;
  tags?: string[];
  categories?: string[];
  lastLogin?: number;
};

export type Coach = {
  recordId: string;
  coachId: string;
  name: string;
  email?: string;
  phoneWechat?: string;
  role: "Admin" | "Coach" | string;
  status: "Active" | "Inactive" | string;
  bio?: string;
  bioCn?: string;
  qrCodeUrl?: string;
  createdAt?: string;
};

export type ProductOrder = {
  recordId: string;
  orderId: string;
  clientId: string;
  clientName: string;
  email?: string;
  phone?: string;
  productType: string;
  programId: string;
  productName: string;
  amount: string;
  currency: string;
  paymentStatus: string;
  paymentReference?: string;
  referrerCode?: string;
  referralRewardsUsed?: number;
  marketingSource?: string;
  marketingMedium?: string;
  campaignCode?: string;
  partnerCode?: string;
  staffAttributionCode?: string;
  marketingAttributionCode?: string;
  paymentProvider: string;
  purchasedAt: string;
  paidAt?: string;
  accessStartDate: string;
  accessEndDate: string;
  intakeStatus: string;
  assignedCoach: string;
  intakeAssignmentId?: string;
  onboardingStatus?: string;
  fulfillmentStatus?: string;
  fulfilledAt?: string;
};

export type Program = {
  recordId: string;
  programId: string;
  programName: string;
  programNameCn?: string;
  goal: string;
  goalCn?: string;
  sport: string;
  level: string;
  durationWeeks: string;
  phase: string;
  phaseCn?: string;
  season?: string;
  sessionsPerWeek: string;
  coach: string;
  status: string;
  builtForClient?: string;
  builtForTeam?: string;
  storeCategory?: string;
  storeCategoryCn?: string;
  storeListingType?: string;
  bundleProgramIds?: string;
  productType?: string;
  // false = one-off calendar session, hidden from library pickers.
  libraryVisible?: boolean;
  sessionType?: string;
  price?: string;
  compareAtPrice?: string;
  currency?: string;
  publicStoreVisible?: boolean;
  purchaseLink?: string;
  defaultIntakeFormId?: string;
  accessLengthDays?: string;
  productStatus?: string;
  salesDescription?: string;
  salesDescriptionCn?: string;
  storeUrl?: string;
  storeDescription?: string;
  storeDescriptionCn?: string;
  productImage?: string;
  sourceOrderId?: string;
  isOrderPlaceholder?: boolean;
};

export type Workout = {
  isDraft?: boolean;
  id: string;
  assignedWorkoutId: string;
  clientId: string;
  programId: string;
  week: string;
  day: string;
  sessionName: string;
  sessionNameCn?: string;
  sessionType?: string;
  sessionGoal?: string;
  sessionGoalCn?: string;
  estimatedDuration?: string;
  intensity?: string;
  scheduledDate: string;
  // Coach-set position within a shared date; null/undefined = unordered.
  dayOrder?: number | null;
  completionStatus: string;
  coachNotes: string;
  coachNotesCn?: string;
  clientNotes: string;
  workoutLogs: string;
  sessionRpe?: string;
  sessionDuration?: string;
  sessionLoad?: string;
  sessionAvgHr?: string;
  sessionMaxHr?: string;
  coachReviewed?: boolean;
};

export type CopiedCalendarItem =
  | { action: "copy" | "cut"; type: "workout"; id: string; label: string }
  | { action: "copy" | "cut"; type: "assignment"; id: string; label: string };

export type ExerciseDetail = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn?: string;
  videoUrl?: string;
  videoUrlCn?: string;
  longVideoUrl?: string;
  category?: string;
  categoryCn?: string;
  equipment?: string;
  equipmentCn?: string;
  movementPattern?: string;
  movementPatternCn?: string;
  technicalInstructionsCn?: string;
  coachingCuesCn?: string;
  commonMistakesCn?: string;
  cueNotes?: string;
  cueNotesCn?: string;
  targetMuscles?: string[];
  order: number;
  sets: string;
  reps: string;
  tempo: string;
  rest: string;
  notes: string;
  notesCn?: string;
  sectionNameCn?: string;
  targetSource?: string;
  targetMetric?: string;
  targetPercent?: string;
  targetAdjustment?: string;
  autoTarget?: boolean;
  displayTarget?: string;
  alternateExercises?: AlternateExerciseDetail[];
};

// A coach-defined swap option for an exercise, enriched (server-side) with the
// alternate's library details so the player can fully switch to it.
export type AlternateExerciseDetail = {
  exerciseRecordId: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn?: string;
  videoUrl?: string;
  videoUrlCn?: string;
  longVideoUrl?: string;
  category?: string;
  categoryCn?: string;
  equipment?: string;
  equipmentCn?: string;
  movementPattern?: string;
  movementPatternCn?: string;
  technicalInstructionsCn?: string;
  coachingCuesCn?: string;
  commonMistakesCn?: string;
  cueNotes?: string;
  cueNotesCn?: string;
  targetMuscles?: string[];
};

export type ExerciseNoteMeta = {
  sectionName: string;
  // Optional custom hex chosen by the coach for a custom section; overrides
  // the keyword/hash palette everywhere badges render.
  sectionColor: string;
  exerciseLabel: string;
  isLabelCustom?: boolean;
  sectionNameCn?: string;
  exerciseTag?: string;
  exerciseTagCn?: string;
  labelColor?: string;
  groupType?: ProgramExercise["groupType"];
  groupName: string;
  groupMode?: "" | "AMRAP" | "EMOM";
  groupMinutes?: string;
  trackingType: TrackingType;
  trackingFields?: string[];
  isUnilateral: boolean;
  isAccessory: boolean;
  accessoryParentLabel: string;
  accessoryColor: string;
  setPrescriptions: ExerciseSetPrescription[];
  alternateExercises: ExerciseAlternate[];
  coachingNotes: string;
};

export type ExerciseSetPrescription = {
  setNumber: number;
  reps: string;
  load: string;
  percent: string;
  percentMas: string;
  // Cardio intensity method: "" = zone (%MAS), "custom" = custom %MAS,
  // "hr" = direct heart-rate target, "rpe" = direct RPE. intensityValue holds
  // the bpm (hr) or 1-10 (rpe).
  intensityMode: string;
  intensityValue: string;
  rpe: string;
  rir: string;
  // Per-set duration for holds / isometrics (e.g. "30 s"), shown when the
  // coach picks the "Time" tracking field.
  time: string;
  // Per-set distance in meters (e.g. carries, sled pushes, throws), shown
  // when the coach picks the "Distance" tracking field.
  distance: string;
  tempo: string;
  rest: string;
};

// Named running zones for the builder dropdown (percent = % MAS).
// Mirrors PACE_ZONE_DEFS so a picked zone resolves to pace + HR per client.
export const RUNNING_ZONE_OPTIONS = [
  { key: "mas", label: "MAS", percent: 100 },
  { key: "5k", label: "5K", percent: 95 },
  { key: "10k", label: "10K", percent: 91 },
  { key: "threshold", label: "Threshold", percent: 85 },
  { key: "easy", label: "Easy", percent: 70 },
];

// Attach the coach access key (if unlocked on this device) to every API call.
// The server rejects coach/admin endpoints without it once COACH_ACCESS_KEY
// is set; athlete/public endpoints ignore the header entirely.
export const nativeFetch = window.fetch.bind(window);

function sessionAwareFetch(input: RequestInfo | URL, init?: RequestInit) {
  return nativeFetch(input, init).then(async res => {
    if (res.status === 401 && new URLSearchParams(window.location.search).get("portal") === "client") {
      const data = await res.clone().json().catch(() => null);
      if (data?.code === "ATHLETE_SESSION_REQUIRED") window.dispatchEvent(new Event(ATHLETE_SESSION_EXPIRED));
    }
    return res;
  });
}

// The buyer writes this in their WeChat transfer note and the coach verifies
// the order against it. The server enforces /^NL-[2-9A-HJ-NP-Z]{4}$/ on EVERY
// paid flow, so both the store checkout and the 1:1 coaching signup must mint
// it here. The coaching page once had its own 6-character generator with no
// NL- prefix: every signup was rejected, after the buyer had already been told
// to pay. Alphabet excludes 0/O/1/I so a handwritten code can't be misread.
export function makePaymentCode() {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `NL-${code}`;
}
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  try {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const requestUrl = new URL(url, window.location.href);
    if (requestUrl.origin === window.location.origin && requestUrl.pathname.startsWith("/api/")) {
      const method = init?.method || (input instanceof Request ? input.method : "GET");
      if (blocksPreviewRequest(window.location.search, method)) {
        return Promise.resolve(new Response(JSON.stringify({ success: false, error: "Athlete preview is read-only. Return to coaching to make changes. / 运动员预览为只读模式，请返回教练模式进行修改。" }), {
          status: 403, headers: { "Content-Type": "application/json" },
        }));
      }
      if (isAthletePreview(window.location.search)) {
        const token = athletePreviewToken();
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        headers.delete("x-coach-key");
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return sessionAwareFetch(input, { ...init, headers });
      }
      const key = window.localStorage.getItem("nl_coach_key");
      if (key) {
        const headers = new Headers(
          init?.headers || (input instanceof Request ? input.headers : undefined)
        );
        headers.set("x-coach-key", key);
        return sessionAwareFetch(input, { ...init, headers });
      }
    }
  } catch {
    // fall through to the untouched request
  }
  return sessionAwareFetch(input, init);
}) as typeof fetch;

// A cardio exercise is detected by its Category (set to "Cardio" in the library),
// so it gets the running/Distance layout. Conditioning (wall balls, burpees…) is
// deliberately NOT cardio: those are rep/load-based and shouldn't default to
// Distance tracking — they get their own defaults row instead.
export function isCardioCategory(category?: string) {
  return /cardio|aerobic/i.test(String(category || ""));
}
export function isConditioningCategory(category?: string) {
  return /conditioning/i.test(String(category || ""));
}
/**
 * Should the builder treat this library exercise as cardio (time/distance
 * tracking, HR/RPE or %MAS zones instead of weight × reps)? True for the
 * Cardio/Aerobic categories, and for the steady-state machines and runs the
 * library files under "Conditioning" (Elliptical, Bike, Row/Ski Ergometer,
 * Stairmaster, Assault Bike, treadmill/track runs, swim, jump rope). The rest
 * of Conditioning (burpees, thrusters, wall balls, sled pushes, sandbag work)
 * stays sets × reps. Kent, 2026-09-19: "elliptical has no heart-rate field" —
 * it was being built as a strength exercise.
 */
export function isCardioExercise(category?: string, exerciseName?: string) {
  if (isCardioCategory(category)) return true;
  if (!isConditioningCategory(category)) return false;
  return /ellip|\bbike\b|cycl|\brow(?:er|ing)?\b|\berg\b|ergometer|\bski\b|stair|treadmill|\brun\b|\bjog|swim|assault|airdyne|jump rope|skipping|\bwalk\b/i.test(
    String(exerciseName || "")
  );
}
export function isCardioSectionName(name?: string) {
  return /cardio|conditioning|aerobic/i.test(String(name || ""));
}

// Category-aware builder defaults. Seeds sets/reps/tempo/rest when a coach adds
// a library exercise, so explosive work starts at low reps / long rest / no
// tempo, mobility starts light, etc., instead of one generic 3×8 @ 3-1-1 for
// everything. First matching row wins; coaches can always edit per exercise.
// (Cardio/Conditioning never reach this — they take the cardio branch.)
export const CATEGORY_PRESCRIPTION_DEFAULTS: Array<{
  match: RegExp;
  sets: string;
  reps: string;
  tempo: string;
  rest: string;
}> = [
  { match: /plyometric|plyo/i, sets: "3", reps: "5", tempo: "", rest: "90 sec" },
  { match: /conditioning/i, sets: "3", reps: "12", tempo: "", rest: "60 sec" },
  { match: /olympic|power/i, sets: "4", reps: "3", tempo: "", rest: "120 sec" },
  { match: /carry/i, sets: "3", reps: "40 m", tempo: "", rest: "90 sec" },
  { match: /mobility|warm/i, sets: "2", reps: "8", tempo: "", rest: "30 sec" },
  { match: /climbing/i, sets: "4", reps: "6", tempo: "", rest: "120 sec" },
  { match: /skill|drill/i, sets: "3", reps: "20 m", tempo: "", rest: "45 sec" },
  { match: /breathing/i, sets: "1", reps: "5 min", tempo: "", rest: "30 sec" },
  { match: /core/i, sets: "3", reps: "10", tempo: "", rest: "45 sec" },
  // Tempo intentionally blank everywhere (Kent 2026-07-22): prescribe a tempo
  // only when it matters, instead of a default 3-1-1 on every strength row.
  { match: /accessory/i, sets: "3", reps: "10", tempo: "", rest: "60 sec" },
  {
    match: /squat|hinge|push|pull|press/i,
    sets: "3",
    reps: "8",
    tempo: "",
    rest: "90 sec",
  },
];

type PrescriptionSource = {
  sets?: string | number;
  reps?: string;
  trackingType?: string;
  trackingFields?: string[];
  setPrescriptions?: { reps?: string; time?: string; distance?: string }[];
  coachingNotes?: string;
  notes?: string;
  isUnilateral?: boolean;
  groupType?: string;
  groupName?: string;
};

// Structured sets take precedence over legacy reps and note metadata. Keep the
// units and varying sets visible everywhere; never infer a prescription from prose.
export function exercisePrescription(ex: PrescriptionSource, zh = false) {
  const meta = parseExerciseNotes(ex.notes || ex.coachingNotes || "");
  const fields = ex.trackingFields?.length ? ex.trackingFields : meta.trackingFields || [];
  const tracking = ex.trackingType || meta.trackingType;
  const mode = fields.length
    ? fields.includes("Reps") ? "reps" : fields.includes("Time") ? "time" : fields.includes("Distance") ? "distance" : "reps"
    : tracking === "Time" ? "time" : tracking === "Distance" ? "distance" : "reps";
  const rows = ex.setPrescriptions?.length ? ex.setPrescriptions : meta.setPrescriptions || [];
  const values = rows.length
    ? rows.map(row => String(row[mode] || (mode === "reps" ? ex.reps : "") || "—").trim())
    : [String(mode === "reps" ? ex.reps || "—" : "—").trim()];
  const repeatedHolds = fields.includes("Reps") && fields.includes("Time");
  const holdTargets = rows.map(row => {
    const reps = localizePrescriptionValue(String(row.reps || "—").trim(), zh, "reps");
    const time = String(row.time || "—").trim();
    const duration = localizePrescriptionValue(time === "—" || /[a-z秒分:]/i.test(time) ? time : `${time} ${zh ? "秒" : "sec"}`, zh, "time");
    return `${reps}${zh && reps !== "—" && !/次/.test(reps) ? " 次" : ""} × ${duration}`;
  });
  const varying = repeatedHolds && holdTargets.length
    ? holdTargets.some(value => value !== holdTargets[0])
    : values.some(value => value !== values[0]);
  const unit = mode === "time" ? zh ? "秒" : "sec" : mode === "distance" ? zh ? "米" : "m" : zh ? "次" : "reps";
  const withUnit = (value: string) => localizePrescriptionValue(value === "—" || /[a-z秒米分次]/i.test(value) ? value : `${value} ${unit}`, zh, mode);
  const value = repeatedHolds && holdTargets.length
    ? varying ? holdTargets.join(" / ") : holdTargets[0]
    : varying
    ? values.every(v => v === "—" || !/[a-z秒米分次]/i.test(v)) ? `${values.join(" / ")} ${unit}` : values.map(withUnit).join(" / ")
    : withUnit(values[0]);
  const eachSide = ex.isUnilateral ?? meta.isUnilateral;
  const alreadyPerSide = /\/\s*side\b|per side|each side|每侧|\/\s*侧|／侧/i.test(value);
  const target = value + (eachSide && !alreadyPerSide ? zh ? "／侧" : "/side" : "");
  const circuit = (ex.groupType || meta.groupType) === "Circuit" && Boolean(ex.groupName || meta.groupName);
  const sets = rows.length || Number(ex.sets) || 0;
  const count = sets ? `${sets} ${circuit ? zh ? "轮" : "rounds" : zh ? "组" : "sets"}` : "";
  return { mode, target, varying, sets, summary: [count, target].filter(Boolean).join(" · ") };
}

export function glanceRepsToken(ex: PrescriptionSource, zh = false): string {
  return exercisePrescription(ex, zh).target;
}

export function categoryPrescriptionDefaults(category?: string) {
  const value = String(category || "");
  if (!value) return null;
  return (
    CATEGORY_PRESCRIPTION_DEFAULTS.find((d) => d.match.test(value)) || null
  );
}

export type ExerciseAlternate = {
  exerciseRecordId: string;
  exerciseId: string;
  exerciseName: string;
};

export type WorkoutHistoryLog = {
  assignedWorkoutId?: string;
  recordId: string;
  exerciseName: string;
  date: string;
  setNumber: string;
  prescribedReps: string;
  actualReps: string;
  actualWeight: string;
  actualTime: string;
  actualDistance: string;
  actualPace?: string;
  avgHr?: string;
  maxHr?: string;
  completed?: boolean;
  skipReason?: string;
};

export type WorkloadLog = {
  recordId: string;
  logId: string;
  dateKey: string;
  clientId: string;
  date: number;
  techAmRpe: number;
  techAmMin: number;
  techPmRpe: number;
  techPmMin: number;
  cardioRpe: number;
  cardioMin: number;
  notes: string;
};

export type ProgramReview = {
  recordId: string;
  reviewId: string;
  clientId: string;
  clientName: string;
  programId: string;
  programName: string;
  rating: number;
  quote: string;
  quoteCn?: string;
  quoteEn?: string;
  showOnStore: boolean;
  approved: boolean;
  submittedDate: string;
};

export type PortalCheckIn = {
  recordId: string;
  checkInId: string;
  clientId: string;
  submittedDate: string;
  bodyWeight: string;
  sleepHours: string;
  sleepQuality: string;
  energy: string;
  mood: string;
  stress: string;
  soreness: string;
  readinessScore: string;
  nutritionNotes: string;
  trainingNotes: string;
  wins: string;
  problemsPain: string;
  clientNotes: string;
  coachResponse: string;
  coachReviewed: boolean;
  reviewedDate: string;
  status: string;
};

export type WorkoutComment = {
  key: string;
  recordIds: string[];
  clientId: string;
  clientName: string;
  assignedWorkoutId: string;
  workoutName: string;
  exerciseNames: string[];
  date: string;
  note: string;
  noteEn?: string;
  reviewed: boolean;
};

export type LibraryExercise = {
  recordId: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn?: string;
  videoUrl: string;
  videoUrlCn?: string;
  longVideoUrl?: string;
  category?: string;
  categoryCn?: string;
  equipment?: string;
  equipmentCn?: string;
  movementPattern?: string;
  movementPatternCn?: string;
  primaryMuscles?: string;
  primaryMusclesCn?: string;
  targetMuscles?: string[];
  // Context labels (Climbing Specific / Accessory / Rehab⁄Prehab / Finger⁄Grip).
  tags?: string[];
  technicalInstructionsCn?: string;
  coachingCuesCn?: string;
  commonMistakesCn?: string;
  notes?: string;
  notesCn?: string;
  defaultMetric?: string;
  metricCategory?: string;
  usesAutoTarget?: boolean;
  status?: string;
};

export type ProgramExercise = {
  exerciseRecordId: string;
  exerciseId: string;
  exerciseName: string;
  order: number;
  sectionName: string;
  exerciseLabel: string;
  isLabelCustom?: boolean;
  sectionNameCn?: string;
  exerciseTag?: string;
  exerciseTagCn?: string;
  labelColor?: string;
  sets: string;
  reps: string;
  load: string;
  tempo: string;
  rest: string;
  coachingNotes: string;
  coachingNotesCn?: string;
  trackingType: TrackingType;
  trackingFields?: string[];
  isUnilateral: boolean;
  groupType: "Straight" | "Superset" | "Circuit";
  groupName: string;
  // Timed circuit schemes: "" = plain rounds, or AMRAP / EMOM with minutes.
  groupMode?: "" | "AMRAP" | "EMOM";
  groupMinutes?: string;
  isAccessory?: boolean;
  accessoryParentLabel?: string;
  accessoryColor?: string;
  sectionColor?: string;
  setPrescriptions?: ExerciseSetPrescription[];
  alternateExercises?: ExerciseAlternate[];
  targetSource?: string;
  targetMetric?: string;
  targetPercent?: string;
  targetAdjustment?: string;
  autoTarget?: boolean;
  displayTarget?: string;
};

export type BuilderLibraryMode = "Exercises" | "Sections";

export type ProgramSession = {
  localId: string;
  week: string;
  day: string;
  sessionName: string;
  sessionNameCn?: string;
  sessionType?: string;
  sessionGoal?: string;
  sessionGoalCn?: string;
  sessionNotes?: string;
  estimatedDuration?: string;
  intensity?: string;
  isSingleWorkout?: boolean;
  // Set when this "session" is a placed test day — links the test battery the
  // athlete takes; such sessions carry no exercises.
  testTemplateId?: string;
  exercises: ProgramExercise[];
};

export type AssignableWorkout = {
  localId: string;
  week: number;
  day: number;
  sessionName: string;
  sessionNameCn?: string;
  sessionType?: string;
  sessionGoal?: string;
  sessionGoalCn?: string;
  sessionNotes?: string;
  estimatedDuration?: string;
  intensity?: string;
  scheduledDate: string;
  // Test day → assign creates an assigned test, not an assigned workout.
  testTemplateId?: string;
};

export type Subscription = {
  id: string;
  subscriptionId: string;
  clientId: string;
  clientRecordIds: string[];
  plan: string;
  price: number;
  currency: string;
  billingCycle: string;
  startDate: string;
  nextBillingDate: string;
  status: string;
  coach: string;
  autoRenew: boolean;
  paymentId: string;
  notes: string;
};

export type Team = {
  id: string;
  name: string;
  coach: string;
  notes: string;
  focus: string;
  memberIds: string[];
  memberCount: number;
  positions: Record<string, string>;
  groups: string[];
  createdTime?: number;
};

export type SavedProgramTemplate = {
  recordId: string;
  week: number;
  day: number;
  sessionName: string;
  // Round-trips through the builder — dropping it here once meant every
  // in-place edit silently wiped Chinese session names.
  sessionNameCn?: string;
  sessionType?: string;
  sessionGoal?: string;
  sessionGoalCn?: string;
  sessionNotes?: string;
  estimatedDuration?: string;
  intensity?: string;
  isSingleWorkout?: boolean;
  // Test-day marker row: the linked test battery (no exercise fields).
  testTemplateId?: string;
  exerciseName: string;
  exerciseId: string;
  exerciseRecordId?: string;
  order: number;
  // Per-exercise prescription (lets the builder load a whole program from the
  // single /api/programTemplates call instead of one /api/workoutDetails per day).
  sets?: string;
  reps?: string;
  tempo?: string;
  rest?: string;
  notes?: string;
  notesCn?: string;
  // Per-set prescriptions from the server's set_prescriptions table (rows
  // saved before 2026-09-20 have none; the notes JSON is the fallback).
  setPrescriptions?: Array<Partial<ExerciseSetPrescription> & { setNumber?: number }>;
  targetSource?: string;
  targetMetric?: string;
  targetPercent?: string;
  targetAdjustment?: string;
  autoTarget?: boolean;
  displayTarget?: string;
};

export type SavedFormQuestion = {
  recordId?: string;
  questionId: string;
  formId: string;
  order: string;
  label: string;
  labelCn?: string;
  questionType: string;
  options?: string;
  optionsCn?: string;
  required: boolean;
  helpText?: string;
  helpTextCn?: string;
};

export type SavedFormTemplate = {
  recordId: string;
  formId: string;
  name: string;
  nameCn?: string;
  type: string;
  description: string;
  descriptionCn?: string;
  status: string;
  createdBy: string;
  createdAt: string;
  questions: SavedFormQuestion[];
};

export type SavedTestItem = {
  recordId?: string;
  testItemId: string;
  testTemplateId: string;
  order: string;
  testName: string;
  testNameCn?: string;
  metricType: string;
  unit: string;
  instructions?: string;
  instructionsCn?: string;
  createsMetric?: boolean;
  metricName?: string;
  metricUnit?: string;
  calculationMethod?: string;
  inputUnit?: string;
};

export type SavedTestTemplate = {
  recordId: string;
  testTemplateId: string;
  name: string;
  nameCn?: string;
  description: string;
  descriptionCn?: string;
  category?: string;
  status: string;
  createdAt: string;
  items: SavedTestItem[];
};

export type ContentAssignment = {
  isDraft?: boolean;
  isIntake?: boolean;
  recordId: string;
  assignmentId: string;
  assignmentType: string;
  templateId: string;
  templateName: string;
  templateNameCn?: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  assignedDate: string;
  dueDate: string;
  status: string;
};

export type ContentResponse = {
  templateName?: string;
  templateNameCn?: string;
  reviewedAt?: number | null;
  recordId: string;
  responseType: string;
  responseId: string;
  assignmentId: string;
  assignmentRecordId: string;
  templateId: string;
  itemId: string;
  label: string;
  answer: string;
  answerEn?: string;
  labelEn?: string;
  notesEn?: string;
  unit: string;
  notes?: string;
  clientId: string;
  clientName: string;
  submittedAt: string;
};

export type AthleteMetric = {
  recordId: string;
  metricId: string;
  clientId: string;
  clientName: string;
  metricType: string;
  metricName: string;
  metricValue: string;
  metricUnit: string;
  sourceType: string;
  sourceRecordId: string;
  sourceTestId: string;
  sourceTestName: string;
  calculationMethod: string;
  measuredAt: string;
  status: string;
  notes: string;
};

// Per-exercise PR/summary row from the Exercise Results table (one per exercise
// per logged workout): best weight + reps, estimated 1RM, and total volume.
export type ExerciseResult = {
  recordId: string;
  resultId: string;
  clientId: string;
  exerciseId: string;
  exerciseName: string;
  workoutId: string;
  date: string;
  bestReps: string;
  bestWeight: string;
  estimatedOneRepMax: string;
  volume: string;
};

export type ContentResponseGroup = {
  key: string;
  responseType: string;
  title: string;
  submittedAt: string;
  answers: ContentResponse[];
};

export type CalendarActionMenuState =
  | {
      kind: "item";
      x: number;
      y: number;
      item:
        | { type: "workout"; workout: Workout }
        | { type: "assignment"; assignment: ContentAssignment };
    }
  | {
      kind: "date";
      x: number;
      y: number;
      date: string;
    };

export type CalendarActionMenuPayload =
  | Omit<Extract<CalendarActionMenuState, { kind: "item" }>, "x" | "y">
  | Omit<Extract<CalendarActionMenuState, { kind: "date" }>, "x" | "y">;

export type SetLog = {
  exerciseId: string;
  // Unique id of the workout-details ROW this log belongs to. Distinguishes
  // two occurrences of the same library exercise within one workout.
  occurrenceId?: string;
  exerciseName: string;
  exerciseOrder: number;
  setNumber: number;
  side?: "Right" | "Left";
  trackingType: TrackingType;
  prescribedSets: string;
  prescribedReps: string;
  prescribedLoad: string;
  prescribedPercent: string;
  prescribedPercentMas: string;
  prescribedIntensityMode: string;
  prescribedIntensityValue: string;
  prescribedRpe: string;
  prescribedRir: string;
  prescribedTime?: string;
  prescribedDistance?: string;
  trackingFields: string[];
  actualReps: string;
  actualWeight: string;
  actualTime: string;
  actualDistance: string;
  actualRpe: string;
  actualRir: string;
  // Cardio facts the athlete copies off the watch. Pace is kept as seconds
  // per km (string, like the other actuals); heart rate in bpm.
  actualPace: string;
  avgHr: string;
  maxHr: string;
  // The athlete explicitly skipped this exercise (values cleared, saved as
  // completed=false) and, optionally, why. Optional so older drafts load.
  skipped?: boolean;
  skipReason?: string;
  // Added by the athlete beyond the coach's prescribed sets.
  extra?: boolean;
};

// Blank cardio actuals, so every SetLog constructor starts from one list.
export const EMPTY_CARDIO_ACTUALS = { actualPace: "", avgHr: "", maxHr: "" } as const;

// "4:17" (or "4.17", "257") -> 257 seconds per km; "" for anything unusable.
export function parsePaceToSecPerKm(input: string): string {
  const s = String(input || "").trim().replace(/[′’]/g, ":").replace(/[^\d:.]/g, "");
  if (!s) return "";
  const m = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (m) return String(Number(m[1]) * 60 + Number(m[2]));
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return "";
  // A bare small number is minutes (4.5 -> 4:30); a large one is already seconds.
  return String(Math.round(n < 30 ? n * 60 : n));
}

// 257 -> "4:17" for display; "" when there is nothing to show.
export function formatPaceSecPerKm(secPerKm: string | number): string {
  const n = Number(secPerKm);
  if (!Number.isFinite(n) || n <= 0) return "";
  const total = Math.round(n);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Any two of time (s), distance (m) and pace (s/km) fix the third. `edited`
// is the field the athlete just typed, so a stale value never overrides it;
// the field that is blank gets filled, and when all three are present the
// least recently typed one (`prefer`) is recomputed so they always agree.
export function reconcileCardioActuals(
  log: { actualTime: string; actualDistance: string; actualPace: string },
  edited: "actualTime" | "actualDistance" | "actualPace",
  prefer: "actualTime" | "actualDistance" | "actualPace" | "" = ""
): { actualTime: string; actualDistance: string; actualPace: string } {
  const t = Number(log.actualTime) || 0;
  const d = Number(log.actualDistance) || 0;
  const p = Number(log.actualPace) || 0;
  const out = { actualTime: log.actualTime, actualDistance: log.actualDistance, actualPace: log.actualPace };
  const fill = (field: "actualTime" | "actualDistance" | "actualPace") => {
    if (field === "actualPace" && t > 0 && d > 0) out.actualPace = String(Math.round((t / d) * 1000));
    if (field === "actualDistance" && t > 0 && p > 0) out.actualDistance = String(Math.round((t / p) * 1000));
    if (field === "actualTime" && d > 0 && p > 0) out.actualTime = String(Math.round((d / 1000) * p));
  };
  const blank = (["actualTime", "actualDistance", "actualPace"] as const).filter((f) => !(Number(log[f]) > 0));
  if (blank.length === 1) fill(blank[0]);
  else if (blank.length === 0) {
    const target = prefer && prefer !== edited ? prefer : edited === "actualPace" ? "actualDistance" : "actualPace";
    fill(target);
  }
  return out;
}

// Convert a YouTube watch/short/embed/youtu.be link to an embeddable URL.
export function toYoutubeEmbed(url: string): string {
  const match = String(url || "").match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/
  );
  return match ? `https://www.youtube.com/embed/${match[1]}` : "";
}

// Derive a thumbnail image URL from a video link (currently YouTube). Returns
// "" when none can be derived, so callers fall back to initials.
export function videoThumbnail(url: string): string {
  const match = String(url || "").match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/
  );
  return match ? `https://img.youtube.com/vi/${match[1]}/mqdefault.jpg` : "";
}

// Slug for color-coding exercise categories in the library (e.g. "Olympic/Power"
// -> "cat-olympic-power"). Pairs with the .cat-* rules in App.css.
export function categorySlug(category?: string): string {
  const slug = String(category || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `cat-${slug}` : "";
}

// Deterministic chip colors for group/position/category labels so the same
// label is always the same color across teams and profiles.
export const GROUP_LABEL_COLORS = [
  { bg: "#e8f0ff", fg: "#1f5fd6", bd: "#bcd3ff" },
  { bg: "#fdeaee", fg: "#a32f3e", bd: "#f3c5cd" },
  { bg: "#e9f6ee", fg: "#237a30", bd: "#c2e6cd" },
  { bg: "#f3ecfb", fg: "#6a2f9e", bd: "#dcc8f0" },
  { bg: "#fdf0e1", fg: "#9a6a12", bd: "#f0d8b4" },
  { bg: "#e6f6f7", fg: "#0c7382", bd: "#bfe6ea" },
  { bg: "#ecedf6", fg: "#3a4a8a", bd: "#d0d4ea" },
  { bg: "#fbe9f6", fg: "#97287f", bd: "#f1c6e4" },
];
export function labelColor(label: string): { bg: string; fg: string; bd: string } {
  let hash = 0;
  const s = String(label || "");
  for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return GROUP_LABEL_COLORS[Math.abs(hash) % GROUP_LABEL_COLORS.length];
}

// 2026-08-06 taxonomy reorg — four clean axes, fixed lists only (the old
// dropdowns self-polluted with every historical value/typo):
//   PATTERN = how the body moves; TYPE (stored in `category`) = why it's
//   programmed; TAGS = context; muscles = the anatomy diagram alone.
export const MOVEMENT_PATTERN_OPTIONS = [
  "Squat",
  "Hinge",
  "Lunge",
  "Horizontal Push",
  "Vertical Push",
  "Horizontal Pull",
  "Vertical Pull",
  "Carry",
  "Jump",
  "Rotation/Anti-Rotation",
  "Locomotion",
];

// TYPE — stored in the `category` column; label shown in the editor is "Type".
export const CATEGORY_OPTIONS = [
  "Strength",
  "Power",
  "Plyometric",
  "Conditioning",
  "Core",
  "Mobility",
  "Skill/Drill",
  "Test",
  "Breathing",
];

export const EXERCISE_TAG_OPTIONS = [
  "Climbing Specific",
  "Accessory",
  "Rehab/Prehab",
  "Finger/Grip",
];

// Canonical equipment list = the keys of EQUIPMENT_ZH (single source with the
// Chinese labels; adding equipment means adding it THERE so zh never lags).

// Self-hosted uploads are served through the CDN media domain on the WEB
// (edge-cached across mainland China). The mini program keeps direct URLs
// until its WeChat request-domain whitelist gains media.trainnolimit.cn.
export function toMediaCdnUrl(url = ""): string {
  return String(url || "").replace(
    /^https?:\/\/(?:www\.)?trainnolimit\.(?:cn|com)\/uploads\//i,
    "https://media.trainnolimit.cn/uploads/"
  );
}

// A URL the browser's <video> element can play directly — these must NEVER
// go into an iframe (mobile Chrome/Safari interrupt or download instead).
export function isDirectMediaUrl(url = ""): boolean {
  return /\.(mp4|m4v|mov|webm)([?#]|$)/i.test(String(url || ""));
}

// Poster frame for a self-hosted video (optimizeVideos.sh emits
// /uploads/thumbs/<name>.jpg for every upload). Empty for external URLs.
export function uploadThumbUrl(videoUrl = ""): string {
  const m = String(videoUrl || "").match(
    /^https?:\/\/(?:www\.)?(?:media\.)?trainnolimit\.(?:cn|com)\/uploads\/([^/?#]+)\.(?:mov|mp4|m4v|webm)(?:[?#]|$)/i
  );
  return m ? `https://media.trainnolimit.cn/uploads/thumbs/${m[1]}.jpg` : "";
}

export const normalizeDate = coachingDate;

export function normalizeLookupText(value?: string) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, " ")
    .trim();
}

export function lookupTextMatches(source?: string, target?: string) {
  const normalizedSource = normalizeLookupText(source);
  const normalizedTarget = normalizeLookupText(target);

  return Boolean(
    normalizedSource &&
      normalizedTarget &&
      (normalizedSource === normalizedTarget ||
        normalizedSource.includes(normalizedTarget) ||
        normalizedTarget.includes(normalizedSource))
  );
}

// Run async work over a list with a concurrency cap (parallel but bounded, so
// big saves don't fire dozens of Feishu requests at once).
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
}

export function makeExerciseLabel(index: number) {
  const groupIndex = Math.floor(index / 4);
  const letter = String.fromCharCode(65 + Math.min(groupIndex, 25));
  const number = (index % 4) + 1;

  return `${letter}${number}`;
}

export function parseExerciseNotes(notes = ""): ExerciseNoteMeta {
  const lines = notes.split(/\r?\n/);
  const meta: ExerciseNoteMeta = {
    sectionName: "",
    sectionColor: "",
    exerciseLabel: "",
    isLabelCustom: false,
    groupName: "",
    trackingType: "Weight",
    isUnilateral: false,
    isAccessory: false,
    accessoryParentLabel: "",
    accessoryColor: "Green",
    setPrescriptions: [],
    alternateExercises: [],
    coachingNotes: "",
  };
  const remainingLines: string[] = [];

  lines.forEach((line) => {
    const trimmed = line.trim();
    const match = trimmed.match(
      /^(Section|Section Color|Section Name CN|Exercise Tag|Exercise Tag CN|Label Color|Label|Label Mode|Superset|Circuit|Circuit Mode|Circuit Minutes|Tracking|Fields|Unilateral|Accessory|Accessory Parent|Accessory Color|Set Prescriptions|Alternate Exercises):\s*(.+)$/i
    );

    if (!match) {
      remainingLines.push(line);
      return;
    }

    const key = match[1].toLowerCase();
    const value = match[2].trim();

    if (key === "section") meta.sectionName = value;
    if (key === "section color") meta.sectionColor = value;
    if (key === "section name cn") meta.sectionNameCn = value;
    if (key === "exercise tag") meta.exerciseTag = value.slice(0, 40);
    if (key === "exercise tag cn") meta.exerciseTagCn = value.slice(0, 40);
    if (key === "label color" && /^#[0-9a-f]{6}$/i.test(value)) meta.labelColor = value;
    if (key === "label") meta.exerciseLabel = value;
    if (key === "label mode") meta.isLabelCustom = value.toLowerCase() === "custom";
    if (key === "tracking") {
      const clean = value.toLowerCase();
      if (clean.includes("time")) meta.trackingType = "Time";
      else if (clean.includes("distance")) meta.trackingType = "Distance";
      else meta.trackingType = "Weight";
    }
    if (key === "fields") {
      meta.trackingFields = value
        .split(",")
        .map((field) => field.trim())
        .filter(Boolean);
    }
    if (key === "unilateral") {
      meta.isUnilateral = /^(yes|true|1|y)$/i.test(value);
    }
    if (key === "accessory") {
      meta.isAccessory = /^(yes|true|1|y)$/i.test(value);
    }
    if (key === "accessory parent") meta.accessoryParentLabel = value;
    if (key === "accessory color") meta.accessoryColor = value;
    if (key === "set prescriptions") {
      try {
        const parsedSets = JSON.parse(value);
        if (Array.isArray(parsedSets)) {
          meta.setPrescriptions = parsedSets
            .map((set, index) => ({
              setNumber: Number(set?.setNumber) || index + 1,
              reps: String(set?.reps || ""),
              load: String(set?.load || ""),
              percent: String(set?.percent || ""),
              percentMas: String(set?.percentMas || ""),
              intensityMode: String(set?.intensityMode || ""),
              intensityValue: String(set?.intensityValue || ""),
              rpe: String(set?.rpe || ""),
              rir: String(set?.rir || ""),
              time: String(set?.time || ""),
              distance: String(set?.distance || ""),
              tempo: String(set?.tempo || ""),
              rest: String(set?.rest || ""),
            }))
            .filter((set) => set.setNumber > 0);
        }
      } catch {
        remainingLines.push(line);
      }
    }
    if (key === "alternate exercises") {
      try {
        const parsedAlternates = JSON.parse(value);
        if (Array.isArray(parsedAlternates)) {
          meta.alternateExercises = parsedAlternates
            .map((alternate) => ({
              exerciseRecordId: String(alternate?.exerciseRecordId || ""),
              exerciseId: String(alternate?.exerciseId || ""),
              exerciseName: String(alternate?.exerciseName || ""),
            }))
            .filter(
              (alternate) => alternate.exerciseName || alternate.exerciseId
            );
        }
      } catch {
        remainingLines.push(line);
      }
    }
    if (key === "superset" || key === "circuit") {
      meta.groupType = key === "superset" ? "Superset" : "Circuit";
      meta.groupName = value;
    }
    if (key === "circuit mode") {
      const mode = value.trim().toUpperCase();
      if (mode === "AMRAP" || mode === "EMOM") meta.groupMode = mode;
    }
    if (key === "circuit minutes") meta.groupMinutes = value.trim();
  });

  meta.coachingNotes = remainingLines.join("\n").trim();

  return meta;
}

// The English note is parsed cleanly by parseExerciseNotes, but a localized
// note (notesCn) often has the same metadata block baked in as a translation
// ("跟踪指标：重量", "辅助主动作：B1", "组数说明：[{…}]"). The Chinese labels vary
// between translations, so instead of matching exact labels we drop any line
// that looks like a "field：value" metadata line — leaving just the coaching
// description.
export const EN_META_LINE =
  /^\s*(?:Section|Section Color|Label|Label Mode|Superset|Circuit|Circuit Mode|Circuit Minutes|Tracking|Fields|Unilateral|Accessory|Accessory Parent|Accessory Color|Set Prescriptions|Alternate Exercises)\s*[:：]/i;
// A short CJK field label (1-12 ideographs/digits) immediately followed by a
// colon. Real descriptions have punctuation (，。) before any colon, so they
// stay intact.
// Match actual metadata keys, not arbitrary Chinese headings. "第1组：..."
// and "动作执行：..." are athlete instructions and must remain visible.
export const CN_META_LINE = /^\s*(?:板块|部分|区块|章节|训练板块|区段|板块颜色|区块颜色|标签|标签模式|超级组|超组|循环|循环模式|循环分钟|循环时长|追踪|追踪项|追踪类型|追踪指标|跟踪|跟踪项|跟踪类型|跟踪指标|记录类型|字段|单侧|单侧训练|单侧动作|辅助|辅助动作|辅具|辅助父项|辅助父动作|附件父项|辅助颜色|辅具颜色|组次规划|组次处方|每组处方|组处方|组数|替代动作|备选动作|目标来源|目标指标|目标百分比|目标调整|自动目标|显示目标)\s*[:：]/;
export const META_JSON_FRAGMENT =
  /^\s*[[\]{}]|"(?:setNumber|reps|load|percent|percentMas|intensityMode|intensityValue|rpe|rir|time|tempo|rest|exerciseRecordId|exerciseId|exerciseName)"\s*:/;

// Render-time zh labels for the fixed exercise vocabularies (#7: translate
// the DISPLAYED text only — the stored EN values never change). Postgres has
// no CN columns for equipment/movement pattern, so a map keeps every current
// AND future exercise consistent with zero data migration.
export const EQUIPMENT_ZH: Record<string, string> = {
  "Agility Ladder": "敏捷梯",
  "Air Bike": "风阻单车",
  "Back Extension Bench": "罗马椅",
  Bands: "弹力带",
  Bar: "横杆",
  Barbell: "杠铃",
  Bench: "卧推凳",
  "Battle Rope": "战绳",
  Bike: "单车",
  Bodyweight: "徒手",
  Box: "跳箱",
  Cable: "绳索",
  "Campus Board": "Campus板",
  Cones: "标志锥",
  Dumbbell: "哑铃",
  "EZ Bar": "曲杆",
  Elliptical: "椭圆机",
  Hangboard: "指力板",
  Hurdles: "跨栏架",
  "Jump Rope": "跳绳",
  Kettlebell: "壶铃",
  Landmine: "地雷架",
  Machine: "器械",
  "Medicine Ball": "药球",
  "Pinch Block": "捏力块",
  Plate: "杠铃片",
  Pool: "泳池",
  "Pull-Up Bar": "单杠",
  Rings: "吊环",
  "Row Ergometer": "划船机",
  "Run - Track, Outdoor": "跑道/户外",
  Sandbag: "沙袋",
  "Ski Ergometer": "滑雪机",
  Sled: "雪橇",
  "Smith Machine": "史密斯机",
  "Stability Ball": "瑞士球",
  Stairmaster: "爬楼机",
  "Trap Bar": "六角杠",
  Treadmill: "跑步机",
  Wall: "墙面",
};

// Multi-equipment values are comma-separated ("Dumbbell, Kettlebell") —
// except "Run - Track, Outdoor", which contains a literal comma and must be
// looked up whole before splitting.
export function equipmentLabelZh(equipment = ""): string {
  const raw = String(equipment).trim();
  if (!raw) return "";
  if (EQUIPMENT_ZH[raw]) return EQUIPMENT_ZH[raw];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => EQUIPMENT_ZH[part] || part)
    .join("/");
}

export const MOVEMENT_PATTERN_ZH: Record<string, string> = {
  "Anti-Rotation": "抗旋转",
  Carry: "负重行走",
  "Carry / Loaded Carry": "负重行走",
  Core: "核心",
  "Core / Anti-Rotation": "核心/抗旋转",
  Flexibility: "柔韧性",
  Hinge: "髋铰链",
  "Horizontal Pull": "水平拉",
  "Horizontal Push": "水平推",
  Jump: "跳跃",
  Locomotion: "移动",
  Lunge: "弓步",
  "Rotation/Anti-Rotation": "旋转/抗旋转",
  Squat: "深蹲",
  "Vertical Pull": "垂直拉",
  "Vertical Push": "垂直推",
  "Locomotion / Cardio": "移动/有氧",
  "Lower Body Hinge": "下肢铰链",
  "Lower Body Lunge": "下肢弓步",
  "Lower Body Squat": "下肢深蹲",
  Mobility: "活动度",
  "Mobility / Flexibility": "活动度/柔韧性",
  "Olympic / Power": "奥林匹克举重/爆发力",
  Plyometric: "增强式",
  Power: "爆发力",
  "Upper Body Horizontal Pull": "上肢水平拉",
  "Upper Body Horizontal Push": "上肢水平推",
  "Upper Body Vertical Pull": "上肢垂直拉",
  "Upper Body Vertical Push": "上肢垂直推",
};

export function stripLocalizedExerciseMeta(note = ""): string {
  return note
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (EN_META_LINE.test(trimmed)) return false;
      if (CN_META_LINE.test(trimmed)) return false;
      if (META_JSON_FRAGMENT.test(trimmed)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

export function composeExerciseNotes(
  notes: string,
  trackingType: TrackingType,
  isUnilateral: boolean,
  existingNotes?: string
) {
  const parsed = parseExerciseNotes(notes);
  const cleanNotes = parsed.coachingNotes.trim();
  const defaults = parseExerciseNotes(existingNotes ?? notes);

  return [
    `Tracking: ${trackingType}`,
    `Unilateral: ${isUnilateral ? "Yes" : "No"}`,
    ...(defaults.setPrescriptions.length ? [
      ...(defaults.trackingFields?.length ? [`Fields: ${defaults.trackingFields.join(", ")}`] : []),
      `Set Prescriptions: ${JSON.stringify(defaults.setPrescriptions)}`,
    ] : []),
    cleanNotes,
  ]
    .filter(Boolean)
    .join("\n");
}

// Strength tracking fields the coach can customize (max 3). Cardio keeps its
// own Time/Distance/Pace layout and is unaffected by this. "Time" is for
// holds/isometrics — a per-set duration alongside (or instead of) reps.
export const STRENGTH_TRACKING_FIELDS = ["Weight", "Reps", "Time", "Distance", "RPE", "RIR"] as const;

export function effectiveTrackingFields(
  trackingType: TrackingType,
  trackingFields?: string[]
): string[] {
  // Explicit Time fields denote a hold prescription, not a cardio interval.
  // Legacy cardio without them keeps its dedicated interval/HR controls.
  if (trackingType !== "Weight" && !(trackingType === "Time" && trackingFields?.includes("Time"))) return [];
  const picked = (trackingFields || []).filter((f) =>
    (STRENGTH_TRACKING_FIELDS as readonly string[]).includes(f)
  );
  return picked.length ? picked.slice(0, 3) : ["Weight", "Reps"];
}

export function toggleExerciseTrackingField(exercise: ProgramExercise, field: string): ProgramExercise {
  if (!(STRENGTH_TRACKING_FIELDS as readonly string[]).includes(field)) return exercise;
  const configured = effectiveTrackingFields(exercise.trackingType, exercise.trackingFields);
  const active = configured.length ? configured : ["Time"];
  if (active.includes(field) ? active.length === 1 : active.length >= 3) return exercise;
  const next = active.includes(field) ? active.filter(f => f !== field) : [...active, field];
  const legacyInterval = exercise.trackingType === "Time" && !configured.length;
  const migrate = (raw: string) => raw && !/[a-z秒分:]/i.test(raw) ? `${raw} min` : raw;
  return {
    ...exercise,
    trackingType: "Weight",
    trackingFields: next,
    reps: legacyInterval ? "" : exercise.reps,
    setPrescriptions: exercise.setPrescriptions?.map(set => legacyInterval && !set.time
      ? { ...set, time: migrate(set.reps || exercise.reps || ""), reps: "" }
      : set),
  };
}

export type ExerciseCueSection = {
  title: string;
  lines: string[];
};

export function parseExerciseCueSections(notes = ""): ExerciseCueSection[] {
  const meta = parseExerciseNotes(notes);
  const cleanNotes = meta.coachingNotes.trim();

  if (!cleanNotes) return [];

  const sections: ExerciseCueSection[] = [];
  let currentSection: ExerciseCueSection | null = null;

  cleanNotes.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const headingMatch = trimmed.match(/^([^:：]{2,35})[:：]\s*(.*)$/);

    if (headingMatch) {
      currentSection = {
        title: headingMatch[1].trim(),
        lines: headingMatch[2].trim() ? [headingMatch[2].trim()] : [],
      };
      sections.push(currentSection);
      return;
    }

    const cleanLine = trimmed.replace(/^[-*•]\s*/, "");

    if (!currentSection) {
      currentSection = { title: "Coaching Notes", lines: [] };
      sections.push(currentSection);
    }

    currentSection.lines.push(cleanLine);
  });

  return sections.filter((section) => section.lines.length > 0);
}

export function buildExerciseCueDraft(
  exercise: {
    exerciseName: string;
    category?: string;
    equipment?: string;
    movementPattern?: string;
    trackingType: TrackingType;
    isUnilateral: boolean;
  }
) {
  const name = exercise.exerciseName.trim() || "Exercise";
  const category = String(exercise.category || "").trim() || "General";
  const equipment =
    String(exercise.equipment || "").trim() || "Bodyweight or available equipment";
  const pattern =
    String(exercise.movementPattern || "").trim() || "General movement";
  const limbNote = exercise.isUnilateral
    ? "Track left and right sides separately when logging."
    : "Track both sides together unless the coach notes otherwise.";

  return [
    `Technical Cues:`,
    `- Start ${name} with a controlled setup and clear body position before every rep.`,
    `- Keep the movement smooth and repeatable; prioritize quality before load or speed.`,
    `- Use the assigned ${exercise.trackingType.toLowerCase()} target and stop the set if form breaks down.`,
    ``,
    `Setup:`,
    `- Equipment: ${equipment}.`,
    `- Category: ${category}. Movement pattern: ${pattern}.`,
    `- Brace before initiating the rep and keep the working joints aligned.`,
    ``,
    `Execution:`,
    `- Move through the intended range of motion with control.`,
    `- Match the prescribed tempo and avoid rushing the hardest part of the movement.`,
    `- ${limbNote}`,
    ``,
    `Common Mistakes:`,
    `- Losing position to complete extra reps.`,
    `- Moving too quickly and missing the intended training effect.`,
    `- Changing range of motion from rep to rep.`,
    ``,
    `Safety Notes:`,
    `- Stop if sharp pain, numbness, or unusual symptoms appear.`,
    `- Reduce load, range, or speed if the client cannot keep stable positions.`,
    ``,
    `Regression:`,
    `- Use a simpler variation, lighter load, shorter range, or slower pace.`,
    ``,
    `Progression:`,
    `- Increase load, range, tempo demand, volume, or complexity only after consistent quality reps.`,
    ``,
    `Client Instructions:`,
    `Focus on clean reps and steady control. Follow the prescribed ${exercise.trackingType.toLowerCase()} target, record your result, and leave a note if anything felt painful or unclear.`,
  ].join("\n");
}

export function buildExerciseAiPrompt(
  exercise: {
    exerciseName: string;
    category?: string;
    equipment?: string;
    movementPattern?: string;
    trackingType: TrackingType;
    isUnilateral: boolean;
  }
) {
  return [
    "You are a professional strength and conditioning coach writing exercise instructions for climbers and general fitness clients.",
    "",
    "Create concise, practical technical coaching cues for a mobile training app. Use clear coaching language, not academic language. Prioritize safety, body position, breathing/bracing, tempo control, and common mistakes.",
    "",
    `Exercise Name: ${exercise.exerciseName || "Exercise"}`,
    `Category: ${exercise.category || "General"}`,
    `Equipment: ${exercise.equipment || "Not specified"}`,
    `Movement Pattern: ${exercise.movementPattern || "Not specified"}`,
    `Tracking Type: ${exercise.trackingType}`,
    `Unilateral/Bilateral: ${exercise.isUnilateral ? "Unilateral" : "Bilateral"}`,
    "",
    "Return exactly this structure:",
    "Technical Cues:",
    "-",
    "-",
    "-",
    "",
    "Setup:",
    "-",
    "-",
    "",
    "Execution:",
    "-",
    "-",
    "-",
    "",
    "Common Mistakes:",
    "-",
    "-",
    "",
    "Safety Notes:",
    "-",
    "",
    "Regression:",
    "-",
    "",
    "Progression:",
    "-",
    "",
    "Client Instructions:",
    "A short 2-3 sentence version for the client.",
    "",
    "Chinese Version:",
    "Translate all sections into professional Simplified Chinese fitness terminology. Keep it natural for Chinese athletes, not literal translation.",
  ].join("\n");
}

export function dateToInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export type SimpleTaskStatus = "Scheduled" | "Completed" | "Missed";

export function normalizeTaskStatus(status?: string): SimpleTaskStatus {
  const clean = String(status || "").toLowerCase();

  if (clean.includes("complete")) return "Completed";
  if (clean.includes("miss")) return "Missed";

  return "Scheduled";
}

export function isPastCalendarDate(dateString?: string) {
  const date = normalizeDate(String(dateString || ""));

  return Boolean(date) && date < coachingToday();
}

export function getDisplayTaskStatus(
  status?: string,
  scheduledDate?: string
): SimpleTaskStatus {
  const normalized = normalizeTaskStatus(status);

  if (normalized === "Scheduled" && isPastCalendarDate(scheduledDate)) {
    return "Missed";
  }

  return normalized;
}

export function addDays(dateString: string, days: number) {
  return calendarDayOffset(dateString, days);
}

export function addMonths(dateString: string, months: number) {
  const date = new Date(dateString + "T00:00:00");
  date.setMonth(date.getMonth() + months);
  return dateToInputValue(date);
}

export function getMondayStart(dateString: string) {
  const date = new Date(dateString + "T00:00:00");
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offset);
  return dateToInputValue(date);
}

export function getMonthDates(dateString: string) {
  const date = new Date(dateString + "T00:00:00");
  const year = date.getFullYear();
  const month = date.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return Array.from({ length: daysInMonth }, (_, index) =>
    dateToInputValue(new Date(year, month, index + 1))
  );
}

export function getMonthCalendarDates(dateString: string) {
  const monthDates = getMonthDates(dateString);
  const firstDate = new Date(`${monthDates[0]}T00:00:00`);
  const firstDay = firstDate.getDay();
  const leadingBlankCount = firstDay === 0 ? 6 : firstDay - 1;
  const cells: Array<string | null> = [
    ...Array.from({ length: leadingBlankCount }, () => null),
    ...monthDates,
  ];
  const trailingBlankCount = (7 - (cells.length % 7)) % 7;

  return [
    ...cells,
    ...Array.from({ length: trailingBlankCount }, () => null),
  ];
}

export function formatCalendarLabel(dateString: string, locale = "en-US") {
  return new Date(dateString + "T00:00:00").toLocaleDateString(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatMonthTitle(dateString: string, locale = "en-US") {
  return new Date(dateString + "T00:00:00").toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
}

export function formatWeekStripLabel(dateString: string, locale = "en-US") {
  const date = new Date(dateString + "T00:00:00");

  return {
    weekday: date.toLocaleDateString(locale, { weekday: "short" }),
    day: date.toLocaleDateString(locale, { day: "numeric" }),
  };
}

export function formatCalendarRangeLabel(
  view: CalendarView,
  anchorDate: string,
  locale = "en-US"
) {
  if (view === "Week") {
    const weekStart = getMondayStart(anchorDate);

    return `${formatCalendarLabel(weekStart, locale)} - ${formatCalendarLabel(
      addDays(weekStart, 6),
      locale
    )}`;
  }

  return new Date(anchorDate + "T00:00:00").toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
}

export function getStatusClass(status: string) {
  const clean = normalizeTaskStatus(status);

  if (clean === "Completed") return "completedWorkout";
  if (clean === "Missed") return "missedWorkout";

  return "scheduledWorkout";
}

export function getSessionTypeClass(sessionType = "") {
  const clean = String(sessionType || "").toLowerCase();

  if (clean.includes("cardio") || clean.includes("conditioning")) {
    return "sessionTypeCardio";
  }
  if (clean.includes("mobility") || clean.includes("recovery")) {
    return "sessionTypeMobility";
  }
  if (clean.includes("test")) return "sessionTypeTest";
  if (clean.includes("skill") || clean.includes("climbing")) {
    return "sessionTypeSkill";
  }
  if (clean.includes("hybrid")) return "sessionTypeHybrid";

  return "sessionTypeStrength";
}

// Color coding by TASK TYPE (not per session). Strength/power work shares one
// light-gunmetal color; cardio = electric blue; mobility/skill get their own
// hues. "test" in a workout NAME is NOT a category — only physical-test
// assignments are red (see getAssignmentColorClass). The default "Strength"
// sessionType is ignored as noise so a workout named "Cardio" stays cardio.
export function getWorkoutColorClass(workoutName = "", sessionType = "") {
  const type = String(sessionType || "").toLowerCase().trim();
  const haystack = `${workoutName || ""} ${
    type === "strength" ? "" : type
  }`.toLowerCase();
  if (
    haystack.includes("mobility") ||
    haystack.includes("recovery") ||
    haystack.includes("stretch") ||
    haystack.includes("yoga") ||
    haystack.includes("flexibility")
  ) {
    return "wcol-mobility";
  }
  if (
    haystack.includes("skill") ||
    haystack.includes("climb") ||
    haystack.includes("technique")
  ) {
    return "wcol-skill";
  }
  // Explicit strength/power wins over any "run" in the same name
  // (e.g. "Run Test + Strength" is a strength session).
  if (
    haystack.includes("strength") ||
    haystack.includes("power") ||
    haystack.includes("hypertrophy") ||
    haystack.includes("lift")
  ) {
    return "wcol-strength";
  }
  if (
    haystack.includes("cardio") ||
    haystack.includes("conditioning") ||
    haystack.includes("run") ||
    haystack.includes("treadmill") ||
    haystack.includes("erg") ||
    haystack.includes("bike") ||
    haystack.includes("row") ||
    haystack.includes("interval") ||
    haystack.includes("tempo") ||
    haystack.includes("threshold") ||
    haystack.includes("zone") ||
    haystack.includes("aerobic") ||
    haystack.includes("hyrox") ||
    haystack.includes("engine") ||
    haystack.includes("hiit") ||
    haystack.includes("metcon") ||
    haystack.includes("sprint") ||
    haystack.includes("swim") ||
    haystack.includes("jog") ||
    haystack.includes("amrap") ||
    haystack.includes("emom")
  ) {
    return "wcol-cardio";
  }
  // Push, Pull, Full Body, etc. — default to strength/power.
  return "wcol-strength";
}

export function getAssignmentColorClass(assignmentType = "") {
  return String(assignmentType || "").toLowerCase().includes("test")
    ? "wcol-test"
    : "wcol-purple";
}

// Coach role → human label. The stored value stays "Admin" (it gates the
// manage-coaches permission and the admins count/filter via === "Admin"); this
// only changes what the coach's TYPE reads as in the UI.
export function coachRoleLabel(role?: string) {
  return role === "Admin" ? "Head Coach" : role || "Coach";
}

export function languagePreferenceToCode(language?: string) {
  const clean = String(language || "").toLowerCase();

  return clean.includes("中文") ||
    clean.includes("chinese") ||
    clean.includes("mandarin")
    ? "zh"
    : "en";
}

export const DATA_CACHE_MS = 5 * 60 * 1000;
export { PERSISTENT_CACHE_PREFIX };

export type CachedData<T> = {
  data: T;
  timestamp: number;
};

export const CACHE_KEYS = {
  // Bumped v1->v2: a stale locally-cached clients list (older objects without a
  // clientCode) made clientLabel fall back to showing the raw code (e.g.
  // "CL-0002") instead of the name on the Review page. Bumping the key forces a
  // one-time fresh re-fetch so every browser gets clientCode-bearing objects.
  // Bumped again for the 2026-07-21 Postgres cutover: pre-migration caches
  // hold Feishu record ids ("rec...") that no pg endpoint can resolve —
  // fresh keys force every browser onto business-code-shaped rows.
  clients: "clients:coach:v4",
  portalClient: (code: string) => `clients:portal:v4:${code}`,
  exercises: "exercises:v2",
  productOrders: "product-orders:v2",
  programs: "programs:v2",
  formTemplates: "form-templates:v2",
  testTemplates: "test-templates:v2",
  clientWorkouts: (clientCode: string) => `client-workouts:${clientCode}:v2`,
};

export function isFreshCache(timestamp: number) {
  return Date.now() - timestamp < DATA_CACHE_MS;
}

export function readPersistentCache<T>(key: string): CachedData<T> | null {
  if (typeof window === "undefined") return null;

  try {
    const rawCache = window.localStorage.getItem(persistentCacheStorageKey(key));
    if (!rawCache) return null;

    const parsedCache = JSON.parse(rawCache) as CachedData<T>;
    if (!parsedCache || !isFreshCache(parsedCache.timestamp)) {
      window.localStorage.removeItem(persistentCacheStorageKey(key));
      return null;
    }

    return parsedCache;
  } catch {
    return null;
  }
}

export function writePersistentCache<T>(key: string, data: T) {
  if (typeof window === "undefined") return;

  // Never persist an empty list: a transient empty API response would otherwise
  // be cached in the browser and keep showing "no data" across reloads (looks
  // like data loss). Skipping it just makes the next load re-fetch.
  if (Array.isArray(data) && data.length === 0) return;

  try {
    window.localStorage.setItem(
      persistentCacheStorageKey(key),
      JSON.stringify({ data, timestamp: Date.now() })
    );
  } catch {
    // Local storage can be unavailable in private mode or when quota is full.
  }
}

export function clearPersistentCache(key: string) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(persistentCacheStorageKey(key));
  } catch {
    // Ignore storage cleanup failures.
  }
}

/**
 * Merge the builder's live draft into the committed session list. Identity is
 * the session's localId when it has one; otherwise its calendar SLOT
 * (week + day — the grid holds one session per cell), and in single-workout
 * mode the one and only session. Matching by localId alone appended a second
 * copy of the same day whenever the draft had lost its id (day reopened after
 * "Save Day", editor re-entered), and one save then wrote both copies —
 * PR-4418 "Accessory" shipped every exercise twice (2026-09-19).
 */
export function upsertProgramSession(
  list: ProgramSession[],
  session: ProgramSession,
  singleWorkoutMode = false
): ProgramSession[] {
  const byId = list.findIndex((s) => s.localId === session.localId);
  const sameSlot = (s: ProgramSession) =>
    String(s.week) === String(session.week) && String(s.day) === String(session.day) && !s.testTemplateId;
  const index =
    byId >= 0 ? byId : singleWorkoutMode && list.length > 0 ? 0 : list.findIndex(sameSlot);
  if (index < 0) return [...list, session];
  return list.map((s, i) => (i === index ? { ...session, localId: s.localId || session.localId } : s));
}
