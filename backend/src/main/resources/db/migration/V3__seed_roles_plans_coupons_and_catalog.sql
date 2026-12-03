-- ============================================================================
-- V3: Authoritative Seed Data (Roles, Exact Frontend Plans & Coupons,
--     Aptitude, Core Subjects, Learning Hub, College Prep, DSA & System Design)
-- ============================================================================

-- 1. RBAC Roles
INSERT INTO roles (id, name, description) VALUES
  ('11111111-1111-1111-1111-111111111101', 'USER', 'Standard InterviewPilot AI learner'),
  ('11111111-1111-1111-1111-111111111102', 'ADMIN', 'Platform administrator with full governance access'),
  ('11111111-1111-1111-1111-111111111103', 'CONTENT_MANAGER', 'Authorized to curate aptitude, subjects, DSA and system design content'),
  ('11111111-1111-1111-1111-111111111104', 'INSTITUTION_ADMIN', 'Campus placement / college cohort administrator');

-- 2. Subscription Plans (Exact match to src/data/pricingData.ts)
INSERT INTO subscription_plans (id, entitlement_id, name, badge, kind, billing_cycle, duration_days, interview_pack_credits, price_inr, description, features_json, highlighted, active) VALUES
  ('plan-free', 'free-base', 'Starter Free', NULL, 'plan', 'Free forever', NULL, 1, 0,
   'Start preparing immediately with free topic tests across every aptitude skill.',
   '["2 FREE tests on every single Aptitude topic (94 free tests total)","Core CS theory notes, topic MCQs & free subject mocks","DSA coding workspace with 12 curated interview problems","College semester notes, syllabus, practicals & viva guides","1 complimentary AI Mock Interview simulation preview"]',
   FALSE, TRUE),
  ('plan-pro-monthly', 'pro-monthly', 'InterviewPilot Pro', 'Most Popular', 'plan', 'per month', 30, 99, 799,
   'Full commercial SaaS access for placement-ready students and working engineers.',
   '["Unlocks ALL 846 paid Aptitude & Core Subject mock tests","Unlimited AI Mock Interview simulations & scorecards","Complete LLD & HLD system design evaluation rubrics","All 8 Learning Hub engineering tracks & code labs","Detailed analytics reports & personalized roadmaps"]',
   TRUE, TRUE),
  ('pack-mock-interviews', 'interview-pack-5', 'AI Mock Interview 5-Pack', 'Role-Focused', 'interview-pack', 'per pack', NULL, 5, 499,
   'Five full-length 45/60-min simulated interview sessions with detailed hiring rubrics.',
   '["5 full-length role-calibrated AI mock sessions","Choice of DSA, LLD, HLD, Core Tech, or Full Loop","Structured communication & coding quality feedback","Never expires — use anytime before interviews"]',
   FALSE, TRUE),
  ('bundle-aptitude-all', 'aptitude-all-pass', 'Complete Aptitude Test Pass', 'Best Value for Campus', 'test-bundle', 'one-time', NULL, 0, 399,
   'Unlock all 846 paid Aptitude tests across all 47 topics permanently.',
   '["Unlocks Tests 3-20 across every Quantitative, Logical, Verbal & Puzzle topic","Detailed step-by-step shortcut solutions & explanations","Topic-wise accuracy & timing breakdown","Individual tests also available separately from Rs.29-Rs.49"]',
   FALSE, TRUE);

