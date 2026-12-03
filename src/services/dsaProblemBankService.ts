import { simulatedCodeExecutionService } from '@/services/codeExecutionService';
import type {
  CodeExecutionResult,
  CodeTestCase,
} from '@/services/interviewPlatformContracts';
import type { Difficulty, InterviewConfig, ProgrammingLanguage } from '@/types';

export type DSASupportedLanguage = 'Java' | 'C++' | 'Python' | 'JavaScript';

export const DSA_INTERVIEW_LANGUAGES: DSASupportedLanguage[] = [
  'Java',
  'C++',
  'Python',
  'JavaScript',
];

export interface DSAProblemStory {
  scenarioTitle: string;
  realWorldBackground: string;
  engineeringContext: string;
  candidateTask: string;
}

export interface DSAProblemExample {
  input: string;
  output: string;
  explanation: string;
}

/**
 * Candidate-safe problem projection exposed to the UI ONLY after PROBLEM_REVEAL.
 *
 * STRICT SECURITY BOUNDARY:
 * Physically omits `referenceSolution`, `hiddenTestCases`, `expectedConcepts`,
 * `expectedTimeComplexity`, `expectedSpaceComplexity`, `hints`, and `evaluationCriteria`.
 */
export interface CandidateSafeDSAProblem {
  id: string;
  title: string;
  difficulty: Difficulty;
  story: DSAProblemStory;
  problemStatement: string;
  inputDescription: string;
  outputDescription: string;
  constraints: string[];
  examples: DSAProblemExample[];
  optionalClarifications: string[];
  starterCodeByLanguage: Record<DSASupportedLanguage, string>;
  sampleTestCases: CodeTestCase[];
  hiddenTestCaseCount: number;
}

/**
 * Protected full problem definition kept inside the service/evaluation boundary.
 * In production, this entire record resides exclusively on the backend server.
 */
interface ProtectedDSAProblemRecord {
  id: string;
  title: string;
  difficulty: Difficulty;
  story: DSAProblemStory;
  problemStatement: string;
  inputDescription: string;
  outputDescription: string;
  constraints: string[];
  examples: DSAProblemExample[];
  optionalClarifications: string[];
  starterCodeByLanguage: Record<DSASupportedLanguage, string>;
  sampleTestCases: CodeTestCase[];
  // ---- PROTECTED EVALUATION-ONLY FIELDS (NEVER SENT TO CANDIDATE UI) ----
  hiddenTestCases: CodeTestCase[];
  referenceSolution: Record<DSASupportedLanguage, string>;
  expectedConcepts: string[];
  expectedTimeComplexity: string;
  expectedSpaceComplexity: string;
  /** Socratic guiding questions — NEVER bluntly name the algorithm or paste code */
  hints: string[];
  evaluationCriteria: string[];
  clarificationAnswers: Record<string, string>;
}

/**
 * Private protected problem repository (module-scoped — NOT exported raw to UI components).
 * Every problem has:
 * - A realistic engineering story preserving exact underlying I/O semantics.
 * - Strictly blank minimal function signatures (ZERO pre-written code, pseudocode, or hints).
 * - Constraints free of algorithm names or target Big-O answers.
 */
