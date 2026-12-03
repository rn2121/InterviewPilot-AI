import { apiClient, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import type {
  CodeExecutionRequest,
  CodeExecutionResult,
  CodeTestCaseOutcome,
  ICodeExecutionService,
} from '@/services/interviewPlatformContracts';
import type { ProgrammingLanguage } from '@/types';

const SIMULATION_DISCLAIMER =
  'Simulated execution & static syntax check (frontend preview). Connect Judge0 or a sandboxed execution backend for real compilation and runtime verification.';

interface StaticSyntaxIssue {
  message: string;
  line?: number;
}

/**
 * Strips comments and quoted string literals while preserving newlines so bracket
 * balance checks do not trigger false positives on strings or comments.
 */
function sanitizeForBracketScan(code: string, language: ProgrammingLanguage): string {
  let out = '';
  let i = 0;
  const len = code.length;
  const isPython = language === 'Python';

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // Single-line comments
    if (!isPython && ch === '/' && next === '/') {
      while (i < len && code[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }
    if (isPython && ch === '#') {
      while (i < len && code[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }

    // Multi-line block comments (C-family)
    if (!isPython && ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        out += code[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < len) {
        out += '  ';
        i += 2;
      }
      continue;
    }

    // String / char literals
    if (ch === '"' || ch === "'" || (!isPython && ch === '`')) {
      const quote = ch;
      out += ' ';
      i++;
      while (i < len && code[i] !== quote) {
        if (code[i] === '\\' && i + 1 < len) {
          out += '  ';
          i += 2;
          continue;
        }
        out += code[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < len) {
        out += ' ';
        i++;
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function checkBalancedDelimiters(
  code: string,
  language: ProgrammingLanguage
): StaticSyntaxIssue | null {
  const clean = sanitizeForBracketScan(code, language);
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { ')': '(', '}': '{', ']': '[' };
  let line = 1;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '\n') {
      line++;
      continue;
    }
    if (ch === '(' || ch === '{' || ch === '[') {
      stack.push({ ch, line });
    } else if (ch === ')' || ch === '}' || ch === ']') {
      const top = stack.pop();
      if (!top || top.ch !== pairs[ch]) {
        return {
          line,
          message: `SyntaxError (line ${line}): Unexpected closing '${ch}' without a matching '${pairs[ch]}'.`,
        };
      }
    }
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return {
      line: unclosed.line,
      message: `SyntaxError (line ${unclosed.line}): Unclosed '${unclosed.ch}' delimiter reached end of file.`,
    };
  }

  return null;
}

function stripCommentsForMeaningfulCheck(code: string, language: ProgrammingLanguage): string {
  if (language === 'Python') {
    return code
      .split('\n')
      .map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean)
      .join('\n');
  }
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/\/\/.*/, '').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Pure static syntax validator (never executes candidate code).
 * Detects realistic compilation/syntax errors per language.
 */
export function detectSimulatedSyntaxError(
  code: string,
  language: ProgrammingLanguage
): StaticSyntaxIssue | null {
  const meaningful = stripCommentsForMeaningfulCheck(code, language);
  if (!meaningful) {
    return {
      line: 1,
      message: `${language} Compilation Error: Source file contains no executable code.`,
    };
  }

  const delimiterIssue = checkBalancedDelimiters(code, language);
  if (delimiterIssue) {
    return delimiterIssue;
  }

  const lines = code.split('\n');

  if (language === 'Java') {
    if (!/\bclass\s+\w+/.test(meaningful)) {
      return {
        line: 1,
        message: 'Java Compilation Error: Expected a `class Solution` declaration.',
      };
    }
    for (let idx = 0; idx < lines.length; idx++) {
      const trimmed = lines[idx].replace(/\/\/.*/, '').trim();
      if (/^return\s+[^;{}]+$/.test(trimmed)) {
        return {
          line: idx + 1,
          message: `Solution.java:${idx + 1}: error: ';' expected at end of return statement.`,
        };
      }
    }
  }

  if (language === 'C++') {
    if (!/\bclass\s+\w+/.test(meaningful) && !/\w+\s+\w+\s*\(/.test(meaningful)) {
      return {
        line: 1,
        message: 'C++ Compilation Error: Missing `class Solution` or function declaration.',
      };
    }
    for (let idx = 0; idx < lines.length; idx++) {
      const trimmed = lines[idx].replace(/\/\/.*/, '').trim();
      if (/^return\s+[^;{}]+$/.test(trimmed)) {
        return {
          line: idx + 1,
          message: `solution.cpp:${idx + 1}: error: expected ';' after return statement.`,
        };
      }
    }
  }

  if (language === 'Python') {
    if (!/\bdef\s+\w+\s*\(/.test(meaningful)) {
      return {
        line: 1,
        message: 'Python SyntaxError: Expected a `def` function signature for your solution.',
      };
    }
    for (let idx = 0; idx < lines.length; idx++) {
      const trimmed = lines[idx].replace(/#.*/, '').trim();
      if (/^(def|class|if|elif|else|for|while)\b/.test(trimmed) && !trimmed.endsWith(':') && !trimmed.endsWith('\\')) {
        return {
          line: idx + 1,
          message: `File "solution.py", line ${idx + 1}: SyntaxError: expected ':' at end of compound header.`,
        };
      }
    }
  }

  if (language === 'JavaScript' || language === 'TypeScript') {
    if (!/\bfunction\b|=>|\bclass\s+\w+/.test(meaningful)) {
      return {
        line: 1,
        message: `${language} SyntaxError: Expected a function or arrow function implementation.`,
      };
    }
    if (/\b(const|let|var)\s*=\s*/.test(meaningful)) {
      return {
        line: 1,
        message: `${language} SyntaxError: Missing variable identifier after declaration keyword.`,
      };
    }
  }

  return null;
}

function isSubstantiveImplementation(code: string, language: ProgrammingLanguage): boolean {
  const meaningful = stripCommentsForMeaningfulCheck(code, language);
  const lines = meaningful.split('\n');

  // Detect untouched stub markers
  const hasTodoPlaceholder =
    /TODO:\s*implement/i.test(code) ||
    /Write your (optimal )?solution here/i.test(code);

  const hasControlOrDataStructure =
    /\b(for|while|if|Map|HashMap|Set|HashSet|unordered_map|unordered_set|dict|set|deque|queue|stack|PriorityQueue|heapq|Math\.|min\(|max\(|sort|reduce|push|pop|append)\b/.test(
      meaningful
    );

  const hasReturnValue = /\breturn\b/.test(meaningful);

  if (hasTodoPlaceholder && !hasControlOrDataStructure) {
    return false;
  }

  // Require at least a return statement and non-trivial algorithmic body
  return hasReturnValue && hasControlOrDataStructure && lines.length >= 4;
}

function buildSimulatedWrongOutput(expectedOutput: string): string {
  if (expectedOutput.startsWith('[')) return '[]';
  if (expectedOutput === 'true') return 'false';
  if (expectedOutput === 'false') return 'true';
  if (/^-?\d+$/.test(expectedOutput)) return '0';
  return 'null';
}

function computeDeterministicLatency(code: string, idx: number): number {
  let hash = 17;
  for (let i = 0; i < Math.min(code.length, 240); i++) {
    hash = (hash * 31 + code.charCodeAt(i)) % 97;
  }
  return 2 + ((hash + idx * 7) % 19);
}

/**
 * Frontend-safe Simulated Code Execution Service implementing ICodeExecutionService.
 * Performs static compilation checks and deterministic test-case simulation without
 * ever evaluating untrusted user code in the browser.
 */
export class SimulatedCodeExecutionService implements ICodeExecutionService {
  private async evaluate(request: CodeExecutionRequest): Promise<CodeExecutionResult> {
    const executedAt = new Date().toISOString();
    const casesToRun =
      request.mode === 'run'
        ? request.testCases.filter((tc) => !tc.isHidden)
        : request.testCases;
    const effectiveCases = casesToRun.length > 0 ? casesToRun : request.testCases;

    const syntaxError = detectSimulatedSyntaxError(request.sourceCode, request.language);
    if (syntaxError) {
      return {
        status: 'Compilation Error',
        compiled: false,
        compilerMessage: syntaxError.message,
        errorLine: syntaxError.line,
        stdout: `Compilation failed in ${request.language}.\n${syntaxError.message}`,
        runtimeMs: 0,
        memoryMb: 0,
        passedCount: 0,
        totalCount: effectiveCases.length,
        caseResults: [],
        executedAt,
        isSimulated: true,
        disclaimer: SIMULATION_DISCLAIMER,
      };
    }

    const substantive = isSubstantiveImplementation(request.sourceCode, request.language);
    const caseResults: CodeTestCaseOutcome[] = effectiveCases.map((tc, idx) => {
      // If candidate wrote substantive algorithmic logic, simulate all sample/hidden tests passing;
      // if still stub/incomplete, fail test cases cleanly to demonstrate failure output.
      const passed = substantive ? true : false;
      return {
        testCaseId: tc.id,
        label: tc.label,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: passed ? tc.expectedOutput : buildSimulatedWrongOutput(tc.expectedOutput),
        passed,
        runtimeMs: computeDeterministicLatency(request.sourceCode, idx),
        isHidden: tc.isHidden,
      };
    });

    const passedCount = caseResults.filter((r) => r.passed).length;
    const allPassed = passedCount === caseResults.length && caseResults.length > 0;
    const totalRuntime = caseResults.reduce((acc, r) => acc + r.runtimeMs, 0);
    const memoryMb =
      request.language === 'C++'
        ? 14.2
        : request.language === 'Python'
          ? 16.8
          : request.language === 'JavaScript'
            ? 42.1
            : 44.6;

    const stdout = allPassed
      ? `[Simulated ${request.language} Runner] Compiled cleanly. Passed ${passedCount}/${caseResults.length} ${request.mode === 'run' ? 'sample' : 'total'} test cases.`
      : `[Simulated ${request.language} Runner] Compiled cleanly, but output mismatched expected values (${passedCount}/${caseResults.length} passed). Implement the core algorithm and remove placeholder stub returns.`;

    return {
      status: allPassed ? 'Accepted' : 'Wrong Answer',
      compiled: true,
      stdout,
      runtimeMs: totalRuntime,
      memoryMb,
      passedCount,
      totalCount: caseResults.length,
      caseResults,
      executedAt,
      isSimulated: true,
      disclaimer: SIMULATION_DISCLAIMER,
    };
  }

  private async tryBackendExecution(
    request: CodeExecutionRequest,
    mode: 'run' | 'submit'
  ): Promise<CodeExecutionResult | null> {
    if (!isBackendApiEnabled() || !tokenStorage.get() || !request.problemId) {
      return null;
    }
    try {
      const resp = await apiClient.post<{
        status: CodeExecutionResult['status'];
        runtimeMs: number;
        memoryMb: number;
        passedCases: number;
        totalCases: number;
        compilerOutput?: string | null;
        executionEngine: string;
        caseResults: Array<{
          testCaseId: string;
          hidden: boolean;
          passed: boolean;
          input?: string | null;
          expectedOutput?: string | null;
          actualOutput?: string | null;
          runtimeMs: number;
          statusLabel: string;
        }>;
      }>(`/api/v1/dsa/problems/${encodeURIComponent(request.problemId)}/${mode}`, {
        language: request.language,
        sourceCode: request.sourceCode,
      });

      return {
        status: resp.status,
        compiled: resp.status !== 'Compilation Error',
        stdout:
          resp.compilerOutput ||
          `[${resp.executionEngine}] Passed ${resp.passedCases}/${resp.totalCases} test cases.`,
        runtimeMs: resp.runtimeMs ?? 0,
        memoryMb: resp.memoryMb ?? 0,
        passedCount: resp.passedCases ?? 0,
        totalCount: resp.totalCases ?? 0,
        caseResults: (resp.caseResults ?? []).map((r, idx) => ({
          testCaseId: r.testCaseId,
          label: r.hidden ? `Hidden Case #${idx + 1}` : `Sample Case #${idx + 1}`,
          input: r.hidden ? '[Hidden]' : (r.input ?? ''),
          expectedOutput: r.hidden ? '[Hidden]' : (r.expectedOutput ?? ''),
          actualOutput: r.hidden ? (r.passed ? 'Passed' : 'Mismatch') : (r.actualOutput ?? ''),
          passed: Boolean(r.passed),
          runtimeMs: r.runtimeMs ?? 0,
          isHidden: Boolean(r.hidden),
        })),
        executedAt: new Date().toISOString(),
        isSimulated: false,
        disclaimer:
          resp.executionEngine === 'JUDGE0'
            ? 'Executed inside isolated Judge0 sandbox.'
            : `Backend engine: ${resp.executionEngine}`,
      };
    } catch {
      return null;
    }
  }

  async runCode(request: CodeExecutionRequest): Promise<CodeExecutionResult> {
    const backendResult = await this.tryBackendExecution(request, 'run');
    if (backendResult) return backendResult;
    await new Promise((resolve) => setTimeout(resolve, 420));
    return this.evaluate({ ...request, mode: 'run' });
  }

  async submitCode(request: CodeExecutionRequest): Promise<CodeExecutionResult> {
    const backendResult = await this.tryBackendExecution(request, 'submit');
    if (backendResult) return backendResult;
    await new Promise((resolve) => setTimeout(resolve, 620));
    return this.evaluate({ ...request, mode: 'submit' });
  }
}

export const simulatedCodeExecutionService = new SimulatedCodeExecutionService();