-- 3. Coupons (Exact match to src/data/couponConfig.ts)
INSERT INTO coupons (id, code, description, discount_type, discount_value, min_purchase_amount, max_discount, max_redemptions, expires_at, active) VALUES
  ('22222222-2222-2222-2222-222222222201', 'PILOT10', '10% off on orders Rs.29 and above (up to Rs.100)', 'PERCENTAGE', 10, 29, 100, 10000, '2027-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222202', 'SAVE15', 'Flat Rs.15 off on orders Rs.39 and above', 'FIXED', 15, 39, NULL, 10000, '2027-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222203', 'STUDENT20', '20% off on orders Rs.49 and above (up to Rs.150)', 'PERCENTAGE', 20, 49, 150, 10000, '2027-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222204', 'PRO100', 'Flat Rs.100 off on bundles & subscriptions Rs.399+', 'FIXED', 100, 399, NULL, 10000, '2027-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222205', 'WELCOME50', 'Flat Rs.50 off on any paid test or plan (capped at payable total)', 'FIXED', 50, 29, NULL, 10000, '2027-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222206', 'EXPIRED25', 'Seasonal 25% off campaign (Expired)', 'PERCENTAGE', 25, 29, 100, 1000, '2025-12-31T23:59:59Z', TRUE),
  ('22222222-2222-2222-2222-222222222207', 'INACTIVE10', 'Paused partner promo (Inactive)', 'PERCENTAGE', 10, 29, NULL, 1000, '2027-12-31T23:59:59Z', FALSE);

-- 4. Aptitude Categories & Core Topics + Free & Paid Tests
INSERT INTO aptitude_categories (id, name, short_name, description, icon, accent_color, sort_order) VALUES
  ('quantitative', 'Quantitative Aptitude', 'Quant', 'Arithmetic, algebra, percentages, speed-time-distance and probability.', 'Calculator', '#7657F6', 1),
  ('logical', 'Logical Reasoning', 'Logical', 'Blood relations, syllogisms, seating arrangements and pattern series.', 'GitBranch', '#22D3EE', 2),
  ('verbal', 'Verbal Ability', 'Verbal', 'Reading comprehension, grammar precision, sentence correction and vocabulary.', 'BookOpen', '#10B981', 3),
  ('puzzles', 'Analytical Puzzles', 'Puzzles', 'Brain teasers, grid deduction, clocks, calendars and game theory.', 'Puzzle', '#F59E0B', 4);

INSERT INTO aptitude_topics (id, category_id, name, description, estimated_minutes, difficulty, focus_skills_json, sort_order) VALUES
  ('quant-percentage', 'quantitative', 'Percentages', 'Successive changes, election problems, and ratio conversions.', 15, 'Easy', '["Percentage Change","Fractions","Base Scaling"]', 1),
  ('quant-time-work', 'quantitative', 'Time & Work', 'Efficiency ratios, pipes & cisterns, and combined work rates.', 18, 'Medium', '["LCM Method","Efficiency Ratios"]', 2),
  ('logical-syllogism', 'logical', 'Syllogisms', 'Venn diagram deductions, possibility cases and negation logic.', 15, 'Medium', '["Deductive Logic","Venn Diagrams"]', 1),
  ('verbal-grammar', 'verbal', 'Sentence Correction', 'Subject-verb agreement, modifiers, parallelism and tense accuracy.', 15, 'Easy', '["Grammar","Parallelism"]', 1),
  ('puzzles-seating', 'puzzles', 'Seating & Deduction', 'Linear and circular arrangement constraints under timed conditions.', 20, 'Hard', '["Constraint Elimination","Spatial Logic"]', 1);

INSERT INTO aptitude_tests (id, category_id, topic_id, module_kind, test_number, title, description, question_count, duration_minutes, marks_per_question, negative_marking, total_marks, difficulty, pricing_tier, is_free, price_inr, tags_json, instructions_json) VALUES
  ('apt-quant-percentage-test-01', 'quantitative', 'quant-percentage', 'APTITUDE', 1, 'Percentages — Foundation Drill 01', 'Core percentage fundamentals and quick fraction conversions.', 3, 10, 1.00, 0.25, 3.00, 'Easy', 'standard', TRUE, 0, '["Percentages","Free","Campus"]', '["3 multiple-choice questions.","+1 for correct, -0.25 for incorrect."]'),
  ('apt-quant-percentage-test-03', 'quantitative', 'quant-percentage', 'APTITUDE', 3, 'Percentages — Standard Placement Test 03', 'Timed placement-grade percentage word problems.', 3, 12, 1.00, 0.25, 3.00, 'Medium', 'standard', FALSE, 29, '["Percentages","Paid","Standard"]', '["3 placement-grade MCQs.","Requires single test unlock, Aptitude Pass, or Pro."]'),
  ('apt-logical-syllogism-test-01', 'logical', 'logical-syllogism', 'APTITUDE', 1, 'Syllogisms — Foundation Drill 01', 'Deductive reasoning using Venn diagrams.', 2, 10, 1.00, 0.00, 2.00, 'Medium', 'standard', TRUE, 0, '["Syllogisms","Free"]', '["2 deductive reasoning questions.","No negative marking."]');

