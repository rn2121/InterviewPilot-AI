-- ============================================================================
-- V5: Career Roadmaps (4 Research-Backed Tracks, 46 Stages, External Sources),
--     27-Topic DSA Schema Extensions, Weekend Coding Contests, and Full
--     LLD (9 examples) & HLD (10 examples) Database Catalog.
-- ============================================================================

-- 1. Career Roadmaps Schema
CREATE TABLE IF NOT EXISTS career_roadmaps (
    id VARCHAR(80) PRIMARY KEY,
    slug VARCHAR(80) NOT NULL UNIQUE,
    profile_type VARCHAR(60) NOT NULL,
    experience_level VARCHAR(40),
    title VARCHAR(180) NOT NULL,
    subtitle VARCHAR(260) NOT NULL,
    description TEXT NOT NULL,
    estimated_weeks INTEGER NOT NULL DEFAULT 12,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS roadmap_stages (
    id VARCHAR(100) PRIMARY KEY,
    roadmap_id VARCHAR(80) NOT NULL REFERENCES career_roadmaps(id) ON DELETE CASCADE,
    stage_number INTEGER NOT NULL,
    title VARCHAR(180) NOT NULL,
    what_to_learn TEXT NOT NULL,
    why_it_matters TEXT NOT NULL,
    estimated_duration VARCHAR(60) NOT NULL,
    practice_tasks_json TEXT NOT NULL DEFAULT '[]',
    checklist_json TEXT NOT NULL DEFAULT '[]',
    platform_modules_json TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE (roadmap_id, stage_number)
);
CREATE INDEX IF NOT EXISTS idx_roadmap_stages_roadmap ON roadmap_stages(roadmap_id, sort_order);

CREATE TABLE IF NOT EXISTS roadmap_resources (
    id VARCHAR(120) PRIMARY KEY,
    stage_id VARCHAR(100) NOT NULL REFERENCES roadmap_stages(id) ON DELETE CASCADE,
    title VARCHAR(220) NOT NULL,
    source_name VARCHAR(120) NOT NULL,
    original_url VARCHAR(500) NOT NULL,
    resource_type VARCHAR(60) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_roadmap_resources_stage ON roadmap_resources(stage_id, sort_order);

CREATE TABLE IF NOT EXISTS user_roadmap_selection (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_type VARCHAR(60) NOT NULL,
    experience_level VARCHAR(40),
    roadmap_id VARCHAR(80) NOT NULL REFERENCES career_roadmaps(id) ON DELETE CASCADE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_roadmap_progress (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    roadmap_id VARCHAR(80) NOT NULL REFERENCES career_roadmaps(id) ON DELETE CASCADE,
    stage_id VARCHAR(100) NOT NULL REFERENCES roadmap_stages(id) ON DELETE CASCADE,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    completed_checklist_json TEXT NOT NULL DEFAULT '[]',
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, stage_id)
);
CREATE INDEX IF NOT EXISTS idx_user_roadmap_progress_user ON user_roadmap_progress(user_id, roadmap_id);

-- 2. DSA Schema Extensions & All 27 Required Topics
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS subtopic VARCHAR(120);
ALTER TABLE dsa_problems ADD COLUMN IF NOT EXISTS external_url VARCHAR(500);

UPDATE dsa_topics SET name = 'Hashing' WHERE id = 'hash-map';
UPDATE dsa_topics SET name = 'Heaps and Priority Queues' WHERE id = 'heaps';
UPDATE dsa_topics SET name = 'Greedy Algorithms' WHERE id = 'greedy';

INSERT INTO dsa_topics (id, name) VALUES
  ('sorting', 'Sorting'),
  ('recursion', 'Recursion'),
  ('monotonic-stack', 'Monotonic Stack'),
  ('binary-search-trees', 'Binary Search Trees'),
  ('tries', 'Tries'),
  ('bfs', 'BFS'),
  ('dfs', 'DFS'),
  ('topological-sorting', 'Topological Sorting'),
  ('bit-manipulation', 'Bit Manipulation'),
  ('intervals', 'Intervals'),
  ('disjoint-set-union', 'Disjoint Set Union'),
  ('advanced-graph-algorithms', 'Advanced Graph Algorithms');

-- 3. Weekend Coding Contest Schema
CREATE TABLE IF NOT EXISTS coding_contests (
    id VARCHAR(80) PRIMARY KEY,
    slug VARCHAR(120) NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    registration_open_at TIMESTAMPTZ NOT NULL,
    timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
    published BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_coding_contests_schedule ON coding_contests(published, start_at DESC);

CREATE TABLE IF NOT EXISTS contest_problems (
    id VARCHAR(100) PRIMARY KEY,
    contest_id VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    problem_id VARCHAR(80) NOT NULL REFERENCES dsa_problems(id) ON DELETE CASCADE,
    problem_order INTEGER NOT NULL,
    points INTEGER NOT NULL,
    difficulty_slot VARCHAR(40) NOT NULL,
    UNIQUE (contest_id, problem_order),
    UNIQUE (contest_id, problem_id)
);
CREATE INDEX IF NOT EXISTS idx_contest_problems_contest ON contest_problems(contest_id, problem_order);

CREATE TABLE IF NOT EXISTS contest_registrations (
    id UUID PRIMARY KEY,
    contest_id VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (contest_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_contest_regs_contest ON contest_registrations(contest_id);

CREATE TABLE IF NOT EXISTS contest_submissions (
    id UUID PRIMARY KEY,
    contest_id VARCHAR(80) NOT NULL REFERENCES coding_contests(id) ON DELETE CASCADE,
    contest_problem_id VARCHAR(100) NOT NULL REFERENCES contest_problems(id) ON DELETE CASCADE,
    problem_id VARCHAR(80) NOT NULL REFERENCES dsa_problems(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    language VARCHAR(40) NOT NULL,
    source_code TEXT NOT NULL,
    status VARCHAR(40) NOT NULL,
    passed_cases INTEGER NOT NULL DEFAULT 0,
    total_cases INTEGER NOT NULL DEFAULT 0,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    runtime_ms INTEGER NOT NULL DEFAULT 0,
    memory_mb NUMERIC(8,2) NOT NULL DEFAULT 0,
    execution_engine VARCHAR(40) NOT NULL DEFAULT 'JUDGE0',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_contest_subs_contest_user ON contest_submissions(contest_id, user_id, submitted_at DESC);

-- 4. Seed 4 Research-Backed Career Roadmaps (46 Stages + 92 Authoritative External Resources)
INSERT INTO career_roadmaps (id, slug, profile_type, experience_level, title, subtitle, description, estimated_weeks, sort_order) VALUES
  ('roadmap-college-student', 'college-student', 'College Student', NULL,
   'College Student Internship & Placement Roadmap',
   'From programming basics to campus placement offers across product & tech companies',
   'A structured 12-stage curriculum validated against university CS syllabi, roadmap.sh CS foundations, and campus OA/interview loops covering programming, DSA, Core CS, Aptitude, DBMS/SQL, OOP, full-stack development, GitHub projects, resume craft, and mock interviews.',
   24, 1),
  ('roadmap-pro-1-2', 'working-professional-1-2', 'Working Professional', '1-2 Years',
   'Early-Career Engineer (1–2 Years) Growth Roadmap',
   'Transition from feature implementation to strong SDE-1/SDE-2 engineering ownership',
   'A focused 10-stage plan for engineers with 1–2 years of experience strengthening DSA interview patterns, core CS revision, production backend/frontend engineering, relational database design, REST APIs, Low-Level Design fundamentals, and ownership storytelling.',
   14, 2),
  ('roadmap-pro-2-4', 'working-professional-2-4', 'Working Professional', '2-4 Years',
   'Mid-Level / SDE-2 Engineer (2–4 Years) Mastery Roadmap',
   'Master speed-consistent DSA, LLD, HLD, distributed systems, and production reliability',
   'A comprehensive 12-stage blueprint targeting SDE-2 and Senior-track loops: advanced DSA patterns, Low-Level & High-Level Design, distributed systems, database indexing & query tuning, caching/queues, observability, architecture decision-making, and ownership interviews.',
   16, 3),
  ('roadmap-pro-6-plus', 'working-professional-6-plus', 'Working Professional', '6+ Years',
   'Senior & Staff Engineer (6+ Years) Architecture & Leadership Roadmap',
   'Excel in Principal/Staff system design, distributed reliability, and technical leadership',
   'An executive 12-stage senior engineering track focused on large-scale system architecture, multi-region distributed systems, database & event-driven design, performance engineering, security/fault tolerance, technical leadership, architecture trade-offs, and cross-team ownership.',
   16, 4);

-- Roadmap A: College Students (12 Stages)
INSERT INTO roadmap_stages (id, roadmap_id, stage_number, title, what_to_learn, why_it_matters, estimated_duration, practice_tasks_json, checklist_json, platform_modules_json, sort_order) VALUES
  ('cs-s01', 'roadmap-college-student', 1, 'Programming Fundamentals',
   'Variables, control flow, functions, recursion basics, memory model (stack vs heap), time/space complexity Big-O intuition, and clean debugging habits.',
   'Every online assessment and technical round assumes rock-solid fluency translating logic into bug-free code under time pressure.',
   '2 Weeks',
   '["Solve 15 beginner control-flow & array manipulation exercises","Practice tracing call stacks and loop invariants by hand","Analyze Big-O time & space complexity for every loop you write"]',
   '["Understand stack vs heap memory","Write clean functions without global state","Master Big-O time and space analysis"]',
   '[{"label":"DSA: Recursion & Arrays","href":"/dsa"},{"label":"Learning Hub","href":"/learning-hub"}]', 1),

  ('cs-s02', 'roadmap-college-student', 2, 'One Primary Programming Language',
   'Deep mastery of one interview language (Java 21, C++20, or Python 3): standard collections (HashMap/ArrayDeque/PriorityQueue), string handling, sorting comparators, and idiomatic I/O.',
   'Switching languages mid-prep slows execution; deep command of one standard library eliminates syntax friction during timed rounds.',
   '2 Weeks',
   '["Implement custom comparators using Collections.sort / std::sort / key lambdas","Practice HashMap, HashSet, TreeMap, and PriorityQueue operations","Review common language pitfalls (integer overflow, string immutability)"]',
   '["Fluent with hash maps, heaps, sets, and deques","Write custom sort comparators cleanly","Handle edge cases like overflow and empty inputs"]',
   '[{"label":"Core Subjects: Java & JVM","href":"/core-subjects/java"},{"label":"DSA Practice","href":"/dsa"}]', 2),

  ('cs-s03', 'roadmap-college-student', 3, 'Data Structures & Algorithms',
   'Systematic topic-by-topic mastery across Arrays, Strings, Hashing, Two Pointers, Sliding Window, Binary Search, Linked Lists, Stacks/Queues, Trees, Heaps, Graphs (BFS/DFS), Greedy, and Dynamic Programming.',
   'DSA is the primary technical filter in 90%+ of campus internship and new-grad software engineering interviews.',
   '6 Weeks',
   '["Complete Easy & Medium problems across all 27 DSA topics","Participate in 4 consecutive Weekend Coding Contests","Maintain a mistake log of patterns that tripped you up"]',
   '["Master linear structures, hashing, and two pointers","Solve core Tree, Heap, and Graph traversals","Recognize 1D/2D Dynamic Programming state transitions"]',
   '[{"label":"27-Topic DSA Question Bank","href":"/dsa"},{"label":"Weekend Contest","href":"/contests"}]', 3),

  ('cs-s04', 'roadmap-college-student', 4, 'Core Computer Science Subjects',
   'Operating Systems (processes, threads, deadlocks, virtual memory), Computer Networks (TCP/UDP, HTTP/HTTPS, TLS, DNS), and Computer Architecture fundamentals.',
   'Campus technical interviews frequently probe OS concurrency and networking internals alongside coding questions.',
   '3 Weeks',
   '["Complete OS and Computer Networks notes and topic MCQs","Explain TCP 3-way handshake, TLS 1.3, and virtual memory aloud","Take timed core-subject revision drills"]',
   '["Explain process vs thread and deadlock prevention","Trace full browser-to-server HTTP/DNS/TLS request lifecycle","Understand CPU caching and paging basics"]',
   '[{"label":"Core CS Subjects","href":"/core-subjects"},{"label":"College Preparation","href":"/college-prep"}]', 4),

  ('cs-s05', 'roadmap-college-student', 5, 'Aptitude & Logical Reasoning',
   'Quantitative Aptitude (Percentages, Profit/Loss, Time & Work, Probability, TSD), Logical Reasoning (Syllogisms, Arrangements, Data Sufficiency), Verbal Ability, and Puzzles.',
   'Most campus placement drives begin with timed aptitude screening rounds where accuracy and speed determine interview shortlists.',
   '2 Weeks',
   '["Complete at least 20 timed aptitude tests across all 4 categories","Track weak topics and practice shortcut formulas","Simulate full exam pacing with negative marking"]',
   '["Achieve >80% accuracy on Quantitative foundation tests","Master Logical Reasoning & Seating Puzzles","Build verbal and reading comprehension speed"]',
   '[{"label":"Aptitude Test Suite","href":"/aptitude"}]', 5),

  ('cs-s06', 'roadmap-college-student', 6, 'SQL & Database Management Systems',
   'ER modeling, 1NF–BCNF normalization, ACID properties, isolation levels, B+Tree indexing, JOINs, GROUP BY/HAVING, CTEs, and window functions.',
   'Almost every software role interacts with relational databases; SQL live-querying and DBMS theory appear in both OAs and technical rounds.',
   '2 Weeks',
   '["Write 20 SQL queries using JOINs, CTEs, and RANK()/ROW_NUMBER()","Design normalized schemas for an e-commerce and college portal","Inspect PostgreSQL EXPLAIN plans on indexed vs unindexed queries"]',
   '["Write complex SQL joins and window functions","Explain ACID, MVCC, and isolation anomalies","Understand B+Tree index design and normalization"]',
   '[{"label":"Core Subjects: DBMS","href":"/core-subjects/dbms"},{"label":"Core Subjects: SQL","href":"/core-subjects/sql"}]', 6),

  ('cs-s07', 'roadmap-college-student', 7, 'Object-Oriented Programming',
   'Encapsulation, Abstraction, Inheritance, Polymorphism, Composition over Inheritance, SOLID principles, and foundational design patterns (Strategy, Factory, Observer, Singleton).',
   'Clean class modeling separates maintainable code from brittle scripts and forms the base for Low-Level Design interviews.',
   '2 Weeks',
   '["Study all 5 SOLID principles with concrete refactoring examples","Design Parking Lot and Library Management class hierarchies","Review LLD Complete Explanation tab"]',
   '["Apply SOLID principles cleanly","Favor composition over deep inheritance","Model clean interfaces and class relationships"]',
   '[{"label":"Core Subjects: OOP","href":"/core-subjects/oops"},{"label":"LLD Complete Explanation","href":"/system-design/lld"}]', 7),

  ('cs-s08', 'roadmap-college-student', 8, 'Development Fundamentals',
   'Git & GitHub workflows, HTTP/REST fundamentals, building a backend API (Spring Boot or Node.js) paired with a React frontend, authentication basics, and automated testing.',
   'Recruiters look for candidates who can ship real working software beyond competitive programming snippets.',
   '3 Weeks',
   '["Build a REST API with PostgreSQL persistence and input validation","Connect a React + TypeScript frontend consuming live APIs","Write unit and integration tests for core flows"]',
   '["Comfortable with Git branches, PRs, and code reviews","Built and tested a full-stack CRUD + Auth application","Understand REST status codes, cookies/JWT, and CORS"]',
   '[{"label":"Learning Hub Tracks","href":"/learning-hub"}]', 8),

  ('cs-s09', 'roadmap-college-student', 9, 'Projects & GitHub Portfolio',
   'Architecting 2–3 high-signal portfolio projects with clean READMEs, architecture diagrams, real database persistence, test coverage, and measurable engineering trade-offs.',
   'Interviewers spend 15–25 minutes deep-diving into your resume projects to evaluate ownership and real-world problem solving.',
   '2 Weeks',
   '["Document architecture diagrams, API endpoints, and design decisions in README","Prepare 2-minute and 5-minute verbal walkthroughs for each project","Eliminate hardcoded credentials and add automated tests"]',
   '["2+ deployed or locally reproducible full-stack projects","Clean GitHub commit history and architecture READMEs","Prepared to defend every technology choice and trade-off"]',
   '[{"label":"System Design Hub","href":"/system-design"}]', 9),

  ('cs-s10', 'roadmap-college-student', 10, 'Resume Preparation',
   'Single-page ATS-friendly engineering resume using Action + Context + Measurable Impact bullets, truthful skill sections, and clean typography.',
   'Your resume has ~15 seconds to pass recruiter screening and sets the exact agenda for every question asked in interviews.',
   '1 Week',
   '["Rewrite project bullets using quantified engineering outcomes","Verify you can explain every keyword listed in Skills","Have 2 peers review for clarity, grammar, and ATS parseability"]',
   '["1-page clean ATS-friendly PDF resume","Quantified project impact bullets","Zero unverified buzzwords in skills section"]',
   '[{"label":"AI Mock Interview (Resume / Behavioral)","href":"/mock-interview"}]', 10),

  ('cs-s11', 'roadmap-college-student', 11, 'Interview Preparation',
   'Structured coding communication (clarify -> brute force -> optimize -> dry run -> edge cases), STAR behavioral stories, and company-specific OA/interview patterns.',
   'Strong problem solvers still get rejected when they code silently, skip edge cases, or give unfocused behavioral answers.',
   '1 Week',
   '["Prepare 6 STAR behavioral stories (conflict, failure, ownership, teamwork)","Practice narrating time/space complexity before coding","Review company-specific rounds in College Preparation"]',
   '["Clarify constraints before writing code","Dry-run edge cases systematically","6 structured STAR behavioral stories ready"]',
   '[{"label":"College & Company Prep","href":"/college-prep"},{"label":"DSA Practice","href":"/dsa"}]', 11),

  ('cs-s12', 'roadmap-college-student', 12, 'Mock Interviews & Placement Readiness',
   'End-to-end timed AI mock interviews (DSA live coding + technical/behavioral rounds), scorecard analysis, weak-area remediation, and Weekend Contest benchmarking.',
   'Realistic timed simulation exposes communication bottlenecks and pacing nerves before actual placement interviews.',
   '2 Weeks',
   '["Complete 3 AI Mock Interviews (Normal + DSA Live Coding)","Review every evaluation report and fix recurring weak areas","Finish 2 Weekend Coding Contests under strict 90-minute pacing"]',
   '["Completed >=3 full AI mock interviews with >75 score","Closed weak topics identified in Reports","Ready for campus OA and technical loops"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"},{"label":"My Reports","href":"/reports"}]', 12);

-- Roadmap B: Professionals 1-2 Years (10 Stages)
INSERT INTO roadmap_stages (id, roadmap_id, stage_number, title, what_to_learn, why_it_matters, estimated_duration, practice_tasks_json, checklist_json, platform_modules_json, sort_order) VALUES
  ('p12-s01', 'roadmap-pro-1-2', 1, 'DSA Fundamentals & Interview Patterns',
   'High-ROI interview patterns: Sliding Window, Two Pointers, Prefix Sums, Hashing, Binary Search on Answer, Fast/Slow Pointers, and Monotonic Stack.',
   'Experienced SDE-1/SDE-2 coding screens expect immediate pattern recognition and clean optimal code within 20–25 minutes.',
   '2 Weeks',
   '["Solve 25 Easy/Medium problems across Arrays, Hashing, Sliding Window, and Binary Search","Practice identifying patterns within the first 3 minutes"]',
   '["Solve Medium sliding-window & two-pointer problems cleanly","Master Binary Search template without off-by-one bugs","Confident with Monotonic Stack & Hashing"]',
   '[{"label":"DSA Topic Bank","href":"/dsa"}]', 1),

  ('p12-s02', 'roadmap-pro-1-2', 2, 'Advanced Problem-Solving',
   'Trees, BSTs, Heaps/Top-K, Graph traversals (BFS/DFS/Topological Sort), Backtracking, Intervals, and core 1D/2D Dynamic Programming.',
   'Differentiates strong product-company hires from candidates who stall on non-linear data structures.',
   '3 Weeks',
   '["Solve 20 Medium/Hard problems across Trees, Graphs, Heaps, and DP","Compete in 3 Weekend Coding Contests to build timed speed"]',
   '["Fluent with BFS, DFS, and Kahn topological sort","Model state & transitions for classic DP problems","Write bug-free recursive/iterative tree traversals"]',
   '[{"label":"DSA Topic Bank","href":"/dsa"},{"label":"Weekend Contest","href":"/contests"}]', 2),

  ('p12-s03', 'roadmap-pro-1-2', 3, 'Core CS Revision',
   'Targeted production-focused revision of OS concurrency (threads, locks, thread pools, deadlocks), JVM/runtime memory, and TCP/HTTP/TLS networking.',
   'Interviewers expect 1–2 YoE engineers to connect CS theory directly to production incidents like latency spikes or connection exhaustion.',
   '1 Week',
   '["Review OS deadlocks/virtual memory and Networking HTTP/2 + TLS 1.3","Complete Core Subject MCQs for OS, CN, and DBMS"]',
   '["Explain thread-pool exhaustion and lock contention","Diagnose TCP/HTTP latency and timeouts","Connect virtual memory & GC pauses to app behavior"]',
   '[{"label":"Core Subjects","href":"/core-subjects"}]', 3),

  ('p12-s04', 'roadmap-pro-1-2', 4, 'Backend / Frontend Engineering Fundamentals',
   'Deep mastery of your production stack: dependency injection, async/concurrency patterns, state management, testing pyramids, and build/runtime performance.',
   'Machine-coding and technical deep-dive rounds verify that your day-to-day engineering fundamentals match your years of experience.',
   '2 Weeks',
   '["Review Spring Boot transactions/security OR React rendering/state patterns","Write clean integration tests for critical business invariants"]',
   '["Understand framework lifecycle & transaction boundaries","Write reliable unit and integration tests","Debug production stack traces methodically"]',
   '[{"label":"Learning Hub","href":"/learning-hub"},{"label":"Core Subjects: Spring Boot","href":"/core-subjects/spring-boot"}]', 4),

  ('p12-s05', 'roadmap-pro-1-2', 5, 'Database Design & SQL Mastery',
   'Schema normalization vs selective denormalization, composite B+Tree indexes, EXPLAIN ANALYZE query plans, isolation levels, and preventing N+1 queries.',
   'Poor schema and index design is the #1 scalability bottleneck in early-career backend systems.',
   '2 Weeks',
   '["Audit an application for N+1 queries and add covering/composite indexes","Practice SQL window functions, CTEs, and aggregation queries"]',
   '["Read PostgreSQL EXPLAIN ANALYZE plans","Design composite indexes following leftmost-prefix rules","Prevent lost updates with optimistic or pessimistic locking"]',
   '[{"label":"Core Subjects: DBMS & SQL","href":"/core-subjects/dbms"}]', 5),

  ('p12-s06', 'roadmap-pro-1-2', 6, 'REST APIs & System Fundamentals',
   'REST resource modeling, idempotency keys, pagination (offset vs cursor), rate limiting, authentication/authorization (JWT + RBAC), and graceful error contracts.',
   'Clean API contracts and idempotent write paths are mandatory for reliable production services.',
   '1 Week',
   '["Design a paginated, idempotent order & payment API contract","Implement proper HTTP status codes (400/401/403/404/409/429)"]',
   '["Design idempotent POST/PUT endpoints","Apply cursor pagination and consistent error envelopes","Secure APIs with RBAC and ownership validation"]',
   '[{"label":"Learning Hub: Backend Track","href":"/learning-hub"}]', 6),

  ('p12-s07', 'roadmap-pro-1-2', 7, 'Low-Level Design (LLD) Fundamentals',
   'SOLID principles, Strategy/Factory/Observer/Builder patterns, clean domain modeling, UML class diagrams, and concurrency-safe service boundaries.',
   'Machine-coding and LLD rounds are standard for SDE-1/SDE-2 transitions at top product companies.',
   '2 Weeks',
   '["Complete LLD Explanation curriculum and study Parking Lot, Splitwise & Elevator","Submit 2 LLD practice designs with class diagrams and trade-offs"]',
   '["Translate requirements into cohesive classes & interfaces","Apply Strategy, Factory, and Observer without over-engineering","Handle concurrent reservations safely"]',
   '[{"label":"LLD Explanation & Practice","href":"/system-design/lld"}]', 7),

  ('p12-s08', 'roadmap-pro-1-2', 8, 'Practical Project Ownership',
   'Moving from ticket execution to end-to-end feature ownership: writing concise design docs, monitoring metrics, handling edge cases, and resolving production bugs.',
   'Hiring managers promote and hire engineers who own outcomes rather than waiting for step-by-step specifications.',
   '1 Week',
   '["Document 2 features you shipped end-to-end including metrics & trade-offs","Identify failure modes and rollback plans for your current service"]',
   '["Articulate end-to-end architecture of services you own","Quantify latency, reliability, or revenue improvements","Demonstrate proactive debugging and code review quality"]',
   '[{"label":"HLD Explanation","href":"/system-design/hld"}]', 8),

  ('p12-s09', 'roadmap-pro-1-2', 9, 'Resume & Experience Presentation',
   'Highlighting engineering impact, system scale, reliability wins, and ownership scope in crisp 1-page resume bullets and structured work walkthroughs.',
   'At 1–2 YoE, resume screening shifts from college coursework to real production engineering impact.',
   '1 Week',
   '["Audit resume bullets for scale, latency, reliability, or business metrics","Prepare crisp 3-minute deep-dive narratives for your top 2 work projects"]',
   '["Impact-driven work experience bullets","Clear technical depth on current production stack","Prepared STAR stories for ownership and conflict"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"}]', 9),

  ('p12-s10', 'roadmap-pro-1-2', 10, 'Coding & Mock Interviews',
   'Full timed loop rehearsal: 2 DSA coding rounds + 1 LLD round + 1 technical/behavioral round with structured post-interview scorecards.',
   'Simulated interview pressure builds calm pacing, clear verbalization, and consistent bar-raising execution.',
   '1 Week',
   '["Complete 3 AI Mock Interviews (DSA + Technical + Behavioral)","Review evaluation reports and close remaining weak areas"]',
   '["Consistent >80 score on DSA & Technical mock rounds","Clear trade-off articulation during LLD walkthroughs","Ready for SDE-1/SDE-2 hiring loops"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"},{"label":"My Reports","href":"/reports"}]', 10);

-- Roadmap C: Professionals 2-4 Years (12 Stages)
INSERT INTO roadmap_stages (id, roadmap_id, stage_number, title, what_to_learn, why_it_matters, estimated_duration, practice_tasks_json, checklist_json, platform_modules_json, sort_order) VALUES
  ('p24-s01', 'roadmap-pro-2-4', 1, 'Advanced DSA Patterns',
   'Hard-tier interview patterns: Monotonic Stack/Queue, Trie, Union-Find (DSU), Dijkstra/Shortest Path, Intervals, Tree DP, and Bitmask/State-Compression DP.',
   'SDE-2/Mid-level loops expect mastery of non-trivial graph, tree, and DP patterns without hints.',
   '2 Weeks',
   '["Solve 20 Medium/Hard problems across DSU, Tries, Intervals, Graphs, and DP","Document optimal complexity bounds and edge cases"]',
   '["Master DSU, Dijkstra, and Topological Sort","Solve Interval & Monotonic Stack problems smoothly","Confident on multi-dimensional DP problems"]',
   '[{"label":"DSA 27-Topic Bank","href":"/dsa"}]', 1),

  ('p24-s02', 'roadmap-pro-2-4', 2, 'Problem-Solving Speed & Consistency',
   'Executing two Medium problems (or one Medium + one Hard) in 45 minutes with clean code, zero syntax errors, and thorough dry-run testing.',
   'Consistency under strict time limits eliminates variance across multi-round technical loops.',
   '2 Weeks',
   '["Compete in 4 Weekend Coding Contests aiming for 3+ solved","Practice 35-minute timed Medium+Hard problem pairs"]',
   '["Solve Medium problems in <=20 minutes reliably","Write bug-free first-pass dry runs","Maintain clear communication while optimizing"]',
   '[{"label":"Weekend Coding Contests","href":"/contests"}]', 2),

  ('p24-s03', 'roadmap-pro-2-4', 3, 'Low-Level Design (LLD) Mastery',
   'Clean extensible object models, concurrency control (locks, optimistic versioning, thread-safe queues), state machines, and production machine-coding architecture.',
   'SDE-2 candidates are expected to deliver clean, extensible, thread-safe LLD solutions with clear design pattern justifications.',
   '2 Weeks',
   '["Study all 9 LLD practical examples (Parking Lot through Notification System)","Submit 3 LLD Practice workspace designs with UML & concurrency notes"]',
   '["Model extensible state machines & strategy hierarchies","Handle concurrent booking/payment race conditions","Defend design trade-offs cleanly"]',
   '[{"label":"LLD Explanation & Practice","href":"/system-design/lld"}]', 3),

  ('p24-s04', 'roadmap-pro-2-4', 4, 'High-Level Design (HLD) Fundamentals',
   'Requirements scoping, back-of-the-envelope capacity estimation, API contracts, stateless compute tiers, load balancers, CDN, and vertical vs horizontal scaling.',
   'HLD rounds become mandatory at 2–4 YoE and carry major weight in leveling decisions (SDE-2 vs SDE-1).',
   '2 Weeks',
   '["Study HLD Complete Explanation curriculum & capacity estimation math","Walk through URL Shortener, Instagram, and Uber HLD examples"]',
   '["Perform clean QPS, storage, and bandwidth estimation","Design end-to-end read & write paths clearly","Identify single points of failure early"]',
   '[{"label":"HLD Explanation & Practice","href":"/system-design/hld"}]', 4),

  ('p24-s05', 'roadmap-pro-2-4', 5, 'Distributed Systems Fundamentals',
   'CAP/PACELC trade-offs, strong vs eventual consistency, replication lag, leader election, distributed locking, idempotency, and clock skew realities.',
   'Understanding distributed failure modes prevents naive single-node assumptions during system design interviews.',
   '1 Week',
   '["Compare leader-follower vs multi-leader vs leaderless replication","Design an idempotent webhook/payment processor handling retries"]',
   '["Articulate CAP and PACELC trade-offs accurately","Handle network partitions, retries, and duplicate events","Avoid naive distributed lock anti-patterns"]',
   '[{"label":"HLD Explanation","href":"/system-design/hld"}]', 5),

  ('p24-s06', 'roadmap-pro-2-4', 6, 'Database Indexing & Query Optimization',
   'B+Tree vs LSM-Tree internals, composite & partial indexes, partitioning/sharding keys, read replicas, connection pooling, and avoiding write hotspots.',
   'Data layer decisions make or break real systems under 10x traffic growth.',
   '1 Week',
   '["Compare PostgreSQL B+Tree vs Cassandra/RocksDB LSM write paths","Design shard keys for Chat, E-commerce, and Analytics workloads"]',
   '["Choose SQL vs NoSQL based on access patterns & ACID needs","Select shard keys avoiding monotonic hotspots","Tune indexes using EXPLAIN ANALYZE"]',
   '[{"label":"Core Subjects: DBMS","href":"/core-subjects/dbms"}]', 6),

  ('p24-s07', 'roadmap-pro-2-4', 7, 'Caching, Queues & Messaging',
   'Cache-Aside, Write-Through, cache stampede/penetration mitigation, Redis data structures, Kafka partitions/consumer groups, outbox pattern, and dead-letter queues.',
   'Asynchronous decoupling and multi-tier caching are core building blocks in nearly every HLD problem.',
   '1 Week',
   '["Design transactional outbox + Kafka consumer with idempotent deduplication","Explain cache invalidation and hotkey mitigation strategies"]',
   '["Mitigate cache stampede, avalanche, and penetration","Design at-least-once Kafka consumers with DLQs","Separate sync critical paths from async background jobs"]',
   '[{"label":"HLD Explanation & Practice","href":"/system-design/hld"}]', 7),

  ('p24-s08', 'roadmap-pro-2-4', 8, 'API Design & Scalability',
   'API gateways, distributed rate limiting (token bucket / sliding window), circuit breakers, bulkheads, graceful degradation, and backward-compatible API versioning.',
   'Mid-level engineers must protect services from cascading failures and abusive traffic bursts.',
   '1 Week',
   '["Design a distributed Redis Lua rate limiter with fail-open fallback","Model circuit breaker and retry-with-jitter policies"]',
   '["Apply token-bucket / sliding-window rate limiting","Design retries with exponential backoff and jitter","Enforce strict backward-compatible API contracts"]',
   '[{"label":"HLD Practice","href":"/system-design/hld"}]', 8),

  ('p24-s09', 'roadmap-pro-2-4', 9, 'Production Debugging & Observability',
   'Structured JSON logging with correlation IDs, RED/USE golden metrics, p50/p95/p99 tail latency, distributed tracing (OpenTelemetry), alerting, and blameless postmortems.',
   'Senior interviewers judge real-world engineering maturity by how you detect, mitigate, and prevent production outages.',
   '1 Week',
   '["Define SLIs/SLOs and alert thresholds for a checkout service","Practice walking through a structured production incident triage"]',
   '["Instrument logs, metrics, and traces with correlation IDs","Diagnose p99 latency spikes and pool exhaustion","Run structured root-cause analysis and postmortems"]',
   '[{"label":"Core Subjects: Software Engineering","href":"/core-subjects/se"}]', 9),

  ('p24-s10', 'roadmap-pro-2-4', 10, 'Architecture & Technical Decision-Making',
   'Writing RFCs/ADRs, weighing build-vs-buy, evaluating latency vs consistency vs cost trade-offs, and phasing zero-downtime migrations.',
   'Demonstrates SDE-2/Senior readiness: making pragmatic, reversible technical decisions aligned with product goals.',
   '1 Week',
   '["Write a 1-page ADR for migrating a monolith workflow to async events","Submit 2 HLD Practice architectures with explicit trade-off matrices"]',
   '["Write crisp RFCs/ADRs with alternatives considered","Plan expand-and-contract zero-downtime DB migrations","Quantify cost and operational complexity trade-offs"]',
   '[{"label":"HLD Practice Workspace","href":"/system-design/hld"}]', 10),

  ('p24-s11', 'roadmap-pro-2-4', 11, 'Behavioral & Ownership Interviews',
   'High-impact STAR narratives covering ambiguity resolution, cross-team collaboration, pushing back with data, recovering from mistakes, and mentoring juniors.',
   'Behavioral rounds directly determine leveling (SDE-2 vs Senior) and final hire/no-hire bar-raiser votes.',
   '1 Week',
   '["Prepare 8 deep STAR stories with concrete metrics and personal scope","Practice 1-on-1 Hiring Manager technical deep-dive conversations"]',
   '["8 ownership & leadership STAR stories prepared","Clear distinction between team output and your direct actions","Ready for bar-raiser probing follow-up questions"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"}]', 11),

  ('p24-s12', 'roadmap-pro-2-4', 12, 'Company-Specific Interview Preparation',
   'Calibrating to target company loops (DSA bar, machine coding vs LLD, HLD scale expectations, and leadership principles) with full mock rehearsals.',
   'Tailored final calibration converts strong general skills into multiple competing offers.',
   '1 Week',
   '["Complete 3 full AI Mock Interviews calibrated to 2-4 Years SDE-2 bar","Review scorecards and refine weak evaluation dimensions"]',
   '["Aligned prep with target company interview rubrics","Passed timed DSA + LLD + HLD rehearsals","Reviewed all Reports & Bookmarks"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"},{"label":"My Reports","href":"/reports"}]', 12);

-- Roadmap D: Professionals 6+ Years (12 Stages)
INSERT INTO roadmap_stages (id, roadmap_id, stage_number, title, what_to_learn, why_it_matters, estimated_duration, practice_tasks_json, checklist_json, platform_modules_json, sort_order) VALUES
  ('p6p-s01', 'roadmap-pro-6-plus', 1, 'Advanced System Design',
   'Multi-region active-active architectures, global traffic routing, geo-partitioning, multi-tenant isolation, and evolving legacy monoliths safely.',
   'Senior and Staff loops expect you to drive ambiguous, open-ended architecture discussions from first principles.',
   '2 Weeks',
   '["Design WhatsApp, YouTube, Distributed File Storage, and Global Payments end-to-end","Submit 3 Senior-bar HLD designs in the HLD Practice workspace"]',
   '["Lead ambiguous architecture scoping proactively","Design multi-region failover and data locality","Balance ideal architecture with incremental delivery"]',
   '[{"label":"HLD Explanation & Practice","href":"/system-design/hld"}]', 1),

  ('p6p-s02', 'roadmap-pro-6-plus', 2, 'Distributed Systems Architecture',
   'Consensus protocols (Raft/Paxos intuition), distributed transactions (Saga vs 2PC), vector clocks, CRDTs, gossip protocols, and split-brain mitigation.',
   'Staff+ engineers are trusted with correctness guarantees across distributed state where subtle bugs cause silent data corruption.',
   '2 Weeks',
   '["Compare Orchestration vs Choreography Sagas with compensating transactions","Analyze Raft leader election and split-brain fencing tokens"]',
   '["Apply Saga & Outbox patterns cleanly","Understand consensus overhead and fencing tokens","Prevent split-brain and silent data divergence"]',
   '[{"label":"HLD Explanation","href":"/system-design/hld"}]', 2),

  ('p6p-s03', 'roadmap-pro-6-plus', 3, 'Scalability & Reliability Engineering',
   'SLIs/SLOs/Error Budgets, chaos testing, load shedding, adaptive concurrency limits, cellular architectures, and disaster recovery (RPO/RTO).',
   'Reliability at scale is engineered through blast-radius containment and disciplined error budgets, not heroics.',
   '1 Week',
   '["Define RPO/RTO and cellular blast-radius boundaries for a core platform","Design graceful load-shedding tiers under 5x traffic surge"]',
   '["Design cellular isolation to cap blast radius","Set actionable SLOs and error-budget policies","Implement priority-based load shedding"]',
   '[{"label":"HLD Practice","href":"/system-design/hld"}]', 3),

  ('p6p-s04', 'roadmap-pro-6-plus', 4, 'Database Architecture & Optimization',
   'Distributed SQL (Spanner/CockroachDB), Vitess/Citus sharding, HTAP vs OLAP pipelines, MVCC vacuum/bloat management, and zero-downtime live schema migrations.',
   'Storage architecture decisions are the hardest and most expensive to reverse once systems reach terabytes of data.',
   '2 Weeks',
   '["Plan a zero-downtime dual-write + backfill + cutover database migration","Evaluate PostgreSQL partitioning vs distributed SQL for multi-region writes"]',
   '["Architect zero-downtime schema & storage migrations","Prevent PostgreSQL wraparound, bloat, and lock storms","Select optimal OLTP, OLAP, and search stores"]',
   '[{"label":"Core Subjects: DBMS","href":"/core-subjects/dbms"}]', 4),

  ('p6p-s05', 'roadmap-pro-6-plus', 5, 'Event-Driven Architecture',
   'Event sourcing vs state transfer, schema registries (Avro/Protobuf evolution), transactional outbox/CDC (Debezium), backpressure, and replayability.',
   'Well-designed event platforms decouple domain teams without creating brittle distributed monoliths.',
   '1 Week',
   '["Design an event schema evolution policy ensuring forward/backward compatibility","Architect a CDC-based analytics & notification pipeline"]',
   '["Manage schema evolution without breaking consumers","Guarantee ordering per partition key and idempotency","Design safe replay & dead-letter recovery flows"]',
   '[{"label":"HLD Explanation","href":"/system-design/hld"}]', 5),

  ('p6p-s06', 'roadmap-pro-6-plus', 6, 'Microservices & Service Communication',
   'Domain-Driven Design bounded contexts, modular monolith vs microservices, gRPC/Protobuf vs REST vs GraphQL, service mesh trade-offs, and contract testing.',
   'Senior engineers know when NOT to split microservices and how to keep service boundaries aligned with team topology.',
   '1 Week',
   '["Evaluate modular monolith vs microservice boundaries for a SaaS platform","Compare gRPC streaming vs REST for internal service-to-service calls"]',
   '["Align service boundaries with DDD bounded contexts","Avoid distributed-monolith chatty RPC chains","Enforce consumer-driven contract testing"]',
   '[{"label":"LLD & HLD Hub","href":"/system-design"}]', 6),

  ('p6p-s07', 'roadmap-pro-6-plus', 7, 'Performance Engineering',
   'Flame graphs, CPU/memory/GC profiling, tail-latency amplification, lock-free/low-contention concurrency, connection pooling math, and FinOps cost optimization.',
   'Cutting p99 latency and cloud spend by 40% is a hallmark impact area for Senior and Staff engineers.',
   '1 Week',
   '["Analyze Little''s Law & HikariCP connection pool sizing","Identify tail-latency amplification across fan-out RPCs"]',
   '["Profile CPU, heap allocations, and GC pauses","Eliminate tail-latency amplification (hedged requests/caching)","Optimize infrastructure unit economics (FinOps)"]',
   '[{"label":"Core Subjects: Java & OS","href":"/core-subjects/java"}]', 7),

  ('p6p-s08', 'roadmap-pro-6-plus', 8, 'Security & Fault Tolerance',
   'Zero-trust mTLS, OAuth2/OIDC hardening, secrets rotation, KMS envelope encryption, OWASP API Top 10, tenant isolation, and supply-chain security.',
   'At 6+ YoE, security and compliance are first-class architectural invariants rather than post-launch checklists.',
   '1 Week',
   '["Threat-model a multi-tenant SaaS payment & auth architecture","Review OIDC token validation, RBAC, and webhook HMAC defenses"]',
   '["Design defense-in-depth authn/authz & tenant isolation","Apply envelope encryption and automated key rotation","Embed threat modeling into RFC reviews"]',
   '[{"label":"HLD Explanation","href":"/system-design/hld"}]', 8),

  ('p6p-s09', 'roadmap-pro-6-plus', 9, 'Technical Leadership',
   'Multiplying team velocity through clear technical vision, constructive architecture/code reviews, pragmatic standards, and unblocking ambiguous initiatives.',
   'Senior/Staff leveling evaluates how much you elevate engineering organizations around you, not just solo output.',
   '1 Week',
   '["Write a crisp 2-page technical strategy memo for a 6-month platform initiative","Prepare leadership examples demonstrating influence without authority"]',
   '["Lead high-leverage RFC & design review processes","Mentor mid-level engineers to autonomous ownership","Align engineering investments with business goals"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"}]', 9),

  ('p6p-s10', 'roadmap-pro-6-plus', 10, 'Architecture Trade-Offs',
   'Making explicit reversible vs irreversible decisions, communicating risk to product/exec stakeholders, managing technical debt systematically, and avoiding resume-driven complexity.',
   'Interviewers distinguish Staff engineers by the clarity and pragmatism of their trade-off analysis.',
   '1 Week',
   '["Build a decision matrix comparing 3 architecture options across cost, latency, and team ops","Practice defending why a simpler architecture beats an over-engineered one"]',
   '["Classify one-way vs two-way door decisions","Quantify operational burden alongside technical elegance","Communicate trade-offs clearly to non-technical stakeholders"]',
   '[{"label":"HLD Practice","href":"/system-design/hld"}]', 10),

  ('p6p-s11', 'roadmap-pro-6-plus', 11, 'Cross-Team Ownership',
   'Driving multi-team migrations, negotiating API SLAs, resolving organizational bottlenecks, and running blameless cross-functional incident reviews.',
   'Staff+ engineers deliver company-wide outcomes spanning multiple services and teams.',
   '1 Week',
   '["Document 2 cross-team initiatives you drove from alignment to launch","Prepare conflict-resolution and executive-communication stories"]',
   '["Demonstrated cross-team alignment & execution","Handled competing priorities with data & empathy","Drove organization-wide reliability or platform wins"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"}]', 11),

  ('p6p-s12', 'roadmap-pro-6-plus', 12, 'Senior & Staff-Level Interview Preparation',
   'Calibrated Staff/Principal mock loops: deep architecture defense, pragmatic coding/DSA brush-up, executive behavioral stories, and bar-raiser calibration.',
   'Polishes executive presence, structured whiteboarding cadence, and crisp time management across 60-minute senior panels.',
   '1 Week',
   '["Complete 3 Senior/Staff AI Mock Interviews + 1 DSA speed check","Review detailed evaluation reports and sharpen architecture storytelling"]',
   '["Strong executive communication under probing follow-ups","Sharp coding fluency paired with deep HLD mastery","Ready for Senior / Staff / Principal hiring loops"]',
   '[{"label":"AI Mock Interview","href":"/mock-interview"},{"label":"My Reports","href":"/reports"}]', 12);

-- Authoritative External Resources for Roadmaps (2 verified sources per stage = 92 curated resources)
INSERT INTO roadmap_resources (id, stage_id, title, source_name, original_url, resource_type, sort_order) VALUES
  ('res-cs-01a', 'cs-s01', 'Computer Science Developer Roadmap', 'roadmap.sh', 'https://roadmap.sh/computer-science', 'Roadmap Guide', 1),
  ('res-cs-01b', 'cs-s01', 'MIT 6.0001 Introduction to Computer Science & Programming', 'MIT OpenCourseWare', 'https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/', 'University Course', 2),
  ('res-cs-02a', 'cs-s02', 'Java SE Official Documentation & Collections Framework', 'Oracle Java Docs', 'https://docs.oracle.com/en/java/javase/21/docs/api/index.html', 'Official Documentation', 1),
  ('res-cs-02b', 'cs-s02', 'Python 3 Official Library Reference', 'Python.org', 'https://docs.python.org/3/library/index.html', 'Official Documentation', 2),
  ('res-cs-03a', 'cs-s03', 'Data Structures and Algorithms Roadmap', 'roadmap.sh', 'https://roadmap.sh/datastructures-and-algorithms', 'Roadmap Guide', 1),
  ('res-cs-03b', 'cs-s03', 'LeetCode Explore Cards & Study Plans', 'LeetCode', 'https://leetcode.com/explore/', 'Practice Platform', 2),
  ('res-cs-04a', 'cs-s04', 'Operating Systems: Three Easy Pieces (OSTEP)', 'University of Wisconsin-Madison', 'https://pages.cs.wisc.edu/~remzi/OSTEP/', 'Free Textbook', 1),
  ('res-cs-04b', 'cs-s04', 'Computer Networks Fundamentals Guide', 'GeeksforGeeks', 'https://www.geeksforgeeks.org/computer-network-tutorials/', 'Reference Guide', 2),
  ('res-cs-05a', 'cs-s05', 'Aptitude & Reasoning Practice Compendium', 'GeeksforGeeks', 'https://www.geeksforgeeks.org/aptitude-questions-and-answers/', 'Reference Guide', 1),
  ('res-cs-05b', 'cs-s05', 'Quantitative & Logical Reasoning Foundations', 'Khan Academy', 'https://www.khanacademy.org/math', 'Educational Resource', 2),
  ('res-cs-06a', 'cs-s06', 'PostgreSQL 16 Official Documentation', 'PostgreSQL Global Development Group', 'https://www.postgresql.org/docs/16/index.html', 'Official Documentation', 1),
  ('res-cs-06b', 'cs-s06', 'CMU 15-445 Intro to Database Systems', 'Carnegie Mellon University', 'https://15445.courses.cs.cmu.edu/', 'University Course', 2),
  ('res-cs-07a', 'cs-s07', 'Design Patterns & Refactoring Catalog', 'Refactoring.Guru', 'https://refactoring.guru/design-patterns', 'Reference Guide', 1),
  ('res-cs-07b', 'cs-s07', 'Object-Oriented Programming Concepts', 'Oracle Java Tutorials', 'https://docs.oracle.com/javase/tutorial/java/concepts/index.html', 'Official Documentation', 2),
  ('res-cs-08a', 'cs-s08', 'Spring Boot Official Reference Documentation', 'Spring.io', 'https://docs.spring.io/spring-boot/index.html', 'Official Documentation', 1),
  ('res-cs-08b', 'cs-s08', 'React Official Learn Documentation', 'React.dev', 'https://react.dev/learn', 'Official Documentation', 2),
  ('res-cs-09a', 'cs-s09', 'GitHub Docs: Building Great Repositories & Workflows', 'GitHub Docs', 'https://docs.github.com/en/repositories', 'Official Documentation', 1),
  ('res-cs-09b', 'cs-s09', 'The Twelve-Factor App Methodology', '12factor.net', 'https://12factor.net/', 'Engineering Standard', 2),
  ('res-cs-10a', 'cs-s10', 'Tech Interview Handbook — Resume Guide', 'Tech Interview Handbook', 'https://www.techinterviewhandbook.org/resume/', 'Career Guide', 1),
  ('res-cs-10b', 'cs-s10', 'Google Careers — Resume Tips', 'Google Careers', 'https://www.google.com/about/careers/applications/how-we-hire/', 'Hiring Guide', 2),
  ('res-cs-11a', 'cs-s11', 'Coding Interview Study Guide', 'Tech Interview Handbook', 'https://www.techinterviewhandbook.org/coding-interview-prep/', 'Interview Guide', 1),
  ('res-cs-11b', 'cs-s11', 'Behavioral Interview Preparation (STAR Method)', 'MIT Career Advising', 'https://capd.mit.edu/resources/the-star-method-for-behavioral-interviews/', 'University Guide', 2),
  ('res-cs-12a', 'cs-s12', 'LeetCode Weekly & Biweekly Contest Archive', 'LeetCode', 'https://leetcode.com/contest/', 'Practice Platform', 1),
  ('res-cs-12b', 'cs-s12', 'Software Engineering Interview Preparation Checklist', 'GeeksforGeeks', 'https://www.geeksforgeeks.org/complete-roadmap-to-learn-dsa-from-scratch/', 'Roadmap Guide', 2),

  ('res-p12-01a', 'p12-s01', 'LeetCode Pattern-Based Study Plans', 'LeetCode', 'https://leetcode.com/studyplan/', 'Practice Platform', 1),
  ('res-p12-01b', 'p12-s01', 'Algorithmic Complexity & Patterns Reference', 'CP-Algorithms', 'https://cp-algorithms.com/', 'Reference Guide', 2),
  ('res-p12-02a', 'p12-s02', 'MIT 6.006 Introduction to Algorithms', 'MIT OpenCourseWare', 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/', 'University Course', 1),
  ('res-p12-02b', 'p12-s02', 'Dynamic Programming & Graph Algorithms Guide', 'GeeksforGeeks', 'https://www.geeksforgeeks.org/dynamic-programming/', 'Reference Guide', 2),
  ('res-p12-03a', 'p12-s03', 'Operating Systems: Three Easy Pieces (Concurrency)', 'University of Wisconsin-Madison', 'https://pages.cs.wisc.edu/~remzi/OSTEP/', 'Free Textbook', 1),
  ('res-p12-03b', 'p12-s03', 'MDN HTTP & Web Security Overview', 'MDN Web Docs', 'https://developer.mozilla.org/en-US/docs/Web/HTTP', 'Official Documentation', 2),
  ('res-p12-04a', 'p12-s04', 'Backend Developer Roadmap', 'roadmap.sh', 'https://roadmap.sh/backend', 'Roadmap Guide', 1),
  ('res-p12-04b', 'p12-s04', 'Frontend Developer Roadmap', 'roadmap.sh', 'https://roadmap.sh/frontend', 'Roadmap Guide', 2),
  ('res-p12-05a', 'p12-s05', 'Use The Index, Luke! — SQL Indexing Guide', 'Use The Index, Luke', 'https://use-the-index-luke.com/', 'Reference Guide', 1),
  ('res-p12-05b', 'p12-s05', 'PostgreSQL Concurrency Control (MVCC) Docs', 'PostgreSQL Docs', 'https://www.postgresql.org/docs/16/mvcc.html', 'Official Documentation', 2),
  ('res-p12-06a', 'p12-s06', 'Stripe API Design & Idempotency Principles', 'Stripe Engineering', 'https://stripe.com/blog/idempotency', 'Engineering Blog', 1),
  ('res-p12-06b', 'p12-s06', 'Google Cloud API Design Guide', 'Google Cloud Docs', 'https://cloud.google.com/apis/design', 'Official Documentation', 2),
  ('res-p12-07a', 'p12-s07', 'SOLID & Design Patterns Catalog', 'Refactoring.Guru', 'https://refactoring.guru/design-patterns/catalog', 'Reference Guide', 1),
  ('res-p12-07b', 'p12-s07', 'Software Design & Architecture Articles', 'Martin Fowler', 'https://martinfowler.com/architecture/', 'Engineering Blog', 2),
  ('res-p12-08a', 'p12-s08', 'Google Engineering Practices — Code Review Guide', 'Google Engineering', 'https://google.github.io/eng-practices/review/', 'Engineering Standard', 1),
  ('res-p12-08b', 'p12-s08', 'Writing Effective Design Docs', 'Google SRE / Engineering', 'https://sre.google/sre-book/table-of-contents/', 'Engineering Book', 2),
  ('res-p12-09a', 'p12-s09', 'Software Engineer Resume & Impact Bullets', 'Tech Interview Handbook', 'https://www.techinterviewhandbook.org/resume/', 'Career Guide', 1),
  ('res-p12-09b', 'p12-s09', 'Preparing for Technical Experience Deep-Dives', 'Pragmatic Engineer', 'https://blog.pragmaticengineer.com/', 'Engineering Blog', 2),
  ('res-p12-10a', 'p12-s10', 'LeetCode Timed Interview Assessments', 'LeetCode', 'https://leetcode.com/assessment/', 'Practice Platform', 1),
  ('res-p12-10b', 'p12-s10', 'Behavioral & Leadership Interview Guide', 'Tech Interview Handbook', 'https://www.techinterviewhandbook.org/behavioral-interview/', 'Interview Guide', 2),

  ('res-p24-01a', 'p24-s01', 'Advanced Algorithms & Graph Data Structures', 'CP-Algorithms', 'https://cp-algorithms.com/graph/breadth-first-search.html', 'Reference Guide', 1),
  ('res-p24-01b', 'p24-s01', 'LeetCode Hard & Pattern Curations', 'LeetCode', 'https://leetcode.com/problemset/', 'Practice Platform', 2),
  ('res-p24-02a', 'p24-s02', 'Competitive Programming Timed Contest Practice', 'Codeforces', 'https://codeforces.com/contests', 'Practice Platform', 1),
  ('res-p24-02b', 'p24-s02', 'LeetCode Weekly Contests', 'LeetCode', 'https://leetcode.com/contest/', 'Practice Platform', 2),
  ('res-p24-03a', 'p24-s03', 'Refactoring & Clean Object-Oriented Design', 'Refactoring.Guru', 'https://refactoring.guru/refactoring', 'Reference Guide', 1),
  ('res-p24-03b', 'p24-s03', 'Java Concurrency & Thread-Safety Guide', 'Oracle Java Docs', 'https://docs.oracle.com/javase/tutorial/essential/concurrency/', 'Official Documentation', 2),
  ('res-p24-04a', 'p24-s04', 'System Design Roadmap', 'roadmap.sh', 'https://roadmap.sh/system-design', 'Roadmap Guide', 1),
  ('res-p24-04b', 'p24-s04', 'System Design Primer (Open Source Reference)', 'GitHub / Donne Martin', 'https://github.com/donnemartin/system-design-primer', 'Open Source Guide', 2),
  ('res-p24-05a', 'p24-s05', 'MIT 6.5840 Distributed Systems Course', 'MIT OpenCourseWare', 'https://pdos.csail.mit.edu/6.824/', 'University Course', 1),
  ('res-p24-05b', 'p24-s05', 'AWS Builders'' Library — Distributed Systems', 'Amazon Web Services', 'https://aws.amazon.com/builders-library/', 'Engineering Blog', 2),
  ('res-p24-06a', 'p24-s06', 'PostgreSQL Query Planning & EXPLAIN Docs', 'PostgreSQL Docs', 'https://www.postgresql.org/docs/16/using-explain.html', 'Official Documentation', 1),
  ('res-p24-06b', 'p24-s06', 'Use The Index, Luke! — Performance Tuning', 'Use The Index, Luke', 'https://use-the-index-luke.com/sql/where-clause', 'Reference Guide', 2),
  ('res-p24-07a', 'p24-s07', 'Redis Official Caching & Data Structures Docs', 'Redis.io', 'https://redis.io/docs/latest/', 'Official Documentation', 1),
  ('res-p24-07b', 'p24-s07', 'Apache Kafka Official Documentation', 'Apache Software Foundation', 'https://kafka.apache.org/documentation/', 'Official Documentation', 2),
  ('res-p24-08a', 'p24-s08', 'Cloudflare Rate Limiting & Edge Protection', 'Cloudflare Blog', 'https://blog.cloudflare.com/', 'Engineering Blog', 1),
  ('res-p24-08b', 'p24-s08', 'AWS Builders'' Library — Timeouts, Retries & Backoff', 'Amazon Web Services', 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', 'Engineering Blog', 2),
  ('res-p24-09a', 'p24-s09', 'OpenTelemetry Official Observability Docs', 'OpenTelemetry / CNCF', 'https://opentelemetry.io/docs/', 'Official Documentation', 1),
  ('res-p24-09b', 'p24-s09', 'Google SRE Book — Monitoring Distributed Systems', 'Google SRE', 'https://sre.google/sre-book/monitoring-distributed-systems/', 'Engineering Book', 2),
  ('res-p24-10a', 'p24-s10', 'Architecture Decision Records (ADRs)', 'GitHub / ADR', 'https://adr.github.io/', 'Engineering Standard', 1),
  ('res-p24-10b', 'p24-s10', 'Martin Fowler — Evolutionary Database & Architecture', 'Martin Fowler', 'https://martinfowler.com/articles/evodb.html', 'Engineering Blog', 2),
  ('res-p24-11a', 'p24-s11', 'Software Architect Roadmap', 'roadmap.sh', 'https://roadmap.sh/software-architect', 'Roadmap Guide', 1),
  ('res-p24-11b', 'p24-s11', 'Engineering Leadership & Ownership Case Studies', 'Will Larson / Irrational Exuberance', 'https://lethain.com/', 'Engineering Blog', 2),
  ('res-p24-12a', 'p24-s12', 'High Scalability Architecture Case Studies', 'High Scalability', 'https://highscalability.com/', 'Architecture Archive', 1),
  ('res-p24-12b', 'p24-s12', 'System Design Interview Preparation Guide', 'GeeksforGeeks', 'https://www.geeksforgeeks.org/system-design-tutorial/', 'Reference Guide', 2),

  ('res-p6p-01a', 'p6p-s01', 'AWS Architecture Center — Reference Architectures', 'Amazon Web Services', 'https://aws.amazon.com/architecture/', 'Official Documentation', 1),
  ('res-p6p-01b', 'p6p-s01', 'Google Cloud Architecture Framework', 'Google Cloud', 'https://cloud.google.com/architecture/framework', 'Official Documentation', 2),
  ('res-p6p-02a', 'p6p-s02', 'MIT 6.5840 Distributed Systems Papers (Raft, Spanner, MapReduce)', 'MIT CSAIL', 'https://pdos.csail.mit.edu/6.824/schedule.html', 'University Course', 1),
  ('res-p6p-02b', 'p6p-s02', 'Raft Consensus Visualization & Paper', 'raft.github.io', 'https://raft.github.io/', 'Research Paper', 2),
  ('res-p6p-03a', 'p6p-s03', 'Google SRE Workbook — Implementing SLOs', 'Google SRE', 'https://sre.google/workbook/implementing-slos/', 'Engineering Book', 1),
  ('res-p6p-03b', 'p6p-s03', 'AWS Builders'' Library — Shuffle Sharding & Cell Isolation', 'Amazon Web Services', 'https://aws.amazon.com/builders-library/workload-isolation-using-shuffle-sharding/', 'Engineering Blog', 2),
  ('res-p6p-04a', 'p6p-s04', 'Google Spanner Architecture Paper', 'Google Research', 'https://research.google/pubs/spanner-googles-globally-distributed-database/', 'Research Paper', 1),
  ('res-p6p-04b', 'p6p-s04', 'PostgreSQL High Availability, Partitioning & Internals', 'PostgreSQL Docs', 'https://www.postgresql.org/docs/16/ddl-partitioning.html', 'Official Documentation', 2),
  ('res-p6p-05a', 'p6p-s05', 'Microservices.io — Transactional Outbox & Saga Patterns', 'Chris Richardson / Microservices.io', 'https://microservices.io/patterns/data/transactional-outbox.html', 'Pattern Reference', 1),
  ('res-p6p-05b', 'p6p-s05', 'Martin Fowler — What Do You Mean by Event-Driven?', 'Martin Fowler', 'https://martinfowler.com/articles/201701-event-driven.html', 'Engineering Blog', 2),
  ('res-p6p-06a', 'p6p-s06', 'gRPC Official Architecture & Best Practices', 'gRPC / CNCF', 'https://grpc.io/docs/what-is-grpc/core-concepts/', 'Official Documentation', 1),
  ('res-p6p-06b', 'p6p-s06', 'Martin Fowler — Microservices & Bounded Contexts', 'Martin Fowler', 'https://martinfowler.com/articles/microservices.html', 'Engineering Blog', 2),
  ('res-p6p-07a', 'p6p-s07', 'Brendan Gregg — Systems Performance & Flame Graphs', 'Brendan Gregg', 'https://www.brendangregg.com/flamegraphs.html', 'Performance Reference', 1),
  ('res-p6p-07b', 'p6p-s07', 'Netflix TechBlog — Performance & Resilience Engineering', 'Netflix Engineering', 'https://netflixtechblog.com/', 'Engineering Blog', 2),
  ('res-p6p-08a', 'p6p-s08', 'OWASP API Security Top 10', 'OWASP Foundation', 'https://owasp.org/API-Security/', 'Security Standard', 1),
  ('res-p6p-08b', 'p6p-s08', 'NIST Zero Trust Architecture (SP 800-207)', 'NIST', 'https://csrc.nist.gov/publications/detail/sp/800-207/final', 'Security Standard', 2),
  ('res-p6p-09a', 'p6p-s09', 'StaffEng — Leadership Beyond the Management Track', 'StaffEng.com', 'https://staffeng.com/guides/', 'Leadership Guide', 1),
  ('res-p6p-09b', 'p6p-s09', 'Software Architect Roadmap', 'roadmap.sh', 'https://roadmap.sh/software-architect', 'Roadmap Guide', 2),
  ('res-p6p-10a', 'p6p-s10', 'AWS Well-Architected Framework Pillars', 'Amazon Web Services', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html', 'Official Documentation', 1),
  ('res-p6p-10b', 'p6p-s10', 'Architecture Trade-Off Analysis & RFCs', 'Martin Fowler', 'https://martinfowler.com/architecture/', 'Engineering Blog', 2),
  ('res-p6p-11a', 'p6p-s11', 'Google SRE Book — Postmortem Culture', 'Google SRE', 'https://sre.google/sre-book/postmortem-culture/', 'Engineering Book', 1),
  ('res-p6p-11b', 'p6p-s11', 'Uber Engineering Blog — Large-Scale Migrations', 'Uber Engineering', 'https://www.uber.com/blog/engineering/', 'Engineering Blog', 2),
  ('res-p6p-12a', 'p6p-s12', 'Staff Engineer Interview Preparation & Case Studies', 'StaffEng.com', 'https://staffeng.com/guides/staff-interviews/', 'Interview Guide', 1),
  ('res-p6p-12b', 'p6p-s12', 'System Design & Leadership Synthesis', 'Meta Engineering Blog', 'https://engineering.fb.com/', 'Engineering Blog', 2);

-- 5. Complete LLD (9 Practical Examples) & HLD (10 Real-World Systems) in system_design_problems
INSERT INTO system_design_problems (id, category_id, title, subtitle, difficulty, estimated_minutes, tags_json, problem_statement, details_json, is_free, price_inr, sort_order) VALUES
  ('lld-library-management', 'LLD', 'Design a Library Management System', 'Book catalog, copies/barcodes, reservations, lending rules & fine calculation', 'Easy', 40,
   '["LLD","OOP","State Pattern","Inventory"]',
   'Design a library management system supporting multiple copies per book title, member borrowing limits, hold/reservation queues, automated fine computation, and librarian workflows.',
   '{"evaluationCriteria":["Distinction between Book (metadata) and BookItem (physical copy)","Member borrowing quota & reservation queue management","Pluggable FineCalculationStrategy","Clean search index by title/author/subject/ISBN"]}',
   TRUE, 0, 5),

  ('lld-movie-booking', 'LLD', 'Design a Movie Ticket Booking System (BookMyShow)', 'Seat locking with TTL, show scheduling, pricing tiers & atomic booking', 'Hard', 50,
   '["LLD","Concurrency","Seat Lock","Strategy"]',
   'Design a movie ticket booking platform supporting theaters, screens, shows, seat categories, temporary seat holds with expiry, concurrent booking conflict prevention, and payment confirmation.',
   '{"evaluationCriteria":["Optimistic/pessimistic seat lock with TTL expiry","Clear Show, ShowSeat, SeatLock, and Booking entities","Dynamic PricingStrategy per seat category","Idempotent payment confirmation transitioning seats from LOCKED to BOOKED"]}',
   TRUE, 0, 6),

  ('lld-food-delivery', 'LLD', 'Design a Food Delivery System (Swiggy / DoorDash)', 'Restaurant menus, cart & order state machine, courier dispatch & live tracking', 'Medium', 45,
   '["LLD","State Machine","Observer","Strategy"]',
   'Design an object-oriented food delivery system modeling restaurants, menus, cart checkout, order lifecycle state transitions, delivery-partner matching strategy, and status notifications.',
   '{"evaluationCriteria":["Order state machine (CREATED -> ACCEPTED -> PREPARING -> PICKED_UP -> DELIVERED)","DeliveryAssignmentStrategy (nearest/least-loaded courier)","Observer notifications to customer and restaurant","Menu item availability and surge pricing handling"]}',
   TRUE, 0, 7),

  ('lld-atm-system', 'LLD', 'Design an ATM Machine', 'Card authentication, State pattern workflow, Chain of Responsibility cash dispenser', 'Medium', 40,
   '["LLD","State Pattern","Chain of Responsibility","OOP"]',
   'Design an ATM software controller handling card insertion, PIN verification, balance inquiry, cash withdrawal using optimal denomination dispensing, and failure rollback.',
   '{"evaluationCriteria":["State pattern (Idle, HasCard, Authenticated, Dispensing)","Chain of Responsibility for 2000/500/200/100 note dispensing","Atomic balance check + inventory check before dispensing","Safe card ejection & transaction rollback on hardware fault"]}',
   TRUE, 0, 8),

  ('lld-chess-game', 'LLD', 'Design an Extensible Chess Game', 'Board representation, polymorphic piece movement rules, check/checkmate & turn history', 'Hard', 50,
   '["LLD","Polymorphism","Command Pattern","OOP"]',
   'Design a two-player Chess game supporting valid move generation for every piece, special rules (castling, promotion), check/checkmate detection, and undoable move history.',
   '{"evaluationCriteria":["Abstract Piece hierarchy with polymorphic canMove() validation","Board & Cell encapsulation without leaking internal matrix","Move command log supporting replay & undo","Check, checkmate, and stalemate state evaluation"]}',
   TRUE, 0, 9),

  ('lld-notification-system', 'LLD', 'Design an Extensible Notification Library', 'Multi-channel adapters (Email/SMS/Push), Decorator/Strategy formatting & retry policies', 'Medium', 40,
   '["LLD","Strategy","Adapter","Observer"]',
   'Design an in-application notification dispatcher supporting Email, SMS, and Push channels, user preference filtering, template rendering, and pluggable retry/fallback policies.',
   '{"evaluationCriteria":["ChannelAdapter interface decoupling core dispatcher from vendors","UserPreferenceFilter and RateGuard decorators","TemplateRenderer strategy per channel","Structured DeliveryResult reporting success/failure cleanly"]}',
   TRUE, 0, 10),

  ('hld-youtube-streaming', 'HLD', 'Design YouTube / Video Streaming Platform', 'Chunked video upload, async transcoding DAG, adaptive bitrate HLS/DASH & global CDN', 'Hard', 55,
   '["HLD","CDN","Object Storage","Transcoding"]',
   'Design a global video upload and streaming platform supporting 1B+ daily video views, resumable uploads, multi-resolution transcoding pipelines, CDN edge delivery, and view counting.',
   '{"evaluationCriteria":["Direct-to-object-storage presigned resumable uploads","DAG-based async transcoding into HLS/DASH segments","Global CDN edge caching for popular videos","Approximate/batched view counter avoiding DB write contention"]}',
   TRUE, 0, 5),

  ('hld-instagram-feed', 'HLD', 'Design Instagram / Social Photo Feed', 'Media storage, fan-out-on-write vs fan-out-on-read hybrid, celebrity hotkeys & rankings', 'Hard', 50,
   '["HLD","Fan-out","Redis","CDN"]',
   'Design a social photo-sharing and home-feed system handling hundreds of millions of followers, hybrid fan-out for normal vs celebrity accounts, image thumbnails, and low-latency feed pagination.',
   '{"evaluationCriteria":["Hybrid fan-out (push for regular users, pull-merge for celebrities)","Pre-computed Redis timeline caches with cursor pagination","Async image resizing & CDN delivery","Sharded follow-graph and post metadata stores"]}',
   TRUE, 0, 6),

  ('hld-uber-dispatch', 'HLD', 'Design Uber / Real-Time Ride Matching', 'Geospatial indexing (H3 / Geohash / QuadTree), driver location streaming & trip state', 'Hard', 55,
   '["HLD","Geospatial","WebSockets","Dispatch"]',
   'Design a real-time ride-hailing dispatch engine tracking millions of moving drivers every 3–5 seconds, matching nearby riders with minimal ETA, surge pricing by geo-cell, and trip persistence.',
   '{"evaluationCriteria":["High-throughput in-memory geospatial index (H3/QuadTree/Redis Geo)","Separate high-frequency location ingestion from durable trip ledger","Atomic offer/accept locking preventing double-dispatch","Geo-cell supply/demand surge pricing pipeline"]}',
   TRUE, 0, 7),

  ('hld-food-delivery', 'HLD', 'Design a Scalable Food Delivery Platform (Swiggy / Uber Eats)', 'Geo-search restaurants, real-time cart/checkout, courier dispatch & live order tracking', 'Hard', 50,
   '["HLD","Geospatial","Event-Driven","Search"]',
   'Design a city-scale food delivery platform handling peak dinner spikes, geo-filtered restaurant discovery, transactional checkout, batch courier dispatch, and live WebSocket ETA tracking.',
   '{"evaluationCriteria":["Elasticsearch geo-indexed restaurant/menu search","Strong consistency for checkout & payment capture","Event-driven order state fan-out to customer, merchant, and courier","Peak-hour surge handling and ETA prediction pipeline"]}',
   TRUE, 0, 8),

  ('hld-ecommerce-platform', 'HLD', 'Design a High-Scale E-Commerce Platform (Amazon / Flipkart)', 'Product catalog search, flash-sale inventory reservation, checkout Saga & order ledger', 'Hard', 55,
   '["HLD","Inventory","Saga","Search"]',
   'Design an e-commerce platform supporting millions of SKUs, faceted search, flash-sale inventory locking without overselling, idempotent payment checkout, and order fulfillment workflows.',
   '{"evaluationCriteria":["CQRS separation between Elasticsearch read catalog and ACID inventory","Atomic inventory reservation with TTL expiry during checkout","Idempotent payment + Saga orchestration for order confirmation","CDN + Redis caching for hot product detail pages"]}',
   TRUE, 0, 9),

  ('hld-distributed-file-storage', 'HLD', 'Design Distributed File Storage (Google Drive / Dropbox)', 'Block-level chunking, content-addressable deduplication, delta sync & conflict resolution', 'Hard', 55,
   '["HLD","Block Storage","Deduplication","Sync"]',
   'Design a cross-device cloud file sync & storage service supporting large file chunking, content-hash deduplication, real-time change notifications, version history, and offline conflict handling.',
   '{"evaluationCriteria":["Fixed/content-defined chunking with SHA-256 deduplication","Separate metadata DB (folders/versions/chunk lists) from object block storage","Long-polling/WebSocket sync notification service","Optimistic version vectors & conflict copy resolution"]}',
   TRUE, 0, 10);