const PROTECTED_DSA_PROBLEM_BANK: ProtectedDSAProblemRecord[] = [
  {
    id: 'dsa-story-expense-matching',
    title: 'Expense Settlement & Transaction Matching',
    difficulty: 'Easy',
    story: {
      scenarioTitle: 'Expense Management — Reconciling Paired Transactions',
      realWorldBackground:
        'You are building an automated reconciliation engine for a corporate expense management platform. Finance teams frequently receive a combined settlement amount from a vendor and need to locate the exact two individual expense entries that sum up to that settlement.',
      engineeringContext:
        'Each day, an expense batch arrives as an ordered list of integer transaction amounts (`nums`), along with a single settlement `target`. Duplicate amounts can appear in separate entries, and the audit log needs the original 0-based positions of the two matching records.',
      candidateTask:
        'Given the array of transaction amounts `nums` and the integer `target`, return the indices of the two distinct entries whose amounts add up to `target`. You may assume each batch has exactly one valid pair, and you cannot match an entry with itself.',
    },
    problemStatement:
      'Given an array of integers `nums` and an integer `target`, return the indices of the two distinct elements such that `nums[i] + nums[j] == target`. Each input is guaranteed to have exactly one valid solution, and the same index may not be used twice.',
    inputDescription:
      'An integer array `nums` representing transaction amounts (can include negative refunds or positive charges) and an integer `target` settlement amount.',
    outputDescription:
      'An array/list of two 0-based integer indices `[i, j]` (`i != j`) such that `nums[i] + nums[j] == target`. Any order of the two indices is accepted.',
    constraints: [
      '2 <= nums.length <= 10^5',
      '-10^9 <= nums[i] <= 10^9',
      '-10^9 <= target <= 10^9',
      'Exactly one valid index pair exists for every test input.',
    ],
    examples: [
      {
        input: 'nums = [2, 7, 11, 15], target = 9',
        output: '[0, 1]',
        explanation: 'Transactions at index 0 (2) and index 1 (7) total 9.',
      },
      {
        input: 'nums = [3, 2, 4], target = 6',
        output: '[1, 2]',
        explanation: 'Transactions at index 1 (2) and index 2 (4) total 6. Index 0 cannot be paired with itself.',
      },
    ],
    optionalClarifications: [
      'Can transaction amounts be negative (e.g., refunds) or duplicated?',
      'Does the order of the two returned indices matter?',
      'Is the input array guaranteed to be sorted?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public int[] twoSum(int[] nums, int target) {

    }
}`,
      'C++': `class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {

    }
};`,
      Python: `class Solution:
    def twoSum(self, nums, target):
        `,
      JavaScript: `var twoSum = function(nums, target) {

};`,
    },
    sampleTestCases: [
      {
        id: 'exp-1',
        label: 'Case 1',
        input: 'nums = [2, 7, 11, 15], target = 9',
        expectedOutput: '[0, 1]',
        explanation: 'Standard pair at indices 0 and 1.',
      },
      {
        id: 'exp-2',
        label: 'Case 2',
        input: 'nums = [3, 2, 4], target = 6',
        expectedOutput: '[1, 2]',
        explanation: 'Avoids reusing index 0 against itself.',
      },
      {
        id: 'exp-3',
        label: 'Case 3',
        input: 'nums = [3, 3], target = 6',
        expectedOutput: '[0, 1]',
        explanation: 'Distinct indices with duplicate values.',
      },
    ],
    hiddenTestCases: [
      {
        id: 'exp-h1',
        label: 'Hidden 1 (Negative Refunds)',
        input: 'nums = [-3, 4, 3, 90], target = 0',
        expectedOutput: '[0, 2]',
        isHidden: true,
      },
      {
        id: 'exp-h2',
        label: 'Hidden 2 (Large Magnitudes)',
        input: 'nums = [1000000000, -1000000000, 5, 7], target = 12',
        expectedOutput: '[2, 3]',
        isHidden: true,
      },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (seen.containsKey(complement)) {
                return new int[] { seen.get(complement), i };
            }
            seen.put(nums[i], i);
        }
        return new int[] {};
    }
}`,
      'C++': `#include <vector>
#include <unordered_map>
using namespace std;
class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> seen;
        for (int i = 0; i < (int)nums.size(); ++i) {
            int complement = target - nums[i];
            if (seen.count(complement)) return {seen[complement], i};
            seen[nums[i]] = i;
        }
        return {};
    }
};`,
      Python: `class Solution:
    def twoSum(self, nums, target):
        seen = {}
        for i, val in enumerate(nums):
            need = target - val
            if need in seen:
                return [seen[need], i]
            seen[val] = i
        return []`,
      JavaScript: `var twoSum = function(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
};`,
    },
    expectedConcepts: ['Complement calculation', 'Constant-time previous value lookup', 'Single-pass scan', 'Duplicate index safety'],
    expectedTimeComplexity: 'O(n)',
    expectedSpaceComplexity: 'O(n)',
    hints: [
      'As you examine one transaction amount, what exact partner amount would complete the settlement target?',
      'Can you think about what information you might need to remember while processing each transaction so you do not have to rescan earlier entries?',
      'If duplicate values exist in the array, how should you order checking previous entries versus recording the current index?',
    ],
    evaluationCriteria: [
      'Clarifies negative values, duplicates, and unsorted input assumptions.',
      'Identifies brute-force baseline and explains why reducing repeated scans matters at 10^5 entries.',
      'Handles duplicate values without pairing an element with itself.',
      'Accurately states both time and auxiliary space complexity.',
    ],
    clarificationAnswers: {
      negative: 'Yes, transaction amounts can be negative (refunds) or zero, and duplicates are allowed.',
      order: 'Either index order (`[i, j]` or `[j, i]`) is acceptable, as long as both indices are distinct.',
      sorted: 'No, the input batch is not guaranteed to be sorted — entries arrive in chronological order.',
    },
  },
  {
    id: 'dsa-story-editor-brackets',
    title: 'Code Editor Delimiter Validator',
    difficulty: 'Easy',
    story: {
      scenarioTitle: 'Software Editor — Validating Nested Expression Delimiters',
      realWorldBackground:
        'You are working on a lightweight syntax-checking extension for a browser code editor. Before running formatting or compilation, the editor extracts all grouping brackets from an expression to verify that every opened delimiter is properly closed in the exact nesting order.',
      engineeringContext:
        'The extracted delimiter sequence `s` consists solely of parentheses `(`, `)`, square brackets `[`, `]`, and curly braces `{`, `}`. A single mismatched or out-of-order closing bracket should immediately flag the expression as invalid.',
      candidateTask:
        'Given the string `s` containing only bracket characters, determine whether the delimiter nesting is valid: every open bracket must be closed by the same type of bracket in strict reverse-opening order, and every close bracket must have a matching open bracket.',
    },
    problemStatement:
      'Given a string `s` containing only the characters `(`, `)`, `{`, `}`, `[`, and `]`, return `true` if the input string is valid and `false` otherwise.',
    inputDescription: 'A string `s` consisting exclusively of bracket characters.',
    outputDescription: 'A boolean (`true` if properly balanced and nested, `false` otherwise).',
    constraints: [
      '1 <= s.length <= 10^4',
      's consists only of characters from ()[]{}',
    ],
    examples: [
      {
        input: 's = "()[]{}"',
        output: 'true',
        explanation: 'Every delimiter closes immediately with its matching counterpart.',
      },
      {
        input: 's = "([)]"',
        output: 'false',
        explanation: 'The inner `[` was not closed before `)` appeared.',
      },
    ],
    optionalClarifications: [
      'Can the input contain non-bracket characters or whitespace?',
      'What should be returned if the string has odd length or starts with a closing bracket?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public boolean isValid(String s) {

    }
}`,
      'C++': `class Solution {
public:
    bool isValid(string s) {

    }
};`,
      Python: `class Solution:
    def isValid(self, s):
        `,
      JavaScript: `var isValid = function(s) {

};`,
    },
    sampleTestCases: [
      { id: 'vp-1', label: 'Case 1', input: 's = "()[]{}"', expectedOutput: 'true' },
      { id: 'vp-2', label: 'Case 2', input: 's = "([)]"', expectedOutput: 'false' },
      { id: 'vp-3', label: 'Case 3', input: 's = "{[]}"', expectedOutput: 'true' },
    ],
    hiddenTestCases: [
      { id: 'vp-h1', label: 'Hidden 1 (Closing First)', input: 's = "]"', expectedOutput: 'false', isHidden: true },
      { id: 'vp-h2', label: 'Hidden 2 (Unclosed Tail)', input: 's = "((("', expectedOutput: 'false', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public boolean isValid(String s) {
        Deque<Character> st = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            if (c == '(') st.push(')');
            else if (c == '[') st.push(']');
            else if (c == '{') st.push('}');
            else if (st.isEmpty() || st.pop() != c) return false;
        }
        return st.isEmpty();
    }
}`,
      'C++': `#include <string>
#include <stack>
using namespace std;
class Solution {
public:
    bool isValid(string s) {
        stack<char> st;
        for (char c : s) {
            if (c == '(') st.push(')');
            else if (c == '[') st.push(']');
            else if (c == '{') st.push('}');
            else {
                if (st.empty() || st.top() != c) return false;
                st.pop();
            }
        }
        return st.empty();
    }
};`,
      Python: `class Solution:
    def isValid(self, s):
        pairs = {')': '(', ']': '[', '}': '{'}
        pending = []
        for ch in s:
            if ch in pairs:
                if not pending or pending.pop() != pairs[ch]:
                    return False
            else:
                pending.append(ch)
        return not pending`,
      JavaScript: `var isValid = function(s) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const pending = [];
  for (const ch of s) {
    if (pairs[ch]) {
      if (pending.pop() !== pairs[ch]) return false;
    } else {
      pending.push(ch);
    }
  }
  return pending.length === 0;
};`,
    },
    expectedConcepts: ['Last-opened first-closed ordering', 'Unmatched closing guard', 'Unclosed remaining check'],
    expectedTimeComplexity: 'O(n)',
    expectedSpaceComplexity: 'O(n)',
    hints: [
      'When you encounter a closing bracket, which previously seen opening bracket must it match?',
      'What edge cases happen if you reach a closing bracket with nothing open yet, or reach the end of the string with brackets still open?',
    ],
    evaluationCriteria: [
      'Identifies LIFO matching behavior without leaking unclosed states.',
      'Guards early closing brackets and leftover opening brackets at end of input.',
    ],
    clarificationAnswers: {
      whitespace: 'The input string is pre-filtered and contains only the six bracket characters.',
      odd: 'An odd-length string can never be balanced, and starting with a closing bracket is immediately invalid.',
    },
  },
  {
    id: 'dsa-story-session-tracking',
    title: 'Unique Visitor Session Streak Tracker',
    difficulty: 'Medium',
    story: {
      scenarioTitle: 'Web Analytics — Longest Unique Visitor / Event Streak',
      realWorldBackground:
        'You are designing a real-time analytics feature for a SaaS telemetry dashboard. Product managers want to measure user exploration depth by finding the longest uninterrupted sequence of distinct page/action codes inside a session log before any action repeats.',
      engineeringContext:
        'Each user session is compactly encoded as a string `s`, where every character represents an event or page token (letters, digits, symbols, or spaces). An uninterrupted streak must be a contiguous slice of the session log with zero repeated tokens.',
      candidateTask:
        'Given the session token string `s`, compute and return the length of the longest contiguous segment containing no repeating characters. Return `0` if the session log is empty.',
    },
    problemStatement:
      'Given a string `s`, return the integer length of the longest contiguous substring that contains no duplicate characters. If `s` is empty, return `0`.',
    inputDescription: 'A string `s` representing an ordered sequence of event/page tokens.',
    outputDescription: 'A non-negative integer representing the maximum contiguous length with all distinct characters.',
    constraints: [
      '0 <= s.length <= 5 * 10^4',
      's may contain English letters, digits, symbols, and spaces.',
    ],
    examples: [
      {
        input: 's = "abcabcbb"',
        output: '3',
        explanation: 'The longest uninterrupted unique streak is "abc" with length 3.',
      },
      {
        input: 's = "pwwkew"',
        output: '3',
        explanation: '"wke" has length 3. Note that "pwke" skips characters and is not contiguous.',
      },
    ],
    optionalClarifications: [
      'Are uppercase and lowercase characters treated as distinct tokens?',
      'Can the session string be empty or contain spaces and punctuation?',
      'Do we need to return the substring itself or only its length?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public int lengthOfLongestSubstring(String s) {

    }
}`,
      'C++': `class Solution {
public:
    int lengthOfLongestSubstring(string s) {

    }
};`,
      Python: `class Solution:
    def lengthOfLongestSubstring(self, s):
        `,
      JavaScript: `var lengthOfLongestSubstring = function(s) {

};`,
    },
    sampleTestCases: [
      { id: 'sess-1', label: 'Case 1', input: 's = "abcabcbb"', expectedOutput: '3', explanation: 'Longest unique slice is "abc".' },
      { id: 'sess-2', label: 'Case 2', input: 's = "bbbbb"', expectedOutput: '1', explanation: 'Every single character repeats immediately.' },
      { id: 'sess-3', label: 'Case 3', input: 's = "pwwkew"', expectedOutput: '3', explanation: 'Longest contiguous slice is "wke".' },
    ],
    hiddenTestCases: [
      { id: 'sess-h1', label: 'Hidden 1 (Empty Log)', input: 's = ""', expectedOutput: '0', isHidden: true },
      { id: 'sess-h2', label: 'Hidden 2 (Stale Position Guard)', input: 's = "abba"', expectedOutput: '2', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public int lengthOfLongestSubstring(String s) {
        Map<Character, Integer> last = new HashMap<>();
        int left = 0, best = 0;
        for (int r = 0; r < s.length(); r++) {
            char c = s.charAt(r);
            if (last.containsKey(c) && last.get(c) >= left) {
                left = last.get(c) + 1;
            }
            last.put(c, r);
            best = Math.max(best, r - left + 1);
        }
        return best;
    }
}`,
      'C++': `#include <string>
#include <unordered_map>
#include <algorithm>
using namespace std;
class Solution {
public:
    int lengthOfLongestSubstring(string s) {
        unordered_map<char, int> last;
        int left = 0, best = 0;
        for (int r = 0; r < (int)s.size(); ++r) {
            if (last.count(s[r]) && last[s[r]] >= left) {
                left = last[s[r]] + 1;
            }
            last[s[r]] = r;
            best = max(best, r - left + 1);
        }
        return best;
    }
};`,
      Python: `class Solution:
    def lengthOfLongestSubstring(self, s):
        last = {}
        left = 0
        best = 0
        for r, ch in enumerate(s):
            if ch in last and last[ch] >= left:
                left = last[ch] + 1
            last[ch] = r
            best = max(best, r - left + 1)
        return best`,
      JavaScript: `var lengthOfLongestSubstring = function(s) {
  const last = new Map();
  let left = 0, best = 0;
  for (let r = 0; r < s.length; r++) {
    const ch = s[r];
    if (last.has(ch) && last.get(ch) >= left) {
      left = last.get(ch) + 1;
    }
    last.set(ch, r);
    best = Math.max(best, r - left + 1);
  }
  return best;
};`,
    },
    expectedConcepts: ['Contiguous window boundaries', 'Monotonic start boundary update', 'Character position tracking', 'Empty string guard'],
    expectedTimeComplexity: 'O(n)',
    expectedSpaceComplexity: 'O(min(n, |Σ|))',
    hints: [
      'When you encounter a repeated event token at position `right`, how far forward does the start of your active streak need to move?',
      'What happens if a character appeared earlier in the log, but BEFORE the start of your current active streak (like in `"abba"`)?',
    ],
    evaluationCriteria: [
      'Distinguishes contiguous substrings from subsequences.',
      'Prevents left boundary from moving backward on stale seen entries.',
      'Handles empty string and all-identical characters cleanly.',
    ],
    clarificationAnswers: {
      case: 'Yes, comparisons are case-sensitive (`A` and `a` are distinct tokens), and spaces/symbols count as characters.',
      empty: 'Yes, `s` can be empty, in which case return `0`.',
      return: 'Only return the integer length of the longest unique contiguous segment.',
    },
  },
  {
    id: 'dsa-story-meeting-scheduler',
    title: 'Meeting Room Booking Consolidator',
    difficulty: 'Medium',
    story: {
      scenarioTitle: 'Workplace Calendar — Merging Overlapping Room Bookings',
      realWorldBackground:
        'You are building a facility utilization service for an enterprise calendar platform. Different teams submit room reservations with start and end timestamps, and bookings frequently overlap or touch back-to-back.',
      engineeringContext:
        'To display clean busy blocks on the room status screen and calculate total occupied hours accurately, the backend must consolidate any overlapping or touching reservations `[start, end]` into minimal non-overlapping time ranges.',
      candidateTask:
        'Given an array of meeting intervals `intervals` where `intervals[i] = [start_i, end_i]`, merge all overlapping intervals (including touching endpoints where `start_b <= end_a`) and return an array of the consolidated non-overlapping intervals covering all input meetings.',
    },
    problemStatement:
      'Given an array of intervals where `intervals[i] = [start_i, end_i]`, merge all overlapping intervals and return an array of the non-overlapping intervals that cover all intervals in the input.',
    inputDescription: 'A 2D array `intervals` of `[start, end]` integer pairs (not guaranteed to be sorted).',
    outputDescription: 'A 2D array of merged non-overlapping intervals.',
    constraints: [
      '1 <= intervals.length <= 10^4',
      'intervals[i].length == 2',
      '0 <= start_i <= end_i <= 10^4',
    ],
    examples: [
      {
        input: 'intervals = [[1,3],[2,6],[8,10],[15,18]]',
        output: '[[1,6],[8,10],[15,18]]',
        explanation: 'Meetings [1,3] and [2,6] overlap and consolidate into [1,6].',
      },
      {
        input: 'intervals = [[1,4],[4,5]]',
        output: '[[1,5]]',
        explanation: 'Back-to-back bookings touching at 4 merge into [1,5].',
      },
    ],
    optionalClarifications: [
      'Are input intervals guaranteed to arrive sorted by start time?',
      'Should back-to-back meetings like `[1, 4]` and `[4, 5]` be merged?',
      'Can one meeting lie completely inside another (e.g., `[1, 10]` and `[3, 5]`)?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public int[][] merge(int[][] intervals) {

    }
}`,
      'C++': `class Solution {
public:
    vector<vector<int>> merge(vector<vector<int>>& intervals) {

    }
};`,
      Python: `class Solution:
    def merge(self, intervals):
        `,
      JavaScript: `var merge = function(intervals) {

};`,
    },
    sampleTestCases: [
      { id: 'mi-1', label: 'Case 1', input: 'intervals = [[1,3],[2,6],[8,10],[15,18]]', expectedOutput: '[[1,6],[8,10],[15,18]]' },
      { id: 'mi-2', label: 'Case 2', input: 'intervals = [[1,4],[4,5]]', expectedOutput: '[[1,5]]' },
    ],
    hiddenTestCases: [
      { id: 'mi-h1', label: 'Hidden 1 (Unsorted & Nested)', input: 'intervals = [[1,10],[2,3],[4,5]]', expectedOutput: '[[1,10]]', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public int[][] merge(int[][] intervals) {
        Arrays.sort(intervals, (a, b) -> Integer.compare(a[0], b[0]));
        List<int[]> res = new ArrayList<>();
        for (int[] cur : intervals) {
            if (res.isEmpty() || res.get(res.size() - 1)[1] < cur[0]) {
                res.add(new int[]{cur[0], cur[1]});
            } else {
                res.get(res.size() - 1)[1] = Math.max(res.get(res.size() - 1)[1], cur[1]);
            }
        }
        return res.toArray(new int[res.size()][]);
    }
}`,
      'C++': `#include <vector>
#include <algorithm>
using namespace std;
class Solution {
public:
    vector<vector<int>> merge(vector<vector<int>>& intervals) {
        sort(intervals.begin(), intervals.end());
        vector<vector<int>> res;
        for (const auto& cur : intervals) {
            if (res.empty() || res.back()[1] < cur[0]) res.push_back(cur);
            else res.back()[1] = max(res.back()[1], cur[1]);
        }
        return res;
    }
};`,
      Python: `class Solution:
    def merge(self, intervals):
        intervals.sort(key=lambda x: x[0])
        merged = []
        for start, end in intervals:
            if not merged or merged[-1][1] < start:
                merged.append([start, end])
            else:
                merged[-1][1] = max(merged[-1][1], end)
        return merged`,
      JavaScript: `var merge = function(intervals) {
  intervals.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [start, end] of intervals) {
    if (!merged.length || merged[merged.length - 1][1] < start) {
      merged.push([start, end]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    }
  }
  return merged;
};`,
    },
    expectedConcepts: ['Ordering intervals by start', 'Overlap boundary condition', 'Nested interval max-end preservation'],
    expectedTimeComplexity: 'O(n log n)',
    expectedSpaceComplexity: 'O(n)',
    hints: [
      'If bookings arrive out of chronological order, what preprocessing step makes checking overlaps much simpler?',
      'When merging `[1, 10]` with `[2, 5]`, what should the new end time be?',
    ],
    evaluationCriteria: [
      'Recognizes unsorted input and overlapping/nested edge cases.',
      'Correctly preserves `max(currentEnd, nextEnd)` when merging.',
    ],
    clarificationAnswers: {
      sorted: 'Bookings are not guaranteed to be sorted by start time.',
      touching: 'Yes, touching bookings like `[1, 4]` and `[4, 5]` should merge into `[1, 5]`.',
      nested: 'Yes, one interval can sit completely inside another and should keep the outer end time.',
    },
  },
  {
    id: 'dsa-story-top-products',
    title: 'Most Frequently Accessed Products Tracker',
    difficulty: 'Medium',
    story: {
      scenarioTitle: 'E-Commerce Telemetry — Top K Most Accessed Products',
      realWorldBackground:
        'You are building a merchandising dashboard for an online store. Every minute, an analytics worker ingests a batch of product view events represented by integer product IDs and must surface the `k` most frequently accessed items.',
      engineeringContext:
        'Product IDs can repeat thousands of times in a single window, and the dashboard only needs the top `k` distinct IDs ranked by access frequency (in any order).',
      candidateTask:
        'Given an integer array `nums` of product view IDs and an integer `k`, return the `k` most frequent distinct elements. The answer is guaranteed to be unique.',
    },
    problemStatement:
      'Given an integer array `nums` and an integer `k`, return the `k` most frequent elements. You may return the answer in any order.',
    inputDescription: 'An integer array `nums` of accessed product IDs and an integer `k`.',
    outputDescription: 'An array/list of the `k` most frequent distinct product IDs.',
    constraints: [
      '1 <= nums.length <= 10^5',
      '-10^4 <= nums[i] <= 10^4',
      '1 <= k <= number of unique elements in nums',
      'The top k set is guaranteed to be unique.',
    ],
    examples: [
      {
        input: 'nums = [1, 1, 1, 2, 2, 3], k = 2',
        output: '[1, 2]',
        explanation: 'Product 1 appears 3 times and product 2 appears 2 times.',
      },
      {
        input: 'nums = [4], k = 1',
        output: '[4]',
        explanation: 'Single accessed product.',
      },
    ],
    optionalClarifications: [
      'Does the returned order among the top k elements matter?',
      'Can k equal the total number of distinct products?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public int[] topKFrequent(int[] nums, int k) {

    }
}`,
      'C++': `class Solution {
public:
    vector<int> topKFrequent(vector<int>& nums, int k) {

    }
};`,
      Python: `class Solution:
    def topKFrequent(self, nums, k):
        `,
      JavaScript: `var topKFrequent = function(nums, k) {

};`,
    },
    sampleTestCases: [
      { id: 'tk-1', label: 'Case 1', input: 'nums = [1,1,1,2,2,3], k = 2', expectedOutput: '[1, 2]' },
      { id: 'tk-2', label: 'Case 2', input: 'nums = [4], k = 1', expectedOutput: '[4]' },
    ],
    hiddenTestCases: [
      { id: 'tk-h1', label: 'Hidden 1 (Negatives)', input: 'nums = [-1,-1,2,2,2,3], k = 2', expectedOutput: '[2, -1]', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public int[] topKFrequent(int[] nums, int k) {
        Map<Integer, Integer> freq = new HashMap<>();
        for (int n : nums) freq.put(n, freq.getOrDefault(n, 0) + 1);
        List<List<Integer>> buckets = new ArrayList<>();
        for (int i = 0; i <= nums.length; i++) buckets.add(new ArrayList<>());
        for (var e : freq.entrySet()) buckets.get(e.getValue()).add(e.getKey());
        int[] out = new int[k];
        int idx = 0;
        for (int b = nums.length; b >= 0 && idx < k; b--) {
            for (int id : buckets.get(b)) {
                out[idx++] = id;
                if (idx == k) break;
            }
        }
        return out;
    }
}`,
      'C++': `#include <vector>
#include <unordered_map>
using namespace std;
class Solution {
public:
    vector<int> topKFrequent(vector<int>& nums, int k) {
        unordered_map<int, int> freq;
        for (int n : nums) freq[n]++;
        vector<vector<int>> buckets(nums.size() + 1);
        for (auto& [id, count] : freq) buckets[count].push_back(id);
        vector<int> out;
        for (int b = (int)nums.size(); b >= 0 && (int)out.size() < k; --b) {
            for (int id : buckets[b]) {
                out.push_back(id);
                if ((int)out.size() == k) break;
            }
        }
        return out;
    }
};`,
      Python: `class Solution:
    def topKFrequent(self, nums, k):
        counts = {}
        for n in nums:
            counts[n] = counts.get(n, 0) + 1
        buckets = [[] for _ in range(len(nums) + 1)]
        for item, c in counts.items():
            buckets[c].append(item)
        res = []
        for freq in range(len(buckets) - 1, 0, -1):
            for item in buckets[freq]:
                res.append(item)
                if len(res) == k:
                    return res
        return res`,
      JavaScript: `var topKFrequent = function(nums, k) {
  const counts = new Map();
  for (const n of nums) counts.set(n, (counts.get(n) || 0) + 1);
  const buckets = Array.from({ length: nums.length + 1 }, () => []);
  for (const [id, c] of counts.entries()) buckets[c].push(id);
  const res = [];
  for (let i = buckets.length - 1; i >= 0 && res.length < k; i--) {
    for (const id of buckets[i]) {
      res.push(id);
      if (res.length === k) break;
    }
  }
  return res;
};`,
    },
    expectedConcepts: ['Frequency aggregation', 'Bounded top-k selection or frequency bucketing', 'Complexity comparison'],
    expectedTimeComplexity: 'O(n)',
    expectedSpaceComplexity: 'O(n)',
    hints: [
      'First, what summary do you need to build for each product ID across the input batch?',
      'Can you think of a way to pick the top `k` frequencies without sorting every single unique product ID?',
    ],
    evaluationCriteria: [
      'Counts frequencies cleanly before selecting top k.',
      'Can compare sorting, bounded priority selection, and frequency-indexed bucketing.',
    ],
    clarificationAnswers: {
      order: 'The top k IDs may be returned in any order.',
      k: 'Yes, k is between 1 and the number of unique product IDs, and there are no ties at the k-th cutoff.',
    },
  },
  {
    id: 'dsa-story-recent-cache',
    title: 'Recently Accessed Application Data Store',
    difficulty: 'Hard',
    story: {
      scenarioTitle: 'Backend Infrastructure — Bounded Recency-Aware Data Store',
      realWorldBackground:
        'You are designing an in-memory request cache for a high-throughput API gateway. Memory is strictly capped at `capacity` entries, so whenever a new key is inserted at full capacity, the cache must evict the entry that has gone the longest without being read or updated.',
      engineeringContext:
        'Both reading an existing key (`get`) and inserting/updating a key (`put`) count as recent usage and move that entry to the most-recently-used position. Latency SLOs require both operations to remain fast even as `capacity` scales into the thousands.',
      candidateTask:
        'Implement the `RecentDataStore` class supporting `RecentDataStore(capacity)`, `get(key)` (returns the stored integer value if present, otherwise `-1`), and `put(key, value)` (inserts or updates the value and evicts the entry that has gone the longest without being accessed when capacity is exceeded).',
    },
    problemStatement:
      'Design a bounded in-memory data store with fixed positive `capacity` supporting `get(key)` and `put(key, value)`, evicting the least recently accessed entry whenever capacity is exceeded.',
    inputDescription: 'Initial positive integer `capacity`, followed by a sequence of `get(key)` and `put(key, value)` operations.',
    outputDescription: '`get(key)` returns the integer value if the key exists in the store, or `-1` otherwise.',
    constraints: [
      '1 <= capacity <= 3000',
      '0 <= key <= 10^4',
      '0 <= value <= 10^5',
      'At most 2 * 10^5 calls will be made to get and put.',
    ],
    examples: [
      {
        input: 'RecentDataStore(2), put(1,1), put(2,2), get(1), put(3,3), get(2)',
        output: '[null, null, null, 1, null, -1]',
        explanation: 'Reading key 1 refreshes it, so inserting key 3 evicts key 2.',
      },
      {
        input: 'RecentDataStore(2), put(1,1), put(1,10), get(1)',
        output: '[null, null, null, 10]',
        explanation: 'Updating an existing key overwrites its value and refreshes recency without evicting.',
      },
    ],
    optionalClarifications: [
      'Does updating an existing key via `put` refresh its recency without growing size?',
      'What happens if `capacity` is 1?',
    ],
    starterCodeByLanguage: {
      Java: `class RecentDataStore {
    public RecentDataStore(int capacity) {

    }

    public int get(int key) {

    }

    public void put(int key, int value) {

    }
}`,
      'C++': `class RecentDataStore {
public:
    RecentDataStore(int capacity) {

    }

    int get(int key) {

    }

    void put(int key, int value) {

    }
};`,
      Python: `class RecentDataStore:
    def __init__(self, capacity):
        

    def get(self, key):
        

    def put(self, key, value):
        `,
      JavaScript: `var RecentDataStore = function(capacity) {

};

RecentDataStore.prototype.get = function(key) {

};

RecentDataStore.prototype.put = function(key, value) {

};`,
    },
    sampleTestCases: [
      {
        id: 'rds-1',
        label: 'Case 1',
        input: 'cap=2: put(1,1), put(2,2), get(1), put(3,3), get(2)',
        expectedOutput: '[1, -1]',
        explanation: 'Key 2 is evicted after key 1 is refreshed.',
      },
      {
        id: 'rds-2',
        label: 'Case 2',
        input: 'cap=2: put(1,1), put(1,10), get(1)',
        expectedOutput: '[10]',
        explanation: 'Updating an existing key overwrites value without evicting.',
      },
    ],
    hiddenTestCases: [
      { id: 'rds-h1', label: 'Hidden 1 (Capacity 1)', input: 'cap=1: put(2,1), get(2), put(3,2), get(2), get(3)', expectedOutput: '[1, -1, 2]', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class RecentDataStore {
    private static class Node { int k, v; Node prev, next; Node(int k, int v){this.k=k;this.v=v;} }
    private final int cap;
    private final Map<Integer, Node> map = new HashMap<>();
    private final Node head = new Node(0, 0), tail = new Node(0, 0);
    public RecentDataStore(int capacity) { this.cap = capacity; head.next = tail; tail.prev = head; }
    public int get(int key) {
        Node n = map.get(key);
        if (n == null) return -1;
        remove(n); insertFront(n);
        return n.v;
    }
    public void put(int key, int value) {
        if (map.containsKey(key)) { remove(map.get(key)); }
        Node n = new Node(key, value);
        insertFront(n); map.put(key, n);
        if (map.size() > cap) { Node oldest = tail.prev; remove(oldest); map.remove(oldest.k); }
    }
    private void remove(Node n) { n.prev.next = n.next; n.next.prev = n.prev; }
    private void insertFront(Node n) { n.next = head.next; n.prev = head; head.next.prev = n; head.next = n; }
}`,
      'C++': `#include <unordered_map>
#include <list>
using namespace std;
class RecentDataStore {
    int cap;
    list<pair<int,int>> order;
    unordered_map<int, list<pair<int,int>>::iterator> pos;
public:
    RecentDataStore(int capacity) : cap(capacity) {}
    int get(int key) {
        auto it = pos.find(key);
        if (it == pos.end()) return -1;
        order.splice(order.begin(), order, it->second);
        return it->second->second;
    }
    void put(int key, int value) {
        if (pos.count(key)) {
            pos[key]->second = value;
            order.splice(order.begin(), order, pos[key]);
            return;
        }
        order.emplace_front(key, value);
        pos[key] = order.begin();
        if ((int)order.size() > cap) {
            pos.erase(order.back().first);
            order.pop_back();
        }
    }
};`,
      Python: `from collections import OrderedDict
class RecentDataStore:
    def __init__(self, capacity):
        self.cap = capacity
        self.store = OrderedDict()
    def get(self, key):
        if key not in self.store:
            return -1
        self.store.move_to_end(key)
        return self.store[key]
    def put(self, key, value):
        if key in self.store:
            self.store.move_to_end(key)
        self.store[key] = value
        if len(self.store) > self.cap:
            self.store.popitem(last=False)`,
      JavaScript: `var RecentDataStore = function(capacity) {
  this.cap = capacity;
  this.store = new Map();
};
RecentDataStore.prototype.get = function(key) {
  if (!this.store.has(key)) return -1;
  const val = this.store.get(key);
  this.store.delete(key);
  this.store.set(key, val);
  return val;
};
RecentDataStore.prototype.put = function(key, value) {
  if (this.store.has(key)) this.store.delete(key);
  this.store.set(key, value);
  if (this.store.size > this.cap) {
    const oldest = this.store.keys().next().value;
    this.store.delete(oldest);
  }
};`,
    },
    expectedConcepts: ['Fast key lookup', 'Fast recency reordering & tail eviction', 'Sentinel / boundary pointer safety'],
    expectedTimeComplexity: 'O(1)',
    expectedSpaceComplexity: 'O(capacity)',
    hints: [
      'Think about the two distinct operations that must both stay fast: finding an entry by key, and moving an entry to the most-recent end while evicting the oldest entry.',
      'What happens if you update a key that already exists when the store is already at full capacity?',
    ],
    evaluationCriteria: [
      'Separates lookup indexing from recency ordering cleanly.',
      'Handles capacity = 1 and updating existing keys without spurious eviction.',
    ],
    clarificationAnswers: {
      update: 'Yes, calling `put` on an existing key updates its value and refreshes its recency without increasing the entry count.',
      capacity: 'Capacity is at least 1; when capacity is 1, each distinct new key evicts the sole previous entry.',
    },
  },
  {
    id: 'dsa-story-geo-regions',
    title: 'Geographical Connected Region Counter',
    difficulty: 'Medium',
    story: {
      scenarioTitle: 'Satellite Mapping — Counting Connected Land Regions',
      realWorldBackground:
        'You are building a terrain analysis microservice for a geospatial mapping platform. Satellite imagery is segmented into a 2D grid where `"1"` marks land cells and `"0"` marks water cells.',
      engineeringContext:
        'Two land cells belong to the same continuous geographical region if they touch horizontally or vertically (4-directional adjacency, not diagonally). Everything outside the grid boundary is treated as water.',
      candidateTask:
        'Given an `m x n` 2D grid of `"1"`s (land) and `"0"`s (water), count and return the total number of distinct connected land regions.',
    },
    problemStatement:
      'Given an `m x n` 2D binary grid representing `"1"` (land) and `"0"` (water), return the number of connected islands formed by horizontally or vertically adjacent land cells.',
    inputDescription: 'A 2D array `grid` of characters/strings `"1"` and `"0"`.',
    outputDescription: 'A non-negative integer representing the count of distinct connected land regions.',
    constraints: [
      '1 <= grid.length, grid[i].length <= 300',
      'grid[i][j] is either "0" or "1".',
    ],
    examples: [
      {
        input: 'grid = [["1","1","0","0"],["1","1","0","0"],["0","0","1","0"],["0","0","0","1"]]',
        output: '3',
        explanation: 'There are three separate land clusters: top-left 2x2 block, middle-right single cell, and bottom-right single cell.',
      },
      {
        input: 'grid = [["0","0"],["0","0"]]',
        output: '0',
        explanation: 'There are no land cells in the scanned tile, so the region count is 0.',
      },
    ],
    optionalClarifications: [
      'Do diagonally touching land cells count as connected?',
      'Are we allowed to modify the input grid in place, or should we keep it unmodified?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public int numIslands(char[][] grid) {

    }
}`,
      'C++': `class Solution {
public:
    int numIslands(vector<vector<char>>& grid) {

    }
};`,
      Python: `class Solution:
    def numIslands(self, grid):
        `,
      JavaScript: `var numIslands = function(grid) {

};`,
    },
    sampleTestCases: [
      { id: 'geo-1', label: 'Case 1', input: 'grid = [["1","1","0"],["1","0","0"],["0","0","1"]]', expectedOutput: '2' },
      { id: 'geo-2', label: 'Case 2', input: 'grid = [["0","0"],["0","0"]]', expectedOutput: '0' },
    ],
    hiddenTestCases: [
      { id: 'geo-h1', label: 'Hidden 1 (All Land)', input: 'grid = [["1","1"],["1","1"]]', expectedOutput: '1', isHidden: true },
    ],
    referenceSolution: {
      Java: `class Solution {
    public int numIslands(char[][] grid) {
        int count = 0;
        for (int r = 0; r < grid.length; r++) {
            for (int c = 0; c < grid[0].length; c++) {
                if (grid[r][c] == '1') { count++; mark(grid, r, c); }
            }
        }
        return count;
    }
    private void mark(char[][] g, int r, int c) {
        if (r < 0 || c < 0 || r >= g.length || c >= g[0].length || g[r][c] != '1') return;
        g[r][c] = '0';
        mark(g, r + 1, c); mark(g, r - 1, c); mark(g, r, c + 1); mark(g, r, c - 1);
    }
}`,
      'C++': `#include <vector>
using namespace std;
class Solution {
    void mark(vector<vector<char>>& g, int r, int c) {
        if (r < 0 || c < 0 || r >= (int)g.size() || c >= (int)g[0].size() || g[r][c] != '1') return;
        g[r][c] = '0';
        mark(g, r + 1, c); mark(g, r - 1, c); mark(g, r, c + 1); mark(g, r, c - 1);
    }
public:
    int numIslands(vector<vector<char>>& grid) {
        int count = 0;
        for (int r = 0; r < (int)grid.size(); ++r)
            for (int c = 0; c < (int)grid[0].size(); ++c)
                if (grid[r][c] == '1') { count++; mark(grid, r, c); }
        return count;
    }
};`,
      Python: `class Solution:
    def numIslands(self, grid):
        rows, cols = len(grid), len(grid[0])
        count = 0
        def mark(r, c):
            if r < 0 or c < 0 or r >= rows or c >= cols or grid[r][c] != "1":
                return
            grid[r][c] = "0"
            mark(r + 1, c); mark(r - 1, c); mark(r, c + 1); mark(r, c - 1)
        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == "1":
                    count += 1
                    mark(r, c)
        return count`,
      JavaScript: `var numIslands = function(grid) {
  let count = 0;
  const rows = grid.length, cols = grid[0].length;
  const mark = (r, c) => {
    if (r < 0 || c < 0 || r >= rows || c >= cols || grid[r][c] !== '1') return;
    grid[r][c] = '0';
    mark(r + 1, c); mark(r - 1, c); mark(r, c + 1); mark(r, c - 1);
  };
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (grid[r][c] === '1') { count++; mark(r, c); }
  return count;
};`,
    },
    expectedConcepts: ['Connected component discovery', 'Visited state tracking', 'Grid boundary guards'],
    expectedTimeComplexity: 'O(m * n)',
    expectedSpaceComplexity: 'O(m * n)',
    hints: [
      'Once you discover an unvisited land cell, how do you avoid counting any connected neighbor of that same region a second time?',
      'Think about boundary checks and stack depth if the entire grid happens to be solid land.',
    ],
    evaluationCriteria: [
      'Explores 4-directional connected cells cleanly without revisiting.',
      'Discusses mutation vs separate visited memory and recursion depth limits.',
    ],
    clarificationAnswers: {
      diagonal: 'No, only horizontal and vertical neighbors count as connected.',
      modify: 'Modifying the grid is acceptable if you state the trade-off, or you can keep a separate visited tracker.',
    },
  },
  {
    id: 'dsa-story-org-hierarchy',
    title: 'Organizational Hierarchy Level Processor',
    difficulty: 'Medium',
    story: {
      scenarioTitle: 'Enterprise HR — Grouping Organization Hierarchy by Management Layer',
      realWorldBackground:
        'You are building an organizational directory exporter for an enterprise HR platform. Each manager in a simplified binary reporting tree has up to two direct reports (`left` and `right`), and the leadership dashboard needs employee IDs grouped strictly layer-by-layer from the root downward.',
      engineeringContext:
        'Each management layer must appear left-to-right in its own sub-list so downstream reporting can compute span-of-control metrics per tier.',
      candidateTask:
        'Given the `root` of a binary reporting tree, return a 2D list containing the node values grouped level by level from top to bottom (left to right within each level). Return an empty list if `root` is null.',
    },
    problemStatement:
      'Given the `root` of a binary tree, return the level-by-level grouping of its node values from left to right.',
    inputDescription: 'The `root` node of a binary tree (`val`, `left`, `right`), which may be null.',
    outputDescription: 'A list of lists of integers where index `i` holds all node values at depth `i`.',
    constraints: [
      '0 <= number of nodes <= 2000',
      '-1000 <= Node.val <= 1000',
    ],
    examples: [
      {
        input: 'root = [3, 9, 20, null, null, 15, 7]',
        output: '[[3], [9, 20], [15, 7]]',
        explanation: 'Tier 0 has [3], Tier 1 has [9, 20], and Tier 2 has [15, 7].',
      },
      {
        input: 'root = []',
        output: '[]',
        explanation: 'An empty reporting hierarchy produces an empty list of tiers.',
      },
    ],
    optionalClarifications: [
      'What should be returned if the root node is null?',
      'Can node values repeat across different employees?',
    ],
    starterCodeByLanguage: {
      Java: `class Solution {
    public List<List<Integer>> levelOrder(TreeNode root) {

    }
}`,
      'C++': `class Solution {
public:
    vector<vector<int>> levelOrder(TreeNode* root) {

    }
};`,
      Python: `class Solution:
    def levelOrder(self, root):
        `,
      JavaScript: `var levelOrder = function(root) {

};`,
    },
    sampleTestCases: [
      { id: 'org-1', label: 'Case 1', input: 'root = [3,9,20,null,null,15,7]', expectedOutput: '[[3],[9,20],[15,7]]' },
      { id: 'org-2', label: 'Case 2', input: 'root = []', expectedOutput: '[]' },
    ],
    hiddenTestCases: [
      { id: 'org-h1', label: 'Hidden 1 (Skewed Chain)', input: 'root = [1,null,2,null,3]', expectedOutput: '[[1],[2],[3]]', isHidden: true },
    ],
    referenceSolution: {
      Java: `import java.util.*;
class Solution {
    public List<List<Integer>> levelOrder(TreeNode root) {
        List<List<Integer>> res = new ArrayList<>();
        if (root == null) return res;
        Queue<TreeNode> q = new ArrayDeque<>();
        q.offer(root);
        while (!q.isEmpty()) {
            int size = q.size();
            List<Integer> layer = new ArrayList<>(size);
            for (int i = 0; i < size; i++) {
                TreeNode cur = q.poll();
                layer.add(cur.val);
                if (cur.left != null) q.offer(cur.left);
                if (cur.right != null) q.offer(cur.right);
            }
            res.add(layer);
        }
        return res;
    }
}`,
      'C++': `#include <vector>
#include <queue>
using namespace std;
class Solution {
public:
    vector<vector<int>> levelOrder(TreeNode* root) {
        vector<vector<int>> res;
        if (!root) return res;
        queue<TreeNode*> q;
        q.push(root);
        while (!q.empty()) {
            int sz = (int)q.size();
            vector<int> layer;
            while (sz--) {
                TreeNode* cur = q.front(); q.pop();
                layer.push_back(cur->val);
                if (cur->left) q.push(cur->left);
                if (cur->right) q.push(cur->right);
            }
            res.push_back(layer);
        }
        return res;
    }
};`,
      Python: `from collections import deque
class Solution:
    def levelOrder(self, root):
        if not root:
            return []
        res, q = [], deque([root])
        while q:
            layer = []
            for _ in range(len(q)):
                cur = q.popleft()
                layer.append(cur.val)
                if cur.left: q.append(cur.left)
                if cur.right: q.append(cur.right)
            res.append(layer)
        return res`,
      JavaScript: `var levelOrder = function(root) {
  if (!root) return [];
  const res = [], q = [root];
  while (q.length) {
    const size = q.length, layer = [];
    for (let i = 0; i < size; i++) {
      const cur = q.shift();
      layer.push(cur.val);
      if (cur.left) q.push(cur.left);
      if (cur.right) q.push(cur.right);
    }
    res.push(layer);
  }
  return res;
};`,
    },
    expectedConcepts: ['Layer boundary snapshotting', 'FIFO ordering per depth', 'Empty root guard'],
    expectedTimeComplexity: 'O(n)',
    expectedSpaceComplexity: 'O(n)',
    hints: [
      'How can you know exactly where one management tier ends and the next deeper tier begins while processing nodes in order?',
      'What happens when the hierarchy is empty or skewed into a single chain?',
    ],
    evaluationCriteria: [
      'Cleanly separates depth boundaries without mixing nodes across layers.',
      'Guards null root and analyzes worst-case width memory usage.',
    ],
    clarificationAnswers: {
      null: 'If `root` is null, return an empty list `[]`.',
      repeat: 'Yes, duplicate values can appear in different nodes.',
    },
  },
];