INSERT INTO aptitude_questions (id, topic_id, topic_name, question_text, correct_index, explanation, difficulty, shortcut_tip) VALUES
  ('q-pct-01', 'quant-percentage', 'Percentages', 'If a price increases by 20% and then decreases by 20%, what is the net percentage change?', 2, 'Net change = +20 - 20 - (20*20)/100 = -4% (4% decrease).', 'Easy', 'Use -(x^2)/100% for equal up and down changes.'),
  ('q-pct-02', 'quant-percentage', 'Percentages', 'What is 15% of 400?', 1, '15/100 * 400 = 60.', 'Easy', '10% is 40 plus 5% (20) = 60.'),
  ('q-pct-03', 'quant-percentage', 'Percentages', 'A candidate scores 72 marks and needs 40% to pass. If they fail by 8 marks, what are the maximum marks?', 0, 'Passing marks = 72 + 8 = 80. 40% of Max = 80 => Max = 200.', 'Medium', '80 / 0.4 = 200.'),
  ('q-pct-04', 'quant-percentage', 'Percentages', 'If A is 25% more than B, by what percentage is B less than A?', 1, 'B/A = 100/125 = 4/5, so B is 20% less than A.', 'Medium', '1/4 more implies 1/5 (20%) less.'),
  ('q-pct-05', 'quant-percentage', 'Percentages', 'In an election between two candidates, the winner got 58% of valid votes and won by 320 votes. Total valid votes?', 2, 'Difference = 58% - 42% = 16% = 320 => 100% = 2000.', 'Medium', '320 / 0.16 = 2000.'),
  ('q-pct-06', 'quant-percentage', 'Percentages', 'A salary is raised successively by 10% and 20%. What is the single equivalent increase?', 3, '10 + 20 + (10*20)/100 = 32%.', 'Easy', 'Use a + b + ab/100.'),
  ('q-syl-01', 'logical-syllogism', 'Syllogisms', 'Statements: All servers are nodes. Some nodes are clusters. Conclusion: Some servers are definitely clusters.', 1, 'The Venn overlap between nodes and clusters may not touch servers, so the conclusion does not definitely follow.', 'Medium', 'Draw the minimal-overlap diagram to test certainty.'),
  ('q-syl-02', 'logical-syllogism', 'Syllogisms', 'Statements: All caches are fast. No slow store is fast. Conclusion: No cache is a slow store.', 0, 'Since caches are inside fast and fast is disjoint from slow stores, no cache can be a slow store.', 'Easy', 'Subset of a disjoint set stays disjoint.');

