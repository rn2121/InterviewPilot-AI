export type ExperienceProfile =
  | 'College Student'
  | 'Fresher'
  | 'Working Professional'
  | 'Experienced Engineer';

export type ExperienceBand = 'Fresher' | '0–2 years' | '2–4 years' | '4–6 years' | '6+ years';

export type ProgrammingLanguage = 'Java' | 'C++' | 'Python' | 'JavaScript' | 'TypeScript' | 'Go';

export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  profileType: ExperienceProfile;
  experienceBand: ExperienceBand;
  designation: string;
  preferredLanguage: ProgrammingLanguage;
  targetRole: string;
  collegeOrCompany: string;
  dailyGoalMinutes: number;
  onboardingCompleted: boolean;
  joinedAt: string;
  avatarUrl?: string;
  authProvider?: 'email' | 'google';
  roles?: string[];
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  category: 'interview' | 'test' | 'learning' | 'billing';
  href?: string;
}

export interface BookmarkItem {
  id: string;
  title: string;
  module: 'Aptitude' | 'Core Subjects' | 'Learning Hub' | 'DSA' | 'System Design' | 'College Prep';
  subtitle: string;
  href: string;
  savedAt: string;
}

// ============================================================================
// Aptitude Types
// ============================================================================

export type AptitudeCategoryId = 'quantitative' | 'logical' | 'verbal' | 'puzzles' | 'data-interpretation';

export type PricingTier = 'standard' | 'intermediate' | 'advanced';

export interface AptitudeCategory {
  id: AptitudeCategoryId;
  name: string;
  shortName: string;
  description: string;
  icon: string;
  accentColor: string;
  topicsCount: number;
}

export interface AptitudeTopic {
  id: string;
  categoryId: AptitudeCategoryId;
  name: string;
  description: string;
  estimatedMinutes: number;
  difficulty: Difficulty;
  focusSkills: string[];
}

export interface MCQQuestion {
  id: string;
  topicName: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  shortcutTip?: string;
}

export interface AptitudeTest {
  id: string;
  categoryId: AptitudeCategoryId;
  topicId: string;
  topicName: string;
  testNumber: number;
  title: string;
  description: string;
  questionCount: number;
  durationMinutes: number;
  marksPerQuestion: number;
  negativeMarking: number;
  totalMarks: number;
  difficulty: Difficulty;
  pricingTier: PricingTier;
  isFree: boolean;
  priceInr: number;
  tags: string[];
  instructions: string[];
  questions: MCQQuestion[];
}

export interface TestAttemptResult {
  id: string;
  testId: string;
  testTitle: string;
  topicId?: string;
  categoryId?: AptitudeCategoryId;
  module: 'Aptitude' | 'Core Subjects' | 'College Prep';
  completedAt: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  score: number;
  maxScore: number;
  accuracy: number;
  timeTakenSeconds: number;
  answers: Record<string, number | undefined>;
  markedForReview: string[];
  topicBreakdown: Array<{
    topic: string;
    correct: number;
    total: number;
    accuracy: number;
  }>;
  gradedReview?: Array<{
    id: string;
    topicName: string;
    question: string;
    options: string[];
    selectedIndex: number | null;
    correctIndex: number;
    correct: boolean;
    markedForReview: boolean;
    explanation: string;
    shortcutTip?: string | null;
  }>;
}

// ============================================================================
// Core Subjects Types
// ============================================================================

export type CoreSubjectId = 'dbms' | 'os' | 'cn' | 'oops' | 'java' | 'sql' | 'spring-boot' | 'coa' | 'se';

export interface CoreSubjectTopic {
  id: string;
  subjectId: CoreSubjectId;
  title: string;
  summary: string;
  readMinutes: number;
  difficulty: Difficulty;
  theorySections: Array<{
    heading: string;
    body: string;
    codeSnippet?: {
      language: string;
      code: string;
    };
    keyPoints?: string[];
  }>;
  interviewQuestions: Array<{
    question: string;
    answer: string;
  }>;
  mcqs: MCQQuestion[];
}