function toCandidateSafeProblem(record: ProtectedDSAProblemRecord): CandidateSafeDSAProblem {
  return {
    id: record.id,
    title: record.title,
    difficulty: record.difficulty,
    story: { ...record.story },
    problemStatement: record.problemStatement,
    inputDescription: record.inputDescription,
    outputDescription: record.outputDescription,
    constraints: [...record.constraints],
    examples: record.examples.map((e) => ({ ...e })),
    optionalClarifications: [...record.optionalClarifications],
    starterCodeByLanguage: { ...record.starterCodeByLanguage },
    sampleTestCases: record.sampleTestCases.map((tc) => ({ ...tc })),
    hiddenTestCaseCount: record.hiddenTestCases.length,
  };
}

/**
 * Selects a candidate-safe story-based DSA problem calibrated to the candidate's
 * interview difficulty and focus topics. NEVER leaks referenceSolution, hints,
 * expectedConcepts, or hiddenTestCases.
 */
export function selectCandidateSafeDSAProblem(config: InterviewConfig): CandidateSafeDSAProblem {
  const topicsJoined = config.topics.join(' ').toLowerCase();

  // Match topic hint gently if difficulty matches
  const byDiff = PROTECTED_DSA_PROBLEM_BANK.filter((p) => p.difficulty === config.difficulty);
  const pool = byDiff.length > 0 ? byDiff : PROTECTED_DSA_PROBLEM_BANK;

  if (topicsJoined.includes('interval') || topicsJoined.includes('schedule')) {
    const found = pool.find((p) => p.id === 'dsa-story-meeting-scheduler');
    if (found) return toCandidateSafeProblem(found);
  }
  if (topicsJoined.includes('stack') || topicsJoined.includes('parenthes')) {
    const found = pool.find((p) => p.id === 'dsa-story-editor-brackets');
    if (found) return toCandidateSafeProblem(found);
  }
  if (topicsJoined.includes('heap') || topicsJoined.includes('freq')) {
    const found = pool.find((p) => p.id === 'dsa-story-top-products');
    if (found) return toCandidateSafeProblem(found);
  }

  return toCandidateSafeProblem(pool[0]);
}