INSERT INTO aptitude_options (id, question_id, option_index, option_text) VALUES
  ('33333333-3333-3333-3333-333333330101', 'q-pct-01', 0, '0% (No change)'),
  ('33333333-3333-3333-3333-333333330102', 'q-pct-01', 1, '4% increase'),
  ('33333333-3333-3333-3333-333333330103', 'q-pct-01', 2, '4% decrease'),
  ('33333333-3333-3333-3333-333333330104', 'q-pct-01', 3, '2% decrease'),
  ('33333333-3333-3333-3333-333333330201', 'q-pct-02', 0, '45'),
  ('33333333-3333-3333-3333-333333330202', 'q-pct-02', 1, '60'),
  ('33333333-3333-3333-3333-333333330203', 'q-pct-02', 2, '75'),
  ('33333333-3333-3333-3333-333333330204', 'q-pct-02', 3, '80'),
  ('33333333-3333-3333-3333-333333330301', 'q-pct-03', 0, '200'),
  ('33333333-3333-3333-3333-333333330302', 'q-pct-03', 1, '180'),
  ('33333333-3333-3333-3333-333333330303', 'q-pct-03', 2, '220'),
  ('33333333-3333-3333-3333-333333330304', 'q-pct-03', 3, '250'),
  ('33333333-3333-3333-3333-333333330401', 'q-pct-04', 0, '25%'),
  ('33333333-3333-3333-3333-333333330402', 'q-pct-04', 1, '20%'),
  ('33333333-3333-3333-3333-333333330403', 'q-pct-04', 2, '16.67%'),
  ('33333333-3333-3333-3333-333333330404', 'q-pct-04', 3, '15%'),
  ('33333333-3333-3333-3333-333333330501', 'q-pct-05', 0, '1600'),
  ('33333333-3333-3333-3333-333333330502', 'q-pct-05', 1, '1800'),
  ('33333333-3333-3333-3333-333333330503', 'q-pct-05', 2, '2000'),
  ('33333333-3333-3333-3333-333333330504', 'q-pct-05', 3, '2400'),
  ('33333333-3333-3333-3333-333333330601', 'q-pct-06', 0, '30%'),
  ('33333333-3333-3333-3333-333333330602', 'q-pct-06', 1, '31%'),
  ('33333333-3333-3333-3333-333333330603', 'q-pct-06', 2, '33%'),
  ('33333333-3333-3333-3333-333333330604', 'q-pct-06', 3, '32%'),
  ('33333333-3333-3333-3333-333333330701', 'q-syl-01', 0, 'Definitely Follows'),
  ('33333333-3333-3333-3333-333333330702', 'q-syl-01', 1, 'Does Not Follow'),
  ('33333333-3333-3333-3333-333333330801', 'q-syl-02', 0, 'Definitely Follows'),
  ('33333333-3333-3333-3333-333333330802', 'q-syl-02', 1, 'Does Not Follow');

INSERT INTO aptitude_test_questions (test_id, question_id, question_order) VALUES
  ('apt-quant-percentage-test-01', 'q-pct-01', 1),
  ('apt-quant-percentage-test-01', 'q-pct-02', 2),
  ('apt-quant-percentage-test-01', 'q-pct-03', 3),
  ('apt-quant-percentage-test-03', 'q-pct-04', 1),
  ('apt-quant-percentage-test-03', 'q-pct-05', 2),
  ('apt-quant-percentage-test-03', 'q-pct-06', 3),
  ('apt-logical-syllogism-test-01', 'q-syl-01', 1),
  ('apt-logical-syllogism-test-01', 'q-syl-02', 2);

-- 5. Core Subjects (matching src/data/coreSubjectsData.ts)
INSERT INTO subjects (id, name, short_name, tagline, description, icon, is_free, price_inr, sort_order) VALUES
  ('dbms', 'Database Management Systems', 'DBMS', 'ACID, indexing, normalization and MVCC internals', 'Master relational design, B+Tree indexes, query planning and transaction isolation.', 'Database', TRUE, 0, 1),
  ('os', 'Operating Systems', 'OS', 'Processes, threads, scheduling, virtual memory & deadlocks', 'Deep dive into kernel abstractions, concurrency primitives and paging.', 'Cpu', TRUE, 0, 2),
  ('cn', 'Computer Networks', 'CN', 'TCP/IP, HTTP/2, TLS, DNS and load balancers', 'Understand packets, congestion control and modern web networking.', 'Network', TRUE, 0, 3),
  ('oops', 'Object-Oriented Programming', 'OOP', 'SOLID principles, polymorphism, composition & design', 'Build extensible object-oriented architectures for interviews.', 'Boxes', TRUE, 0, 4),
  ('java', 'Java & JVM Internals', 'Java', 'Collections, JMM, GC tuning, Streams & Virtual Threads', 'Production Java 21 engineering concepts for backend interviews.', 'Coffee', TRUE, 0, 5),
  ('sql', 'SQL & Query Optimization', 'SQL', 'Window functions, CTEs, joins and execution plans', 'Solve real analytical and transactional SQL problems.', 'Table', TRUE, 0, 6),
  ('spring-boot', 'Spring Boot & Microservices', 'Spring Boot', 'IoC, Security, JPA, transactions & distributed resilience', 'Enterprise backend architecture with Spring Boot 3.', 'Layers', FALSE, 49, 7);

