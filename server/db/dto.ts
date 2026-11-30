// Data-transfer shapes returned by the repository layer. These match what the
// API handlers already return, so the frontend is unaffected by the backend
// swap. Backend implementations (Feishu / Postgres) both produce these.

export type ExerciseDTO = {
  recordId: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn: string;
  videoUrl: string;
  videoUrlCn: string;
  longVideoUrl: string;
  category: string;
  categoryCn: string;
  equipment: string;
  equipmentCn: string;
  movementPattern: string;
  movementPatternCn: string;
  primaryMuscles: string;
  primaryMusclesCn: string;
  targetMuscles: string[];
  // Context labels (Climbing Specific / Accessory / Rehab/Prehab / Finger/Grip).
  tags: string[];
  technicalInstructionsCn: string;
  coachingCuesCn: string;
  commonMistakesCn: string;
  notes: string;
  defaultMetric: string;
  metricCategory: string;
  usesAutoTarget: boolean;
  status: string;
};

export type ExerciseListResult = {
  exercises: ExerciseDTO[];
  availableFields: string[]; // Feishu field introspection (debug); [] on Postgres
};

// NOTE: fields named `id`/`recordId`/`clientRecordIds` return the Feishu
// record_id on the Feishu backend; on Postgres they return the business code
// (no record_ids exist). Consistent within a backend; everything flips together
// at cutover. See docs/postgres-migration.md.

// Generic write result (handlers pass it straight back as JSON).
export type WriteResult = { success: boolean; [key: string]: unknown };

export type UpdateClientInput = {
  clientRecordId: string;
  coachAlias?: string;
  tagColors?: Record<string, string>;
  name?: string;
  email?: string;
  phone?: string;
  coach?: string;
  primaryCoachId?: string;
  secondaryCoachId?: string;
  clientType?: string;
  packageType?: string;
  packageName?: string;
  program?: string;
  subscriptionStatus?: string;
  intakeStatus?: string;
  paymentStatus?: string;
  purchasedProgramId?: string;
  accessStartDate?: string;
  accessEndDate?: string;
  source?: string;
  paymentId?: string;
  startDate?: string;
  lastCheckInDate?: string;
  notes?: string;
  languagePreference?: string;
  masKmhOverride?: unknown;
  hrMaxOverride?: unknown;
  restingHrOverride?: unknown;
  zone5kPct?: unknown;
  zone10kPct?: unknown;
  zoneThresholdPct?: unknown;
  zoneEasyPct?: unknown;
  tags?: string[];
  categories?: string[];
};

export type CoachDTO = {
  recordId: string;
  coachId: string;
  name: string;
  email: string;
  phoneWechat: string;
  role: string;
  status: string;
  bio: string;
  bioCn?: string;
  qrCodeUrl: string;
  createdAt: string;
};

export type ProgramDTO = {
  recordId: string;
  programId: string;
  sessionType: string;
  programName: string;
  programNameCn: string;
  goal: string;
  goalCn: string;
  sport: string;
  level: string;
  durationWeeks: string;
  phase: string;
  phaseCn: string;
  season: string;
  sessionsPerWeek: string;
  coach: string;
  status: string;
  builtForClient: string;
  builtForTeam: string;
  storeCategory: string;
  storeCategoryCn: string;
  storeListingType: string;
  bundleProgramIds: string;
  productType: string;
  // false = one-off calendar session, hidden from library pickers.
  libraryVisible: boolean;
  price: string;
  compareAtPrice: string;
  currency: string;
  publicStoreVisible: boolean;
  purchaseLink: string;
  defaultIntakeFormId: string;
  accessLengthDays: string;
  productStatus: string;
  salesDescription: string;
  salesDescriptionCn: string;
  storeUrl: string;
  storeDescription: string;
  storeDescriptionCn: string;
  productImage: string;
};

export type ClientDTO = {
  coachAlias?: string;
  tagColors?: Record<string, string>;
  id: string;
  clientCode: string;
  name: string;
  initials: string;
  activity: string;
  training: string;
  program: string;
  status: string;
  clientType: string;
  primaryCoach: string;
  secondaryCoach: string;
  package: string;
  subscriptionStatus: string;
  intakeStatus: string;
  paymentStatus: string;
  purchasedProgramId: string;
  accessStartDate: string;
  accessEndDate: string;
  source: string;
  paymentId: string;
  email: string;
  phone: string;
  coach: string;
  notes: string;
  notesEn: string;
  startDate: string;
  languagePreference: string;
  masKmhOverride: string;
  hrMaxOverride: string;
  restingHrOverride: string;
  zone5kPct: string;
  zone10kPct: string;
  zoneThresholdPct: string;
  zoneEasyPct: string;
  tags: string[];
  categories: string[];
  lastLogin: number;
};