export interface CoreSubjectMockTest {
  id: string;
  subjectId: CoreSubjectId;
  title: string;
  description: string;
  questionCount: number;
  durationMinutes: number;
  marksPerQuestion: number;
  negativeMarking: number;
  totalMarks: number;
  difficulty: Difficulty;
  isFree: boolean;
  priceInr: number;
  tags: string[];
  instructions: string[];
  questions: MCQQuestion[];
}

export interface CoreSubject {
  id: CoreSubjectId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  icon: string;
  topics: CoreSubjectTopic[];
  mockTests: CoreSubjectMockTest[];
}

// ============================================================================
// Learning Hub Types
// ============================================================================

export interface LearningLesson {
  id: string;
  trackId: string;
  moduleGroup: string;
  title: string;
  summary: string;
  readMinutes: number;
  difficulty: Difficulty;
  sections: Array<{
    heading: string;
    content: string;
    code?: {
      language: string;
      filename: string;
      snippet: string;
    };
    callout?: string;
  }>;
  keyTakeaways: string[];
  relatedPractice: Array<{
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}

export interface LearningTrack {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedHours: number;
  lessons: LearningLesson[];
}

// ============================================================================
// College Preparation Types
// ============================================================================

export interface CollegeUnit {
  id: string;
  unitNumber: number;
  title: string;
  syllabusTopics: string[];
  notes: Array<{
    heading: string;
    content: string;
  }>;
  importantQuestions: Array<{
    question: string;
    marks: number;
    frequency: 'High' | 'Medium';
    modelAnswer: string;
  }>;
  mcqs: MCQQuestion[];
  practicals: Array<{
    title: string;
    objective: string;
    steps: string[];
  }>;
  vivaQuestions: Array<{
    question: string;
    answer: string;
  }>;
  previousYearPapers: Array<{
    year: string;
    university: string;
    examType: 'End-Sem' | 'Mid-Sem';
    highlights: string[];
  }>;
}

export interface CollegeSubject {
  id: string;
  code: string;
  name: string;
  credits: number;
  units: CollegeUnit[];
}

export interface CollegeSemester {
  id: string;
  number: number;
  label: string;
  subjects: CollegeSubject[];
}

export interface CollegeBranch {
  id: string;
  name: string;
  shortName: string;
  semesters: CollegeSemester[];
}

export interface CollegeDegree {
  id: string;
  name: string;
  fullName: string;
  durationYears: number;
  branches: CollegeBranch[];
}

// ============================================================================
// DSA Practice Types
// ============================================================================

export interface DSATestCase {
  id: string;
  input: string;
  expectedOutput: string;
  explanation?: string;
  isHidden?: boolean;
}

export interface DSAProblem {
  id: string;
  number: number;
  title: string;
  slug: string;
  difficulty: Difficulty;
  topics: string[];
  companies: string[];
  acceptanceRate: number;
  timeComplexityHint: string;
  spaceComplexityHint: string;
  description: string;
  constraints: string[];
  examples: Array<{
    input: string;
    output: string;
    explanation: string;
  }>;
  starterCode: Partial<Record<ProgrammingLanguage, string>> & { Java: string };
  testCases: DSATestCase[];
  approachSummary: string;
}

export interface DSASubmission {
  id: string;
  problemId: string;
  problemTitle: string;
  language: ProgrammingLanguage;
  status: 'Accepted' | 'Wrong Answer' | 'Time Limit Exceeded';
  runtimeMs: number;
  memoryMb: number;
  passedCases: number;
  totalCases: number;
  code: string;
  submittedAt: string;
}

// ============================================================================
// System Design Types (LLD & HLD)
// ============================================================================

export type SystemDesignCategory = 'LLD' | 'HLD';

export interface SystemDesignDiagramBlock {
  title: string;
  nodes: Array<{
    id: string;
    label: string;
    layer: 'Client' | 'Edge' | 'Core' | 'Data' | 'Async' | 'Interface' | 'Class' | 'Pattern';
    details: string;
  }>;
}

export interface SystemDesignInterviewQA {
  id: string;
  question: string;
  difficulty: Difficulty;
  focusTag: string;
  followUpProbes: string[];
  modelAnswer: string;
  keySignals: string[];
}

export interface SystemDesignTopic {
  id: string;
  category: SystemDesignCategory;
  title: string;
  shortDescription: string;
  difficulty: Difficulty;
  readMinutes: number;
  tags: string[];
  // Tab 1: Learn Concepts
  conceptExplanation: string[];
  simpleExample: {
    title: string;
    description: string;
  };
  realWorldExample: {
    title: string;
    description: string;
  };
  diagram: SystemDesignDiagramBlock;
  codeExample?: {
    language: string;
    filename: string;
    code: string;
  };
  commonMistakes: string[];
  // Tab 2 & Tab 4: Interview Questions + Expected Answers
  interviewQAs: SystemDesignInterviewQA[];
  // Tab 3: How to Explain
  howToExplainSteps: Array<{
    stepNumber: number;
    title: string;
    guidance: string;
    samplePhrase: string;
  }>;
  interviewerRedFlags: string[];
}

export interface LLDProblemDetail {
  id: string;
  title: string;
  subtitle: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  tags: string[];
  problemStatement: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  classesAndInterfaces: Array<{
    name: string;
    kind: 'Interface' | 'Abstract Class' | 'Class' | 'Enum';
    attributes: string[];
    methods: string[];
    responsibility: string;
  }>;
  objectRelationships: Array<{
    from: string;
    to: string;
    relationship: 'Composition' | 'Aggregation' | 'Association' | 'Inheritance' | 'Implementation';
    cardinality: string;
    note: string;
  }>;
  designPrinciples: Array<{
    principle: string;
    application: string;
  }>;
  expectedDesignApproach: string[];
  codeSkeleton: {
    language: string;
    filename: string;
    code: string;
  };
  interviewQAs: Array<{
    question: string;
    answer: string;
  }>;
}

export interface HLDProblemDetail {
  id: string;
  title: string;
  subtitle: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  tags: string[];
  problemStatement: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  capacityEstimation: Array<{
    metric: string;
    estimate: string;
    reasoning: string;
  }>;
  architectureDiagram: SystemDesignDiagramBlock;
  components: Array<{
    name: string;
    role: string;
    technologyChoices: string;
  }>;
  databaseDecisions: Array<{
    workload: string;
    storeChoice: string;
    rationale: string;
  }>;
  scalingStrategies: string[];
  tradeOffs: Array<{
    decision: string;
    pros: string;
    cons: string;
  }>;
  interviewQAs: Array<{
    question: string;
    stepByStepAnswer: string[];
  }>;
}

export interface SystemDesignConcept {
  id: string;
  category: SystemDesignCategory;
  title: string;
  summary: string;
  keyPrinciples: string[];
  realWorldUse: string;
}

export interface SystemDesignProblem {
  id: string;
  category: SystemDesignCategory;
  title: string;
  subtitle: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  tags: string[];
  problemStatement: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  diagramNodes: Array<{
    id: string;
    label: string;
    layer: 'Client' | 'Edge' | 'Core' | 'Data' | 'Async';
    details: string;
  }>;
  keyComponents: Array<{
    name: string;
    responsibility: string;
  }>;
  starterDesignNotes: string;
  evaluationCriteria: Array<{
    criterion: string;
    weight: number;
    expectation: string;
  }>;
}

// ============================================================================
// AI Mock Interview Types
// ============================================================================

export type InterviewRole =
  | 'Java Developer'
  | 'Backend Developer'
  | 'Frontend Developer'
  | 'Full Stack Developer'
  | 'Software Engineer';

export type InterviewType =
  | 'Full Technical'
  | 'DSA'
  | 'Core Technical'
  | 'LLD'
  | 'HLD'
  | 'Custom Interview';

export type InterviewAvatarGender = 'female' | 'male';

export type InterviewSessionLifecycleState =
  | 'NOT_STARTED'
  | 'DEVICE_SETUP'
  | 'READY_TO_JOIN'
  | 'CONNECTING'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'ENDING'
  | 'COMPLETED'
  | 'FAILED';

export type InterviewRoomLayoutMode = 'split' | 'video' | 'coding';

export type MediaDevicePermissionState =
  | 'prompt'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface InterviewConfig {
  role: InterviewRole;
  experience: ExperienceBand;
  type: InterviewType;
  difficulty: Difficulty;
  durationMinutes: 30 | 45 | 60;
  language: ProgrammingLanguage;
  topics: string[];
  avatarGender?: InterviewAvatarGender;
}

export type InterviewTranscriptQuestionType =
  | 'opening'
  | 'follow_up'
  | 'cross_question'
  | 'clarification'
  | 'challenge_misconception'
  | 'depth_escalation'
  | 'foundational_probe'
  | 'code_review'
  | 'complexity'
  | 'system_design'
  | 'wrap_up';

export interface InterviewTranscriptMessage {
  id: string;
  sender: 'ai' | 'candidate';
  content: string;
  timestamp: string;
  stage: string;
  questionType?: InterviewTranscriptQuestionType;
  topic?: string;
  difficulty?: Difficulty;
}

export type EvaluationConfidenceLevel =
  | 'high'
  | 'medium'
  | 'low'
  | 'insufficient_evidence';

export interface InterviewDimensionScore {
  key:
    | 'technicalKnowledge'
    | 'conceptualClarity'
    | 'problemSolving'
    | 'codingQuality'
    | 'complexityAnalysis'
    | 'communication'
    | 'practicalExperience'
    | 'systemDesignUnderstanding';
  label: string;
  score: number | null;
  confidence: EvaluationConfidenceLevel;
  evidenceNote: string;
}

export interface InterviewObservedEvidence {
  dimension: string;
  topic: string;
  quote: string;
  observation: string;
  signal: 'positive' | 'mixed' | 'gap';
}

export interface InterviewReport {
  id: string;
  config: InterviewConfig;
  completedAt: string;
  durationSpentMinutes: number;
  overallScore: number;
  technicalKnowledge: number;
  problemSolving: number;
  codingQuality: number;
  communication: number;
  conceptualClarity?: number;
  complexityAnalysis?: number;
  practicalExperience?: number;
  systemDesignUnderstanding?: number;
  verdict: 'Strong Hire' | 'Hire' | 'Lean Hire' | 'Needs Improvement' | 'Insufficient Evidence';
  strengths: string[];
  weaknesses: string[];
  recommendedImprovements: string[];
  transcriptCount: number;
  codeSubmitted: boolean;
  /** Clearly indicates whether this report was generated by frontend DEMO MODE */
  isSimulated?: boolean;
  engineMode?: 'real_ai_backend' | 'demo_contextual_engine';
  overallConfidence?: EvaluationConfidenceLevel;
  dimensionScores?: InterviewDimensionScore[];
  observedEvidence?: InterviewObservedEvidence[];
  aiAssessmentSummary?: string;
  topicsAssessed?: string[];
  topicsNotAssessed?: string[];
  conceptsUnderstood?: string[];
  conceptsMisunderstood?: string[];
}

// ============================================================================
// Pricing, Coupons & Entitlements Types
// ============================================================================

export interface SubscriptionPlan {
  id: string;
  name: string;
  badge?: string;
  priceInr: number;
  billingCycle: 'Free forever' | 'per month' | 'per pack' | 'one-time';
  description: string;
  highlighted?: boolean;
  features: string[];
  ctaLabel: string;
  kind: 'plan' | 'interview-pack' | 'test-bundle';
  entitlementId: string;
}

export interface CouponDefinition {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minPurchaseAmount: number;
  maxDiscount?: number;
  expiryDate: string;
  isActive: boolean;
}

export interface CouponEvaluation {
  valid: boolean;
  error?: string;
  coupon?: CouponDefinition;
  originalAmountInr: number;
  discountInr: number;
  finalAmountInr: number;
}

export type ContentType =
  | 'aptitude_test'
  | 'core_subject_mock'
  | 'learning_lesson'
  | 'college_prep'
  | 'dsa_problem'
  | 'system_design_lld'
  | 'system_design_hld'
  | 'mock_interview_session'
  | 'test_bundle'
  | 'interview_pack'
  | 'subscription';

export type PurchaseStatus = 'pending' | 'completed' | 'failed' | 'refunded' | 'revoked';

export type ContentAccessStatus =
  | 'free'
  | 'paid_locked'
  | 'purchased_unlocked'
  | 'payment_pending'
  | 'payment_failed'
  | 'revoked';

export interface ContentAccessDescriptor {
  contentId: string;
  contentType: ContentType;
  title?: string;
  isFree: boolean;
  priceInr: number;
}

export interface UserEntitlementRecord {
  id: string;
  userId: string;
  contentId: string;
  contentType: ContentType;
  purchaseId: string;
  purchaseStatus: PurchaseStatus;
  purchasedAt: string;
  accessStatus: ContentAccessStatus;
  isSimulated: boolean;
  revokedAt?: string;
  failureReason?: string;
}

export type PaymentMethod = 'upi' | 'card' | 'netbanking';

export type PaymentLifecycleState =
  | 'IDLE'
  | 'METHOD_SELECTED'
  | 'PAYMENT_DETAILS_REQUIRED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_VERIFICATION_PENDING'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'PAYMENT_EXPIRED';

export type SupportedBankCode = 'HDFC' | 'ICICI' | 'SBI' | 'AXIS' | 'KOTAK' | 'YES';

export interface PaymentOrder {
  orderId: string;
  orderReference: string;
  idempotencyKey: string;
  userId: string;
  contentId: string;
  contentType: ContentType;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  paymentMethod: PaymentMethod;
  originalAmountInr: number;
  discountInr: number;
  finalPayableInr: number;
  couponCode?: string;
  createdAt: string;
  expiresAt: string;
  isSimulatedGateway: boolean;
  /** Backend Razorpay gateway order metadata (public key ID only — secrets stay exclusively on backend) */
  gatewayProvider?: string;
  gatewayOrderId?: string;
  razorpayKeyId?: string;
  currency?: string;
  liveGatewayConfigured?: boolean;
  notice?: string;
  /** Safe method-specific metadata (NEVER stores raw card numbers or CVV) */
  upiData?: {
    qrPayload: string;
    vpaLabel: string;
    isDemoQr: boolean;
  };
  cardMetadata?: {
    cardLast4: string;
    cardBrand: string;
    holderName: string;
  };
  netBankingData?: {
    bankCode: SupportedBankCode;
    bankName: string;
    gatewayRedirectUrl: string;
  };
}

export interface PaymentRecord {
  id: string;
  orderId?: string;
  orderReference?: string;
  userId?: string;
  itemId: string;
  itemTitle: string;
  itemType:
    | 'Subscription'
    | 'Aptitude Test'
    | 'Core Subject Mock'
    | 'Interview Pack'
    | 'Test Bundle'
    | 'Learning Lesson'
    | 'College Prep'
    | 'DSA Problem'
    | 'System Design';
  paymentMethod?: PaymentMethod;
  originalAmountInr: number;
  discountInr: number;
  couponCode?: string;
  amountInr: number;
  status: 'Completed' | 'Pending' | 'Failed' | 'Cancelled' | 'Expired' | 'Refunded';
  paidAt: string;
  invoiceNumber: string;
  isSimulated?: boolean;
  failureReason?: string;
}

// ============================================================================
// Activity Feed Types
// ============================================================================

export interface ActivityEvent {
  id: string;
  type: 'test' | 'lesson' | 'dsa' | 'interview' | 'system-design' | 'purchase';
  title: string;
  subtitle: string;
  metric?: string;
  timestamp: string;
  href: string;
}