INSERT INTO subject_topics (id, subject_id, title, summary, read_minutes, difficulty, is_free, price_inr, theory_sections_json, interview_qas_json, sort_order) VALUES
  ('dbms-acid', 'dbms', 'ACID Properties & Isolation Levels', 'How PostgreSQL guarantees Atomicity, Consistency, Isolation and Durability via WAL and MVCC.', 14, 'Medium', TRUE, 0,
   '[{"heading":"MVCC & Isolation","body":"PostgreSQL uses Multi-Version Concurrency Control so readers never block writers and writers never block readers.","keyPoints":["Read Committed is PostgreSQL default","Repeatable Read prevents non-repeatable reads","Serializable detects write skew"]}]',
   '[{"question":"How does MVCC prevent dirty reads?","answer":"Each transaction sees a snapshot of committed row versions based on transaction ID visibility rules."}]', 1),
  ('os-threads', 'os', 'Processes, Threads & Context Switching', 'Memory layout differences, synchronization locks and thread-pool sizing.', 12, 'Medium', TRUE, 0,
   '[{"heading":"Process vs Thread","body":"Processes own isolated virtual address spaces while threads share heap and code segments with separate stacks.","keyPoints":["Lower context-switch cost for threads","Shared memory requires synchronization"]}]',
   '[{"question":"Why do race conditions happen across threads?","answer":"Non-atomic read-modify-write sequences interleave without mutual exclusion or memory barriers."}]', 1),
  ('java-concurrency', 'java', 'Java Memory Model & Virtual Threads', 'Happens-before guarantees, volatile, ReentrantLock and Java 21 virtual threads.', 16, 'Hard', TRUE, 0,
   '[{"heading":"Java 21 Virtual Threads","body":"Virtual threads mount onto carrier platform threads and unmount cleanly during blocking I/O.","keyPoints":["High throughput for I/O-bound services","Avoid pinning inside synchronized blocks"]}]',
   '[{"question":"When should you prefer virtual threads over reactive programming?","answer":"When you want blocking-style readable code with high I/O concurrency on Java 21+."}]', 1),
  ('spring-boot-transactions', 'spring-boot', 'Spring @Transactional Propagation & Pitfalls', 'Proxy boundaries, rollback rules and optimistic locking in JPA.', 15, 'Hard', FALSE, 49,
   '[{"heading":"Proxy Self-Invocation Pitfall","body":"Calling a @Transactional method from the same bean bypasses the Spring AOP proxy.","keyPoints":["Checked exceptions do not roll back by default","Use @Version for optimistic concurrency control"]}]',
   '[{"question":"Why does self-invocation ignore @Transactional?","answer":"Spring AOP intercepts calls entering through the proxy wrapper, not internal `this.method()` calls."}]', 1);

-- 6. Learning Hub Courses & Lessons
INSERT INTO learning_courses (id, title, subtitle, category, level, estimated_hours, is_free, price_inr, sort_order) VALUES
  ('java-development', 'Java Backend Engineering Mastery', 'Collections, concurrency, JVM profiling and clean architecture', 'Backend', 'Intermediate', 12, TRUE, 0, 1),
  ('spring-boot', 'Production Spring Boot 3 Systems', 'Security, Flyway, JPA performance, caching and observability', 'Backend', 'Advanced', 14, FALSE, 99, 2);

INSERT INTO learning_modules (id, course_id, title, sort_order) VALUES
  ('mod-java-core', 'java-development', 'Core JVM & Collections', 1),
  ('mod-spring-sec', 'spring-boot', 'Security & Data Persistence', 1);