export type WorkoutDTO = {
  isDraft?: boolean;
  id: string;
  assignedWorkoutId: string;
  clientId: string;
  programId: string;
  week: string;
  day: string;
  sessionName: string;
  sessionNameCn: string;
  sessionType: string;
  sessionGoal: string;
  sessionGoalCn?: string;
  estimatedDuration: string;
  intensity: string;
  scheduledDate: string;
  // Position within a shared date (coach-set); null = unordered.
  dayOrder: number | null;
  completionStatus: string;
  coachNotes: string;
  coachNotesCn: string;
  clientNotes: string;
  workoutLogs: string;
  // Internal-load metrics (coach-only) captured at workout finish.
  sessionRpe: string;
  sessionDuration: string;
  sessionLoad: string;
  // Athlete-entered heart rate for the whole session (Garmin summary), bpm.
  sessionAvgHr: string;
  sessionMaxHr: string;
  coachReviewed: boolean;
};

export type LogDTO = {
  exerciseId?: string;
  exerciseNameCn?: string;
  assignedWorkoutId?: string;
  completed?: boolean;
  exerciseOrder?: number;
  loggedAt?: number;
  prescribedSets?: string;
  actualRpe?: string;
  actualRir?: string;
  athleteNotes?: string;
  recordId: string;
  clientId: string;
  clientCode: string;
  clientRecordIds: string[];
  exerciseName: string;
  date: string;
  setNumber: string;
  prescribedReps: string;
  actualReps: string;
  actualWeight: string;
  actualTime: string;
  actualDistance: string;
  // Cardio facts: pace in seconds per km (derived from time + distance when
  // the athlete did not type it) and per-set heart rate in bpm.
  actualPace: string;
  avgHr: string;
  maxHr: string;
  // Set on skipped (completed=false) rows when the athlete gave a reason.
  skipReason: string;
};

export type ExerciseHistoryDTO = {
  exerciseName: string;
  totalSets: number;
  lastDate: string;
  lastReps: string;
  lastWeight: string;
  bestWeight: number;
  bestReps: number;
};

export type WorkoutHistoryResult = {
  logs: LogDTO[];
  history: ExerciseHistoryDTO[];
  summary: { totalLogs: number; uniqueExercises: number; bestWeight: number; bestReps: number };
};

export type WorkoutDetailDTO = {
  sessionNotes?: string;
  sessionNotesCn?: string;
  id: string;
  templateId: string;
  programId: string;
  sessionType: string;
  sessionGoal: string;
  sessionGoalCn?: string;
  estimatedDuration: string;
  intensity: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn: string;
  videoUrl: string;
  videoUrlCn: string;
  longVideoUrl: string;
  category: string;
  categoryCn: string;
  equipment: string;
  equipmentCn: string;
  movementPattern: string;
  movementPatternCn: string;
  technicalInstructionsCn: string;
  coachingCuesCn: string;
  commonMistakesCn: string;
  cueNotes: string;
  cueNotesCn: string;
  targetMuscles: string[];
  order: number;
  sets: string;
  reps: string;
  tempo: string;
  rest: string;
  notes: string;
  notesCn: string;
  sectionNameCn: string;
  exerciseTag?: string;
  exerciseTagCn?: string;
  labelColor?: string;
  targetSource: string;
  targetMetric: string;
  targetPercent: string;
  targetAdjustment: string;
  autoTarget: boolean;
  displayTarget: string;
  // Per-set prescriptions (reps/load/RPE/HR range/time/distance/rest) — what
  // the athlete-facing players show as set targets. From the set_prescriptions
  // table; falls back to the coaching-notes JSON for pre-2026-09-20 rows.
  setPrescriptions: SetPrescriptionDTO[];
  // Alternates the coach offered (parsed from Coaching Notes), each resolved
  // against the exercise library so the player can fully swap to it.
  alternateExercises: AlternateExerciseDTO[];
};

