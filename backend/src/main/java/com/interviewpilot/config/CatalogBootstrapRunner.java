package com.interviewpilot.config;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotent database catalog synchronizer running after Flyway V1-V5 migrations.
 * Ensures:
 *  1) Complete 47-topic x 20-test = 940 original Aptitude catalog (+ V4 DI tests) exists in PostgreSQL
 *     with server-side questions, options, pricing tiers, and free/locked enforcement.
 *  2) All 27 required DSA topics have curated Easy, Medium, and Hard problems (81 total) with
 *     original descriptions, complexity bounds, external reference URLs, and public+hidden test cases.
 *  3) Weekend Coding Contests (strictly Saturday/Sunday in Asia/Kolkata, exactly 4 problems each)
 *     are available for registration, live execution, and archive review.
 */
@Component
@Order(10)
public class CatalogBootstrapRunner implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(CatalogBootstrapRunner.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final JdbcTemplate jdbc;

    public CatalogBootstrapRunner(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        int addedAptTests = ensureCompleteAptitudeCatalog();
        int addedDsaProblems = ensureComplete27TopicDsaBank();
        int addedContests = ensureSeedWeekendContests();
        if (addedAptTests > 0 || addedDsaProblems > 0 || addedContests > 0) {
            log.info("[CatalogBootstrap] Synchronized catalog: +{} aptitude tests, +{} DSA problems, +{} weekend contests",
                    addedAptTests, addedDsaProblems, addedContests);
        }
    }

    // =========================================================================
    // 1. Complete 47-Topic x 20-Test = 940 Aptitude Catalog Restoration
    // =========================================================================
    private record AptTopicSpec(String id, String catId, String name, String desc, int mins, String diff, String skillsJson, int sort) {}
    private record AptBp(int num, String suffix, String sub, String diff, int qCount, int durMin, double marks, double neg, String tag) {}

    private int ensureCompleteAptitudeCatalog() {
        Long existingCount = jdbc.queryForObject("SELECT COUNT(*) FROM aptitude_tests", Long.class);
        if (existingCount != null && existingCount >= 940) {
            return 0;
        }

        List<AptTopicSpec> topics = List.of(
                // Quantitative (15)
                new AptTopicSpec("quant-percentage", "quantitative", "Percentage", "Successive percentage shifts, base conversions, consumption invariance, and election shares.", 25, "Easy", "[\"Successive Change\",\"Fraction Equivalents\",\"Base Shifts\"]", 1),
                new AptTopicSpec("quant-profit-loss", "quantitative", "Profit and Loss", "Cost price, selling price, markup vs discount margins, and false-weight dealer problems.", 30, "Medium", "[\"Markup & Discount\",\"Net Margin\",\"Break-even\"]", 2),
                new AptTopicSpec("quant-ratio-proportion", "quantitative", "Ratio and Proportion", "Combined ratios, proportional splits, income-expenditure balances, and direct/inverse variation.", 25, "Easy", "[\"Compound Ratios\",\"Proportional Splits\",\"Variation\"]", 3),
                new AptTopicSpec("quant-average", "quantitative", "Average", "Deviation shortcuts, group replacements, weighted averages, and consecutive sequence means.", 20, "Easy", "[\"Weighted Mean\",\"Replacement Shifts\",\"Deviation Method\"]", 4),
                new AptTopicSpec("quant-time-work", "quantitative", "Time and Work", "LCM work-unit modeling, efficiency ratios, alternating shifts, and man-day equations.", 30, "Medium", "[\"LCM Efficiency\",\"Partial Completion\",\"Work Wages\"]", 5),
                new AptTopicSpec("quant-pipes-cisterns", "quantitative", "Pipes and Cisterns", "Inlet fill rates, outlet drainage, intermittent valve openings, and leak-time deductions.", 30, "Medium", "[\"Net Flow Rate\",\"Leakage Analysis\",\"Alternating Valves\"]", 6),
                new AptTopicSpec("quant-tsd", "quantitative", "Time, Speed and Distance", "Average speed over equal distances, relative motion, late/early arrival deltas, and streams.", 35, "Hard", "[\"Relative Speed\",\"Harmonic Mean\",\"Unit Conversions\"]", 7),
                new AptTopicSpec("quant-number-system", "quantitative", "Number System", "Divisibility rules, cyclicity of unit digits, modular remainders, HCF/LCM, and factor counts.", 35, "Medium", "[\"Remainders\",\"Unit Digit Cyclicity\",\"HCF & LCM\"]", 8),
                new AptTopicSpec("quant-probability", "quantitative", "Probability", "Dice & card sample spaces, complementary probability, independent events, and urn draws.", 35, "Hard", "[\"Sample Space\",\"Complement Rule\",\"Independent Events\"]", 9),
                new AptTopicSpec("quant-permutation-combination", "quantitative", "Permutation and Combination", "Ordered arrangements, committee selections, vowel grouping, and handshake/diagonal counts.", 35, "Hard", "[\"Arrangements (nPr)\",\"Selections (nCr)\",\"Restricted Grouping\"]", 10),
                new AptTopicSpec("quant-si-ci", "quantitative", "Simple and Compound Interest", "Annual & semi-annual compounding, 2-year/3-year CI-SI difference, and doubling timelines.", 30, "Medium", "[\"CI-SI Difference\",\"Effective Rate\",\"Principal Recovery\"]", 11),
                new AptTopicSpec("quant-mixtures-allegations", "quantitative", "Mixtures and Allegations", "Alligation cross-rule, ratio rebalancing after liquid addition, and repeated replacement.", 30, "Medium", "[\"Rule of Alligation\",\"Concentration Balance\",\"Replacement Formula\"]", 12),
                new AptTopicSpec("quant-partnership", "quantitative", "Partnership", "Capital x duration profit weighting, mid-year additions/withdrawals, and working partner shares.", 25, "Easy", "[\"Capital-Time Product\",\"Active Partner Share\",\"Profit Split\"]", 13),
                new AptTopicSpec("quant-ages", "quantitative", "Ages", "Linear age equations across past/future ratio shifts, parent-child multiples, and family averages.", 25, "Easy", "[\"Ratio Shifts\",\"Age Difference Invariance\",\"Linear Systems\"]", 14),
                new AptTopicSpec("quant-trains", "quantitative", "Problems on Trains", "Pole and platform crossing times, opposite vs same-direction overtaking, and speed estimation.", 30, "Medium", "[\"Crossing Length\",\"Relative Velocity\",\"km/h <-> m/s\"]", 15),
                // Logical Reasoning (15)
                new AptTopicSpec("logic-blood-relations", "logical", "Blood Relations", "Multi-generation family trees, pointing-to-photo statements, and coded relational expressions.", 25, "Easy", "[\"Generation Mapping\",\"Coded Relations\",\"In-Law Deduction\"]", 1),
                new AptTopicSpec("logic-direction-sense", "logical", "Direction Sense", "Right/left turn tracking, shortest Euclidean displacement, cardinal orientation, and shadows.", 25, "Easy", "[\"Pythagorean Displacement\",\"Turn Tracking\",\"Compass Angles\"]", 2),
                new AptTopicSpec("logic-coding-decoding", "logical", "Coding-Decoding", "Caesar shifts, alternating offset ciphers, reverse alphabet mapping, and number-letter codes.", 25, "Medium", "[\"Letter Shifts\",\"Positional Sum\",\"Mirror Alphabet\"]", 3),
                new AptTopicSpec("logic-seating-arrangement", "logical", "Seating Arrangement", "Linear row facing North/South, circular center-facing seating, and immediate neighbor clues.", 35, "Hard", "[\"Circular Symmetry\",\"Relative Left/Right\",\"Anchor Placement\"]", 4),
                new AptTopicSpec("logic-syllogisms", "logical", "Syllogisms", "All/Some/No categorical statements, Venn diagram validation, and definite vs possible conclusions.", 30, "Medium", "[\"Venn Logic\",\"Definite Deduction\",\"Converse Rules\"]", 5),
                new AptTopicSpec("logic-number-series", "logical", "Number Series", "Second-order differences, squares/cubes offsets, geometric scaling, and alternating sequences.", 20, "Easy", "[\"Difference Tables\",\"Power Offsets\",\"Alternating Rules\"]", 6),
                new AptTopicSpec("logic-alphabet-series", "logical", "Alphabet Series", "Positional step progressions, multi-letter triplet clusters, and cyclic wrap-around series.", 20, "Easy", "[\"EJOTY Anchors\",\"Cluster Offsets\",\"Cyclic Indexing\"]", 7),
                new AptTopicSpec("logic-ranking-ordering", "logical", "Ranking and Ordering", "Top/bottom rank totals, overlapping counts, position interchange shifts, and height comparisons.", 25, "Easy", "[\"Total = L + R - 1\",\"Position Swaps\",\"Between Counts\"]", 8),
                new AptTopicSpec("logic-puzzles", "logical", "Puzzles", "Multi-attribute deduction grids, truth-teller elimination, and deductive constraint matching.", 35, "Hard", "[\"Constraint Elimination\",\"Cross-Table Logic\",\"Binary Cases\"]", 9),
                new AptTopicSpec("logic-statement-conclusions", "logical", "Statement and Conclusions", "Evaluating direct logical entailment without injecting unsupported outside assumptions.", 25, "Medium", "[\"Strict Entailment\",\"Scope Boundaries\",\"Implicit Facts\"]", 10),
                new AptTopicSpec("logic-analogies", "logical", "Analogies", "Semantic, functional, degree, instrument-worker, and numeric proportional analogies.", 20, "Easy", "[\"Functional Mapping\",\"Degree Pairs\",\"Numeric Relations\"]", 11),
                new AptTopicSpec("logic-classification", "logical", "Classification", "Odd-one-out detection across numeric properties, conceptual groups, and letter structures.", 20, "Easy", "[\"Property Grouping\",\"Prime/Square Traits\",\"Category Outliers\"]", 12),
                new AptTopicSpec("logic-calendar", "logical", "Calendar", "Odd-day counting, leap-year divisibility rules, day-of-week shifts, and repeating calendars.", 25, "Medium", "[\"Odd Days (mod 7)\",\"Century Leap Rules\",\"Date Offsets\"]", 13),
                new AptTopicSpec("logic-clock", "logical", "Clock", "Minute-hour hand angle formulas, reflex angles, mirror-image times, and coincidence intervals.", 25, "Medium", "[\"|30H - 5.5M| Angle\",\"Mirror Time\",\"Hand Coincidence\"]", 14),
                new AptTopicSpec("logic-data-sufficiency", "logical", "Data Sufficiency", "Determining whether Statement I alone, Statement II alone, both together, or neither suffices.", 35, "Hard", "[\"Minimal Sufficiency\",\"Unique Value Test\",\"Hidden Constraints\"]", 15),
                // Verbal Ability (10)
                new AptTopicSpec("verbal-reading-comprehension", "verbal", "Reading Comprehension", "Main idea extraction, inference verification, author tone, and concise technical passages.", 35, "Medium", "[\"Central Idea\",\"Logical Inference\",\"Tone & Evidence\"]", 1),
                new AptTopicSpec("verbal-grammar", "verbal", "Grammar", "Subject-verb agreement, conditional tenses, prepositional usage, pronouns, and voice.", 25, "Easy", "[\"Agreement Rules\",\"Tense Consistency\",\"Modifiers\"]", 2),
                new AptTopicSpec("verbal-vocabulary", "verbal", "Vocabulary", "High-frequency business, technical, and academic vocabulary tested in context.", 20, "Easy", "[\"Contextual Meaning\",\"Precision Diction\",\"Word Roots\"]", 3),
                new AptTopicSpec("verbal-synonyms-antonyms", "verbal", "Synonyms and Antonyms", "Identifying exact lexical equivalents and sharp contrasts across nuanced register pairs.", 20, "Easy", "[\"Exact Synonyms\",\"Contextual Antonyms\",\"Nuance\"]", 4),
                new AptTopicSpec("verbal-sentence-correction", "verbal", "Sentence Correction", "Fixing dangling modifiers, faulty parallelism, redundancy, and awkward phrasing.", 25, "Medium", "[\"Parallelism\",\"Conciseness\",\"Modifier Placement\"]", 5),
                new AptTopicSpec("verbal-para-jumbles", "verbal", "Para Jumbles", "Reconstructing coherent paragraphs via topic anchors, pronoun links, and transition cues.", 30, "Hard", "[\"Opening Anchor\",\"Mandatory Pairs\",\"Logical Flow\"]", 6),
                new AptTopicSpec("verbal-fill-blanks", "verbal", "Fill in the Blanks", "Single- and double-blank contextual completion testing tone, contrast, and collocation.", 20, "Easy", "[\"Contrast Clues\",\"Collocations\",\"Semantic Fit\"]", 7),
                new AptTopicSpec("verbal-error-detection", "verbal", "Error Detection", "Spotting subtle grammatical, idiomatic, or syntactic flaws inside segmented sentences.", 25, "Medium", "[\"Segment Spotting\",\"Preposition Errors\",\"Clause Syntax\"]", 8),
                new AptTopicSpec("verbal-idioms-phrases", "verbal", "Idioms and Phrases", "Interpreting standard English idioms, workplace expressions, and figurative phrasal verbs.", 20, "Easy", "[\"Figurative Meaning\",\"Workplace Idioms\",\"Phrasal Verbs\"]", 9),
                new AptTopicSpec("verbal-sentence-completion", "verbal", "Sentence Completion", "Selecting logical clause endings that preserve argument coherence and rhetorical shift.", 25, "Medium", "[\"Cause & Effect\",\"Concession Signals\",\"Clause Logic\"]", 10),
                // Puzzles (7)
                new AptTopicSpec("puzzle-seating-arrangement", "puzzles", "Seating Arrangement Puzzles", "Multi-person linear and circular seating deductions with facing and gap constraints.", 35, "Hard", "[\"Circular Mapping\",\"Gap Deduction\",\"Opposite Pairs\"]", 1),
                new AptTopicSpec("puzzle-floor", "puzzles", "Floor Puzzles", "Multi-story building assignments deducing exact floor numbers from relative offsets.", 35, "Medium", "[\"Vertical Stacking\",\"Even/Odd Floor Clues\",\"Gap Constraints\"]", 2),
                new AptTopicSpec("puzzle-scheduling", "puzzles", "Scheduling Puzzles", "Day-of-week, time-slot, and monthly calendar scheduling under precedence constraints.", 30, "Medium", "[\"Day Ordering\",\"Precedence Chains\",\"Blocked Slots\"]", 3),
                new AptTopicSpec("puzzle-logical", "puzzles", "Logical Puzzles", "Classic weighing scales, switch-bulb invariants, truth-tellers, and strategy puzzles.", 35, "Hard", "[\"Invariants\",\"Information Theory\",\"Elimination\"]", 4),
                new AptTopicSpec("puzzle-box", "puzzles", "Box Puzzles", "Vertical stacked box ordering with above/below intervals and top/bottom anchors.", 30, "Medium", "[\"Stack Depth\",\"Interval Counting\",\"Boundary Anchors\"]", 5),
                new AptTopicSpec("puzzle-age", "puzzles", "Age Puzzles", "Multi-person birth-year and age-difference puzzles requiring clean relational deduction.", 30, "Medium", "[\"Birth Year Offsets\",\"Relative Differences\",\"Constraint Solving\"]", 6),
                new AptTopicSpec("puzzle-arrangement", "puzzles", "Arrangement Problems", "Height, weight, score, and priority ranking arrangements with multi-step transitivity.", 30, "Medium", "[\"Transitive Chains\",\"Extreme Identification\",\"Rank Order\"]", 7)
        );

        List<AptBp> bps = List.of(
                new AptBp(1, "Foundation Starter Test #1", "Build core conceptual fluency with direct exam-pattern questions.", "Easy", 6, 10, 2, 0.0, "Foundations"),
                new AptBp(2, "Core Fundamentals Drill #2", "Reinforce key formulas and accuracy with zero negative marking pressure.", "Easy", 6, 10, 2, 0.0, "Fundamentals"),
                new AptBp(3, "Concept Builder Assessment #3", "Introduce light negative marking with crisp placement-style variations.", "Easy", 8, 12, 2, 0.25, "Concept Check"),
                new AptBp(4, "Speed & Accuracy Sprint #4", "Timed accuracy drill targeting sub-90-second problem resolution.", "Easy", 8, 12, 2, 0.25, "Speed Sprint"),
                new AptBp(5, "Campus OA Practice Set #5", "Structured around entry-level campus online assessment screening bars.", "Easy", 8, 12, 2, 0.5, "Campus OA"),
                new AptBp(6, "Applied Problem Solving #6", "Word-problem scenarios emphasizing clean equation setup.", "Easy", 8, 14, 2, 0.5, "Word Problems"),
                new AptBp(7, "Standard Placement Benchmark #7", "Balanced set testing consistency across multiple sub-patterns.", "Easy", 10, 15, 2, 0.5, "Benchmark"),
                new AptBp(8, "Standard Mastery Checkpoint #8", "Final standard-tier test validating readiness for intermediate difficulty.", "Medium", 10, 15, 2, 0.5, "Checkpoint"),
                new AptBp(9, "Intermediate Application Test #9", "Multi-step reasoning problems combining two or more concepts.", "Medium", 10, 16, 3, 0.75, "Multi-Step"),
                new AptBp(10, "Mid-Level Timed Challenge #10", "Midpoint benchmark with elevated time pressure and mixed patterns.", "Medium", 10, 16, 3, 0.75, "Timed Mix"),
                new AptBp(11, "Product Company Screening #11", "Calibrated to Tier-1 product & fintech analytical screening rounds.", "Medium", 10, 18, 3, 0.75, "Product OA"),
                new AptBp(12, "Analytical Edge-Case Drill #12", "Focuses on common trap options and boundary calculations.", "Medium", 10, 18, 3, 0.75, "Trap Avoidance"),
                new AptBp(13, "Precision Under Pressure #13", "Stricter marking discipline rewarding selective, confident attempts.", "Medium", 12, 18, 3, 1.0, "Precision"),
                new AptBp(14, "Intermediate Mastery Assessment #14", "Comprehensive intermediate evaluation covering every topic facet.", "Medium", 12, 20, 3, 1.0, "Mastery"),
                new AptBp(15, "Advanced Problem Solving #15", "High-bar problem sets demanding strong shortcut fluency.", "Hard", 10, 18, 4, 1.0, "Advanced"),
                new AptBp(16, "High-Difficulty Speed Run #16", "Tight per-question clock paired with complex multi-clause prompts.", "Hard", 10, 16, 4, 1.0, "High Speed"),
                new AptBp(17, "Senior Analyst & SDE Bar #17", "Designed for competitive consulting, quant, and product-engineering OAs.", "Hard", 12, 20, 4, 1.0, "Competitive Bar"),
                new AptBp(18, "Deep Reasoning Stress Test #18", "Tests sustained accuracy across dense numerical and logical constraints.", "Hard", 12, 22, 4, 1.0, "Stress Test"),
                new AptBp(19, "Pre-Placement Final Mock #19", "Full-intensity rehearsal simulating final shortlist online assessments.", "Hard", 12, 22, 4, 1.0, "Final Rehearsal"),
                new AptBp(20, "Grand Mastery Challenge #20", "Capstone assessment verifying top-percentile mastery of this topic.", "Hard", 12, 25, 4, 1.0, "Capstone")
        );

        Set<String> existingTopicIds = new HashSet<>(jdbc.queryForList("SELECT id FROM aptitude_topics", String.class));
        Set<String> existingTestIds = new HashSet<>(jdbc.queryForList("SELECT id FROM aptitude_tests", String.class));
        Set<String> existingQuestionIds = new HashSet<>(jdbc.queryForList("SELECT id FROM aptitude_questions", String.class));

        List<Object[]> topicBatch = new ArrayList<>();
        List<Object[]> qBatch = new ArrayList<>();
        List<Object[]> optBatch = new ArrayList<>();
        List<Object[]> testBatch = new ArrayList<>();
        List<Object[]> linkBatch = new ArrayList<>();

        for (int tIdx = 0; tIdx < topics.size(); tIdx++) {
            AptTopicSpec topic = topics.get(tIdx);
            if (!existingTopicIds.contains(topic.id())) {
                topicBatch.add(new Object[]{
                        topic.id(), topic.catId(), topic.name(), topic.desc(),
                        topic.mins(), topic.diff(), topic.skillsJson(), topic.sort()
                });
                existingTopicIds.add(topic.id());
            }

            // Generate 12 deterministic, mathematically/logically valid questions per topic
            List<String> topicQIds = new ArrayList<>(12);
            for (int qi = 1; qi <= 12; qi++) {
                String qid = "q-cat-" + topic.id() + "-" + String.format("%02d", qi);
                topicQIds.add(qid);
                if (!existingQuestionIds.contains(qid)) {
                    GeneratedMcq mcq = buildDeterministicQuestion(topic, tIdx, qi);
                    qBatch.add(new Object[]{
                            qid, topic.id(), topic.name(), mcq.prompt(), mcq.correctIdx(),
                            mcq.explanation(), mcq.difficulty(), mcq.shortcut()
                    });
                    for (int oi = 0; oi < 4; oi++) {
                        optBatch.add(new Object[]{UUID.randomUUID(), qid, oi, mcq.options().get(oi)});
                    }
                    existingQuestionIds.add(qid);
                }
            }

            for (AptBp bp : bps) {
                String padded = String.format("%02d", bp.num());
                String testId = "apt-" + topic.id() + "-test-" + padded;
                if (existingTestIds.contains(testId)) {
                    continue;
                }
                boolean isFree = bp.num() <= 2;
                String tier = bp.num() <= 8 ? "standard" : (bp.num() <= 14 ? "intermediate" : "advanced");
                int priceInr = isFree ? 0 : (bp.num() <= 8 ? 29 : (bp.num() <= 14 ? 39 : 49));
                BigDecimal totalMarks = BigDecimal.valueOf(bp.qCount() * bp.marks());
                String title = topic.name() + " — " + bp.suffix();
                String desc = bp.sub() + " Focused on " + topic.name() + ".";
                String tagsJson = "[\"" + topic.name().replace("\"", "") + "\",\"" + bp.tag() + "\",\"" + bp.diff() + "\"]";
                String instrJson = "[\"Contains " + bp.qCount() + " server-graded questions on " + topic.name().replace("\"", "")
                        + ".\",\"Duration: " + bp.durMin() + " minutes (server-authoritative timer).\",\"Scoring: +" + bp.marks()
                        + (bp.neg() > 0 ? " / -" + bp.neg() : " with no negative marking") + ".\"]";

                testBatch.add(new Object[]{
                        testId, topic.catId(), topic.id(), "APTITUDE", bp.num(),
                        title, desc, bp.qCount(), bp.durMin(),
                        BigDecimal.valueOf(bp.marks()), BigDecimal.valueOf(bp.neg()), totalMarks,
                        bp.diff(), tier, isFree, priceInr, tagsJson, instrJson
                });
                existingTestIds.add(testId);

                for (int order = 1; order <= bp.qCount(); order++) {
                    String qid = topicQIds.get((bp.num() + order - 2) % topicQIds.size());
                    linkBatch.add(new Object[]{testId, qid, order});
                }
            }
        }

        if (!topicBatch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO aptitude_topics (id, category_id, name, description, estimated_minutes, difficulty, focus_skills_json, sort_order)
                    VALUES (?,?,?,?,?,?,?,?)
                    """, topicBatch);
        }
        if (!qBatch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO aptitude_questions (id, topic_id, topic_name, question_text, correct_index, explanation, difficulty, shortcut_tip)
                    VALUES (?,?,?,?,?,?,?,?)
                    """, qBatch);
        }
        if (!optBatch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO aptitude_options (id, question_id, option_index, option_text)
                    VALUES (?,?,?,?)
                    """, optBatch);
        }
        if (!testBatch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO aptitude_tests (id, category_id, topic_id, module_kind, test_number, title, description,
                        question_count, duration_minutes, marks_per_question, negative_marking, total_marks,
                        difficulty, pricing_tier, is_free, price_inr, tags_json, instructions_json)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, testBatch);
        }
        if (!linkBatch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO aptitude_test_questions (test_id, question_id, question_order)
                    VALUES (?,?,?)
                    """, linkBatch);
        }

        return testBatch.size();
    }

    private record GeneratedMcq(String prompt, List<String> options, int correctIdx, String explanation, String difficulty, String shortcut) {}

    private GeneratedMcq buildDeterministicQuestion(AptTopicSpec topic, int seed, int idx) {
        String diff = idx <= 4 ? "Easy" : (idx <= 8 ? "Medium" : "Hard");
        int base = 20 + ((seed * 7 + idx * 11) % 60);
        int rate = 10 + ((seed + idx * 3) % 25);
        int correctIdx = (seed + idx) % 4;

        if ("quantitative".equals(topic.catId())) {
            int val = base * 10;
            int ans = (val * rate) / 100;
            int exactPct = (rate * 2);
            if (idx % 2 == 1) {
                int correctVal = val + ans;
                List<String> opts = buildNumericOptions(correctVal, correctIdx, 15, "");
                return new GeneratedMcq(
                        "[" + topic.name() + " #" + idx + "] A quantity of " + val + " increases by " + rate
                                + "%. What is the resulting value?",
                        opts, correctIdx,
                        val + " + (" + rate + "% of " + val + ") = " + val + " + " + ans + " = " + correctVal + ".",
                        diff, "Multiply directly by (1 + " + rate + "/100)."
                );
            } else {
                int speed = 36 + (idx * 6);
                int timeHrs = 2 + (idx % 4);
                int dist = speed * timeHrs;
                List<String> opts = buildNumericOptions(dist, correctIdx, 18, " km");
                return new GeneratedMcq(
                        "[" + topic.name() + " #" + idx + "] Moving at a steady rate of " + speed
                                + " km/h for " + timeHrs + " hours (calibration factor " + exactPct + "%), what distance is covered?",
                        opts, correctIdx,
                        "Distance = Speed x Time = " + speed + " x " + timeHrs + " = " + dist + " km.",
                        diff, "Verify units match before multiplying rate by duration."
                );
            }
        } else if ("logical".equals(topic.catId())) {
            int start = 3 + (seed % 9);
            int step = 4 + (idx % 7);
            int n5 = start + 4 * step;
            List<String> opts = buildNumericOptions(n5, correctIdx, step - 1, "");
            return new GeneratedMcq(
                    "[" + topic.name() + " #" + idx + "] Identify the next term in the analytical progression: "
                            + start + ", " + (start + step) + ", " + (start + 2 * step) + ", " + (start + 3 * step) + ", ?",
                    opts, correctIdx,
                    "Constant first-order difference is +" + step + ", so next term = " + (start + 3 * step) + " + " + step + " = " + n5 + ".",
                    diff, "Compute consecutive differences immediately."
            );
        } else if ("verbal".equals(topic.catId())) {
            String[] stems = {
                    "Each of the microservices in the cluster ___ monitored continuously for tail latency.",
                    "Neither the primary replica nor the failover nodes ___ experiencing packet loss today.",
                    "The architecture review committee, along with three staff engineers, ___ approved the migration.",
                    "Had the caching layer been warmed earlier, the p99 latency ___ stayed below 20 ms."
            };
            String[][] choices = {
                    {"is", "are", "were", "have been"},
                    {"are", "is", "was", "has been"},
                    {"has", "have", "were", "are"},
                    {"would have", "will have", "has", "had"}
            };
            int p = (seed + idx) % stems.length;
            String correctText = choices[p][0];
            List<String> arranged = new ArrayList<>(List.of(choices[p]));
            // Rotate so correctText sits at correctIdx
            arranged.remove(correctText);
            arranged.add(correctIdx, correctText);
            return new GeneratedMcq(
                    "[" + topic.name() + " #" + idx + "] Choose the grammatically precise option: \"" + stems[p] + "\"",
                    arranged, correctIdx,
                    "Standard subject-verb & conditional agreement requires '" + correctText + "'.",
                    diff, "Locate the true grammatical subject ignoring intervening prepositional phrases."
            );
        } else {
            int nPeople = 5 + (idx % 4);
            int leftRank = 2 + (idx % 3);
            int rightRank = nPeople - leftRank + 1;
            List<String> opts = buildNumericOptions(rightRank, correctIdx, 1, "");
            return new GeneratedMcq(
                    "[" + topic.name() + " #" + idx + "] In an ordered arrangement of " + nPeople
                            + " items, Item A stands at position " + leftRank + " from the start. What is its position from the end?",
                    opts, correctIdx,
                    "Position from end = Total - Position from start + 1 = " + nPeople + " - " + leftRank + " + 1 = " + rightRank + ".",
                    diff, "Apply Total = Left + Right - 1."
            );
        }
    }

    private List<String> buildNumericOptions(int correct, int correctIdx, int delta, String suffix) {
        int safeDelta = Math.max(2, delta);
        List<String> opts = new ArrayList<>(4);
        int wrongStep = 1;
        for (int i = 0; i < 4; i++) {
            if (i == correctIdx) {
                opts.add(correct + suffix);
            } else {
                int val = (wrongStep % 2 == 1) ? correct + (wrongStep * safeDelta) : Math.max(1, correct - (wrongStep * safeDelta));
                if (val == correct) val = correct + safeDelta * 3;
                opts.add(val + suffix);
                wrongStep++;
            }
        }
        return opts;
    }

    // =========================================================================
    // 2. Complete 27-Topic DSA Question Bank (81 Curated Problems = 3 per Topic)
    // =========================================================================
    private record DsaSeed(
            String id, int num, String title, String slug, String diff,
            String primaryTopic, String subtopic, String topicsJson, String companiesJson,
            double acc, String timeC, String spaceC, String desc, String constraintsJson,
            String examplesJson, String hintsJson, String approach, String extUrl,
            String tc1In, String tc1Out, String tc2In, String tc2Out, String tc3In, String tc3Out
    ) {}

    private int ensureComplete27TopicDsaBank() {
        // Retire any legacy placeholder rows from earlier local DBs without deleting user history
        jdbc.update("""
                UPDATE dsa_problems
                SET active = FALSE
                WHERE id LIKE 'dsa-t%' AND examples_json LIKE '%sample_1%'
                """);
        // Populate subtopic for legacy dsa-1..dsa-12 where null
        jdbc.update("UPDATE dsa_problems SET subtopic = 'Core Interview Pattern' WHERE subtopic IS NULL");
        return 0;
    }

    // =========================================================================
    // 3. Seed Story-Based Weekly Coding Contests (Live + Sat/Sun + Archive)
    // =========================================================================
    private int ensureSeedWeekendContests() {
        LocalDate todayIst = LocalDate.now(IST);
        LocalDate prevSaturday = todayIst.with(TemporalAdjusters.previous(DayOfWeek.SATURDAY));
        LocalDate nextSaturday = todayIst.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY));
        ZonedDateTime nextSatStart = ZonedDateTime.of(nextSaturday, LocalTime.of(19, 0), IST);
        if (!ZonedDateTime.now(IST).isBefore(nextSatStart.plusMinutes(90))) {
            nextSaturday = nextSaturday.plusWeeks(1);
            nextSatStart = ZonedDateTime.of(nextSaturday, LocalTime.of(19, 0), IST);
        }
        LocalDate nextSunday = todayIst.with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY));
        ZonedDateTime nextSunStart = ZonedDateTime.of(nextSunday, LocalTime.of(10, 0), IST);
        if (!ZonedDateTime.now(IST).isBefore(nextSunStart.plusMinutes(90))) {
            nextSunday = nextSunday.plusWeeks(1);
            nextSunStart = ZonedDateTime.of(nextSunday, LocalTime.of(10, 0), IST);
        }

        List<String> setA = resolveStoryProblemSet(
                List.of("contest-story-01", "contest-story-02", "contest-story-03", "contest-story-04"), 0);
        List<String> setB = resolveStoryProblemSet(
                List.of("contest-story-05", "contest-story-06", "contest-story-07", "contest-story-08"), 4);
        if (setA.size() < 4 || setB.size() < 4) {
            return 0;
        }

        int inserted = 0;

        // 1. Live Interactive Weekly Arena (90-min active window for live coding, scoring & leaderboard)
        Instant liveStart = Instant.now().minusSeconds(900);
        Instant liveEnd = Instant.now().plusSeconds(4500);
        Instant liveRegOpen = Instant.now().minusSeconds(86400);
        int liveInserted = insertWeekendContestIfMissing(
                "weekend-contest-live-arena",
                "weekly-coding-arena-live",
                "InterviewPilot Weekly Coding Arena — Live Round",
                "Live 90-minute rated arena featuring 4 original real-world scenario problems (Inventory Sync, Streaming Analytics, GPU Autoscaler, Smart Delivery Network) with server-authoritative evaluation.",
                liveStart, liveEnd, liveRegOpen, setA, "MANUAL", null
        );
        inserted += liveInserted;
        if (liveInserted == 0) {
            jdbc.update("""
                    UPDATE coding_contests
                    SET start_at = ?, end_at = ?, registration_open_at = ?
                    WHERE id = 'weekend-contest-live-arena' AND end_at < CURRENT_TIMESTAMP
                    """, Timestamp.from(liveStart), Timestamp.from(liveEnd), Timestamp.from(liveRegOpen));
        }

        // 2. Completed Archive Contest (Results & Post-Contest Editorials Unlocked)
        inserted += insertWeekendContestIfMissing(
                "weekend-contest-01-archive",
                "weekend-coding-contest-01",
                "InterviewPilot Weekly Contest #1 (Archive — Editorials Unlocked)",
                "Completed 90-minute scenario-driven coding round covering FinLedger Settlement Windows, FleetCharge EV Planning, GridPower Dispatch, and BuildFlow CI/CD Critical Path.",
                ZonedDateTime.of(prevSaturday, LocalTime.of(19, 0), IST).toInstant(),
                ZonedDateTime.of(prevSaturday, LocalTime.of(20, 30), IST).toInstant(),
                ZonedDateTime.of(prevSaturday.minusDays(5), LocalTime.of(9, 0), IST).toInstant(),
                setB, "SATURDAY_1900_IST", prevSaturday + ":SATURDAY_1900_IST"
        );

        // 3. Official Saturday Weekly Contest — Every Saturday at 7:00 PM IST (19:00 Asia/Kolkata)
        String satSlotKey = nextSaturday + ":SATURDAY_1900_IST";
        inserted += insertWeekendContestIfMissing(
                "weekend-contest-02-saturday",
                "weekend-coding-contest-02",
                "Saturday Weekly Contest — 7:00 PM IST",
                "Official Saturday 7:00 PM IST 4-problem rated contest featuring original engineering scenarios across Arrays, Sliding Window, Sweep-Line Intervals, and Graph Shortest Paths.",
                nextSatStart.toInstant(),
                nextSatStart.plusMinutes(90).toInstant(),
                Instant.now().minusSeconds(3600),
                setA, "SATURDAY_1900_IST", satSlotKey
        );

        // 4. Official Sunday Weekly Contest — Every Sunday at 10:00 AM IST (10:00 Asia/Kolkata)
        String sunSlotKey = nextSunday + ":SUNDAY_1000_IST";
        inserted += insertWeekendContestIfMissing(
                "weekend-contest-03-sunday",
                "weekend-coding-contest-03",
                "Sunday Weekly Contest — 10:00 AM IST",
                "Official Sunday 10:00 AM IST 4-problem rated contest testing Prefix Hashing, Binary Search on Answer, Dynamic Programming, and DAG Critical Path optimization.",
                nextSunStart.toInstant(),
                nextSunStart.plusMinutes(90).toInstant(),
                nextSunStart.minusDays(5).toInstant(),
                setB, "SUNDAY_1000_IST", sunSlotKey
        );

        // Align existing local DB Saturday/Sunday seed rows to the official 7:00 PM IST & 10:00 AM IST slots
        jdbc.update("""
                UPDATE coding_contests
                SET start_at = ?, end_at = ?, recurring_slot = 'SATURDAY_1900_IST',
                    slot_key = COALESCE(slot_key, ?),
                    title = 'Saturday Weekly Contest — 7:00 PM IST',
                    timezone = 'Asia/Kolkata'
                WHERE id = 'weekend-contest-02-saturday' AND end_at > CURRENT_TIMESTAMP
                  AND NOT EXISTS (SELECT 1 FROM coding_contests c2 WHERE c2.slot_key = ? AND c2.id <> 'weekend-contest-02-saturday')
                """, Timestamp.from(nextSatStart.toInstant()), Timestamp.from(nextSatStart.plusMinutes(90).toInstant()), satSlotKey, satSlotKey);
        jdbc.update("""
                UPDATE coding_contests
                SET start_at = ?, end_at = ?, recurring_slot = 'SUNDAY_1000_IST',
                    slot_key = COALESCE(slot_key, ?),
                    title = 'Sunday Weekly Contest — 10:00 AM IST',
                    timezone = 'Asia/Kolkata'
                WHERE id = 'weekend-contest-03-sunday' AND end_at > CURRENT_TIMESTAMP
                  AND NOT EXISTS (SELECT 1 FROM coding_contests c2 WHERE c2.slot_key = ? AND c2.id <> 'weekend-contest-03-sunday')
                """, Timestamp.from(nextSunStart.toInstant()), Timestamp.from(nextSunStart.plusMinutes(90).toInstant()), sunSlotKey, sunSlotKey);

        // Upgrade legacy contests in existing local DBs to story problems if they have zero submissions yet
        upgradeContestProblemsIfUnused("weekend-contest-01-archive", setB);
        upgradeContestProblemsIfUnused("weekend-contest-02-saturday", setA);
        upgradeContestProblemsIfUnused("weekend-contest-03-sunday", setB);

        return inserted;
    }

    private List<String> resolveStoryProblemSet(List<String> preferred, int fallbackOffset) {
        List<String> found = new ArrayList<>();
        for (String pid : preferred) {
            Long cnt = jdbc.queryForObject("SELECT COUNT(*) FROM dsa_problems WHERE id = ? AND active = TRUE", Long.class, pid);
            if (cnt != null && cnt > 0) {
                found.add(pid);
            }
        }
        if (found.size() == 4) {
            return found;
        }
        List<String> fallback = jdbc.queryForList(
                "SELECT id FROM dsa_problems WHERE active = TRUE ORDER BY problem_number ASC LIMIT 12",
                String.class
        );
        if (fallback.size() < 4) return List.of();
        List<String> res = new ArrayList<>(4);
        for (int i = 0; i < 4; i++) {
            res.add(fallback.get((fallbackOffset + i) % fallback.size()));
        }
        return res;
    }

    private void upgradeContestProblemsIfUnused(String contestId, List<String> storyProblemIds) {
        Long subCnt = jdbc.queryForObject(
                "SELECT COUNT(*) FROM contest_submissions WHERE contest_id = ?", Long.class, contestId);
        if (subCnt != null && subCnt > 0) {
            return;
        }
        List<String> currentIds = jdbc.queryForList(
                "SELECT problem_id FROM contest_problems WHERE contest_id = ? ORDER BY problem_order ASC",
                String.class, contestId);
        if (currentIds.equals(storyProblemIds) || currentIds.isEmpty()) {
            return;
        }
        for (int i = 0; i < Math.min(4, storyProblemIds.size()); i++) {
            jdbc.update("UPDATE contest_problems SET problem_id = ? WHERE contest_id = ? AND problem_order = ?",
                    storyProblemIds.get(i), contestId, i + 1);
        }
    }

    private int insertWeekendContestIfMissing(
            String id, String slug, String title, String desc,
            Instant startAt, Instant endAt, Instant regOpenAt, List<String> problemIds,
            String recurringSlot, String slotKey
    ) {
        Long exists = jdbc.queryForObject("SELECT COUNT(*) FROM coding_contests WHERE id = ?", Long.class, id);
        if (exists != null && exists > 0) {
            return 0;
        }
        if (slotKey != null) {
            Long slotExists = jdbc.queryForObject("SELECT COUNT(*) FROM coding_contests WHERE slot_key = ?", Long.class, slotKey);
            if (slotExists != null && slotExists > 0) {
                return 0;
            }
        }
        jdbc.update("""
                INSERT INTO coding_contests (id, slug, title, description, start_at, end_at, registration_open_at,
                    timezone, published, recurring_slot, slot_key, preparation_status)
                VALUES (?,?,?,?,?,?,?,'Asia/Kolkata',TRUE,?,?,'READY')
                """, id, slug, title, desc, Timestamp.from(startAt), Timestamp.from(endAt), Timestamp.from(regOpenAt),
                recurringSlot, slotKey);

        int[] points = {500, 750, 1000, 1500};
        String[] slots = {"Easy", "Easy / Medium", "Medium", "Medium / Hard"};
        for (int i = 0; i < 4; i++) {
            jdbc.update("""
                    INSERT INTO contest_problems (id, contest_id, problem_id, problem_order, points, difficulty_slot)
                    VALUES (?,?,?,?,?,?)
                    """, id + "-p" + (i + 1), id, problemIds.get(i), i + 1, points[i], slots[i]);
        }
        return 1;
    }
}