export function getCandidateSafeDSAProblemById(problemId: string): CandidateSafeDSAProblem | null {
  const found = PROTECTED_DSA_PROBLEM_BANK.find((p) => p.id === problemId);
  return found ? toCandidateSafeProblem(found) : null;
}

export function listCandidateSafeDSAProblems(): CandidateSafeDSAProblem[] {
  return PROTECTED_DSA_PROBLEM_BANK.map(toCandidateSafeProblem);
}

/**
 * Protected service-side code execution bridge.
 * Keeps `hiddenTestCases` inside the service boundary so candidate-facing React
 * components never receive or inspect hidden test inputs/expected outputs.
 */
export async function executeProtectedDSACode(params: {
  problemId: string;
  language: ProgrammingLanguage;
  sourceCode: string;
  mode: 'run' | 'submit';
}): Promise<CodeExecutionResult> {
  const record =
    PROTECTED_DSA_PROBLEM_BANK.find((p) => p.id === params.problemId) ??
    PROTECTED_DSA_PROBLEM_BANK[0];

  const cases =
    params.mode === 'run'
      ? record.sampleTestCases
      : [...record.sampleTestCases, ...record.hiddenTestCases];

  const result =
    params.mode === 'run'
      ? await simulatedCodeExecutionService.runCode({
          problemId: record.id,
          language: params.language,
          sourceCode: params.sourceCode,
          testCases: cases,
          mode: 'run',
        })
      : await simulatedCodeExecutionService.submitCode({
          problemId: record.id,
          language: params.language,
          sourceCode: params.sourceCode,
          testCases: cases,
          mode: 'submit',
        });

  // Redact hidden test case inputs & expected answers before returning to candidate UI!
  return {
    ...result,
    caseResults: result.caseResults.map((cr) =>
      cr.isHidden
        ? {
            ...cr,
            input: '[Hidden boundary test case]',
            expectedOutput: '[Hidden]',
            actualOutput: cr.passed ? '[Matched]' : '[Output mismatch]',
          }
        : cr
    ),
  };
}