export type AlternateExerciseDTO = {
  exerciseRecordId: string;
  exerciseId: string;
  exerciseName: string;
  exerciseNameCn: string;
  videoUrl: string;
  videoUrlCn: string;
  longVideoUrl: string;
  category: string;
  categoryCn: string;
  equipment: string;
  equipmentCn: string;
  movementPattern: string;
  movementPatternCn: string;
  technicalInstructionsCn: string;
  coachingCuesCn: string;
  commonMistakesCn: string;
  cueNotes: string;
  cueNotesCn: string;
  targetMuscles: string[];
};

export type TemplateSummaryDTO = {
  recordId: string;
  week: number;
  day: number;
  sessionName: string;
  sessionNameCn: string;
  sessionType: string;
  sessionGoal: string;
  sessionGoalCn?: string;
  sessionNotes?: string;
  estimatedDuration: string;
  intensity: string;
  isSingleWorkout: boolean;
  // Set on a test-day marker row (no exercise fields) — links the session to
  // a test_templates battery instead of exercises.
  testTemplateId?: string;
  exerciseName: string;
  exerciseId: string;
  // The linked library record id, so the builder can re-save without a
  // per-session exercise-library lookup.
  exerciseRecordId: string;
  order: number;
  // Full prescription so the builder can load a program in one call.
  sets: string;
  reps: string;
  tempo: string;
  rest: string;
  notes: string;
  notesCn?: string;
  // Per-set prescriptions from the set_prescriptions table (the real store
  // since 2026-09-20). Empty for rows saved before then — readers fall back
  // to the "Set Prescriptions:" JSON inside `notes`.
  setPrescriptions?: SetPrescriptionDTO[];
  // Auto-target resolution, straight from the template columns.
  targetSource?: string;
  targetMetric?: string;
  targetPercent?: string;
  targetAdjustment?: string;
  autoTarget?: boolean;
  displayTarget?: string;
};

export type SetPrescriptionDTO = {
  setNumber: number;
  reps: string;
  load: string;
  percent: string;
  percentMas: string;
  intensityMode: string;
  intensityValue: string;
  tempo: string;
  rest: string;
  rpe: string;
  rir: string;
  time: string;
  distance: string;
};

// Internal: carries the program reference used for filtering before it's stripped.
export type TemplateRow = TemplateSummaryDTO & {
  programId: string;
  programRecordIds: string[];
};

export type ResponseDTO = {
  templateName?: string;
  templateNameCn?: string;
  reviewedAt?: number | null;
  recordId: string;
  responseType: "Questionnaire" | "Physical Test";
  responseId: string;
  assignmentId: string;
  assignmentRecordId: string;
  templateId: string;
  itemId: string;
  label: string;
  answer: string;
  answersJson: string;
  answersJsonEn?: string;
  answerEn?: string;
  labelEn?: string;
  unit: string;
  notes: string;
  notesEn?: string;
  clientComment?: string;
  clientCommentEn?: string;
  clientId: string;
  clientName: string;
  submittedAt: string;
};

export type AnalyticsResult = {
  clientActivity: {
    recordId: string;
    clientId: string;
    completed7d: number;
    scheduled7d: number;
  }[];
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

export type TeamDTO = {
  id: string;
  name: string;
  coach: string;
  notes: string;
  focus: string;
  memberIds: string[];
  memberCount: number;
  positions: Record<string, string>;
  groups: string[];
  createdTime: number;
};

export type MetricDTO = {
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

export type MetricFilter = {
  clientId?: string;
  clientRecordId?: string;
  clientCode?: string;
  clientName?: string;
  metricType?: string;
};

export type OrderDTO = {
  recordId: string;
  orderId: string;
  clientId: string;
  clientName: string;
  email: string;
  phone: string;
  // Coach note from the manual-order form (pg column order_notes).
  notes?: string;
  productType: string;
  programId: string;
  productName: string;
  amount: string;
  currency: string;
  paymentStatus: string;
  paymentReference: string;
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
  intakeAssignmentId: string;
  onboardingStatus: string;
  fulfillmentStatus: string;
  fulfilledAt: string;
};

export type SubscriptionDTO = {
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

export type ClientMessageDTO = {
  messageId: string;
  clientId: string;
  clientName: string;
  body: string;
  bodyEn?: string;
  status: string; // New | Replied
  coachReply: string;
  // Translate-on-write mirror for zh athletes (may be empty).
  coachReplyCn: string;
  createdAt: number;
  repliedAt: number;
};
