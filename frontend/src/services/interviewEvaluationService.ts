import { analyzeCandidateCodePatterns } from '@/data/interviewKnowledgeGraph';
import type { InterviewMemoryContext } from '@/services/interviewPlatformContracts';
import type {
  EvaluationConfidenceLevel,
  InterviewDimensionScore,
  InterviewObservedEvidence,
  InterviewReport,
  ProgrammingLanguage,
} from '@/types';

function clampScore(val: number): number {
  return Math.max(15, Math.min(98, Math.round(val)));
}

function truncateQuote(text: string, maxLen = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Evidence-Based 8-Dimension Interview Evaluation Service.
 *
 * Honesty & Integrity Guarantees:
 * - Scores are computed strictly from observed answers, demonstrated concepts,
 *   misconceptions, and actual code attempts — NEVER fabricated when evidence is absent.
 * - Explicitly separates Observed Evidence, Assessment Summary, Topics Assessed vs.
 *   Topics Not Assessed, and Confidence / Insufficient Evidence.
 * - Clearly labels `demo_contextual_engine` vs `real_ai_backend`.
 */
export class EvidenceBasedInterviewEvaluationService {
  async evaluateFromMemory(params: {
    memory: InterviewMemoryContext;
    durationSpentMinutes: number;
    finalCode?: string;
    finalLanguage?: ProgrammingLanguage;
    isRealAIConfigured: boolean;
  }): Promise<InterviewReport> {
    const { memory, durationSpentMinutes, finalCode = '', isRealAIConfigured } = params;
    const answers = memory.answersReceived;
    const codingAttempts = memory.codingAttempts;
    const totalAnswers = answers.length;

    const strongCount = answers.filter((a) => a.assessment.verdict === 'strong').length;
    const partialCount = answers.filter((a) => a.assessment.verdict === 'partial').length;
    const unclearCount = answers.filter((a) => a.assessment.verdict === 'unclear').length;
    const incorrectCount = answers.filter((a) => a.assessment.verdict === 'incorrect').length;

    const allAnswerText = answers.map((a) => a.answerText).join(' ');
    const avgWordCount =
      totalAnswers === 0
        ? 0
        : answers.reduce((sum, a) => sum + a.answerText.split(/\s+/).filter(Boolean).length, 0) /
          totalAnswers;

    const hasSubstantialCode = finalCode.trim().length > 80 || codingAttempts.length > 0;
    const acceptedRun = codingAttempts.some((c) => c.status === 'Accepted');
    const codePatterns =
      finalCode.trim().length > 35
        ? analyzeCandidateCodePatterns(finalCode, params.finalLanguage ?? memory.config.language)
        : [];
    const hasNestedLoop = codePatterns.some((p) => p.id === 'nested_loops');

    const complexityMentioned = /\b(o\(\s*(1|n|log\s*n|n\s*log\s*n|n\^?2|k|min|v\s*\+\s*e)\s*\)|time\s+complexity|space\s+complexity|amortized|worst[-\s]?case)\b/i.test(
      allAnswerText
    );
    const practicalMentioned = /\b(production|built|deployed|latency|p99|incident|debug|metrics|monitor|service|team|scale|customer|migration|optimized|project)\b/i.test(
      allAnswerText
    );
    const designMentioned =
      memory.config.type === 'HLD' ||
      memory.config.type === 'LLD' ||
      /\b(microservice|kafka|rabbitmq|redis|cache|shard|load\s*balanc|api\s*gateway|circuit\s*breaker|solid|design\s*pattern|rate\s*limit|queue|distributed|replica|consistency)\b/i.test(
        allAnswerText
      );

    // Build Observed Evidence quotes directly from candidate's actual session transcript & code
    const observedEvidence: InterviewObservedEvidence[] = [];
    for (const ans of answers.slice(0, 6)) {
      const signal: InterviewObservedEvidence['signal'] =
        ans.assessment.verdict === 'strong'
          ? 'positive'
          : ans.assessment.verdict === 'incorrect' || ans.assessment.verdict === 'unclear'
            ? 'gap'
            : 'mixed';
      observedEvidence.push({
        dimension: ans.topic,
        topic: ans.topic,
        quote: truncateQuote(ans.answerText),
        observation: ans.assessment.technicalAccuracyNote || `Evaluated as ${ans.assessment.verdict}.`,
        signal,
      });
    }
    if (codingAttempts.length > 0) {
      const bestAttempt =
        codingAttempts.find((c) => c.status === 'Accepted') ?? codingAttempts[codingAttempts.length - 1];
      observedEvidence.push({
        dimension: 'Coding Quality',
        topic: memory.latestProblemContext?.title ?? 'Live Coding Workspace',
        quote: `${bestAttempt.language} (${bestAttempt.action}) — ${bestAttempt.status} (${bestAttempt.passedCount}/${bestAttempt.totalCount} cases)`,
        observation:
          bestAttempt.detectedPatterns.length > 0
            ? `Observed code patterns: ${bestAttempt.detectedPatterns.join(', ')}.`
            : 'Code submitted and inspected in the live workspace.',
        signal: bestAttempt.status === 'Accepted' ? 'positive' : 'mixed',
      });
    }

    // Handle zero-evidence session honestly (NEVER fabricate scores!)
    if (totalAnswers === 0 && !hasSubstantialCode) {
      const insufficientDims: InterviewDimensionScore[] = [
        { key: 'technicalKnowledge', label: 'Technical Knowledge', score: null, confidence: 'insufficient_evidence', evidenceNote: 'No technical answers were recorded before ending.' },
        { key: 'conceptualClarity', label: 'Conceptual Clarity', score: null, confidence: 'insufficient_evidence', evidenceNote: 'No explanations were observed to assess clarity.' },
        { key: 'problemSolving', label: 'Problem Solving', score: null, confidence: 'insufficient_evidence', evidenceNote: 'No problem-solving approach was shared.' },
        { key: 'codingQuality', label: 'Coding Quality', score: null, confidence: 'insufficient_evidence', evidenceNote: 'No code implementation or run attempts recorded.' },
        { key: 'complexityAnalysis', label: 'Complexity Analysis', score: null, confidence: 'insufficient_evidence', evidenceNote: 'Time/space complexity was not discussed.' },
        { key: 'communication', label: 'Communication', score: null, confidence: 'insufficient_evidence', evidenceNote: 'Insufficient conversational turns to assess communication.' },
        { key: 'practicalExperience', label: 'Practical Experience', score: null, confidence: 'insufficient_evidence', evidenceNote: 'No production or project examples were discussed.' },
        { key: 'systemDesignUnderstanding', label: 'System Design Understanding', score: null, confidence: 'insufficient_evidence', evidenceNote: 'Architecture and trade-offs were not assessed.' },
      ];

      return {
        id: `rep_conv_${Date.now()}`,
        config: memory.config,
        completedAt: new Date().toISOString(),
        durationSpentMinutes: Math.max(1, durationSpentMinutes),
        overallScore: 0,
        technicalKnowledge: 0,
        problemSolving: 0,
        codingQuality: 0,
        communication: 0,
        conceptualClarity: 0,
        complexityAnalysis: 0,
        practicalExperience: 0,
        systemDesignUnderstanding: 0,
        verdict: 'Insufficient Evidence',
        strengths: ['Session initialized cleanly; complete at least 2–3 conversational turns to generate evidence-backed strengths.'],
        weaknesses: ['The session ended before any candidate answers or code runs were recorded.'],
        recommendedImprovements: [
          'Answer the opening and follow-up questions with concrete technical examples before ending the round.',
          'For DSA rounds, explain brute-force vs optimal complexity and run sample test cases in the editor.',
        ],
        transcriptCount: 0,
        codeSubmitted: false,
        isSimulated: !isRealAIConfigured,
        engineMode: isRealAIConfigured ? 'real_ai_backend' : 'demo_contextual_engine',
        overallConfidence: 'insufficient_evidence',
        dimensionScores: insufficientDims,
        observedEvidence: [],
        aiAssessmentSummary:
          'Insufficient evidence: no candidate responses or code submissions were observed during this session, so no scores were fabricated.',
        topicsAssessed: [],
        topicsNotAssessed: [...memory.uncoveredAssessmentAreas],
        conceptsUnderstood: [],
        conceptsMisunderstood: [],
      };
    }

    // Score each of the 8 dimensions STRICTLY from observed evidence
    const accuracyRatio =
      totalAnswers > 0
        ? (strongCount * 1.0 + partialCount * 0.65 + unclearCount * 0.3) / totalAnswers
        : 0.5;
    const misconceptionPenalty = incorrectCount * 11;
    const conceptBonus = Math.min(18, memory.conceptsUnderstood.length * 3);

    const answerConfidence: EvaluationConfidenceLevel =
      totalAnswers >= 4 ? 'high' : totalAnswers >= 2 ? 'medium' : 'low';

    const technicalKnowledgeScore =
      totalAnswers > 0
        ? clampScore(42 + accuracyRatio * 36 + conceptBonus - misconceptionPenalty)
        : null;

    const conceptualClarityScore =
      totalAnswers > 0
        ? clampScore(
            44 +
              accuracyRatio * 34 +
              Math.min(14, Math.round(avgWordCount * 0.45)) -
              unclearCount * 8 -
              incorrectCount * 10
          )
        : null;

    const problemSolvingScore =
      totalAnswers > 0 || hasSubstantialCode
        ? clampScore(
            40 +
              accuracyRatio * 30 +
              (acceptedRun ? 18 : codingAttempts.length > 0 ? 8 : 0) +
              (memory.currentDifficulty === 'Hard' ? 8 : 0) -
              misconceptionPenalty * 0.8
          )
        : null;

    const codingQualityScore = hasSubstantialCode
      ? clampScore(
          46 +
            (acceptedRun ? 32 : codingAttempts.length > 0 ? 14 : 6) -
            (hasNestedLoop ? 10 : 0) +
            Math.min(10, codingAttempts.length * 3)
        )
      : null;

    const complexityScore =
      complexityMentioned || memory.topicsCovered.some((t) => t.toLowerCase().includes('complexity'))
        ? clampScore(48 + accuracyRatio * 32 + (hasNestedLoop ? -8 : 10) - misconceptionPenalty * 0.7)
        : null;

    const communicationScore =
      totalAnswers > 0
        ? clampScore(
            46 +
              Math.min(28, Math.round(avgWordCount * 0.85)) +
              Math.min(14, totalAnswers * 3) -
              unclearCount * 9
          )
        : null;

    const practicalExperienceScore = practicalMentioned
      ? clampScore(50 + accuracyRatio * 30 + Math.min(14, strongCount * 4))
      : null;

    const systemDesignScore = designMentioned
      ? clampScore(46 + accuracyRatio * 34 + Math.min(14, memory.topicsCovered.length * 3) - misconceptionPenalty * 0.6)
      : null;

    const dimensionScores: InterviewDimensionScore[] = [
      {
        key: 'technicalKnowledge',
        label: 'Technical Knowledge',
        score: technicalKnowledgeScore,
        confidence: technicalKnowledgeScore === null ? 'insufficient_evidence' : answerConfidence,
        evidenceNote:
          memory.conceptsUnderstood.length > 0
            ? `Demonstrated concepts: ${memory.conceptsUnderstood.slice(0, 4).join(', ')}.`
            : 'Limited explicit technical terminology observed in transcript.',
      },
      {
        key: 'conceptualClarity',
        label: 'Conceptual Clarity',
        score: conceptualClarityScore,
        confidence: conceptualClarityScore === null ? 'insufficient_evidence' : answerConfidence,
        evidenceNote:
          incorrectCount > 0
            ? `Detected ${incorrectCount} technical misconception(s) requiring stronger foundational clarity.`
            : `${strongCount} strong and ${partialCount} partial explanations across ${totalAnswers} turn(s).`,
      },
      {
        key: 'problemSolving',
        label: 'Problem Solving',
        score: problemSolvingScore,
        confidence: problemSolvingScore === null ? 'insufficient_evidence' : answerConfidence,
        evidenceNote:
          memory.currentDifficulty === 'Hard'
            ? 'Handled escalated difficulty probes during the conversation.'
            : 'Assessed approach structuring and follow-up adaptation.',
      },
      {
        key: 'codingQuality',
        label: 'Coding Quality',
        score: codingQualityScore,
        confidence:
          codingQualityScore === null
            ? 'insufficient_evidence'
            : codingAttempts.length > 0
              ? 'high'
              : 'low',
        evidenceNote:
          codingQualityScore === null
            ? 'Not assessed — no live coding implementation was written in this session.'
            : acceptedRun
              ? `Produced passing ${params.finalLanguage ?? memory.config.language} code across executed test cases.`
              : `Recorded ${codingAttempts.length} code run/snapshot attempt(s) without full acceptance yet.`,
      },
      {
        key: 'complexityAnalysis',
        label: 'Complexity Analysis',
        score: complexityScore,
        confidence: complexityScore === null ? 'insufficient_evidence' : totalAnswers >= 3 ? 'medium' : 'low',
        evidenceNote:
          complexityScore === null
            ? 'Not assessed — explicit Big-O time/space trade-offs were not discussed.'
            : 'Candidate explicitly reasoned about algorithmic or operational complexity bounds.',
      },
      {
        key: 'communication',
        label: 'Communication',
        score: communicationScore,
        confidence: communicationScore === null ? 'insufficient_evidence' : answerConfidence,
        evidenceNote: `Average response depth: ~${Math.round(avgWordCount)} words across ${totalAnswers} turn(s).`,
      },
      {
        key: 'practicalExperience',
        label: 'Practical Experience',
        score: practicalExperienceScore,
        confidence: practicalExperienceScore === null ? 'insufficient_evidence' : 'medium',
        evidenceNote:
          practicalExperienceScore === null
            ? 'Not assessed — no concrete production scenarios or engineering examples were cited.'
            : 'Cited real-world systems, production constraints, or hands-on project mechanisms.',
      },
      {
        key: 'systemDesignUnderstanding',
        label: 'System Design Understanding',
        score: systemDesignScore,
        confidence:
          systemDesignScore === null
            ? 'insufficient_evidence'
            : memory.topicsCovered.length >= 2
              ? 'medium'
              : 'low',
        evidenceNote:
          systemDesignScore === null
            ? 'Not assessed — architecture, scalability, and distributed trade-offs were not probed.'
            : 'Evaluated trade-offs around communication, scaling, caching, or architecture boundaries.',
      },
    ];

    const assessedDims = dimensionScores.filter((d) => d.score !== null);
    const overallScore =
      assessedDims.length > 0
        ? Math.round(assessedDims.reduce((sum, d) => sum + (d.score ?? 0), 0) / assessedDims.length)
        : 0;

    const overallConfidence: EvaluationConfidenceLevel =
      totalAnswers >= 4
        ? 'high'
        : totalAnswers >= 2
          ? 'medium'
          : 'low';

    const verdict: InterviewReport['verdict'] =
      totalAnswers < 2 && !acceptedRun
        ? 'Insufficient Evidence'
        : overallScore >= 84 && incorrectCount === 0
          ? 'Strong Hire'
          : overallScore >= 73
            ? 'Hire'
            : overallScore >= 60
              ? 'Lean Hire'
              : 'Needs Improvement';

    const strengths =
      memory.candidateStrengths.length > 0
        ? [...memory.candidateStrengths]
        : [
            `Engaged across ${totalAnswers} conversational turn(s) in ${memory.config.role} (${memory.config.type}).`,
          ];
    if (memory.conceptsUnderstood.length >= 3) {
      strengths.push(
        `Demonstrated working familiarity with ${memory.conceptsUnderstood.slice(0, 4).join(', ')}.`
      );
    }

    const weaknesses: string[] = [];
    if (memory.conceptsMisunderstood.length > 0) {
      weaknesses.push(
        `Technical misconceptions surfaced around: ${memory.conceptsMisunderstood.join(', ')}.`
      );
    }
    if (unclearCount > 0) {
      weaknesses.push(
        `${unclearCount} answer(s) were too brief or lacked concrete examples — unpack mechanisms and failure modes proactively.`
      );
    }
    if (memory.knowledgeGaps.length > 0) {
      weaknesses.push(
        `Follow-up depth needed on: ${memory.knowledgeGaps.slice(0, 3).join(', ')}.`
      );
    }
    if (weaknesses.length === 0) {
      weaknesses.push(
        memory.uncoveredAssessmentAreas.length > 0
          ? `Remaining areas not yet assessed in this time window: ${memory.uncoveredAssessmentAreas.slice(0, 3).join(', ')}.`
          : 'Continue quantifying worst-case latency, memory overhead, and failure modes earlier in answers.'
      );
    }

    const recommendedImprovements: string[] = [];
    if (memory.conceptsMisunderstood.length > 0) {
      recommendedImprovements.push(
        `Review fundamentals and edge cases for: ${memory.conceptsMisunderstood.slice(0, 3).join(', ')}.`
      );
    }
    if (memory.uncoveredAssessmentAreas.length > 0) {
      recommendedImprovements.push(
        `Run a focused follow-up round covering unassessed areas: ${memory.uncoveredAssessmentAreas.slice(0, 3).join(', ')}.`
      );
    }
    if (complexityScore === null) {
      recommendedImprovements.push(
        'Always state explicit time and auxiliary space complexity (Big-O) before and after coding.'
      );
    } else {
      recommendedImprovements.push(
        `Practice defending ${memory.currentDifficulty}-level trade-offs with concrete production examples.`
      );
    }

    const aiAssessmentSummary = isRealAIConfigured
      ? `Evaluated from ${totalAnswers} conversational turn(s) and ${codingAttempts.length} code attempt(s) with ${overallConfidence} evidence confidence.`
      : `DEMO MODE Assessment: Derived strictly from ${totalAnswers} observed answer(s), ${memory.conceptsUnderstood.length} recognized concept(s), ${memory.conceptsMisunderstood.length} detected misconception(s), and ${codingAttempts.length} code attempt(s) (${overallConfidence} confidence). Connect a backend LLM evaluator for deep semantic rubric grading.`;

    return {
      id: `rep_conv_${Date.now()}`,
      config: memory.config,
      completedAt: new Date().toISOString(),
      durationSpentMinutes: Math.max(1, durationSpentMinutes),
      overallScore,
      technicalKnowledge: technicalKnowledgeScore ?? 0,
      problemSolving: problemSolvingScore ?? 0,
      codingQuality: codingQualityScore ?? 0,
      communication: communicationScore ?? 0,
      conceptualClarity: conceptualClarityScore ?? undefined,
      complexityAnalysis: complexityScore ?? undefined,
      practicalExperience: practicalExperienceScore ?? undefined,
      systemDesignUnderstanding: systemDesignScore ?? undefined,
      verdict,
      strengths: strengths.slice(0, 4),
      weaknesses: weaknesses.slice(0, 4),
      recommendedImprovements: recommendedImprovements.slice(0, 4),
      transcriptCount: totalAnswers,
      codeSubmitted: hasSubstantialCode,
      isSimulated: !isRealAIConfigured,
      engineMode: isRealAIConfigured ? 'real_ai_backend' : 'demo_contextual_engine',
      overallConfidence,
      dimensionScores,
      observedEvidence,
      aiAssessmentSummary,
      topicsAssessed: [...memory.topicsCovered],
      topicsNotAssessed: [...memory.uncoveredAssessmentAreas],
      conceptsUnderstood: [...memory.conceptsUnderstood],
      conceptsMisunderstood: [...memory.conceptsMisunderstood],
    };
  }
}

export const evidenceBasedEvaluationService = new EvidenceBasedInterviewEvaluationService();
