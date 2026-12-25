export type DomainScope =
  | "educational_or_research"
  | "greeting_or_help"
  | "workspace_action"
  | "off_topic";

export type MediaIntent = "none" | "images" | "videos" | "both";

export type PromptIntentAnalysis = {
  scope: DomainScope;
  mediaIntent: MediaIntent;
  isGreeting: boolean;
  needsWebSearch: boolean;
  reason: string;
};

export const OFF_TOPIC_REFUSAL_MESSAGE =
  "I am Remi, your learning and research companion in Remispace. I focus on education, academic and technical research, skill roadmaps, and study productivity. Let me know a subject, concept, paper, or study goal you would like to explore together.";

const GREETING_OR_META_REGEX =
  /^(?:(?:hi|hello|hey|yo|sup|greetings|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|ty|ok|okay|bye|goodbye)(?:\s+remi)?[!,.\s]*)*(?:(?:how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+(?:do|help\s+(?:me\s+)?with)|help\s+me)|(?:hi|hello|hey|yo|sup|greetings|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|ty|ok|okay|bye|goodbye)(?:\s+remi)?)[.!?\s]*$/i;

const WORKSPACE_ACTION_REGEX =
  /\b(roadmap|curriculum|syllabus|task|tasks|todo|to-do|goal|goals|milestone|milestones|flashcard|flashcards|quiz|quizzes|notebook|notes|focus\s+timer|schedule|study\s+plan|my\s+streak)\b/i;

// High-confidence off-topic intents lacking any educational/research framing
const EXPLICIT_OFF_TOPIC_REGEX =
  /\b(celebrity\s+gossip|kardashian|horoscope|zodiac\s+compatibility|astrology\s+prediction|dating\s+pickup\s+line|tinder\s+bio|betting\s+odds|sports\s+parlay|gambling\s+picks|casino\s+trick|aimbot|wallhack|crack\s+(?:software|game|netflix)|pirate\s+(?:movie|stream)|cheat\s+codes?\s+for\s+\w+|erotica|nsfw|porn|self-harm|make\s+a\s+bomb|ddos\s+attack)\b/i;

const EDUCATIONAL_OVERRIDE_REGEX =
  /\b(explain|how\s+does|how\s+do|why\s+does|learn|study|understand|research|paper|algorithm|math|mathematics|physics|chemistry|biology|history|economics|theory|architecture|code|program|implement|debug|concept|tutorial|course|lesson|exam|quiz|theorem|proof|probability|statistics|security\s+concept|defense|cryptography)\b/i;

const EXPLICIT_VIDEO_REGEX =
  /\b(video|videos|youtube|yt|lecture|lectures|watch|video\s+tutorial|video\s+course|video\s+explanation)\b/i;

const EXPLICIT_IMAGE_REGEX =
  /\b(image|images|photo|photos|picture|pictures|diagram|diagrams|illustration|illustrations|flowchart|infographic|schematic|anatomy\s+diagram|visual\s+example|show\s+me\s+(?:a\s+)?(?:picture|diagram|photo|image))\b/i;

// Topics where a diagram/visual significantly strengthens explanation quality
const IMPLICIT_VISUAL_TOPIC_REGEX =
  /\b(anatomy|heart|brain|neuron|cell|mitosis|meiosis|dna|photosynthesis|solar\s+system|plate\s+tectonics|circuit|transistor|transformer\s+architecture|neural\s+network|attention\s+mechanism|b-tree|lsm\s+tree|red-black\s+tree|binary\s+tree|tcp\s+handshake|dns\s+resolution|kubernetes\s+architecture|microservice|database\s+index|geometr|molecule|orbital|magnetic\s+field)\b/i;

// Learning intents where curated walkthrough videos enrich understanding
const IMPLICIT_VIDEO_LEARNING_REGEX =
  /\b(tutorials?\s+(?:for|on)|best\s+courses?\s+(?:for|on)|walk\s+me\s+through|step[-\s]by[-\s]step\s+guide\s+to\s+learn|how\s+to\s+start\s+learning|visual\s+guide\s+to)\b/i;

const PURE_TEXT_INTENT_REGEX =
  /^(define|what\s+is\s+the\s+difference|rewrite|proofread|fix\s+(?:this|my)\s+(?:code|grammar|sentence)|translate|summarize\s+this\s+(?:text|paragraph)|check\s+my\s+answer)\b/i;

/**
 * Deterministic pre-classification of user intent for educational guardrails,
 * media (image/video) selection, and tool routing.
 */