/**
 * Explicit opt-in guiding hint provider (NEVER called automatically).
 * Returns Socratic guiding questions rather than naming algorithms or pasting solutions.
 */
export function requestProtectedGuidingHint(
  problemId: string,
  hintIndex: number
): { hint: string; remainingHints: number } {
  const record =
    PROTECTED_DSA_PROBLEM_BANK.find((p) => p.id === problemId) ?? PROTECTED_DSA_PROBLEM_BANK[0];
  const clampedIdx = Math.max(0, Math.min(record.hints.length - 1, hintIndex));
  return {
    hint: record.hints[clampedIdx] ?? 'Walk through a small example by hand and track what state you need at each step.',
    remainingHints: Math.max(0, record.hints.length - clampedIdx - 1),
  };
}

/**
 * Answers candidate clarification questions strictly about requirements/constraints
 * WITHOUT revealing algorithms, data structures, or target complexity.
 */
export function resolveProtectedClarificationAnswer(
  problemId: string,
  candidateQuestion: string
): string | null {
  const record = PROTECTED_DSA_PROBLEM_BANK.find((p) => p.id === problemId);
  if (!record) return null;
  const lower = candidateQuestion.toLowerCase();
  for (const [keyword, answer] of Object.entries(record.clarificationAnswers)) {
    if (lower.includes(keyword)) {
      return answer;
    }
  }
  return null;
}

/**
 * Protected evaluation-only lookup (used strictly inside `interviewEvaluationService` /
 * `interviewOrchestrator` — never displayed in candidate UI).
 */
export function getProtectedProblemEvaluationMetadata(problemId: string): {
  expectedConcepts: string[];
  evaluationCriteria: string[];
  hasReferenceSolution: boolean;
} | null {
  const record = PROTECTED_DSA_PROBLEM_BANK.find((p) => p.id === problemId);
  if (!record) return null;
  return {
    expectedConcepts: [...record.expectedConcepts],
    evaluationCriteria: [...record.evaluationCriteria],
    hasReferenceSolution: Object.keys(record.referenceSolution).length === 4,
  };
}