INSERT INTO learning_lessons (id, course_id, module_id, title, summary, read_minutes, difficulty, is_free, price_inr, sections_json, key_takeaways_json, sort_order) VALUES
  ('lesson-java-hashmap', 'java-development', 'mod-java-core', 'HashMap Internals & Treeification', 'Buckets, load factor 0.75, equals/hashCode contract and red-black tree bins in Java 8+.', 12, 'Medium', TRUE, 0,
   '[{"heading":"Hash Collisions & Tree Bins","content":"When a bucket exceeds 8 nodes and capacity >= 64, HashMap converts the linked list into a balanced red-black tree for O(log n) worst-case lookup."}]',
   '["Always override hashCode() whenever overriding equals()","Immutable keys prevent lost entries"]', 1),
  ('lesson-spring-jwt', 'spring-boot', 'mod-spring-sec', 'Stateless JWT & Refresh Token Rotation', 'Short-lived access tokens paired with hashed database refresh tokens and reuse detection.', 15, 'Advanced', FALSE, 49,
   '[{"heading":"Reuse Detection","content":"If an already-rotated refresh token is replayed, immediately revoke the entire token family to contain token theft."}]',
   '["Store only SHA-256 hashes of refresh tokens","Enforce family revocation on replay"]', 1);

-- 7. College Preparation Seed
INSERT INTO colleges (id, name, full_name, duration_years) VALUES
  ('btech', 'B.Tech', 'Bachelor of Technology', 4),
  ('mca', 'MCA', 'Master of Computer Applications', 2);

INSERT INTO college_preparation_tracks (id, college_id, name, short_name, is_free, price_inr) VALUES
  ('btech-cse', 'btech', 'Computer Science & Engineering', 'CSE', TRUE, 0),
  ('mca-core', 'mca', 'Core Computer Applications', 'MCA', TRUE, 0);

INSERT INTO college_preparation_modules (id, track_id, semester_number, subject_code, subject_name, unit_number, title, syllabus_topics_json, notes_json, practicals_json, viva_questions_json, pyq_json) VALUES
  ('btech-cse-sem4-dbms-u1', 'btech-cse', 4, 'CS401', 'Database Management Systems', 1, 'Relational Model & Normalization',
   '["ER Diagrams","1NF to BCNF","Functional Dependencies","Lossless Decomposition"]',
   '[{"heading":"BCNF Rule","content":"For every non-trivial functional dependency X -> Y, X must be a superkey."}]',
   '[{"title":"Normalized Schema Lab","objective":"Design a 3NF university enrollment schema in PostgreSQL.","steps":["Identify entities","Remove transitive dependencies","Add foreign keys"]}]',
   '[{"question":"Difference between 3NF and BCNF?","answer":"BCNF forbids non-superkey determinants even when the RHS is a prime attribute."}]',
   '[{"year":"2025","university":"Engineering Univ","examType":"End-Sem","highlights":["Explain lossless join decomposition with proof"]}]');

-- 8. DSA Topics, Problems & Test Cases (Visible + Hidden)
INSERT INTO dsa_topics (id, name) VALUES
  ('arrays', 'Arrays'),
  ('hash-map', 'Hash Map'),
  ('sliding-window', 'Sliding Window'),
  ('trees', 'Trees'),
  ('graphs', 'Graphs');