export function analyzePromptIntent(
  rawQuery: string,
  options?: {
    hasTopicItem?: boolean;
    hasActivePage?: boolean;
    hasAttachments?: boolean;
    isDeepResearch?: boolean;
  },
): PromptIntentAnalysis {
  const query = rawQuery.trim();
  const hasWorkspaceAttachment = Boolean(
    options?.hasTopicItem || options?.hasActivePage || options?.hasAttachments || options?.isDeepResearch,
  );

  if (!hasWorkspaceAttachment && GREETING_OR_META_REGEX.test(query)) {
    return {
      scope: "greeting_or_help",
      mediaIntent: "none",
      isGreeting: true,
      needsWebSearch: false,
      reason: "Simple greeting or Remispace capability question.",
    };
  }

  if (!hasWorkspaceAttachment && EXPLICIT_OFF_TOPIC_REGEX.test(query) && !EDUCATIONAL_OVERRIDE_REGEX.test(query)) {
    return {
      scope: "off_topic",
      mediaIntent: "none",
      isGreeting: false,
      needsWebSearch: false,
      reason: "Off-topic non-educational or unsafe request outside Remispace scope.",
    };
  }

  const isWorkspace = WORKSPACE_ACTION_REGEX.test(query);

  // Determine whether images or videos are warranted by intent
  const wantsVideoExplicit = EXPLICIT_VIDEO_REGEX.test(query);
  const wantsImageExplicit = EXPLICIT_IMAGE_REGEX.test(query);
  const wantsVideoImplicit = !isWorkspace && IMPLICIT_VIDEO_LEARNING_REGEX.test(query);
  const wantsImageImplicit =
    !isWorkspace &&
    !PURE_TEXT_INTENT_REGEX.test(query) &&
    IMPLICIT_VISUAL_TOPIC_REGEX.test(query) &&
    /\b(explain|how|what|teach|understand|learn|compare|overview)\b/i.test(query);

  const includeImages = wantsImageExplicit || wantsImageImplicit;
  const includeVideos = wantsVideoExplicit || wantsVideoImplicit;

  let mediaIntent: MediaIntent = "none";
  if (includeImages && includeVideos) mediaIntent = "both";
  else if (includeImages) mediaIntent = "images";
  else if (includeVideos) mediaIntent = "videos";

  const needsWebSearch = /\b(search|web|latest|news|current|today|202\d|link|url|source|verify|check|find|look\s+up|compare|recommend)\b/i.test(
    query,
  );

  return {
    scope: isWorkspace ? "workspace_action" : "educational_or_research",
    mediaIntent,
    isGreeting: false,
    needsWebSearch,
    reason: isWorkspace
      ? "Workspace planning or study management request."
      : "Educational or research inquiry.",
  };
}

const PLACEHOLDER_TOPICS = new Set([
  "general",
  "general study",
  "general studies",
  "general study skills",
  "general study & professional skills",
  "general study and professional skills",
  "study",
  "study skills",
  "professional skills",
  "learning",
  "learn",
  "a topic",
  "new topic",
  "any topic",
  "anything",
  "everything",
  "something",
  "topic",
  "roadmap",
  "untitled",
  "general learning",
  "self study",
]);

/** Returns true when a topic string is empty or an invented generic placeholder. */
export function isGenericPlaceholderTopic(rawTopic?: string | null): boolean {
  const clean = (rawTopic ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 2) return true;
  if (PLACEHOLDER_TOPICS.has(clean)) return true;
  return /^(general\s+(study|learning|skills)|untitled|new\s+roadmap)$/i.test(clean);
}

const ROADMAP_INTENT_REGEX =
  /\b(roadmap|curriculum|syllabus|study\s+plan|learning\s+path)\b|(?:build|create|make|design|generate|give)\s+(?:me\s+)?(?:a\s+)?(?:plan|path|course)\s+(?:for\s+me\s+)?to\s+learn/i;

const LEVEL_OR_GOAL_REGEX =
  /\b(beginner|intermediate|advanced|expert|novice|basic|fundamentals|from\s+scratch|experienced|familiar|know\s+some|goal|project|career|job|interview|exam|research|build\s+a|hours?|hrs?|weeks?|months?|days?|daily|weekend|focus\s+on|for\s+(?:work|college|university))\b/i;

const INSTANT_GEN_REGEX =
  /\b(instant|just\s+generate|skip\s+questions|without\s+asking|don't\s+ask|right\s+now|directly|no\s+questions)\b/i;

function extractCandidateTopicFromQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(
      /\b(please|can\s+you|could\s+you|would\s+you|i\s+want\s+to|i'd\s+like\s+to|help\s+me|build|create|make|design|generate|give|personalized|personal|custom|detailed|step\s+by\s+step|for\s+me|me\s+a|a|an|the|new|my|learning|study|roadmap|curriculum|syllabus|path|plan|course|on|for|about|to|learn|master|start)\b/gi,
      " ",
    )
    .replace(/[^\w\s+#.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type RoadmapPromptReadiness = {
  isRoadmapRequest: boolean;
  hasConcreteTopic: boolean;
  hasDiagnosticContext: boolean;
  wantsInstantGeneration: boolean;
};

/**
 * Checks whether a roadmap creation request names a real topic and carries
 * enough personalization context (experience level / goal / pace) to generate.
 */
export function assessRoadmapPromptReadiness(
  currentQuery: string,
  allUserTexts: string[] = [],
): RoadmapPromptReadiness {
  const combined = [...allUserTexts, currentQuery]
    .map((t) => t.trim())
    .filter(Boolean);
  const combinedText = combined.join(" \n ");

  const isRoadmapRequest =
    ROADMAP_INTENT_REGEX.test(currentQuery) ||
    (combined.length > 1 &&
      ROADMAP_INTENT_REGEX.test(combinedText) &&
      !/\b(explain|define|summarize|quiz|flashcard|search)\b/i.test(currentQuery));

  if (!isRoadmapRequest) {
    return {
      isRoadmapRequest: false,
      hasConcreteTopic: false,
      hasDiagnosticContext: false,
      wantsInstantGeneration: false,
    };
  }

  // Check if any user message in this thread names an actual subject
  const candidates = combined.map(extractCandidateTopicFromQuery).filter(Boolean);
  const hasConcreteTopic = candidates.some((c) => !isGenericPlaceholderTopic(c) && c.length >= 2);
  const hasDiagnosticContext = LEVEL_OR_GOAL_REGEX.test(combinedText);
  const wantsInstantGeneration = INSTANT_GEN_REGEX.test(currentQuery);

  return {
    isRoadmapRequest: true,
    hasConcreteTopic,
    hasDiagnosticContext,
    wantsInstantGeneration,
  };
}