INSERT INTO dsa_problems (id, problem_number, title, slug, difficulty, topics_json, companies_json, acceptance_rate, time_complexity_hint, space_complexity_hint, description, constraints_json, examples_json, hints_json, starter_code_json, approach_summary, is_free, price_inr) VALUES
  ('dsa-1', 1, 'Two Sum', 'two-sum', 'Easy', '["Arrays","Hash Map"]', '["Google","Amazon","Microsoft"]', 53.80, 'O(N)', 'O(N)',
   'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
   '["2 <= nums.length <= 10^4","-10^9 <= nums[i] <= 10^9","Only one valid answer exists."]',
   '[{"input":"nums = [2,7,11,15], target = 9","output":"[0,1]","explanation":"nums[0] + nums[1] == 9."}]',
   '["Think about storing previously visited values in an O(1) lookup structure."]',
   '{"Java":"class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        // Write your solution here\n        return new int[]{};\n    }\n}","Python":"def two_sum(nums, target):\n    # Write your solution here\n    return []","JavaScript":"function twoSum(nums, target) {\n  // Write your solution here\n  return [];\n}","C++":"#include <vector>\nusing namespace std;\nvector<int> twoSum(vector<int>& nums, int target) {\n    return {};\n}"}',
   'One-pass HashMap storing value -> index achieves O(N) time and O(N) space.', TRUE, 0),
  ('dsa-2', 2, 'Valid Parentheses', 'valid-parentheses', 'Easy', '["Stack","Strings"]', '["Meta","Amazon","Bloomberg"]', 41.20, 'O(N)', 'O(N)',
   'Given a string s containing just the characters ()[]{}, determine if the input string is valid.',
   '["1 <= s.length <= 10^4"]',
   '[{"input":"s = \"()[]{}\"","output":"true","explanation":"Every bracket closes in the correct order."}]',
   '["Track unmatched opening brackets in LIFO order."]',
   '{"Java":"class Solution {\n    public boolean isValid(String s) {\n        return false;\n    }\n}","Python":"def is_valid(s):\n    return False","JavaScript":"function isValid(s) {\n  return false;\n}","C++":"#include <string>\nusing namespace std;\nbool isValid(string s) {\n    return false;\n}"}',
   'Push expected closing brackets onto a stack and verify exact match on pop.', TRUE, 0),
  ('dsa-3', 3, 'LRU Cache', 'lru-cache', 'Medium', '["Hash Map","Linked List","Design"]', '["Google","Amazon","Uber","Netflix"]', 43.50, 'O(1)', 'O(capacity)',
   'Design a data structure that follows the constraints of a Least Recently Used (LRU) cache with O(1) get and put.',
   '["1 <= capacity <= 3000","At most 2 * 10^5 calls to get and put."]',
   '[{"input":"capacity=2, put(1,1), put(2,2), get(1)","output":"1","explanation":"Key 1 becomes most recently used."}]',
   '["Combine O(1) key lookup with O(1) node promotion and tail eviction."]',
   '{"Java":"class LRUCache {\n    public LRUCache(int capacity) {}\n    public int get(int key) { return -1; }\n    public void put(int key, int value) {}\n}","Python":"class LRUCache:\n    def __init__(self, capacity: int): pass\n    def get(self, key: int) -> int: return -1\n    def put(self, key: int, value: int) -> None: pass"}',
   'HashMap + Doubly Linked List with sentinel head/tail nodes gives strict O(1) get and put.', FALSE, 49);

INSERT INTO dsa_test_cases (id, problem_id, input_data, expected_output, explanation, is_hidden, sort_order) VALUES
  ('dsa-1-tc-1', 'dsa-1', '4\n2 7 11 15\n9', '0 1', 'Sample case 1', FALSE, 1),
  ('dsa-1-tc-2', 'dsa-1', '3\n3 2 4\n6', '1 2', 'Sample case 2', FALSE, 2),
  ('dsa-1-tc-3', 'dsa-1', '2\n3 3\n6', '0 1', 'Hidden duplicate value case', TRUE, 3),
  ('dsa-2-tc-1', 'dsa-2', '()[]{}', 'true', 'Valid mixed brackets', FALSE, 1),
  ('dsa-2-tc-2', 'dsa-2', '(]', 'false', 'Mismatched brackets', FALSE, 2),
  ('dsa-2-tc-3', 'dsa-2', '((([{}])))', 'true', 'Hidden nested case', TRUE, 3),
  ('dsa-3-tc-1', 'dsa-3', '2\nput 1 1\nput 2 2\nget 1', '1', 'Basic LRU hit', FALSE, 1),
  ('dsa-3-tc-2', 'dsa-3', '2\nput 1 1\nput 2 2\nput 3 3\nget 1', '-1', 'Hidden eviction test', TRUE, 2);

-- 9. System Design Categories, Topics & Problems (LLD & HLD)
INSERT INTO system_design_categories (id, name, description) VALUES
  ('LLD', 'Low-Level Design', 'Object-oriented architecture, SOLID principles, design patterns and class diagrams.'),
  ('HLD', 'High-Level Design', 'Distributed systems, scaling, sharding, caching, queues and fault tolerance.');

INSERT INTO system_design_topics (id, category_id, title, short_description, difficulty, read_minutes, tags_json, concept_json, diagram_json, interview_qas_json, how_to_explain_json, red_flags_json, is_free, price_inr, sort_order) VALUES
  ('lld-solid-principles', 'LLD', 'SOLID Design Principles', 'Single Responsibility, Open/Closed, Liskov, Interface Segregation and Dependency Inversion.', 'Medium', 15,
   '["SOLID","OOP","Clean Code"]',
   '{"conceptExplanation":["SOLID principles keep object-oriented codebases modular, testable and resilient to change."],"commonMistakes":["God classes mixing billing, email and persistence"]}',
   '{"title":"Dependency Inversion Flow","nodes":[{"id":"svc","label":"PaymentService","layer":"Core","details":"Depends on PaymentGateway interface"},{"id":"gw","label":"RazorpayGateway","layer":"Interface","details":"Concrete implementation"}]}',
   '[{"id":"qa-solid-1","question":"Give a real example of Open/Closed Principle.","difficulty":"Medium","focusTag":"OCP","modelAnswer":"Introduce a PaymentGateway interface so adding Stripe requires a new class without editing CheckoutService."}]',
   '[{"stepNumber":1,"title":"Define the boundary","guidance":"Start with the change axis before citing acronyms.","samplePhrase":"Because payment providers change independently from checkout rules, I isolate them behind PaymentGateway."}]',
   '["Reciting acronym definitions without concrete class trade-offs"]', TRUE, 0, 1),
  ('hld-rate-limiting', 'HLD', 'Distributed Rate Limiting', 'Token bucket, sliding window log/counter and Redis Lua atomic enforcement.', 'Hard', 18,
   '["Redis","API Gateway","Resilience"]',
   '{"conceptExplanation":["Rate limiters protect downstream databases and third-party APIs from bursts and abuse."],"commonMistakes":["Non-atomic GET-then-INCR race conditions across pods"]}',
   '{"title":"Edge Rate Limiter","nodes":[{"id":"client","label":"Client","layer":"Client","details":"HTTP Requests"},{"id":"gw","label":"API Gateway","layer":"Edge","details":"Token Bucket Filter"},{"id":"redis","label":"Redis Cluster","layer":"Data","details":"Atomic Lua Counter"}]}',
   '[{"id":"qa-rl-1","question":"Why use a Redis Lua script instead of GET + INCR?","difficulty":"Hard","focusTag":"Atomicity","modelAnswer":"Lua executes atomically on the single-threaded Redis event loop, eliminating race conditions under concurrent bursts."}]',
   '[{"stepNumber":1,"title":"Clarify scope","guidance":"Ask whether limits apply per user, IP, or API key and whether fail-open or fail-closed is required.","samplePhrase":"For public auth endpoints I would fail-closed or degrade to local token buckets if Redis is unreachable."}]',
   '["Ignoring distributed race conditions or clock skew"]', FALSE, 49, 1);

INSERT INTO system_design_problems (id, category_id, title, subtitle, difficulty, estimated_minutes, tags_json, problem_statement, details_json, is_free, price_inr, sort_order) VALUES
  ('lld-prob-parking-lot', 'LLD', 'Design a Multi-Floor Parking Lot', 'Spot allocation strategies, vehicle hierarchy, ticketing & payment calculation', 'Medium', 45,
   '["Strategy Pattern","Concurrency","OOP"]',
   'Design an extensible parking lot system supporting multiple vehicle sizes, floors, entry/exit gates, and hourly pricing.',
   '{"functionalRequirements":["Assign nearest available compatible spot","Prevent double booking at concurrent gates","Calculate fee by duration"],"nonFunctionalRequirements":["Thread-safe spot reservation","Extensible pricing rules"]}',
   TRUE, 0, 1),
  ('hld-prob-url-shortener', 'HLD', 'Design a Global URL Shortener', 'High-read short-link redirection, Base62 ID generation, caching & analytics', 'Medium', 45,
   '["Hashing","Redis","PostgreSQL","CDN"]',
   'Design a scalable URL shortener handling 100M daily redirects with sub-20ms p99 latency and click analytics.',
   '{"functionalRequirements":["Shorten long URL with optional custom alias","301/302 redirect","Link expiry and analytics"],"nonFunctionalRequirements":["99.99% availability","Read-heavy 100:1 ratio"]}',
   FALSE, 49, 1);
