package com.interviewpilot.dsa;

import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Per-language Judge0 Driver Harness generator supporting all 12 seeded DSA problems (`dsa-1`..`dsa-12`).
 *
 * Bridges LeetCode-style class/function templates to Judge0's standalone stdin/stdout execution model
 * across Java, C++, Python, JavaScript, and TypeScript without ever executing untrusted code inside the JVM.
 * Standalone programs that already define `main` / `stdin` pass through unchanged.
 */
@Component
public class Judge0DriverHarness {

    public String wrapForExecution(String problemId, String language, String rawSourceCode) {
        if (rawSourceCode == null || rawSourceCode.isBlank()) {
            return "";
        }
        String normalizedProblem = problemId != null ? problemId.trim().toLowerCase(Locale.ROOT) : "";
        String normalizedLang = language != null ? language.trim().toLowerCase(Locale.ROOT) : "";

        if (hasStandaloneEntryPoint(normalizedLang, rawSourceCode)) {
            return rawSourceCode;
        }

        return switch (normalizedLang) {
            case "java" -> wrapJava(normalizedProblem, rawSourceCode);
            case "c++", "cpp" -> wrapCpp(normalizedProblem, rawSourceCode);
            case "python" -> wrapPython(normalizedProblem, rawSourceCode);
            case "javascript" -> wrapJavaScript(normalizedProblem, rawSourceCode, false);
            case "typescript" -> wrapJavaScript(normalizedProblem, rawSourceCode, true);
            default -> rawSourceCode;
        };
    }

    private boolean hasStandaloneEntryPoint(String lang, String code) {
        return switch (lang) {
            case "java" -> code.contains("static void main(") || code.contains("static void main (");
            case "c++", "cpp" -> code.matches("(?s).*\\bint\\s+main\\s*\\(.*");
            case "python" -> code.contains("if __name__") || code.contains("sys.stdin") || code.contains("input(");
            case "javascript", "typescript" -> code.contains("process.stdin") || code.contains("readFileSync(0");
            default -> true;
        };
    }

    private String wrapJava(String problemId, String userCode) {
        String sanitized = userCode
                .replaceAll("(?m)^\\s*package\\s+[\\w.]+\\s*;\\s*$", "")
                .replaceAll("\\bpublic\\s+class\\s+Solution\\b", "class Solution")
                .replaceAll("\\bpublic\\s+class\\s+LRUCache\\b", "class LRUCache");

        String imports = "import java.io.*;\nimport java.util.*;\n";
        String helper = """
                    private static String nextNonEmpty(BufferedReader br) throws IOException {
                        String line;
                        while ((line = br.readLine()) != null) {
                            if (!line.trim().isEmpty()) return line;
                        }
                        return null;
                    }
                    private static int[] parseIntArray(String line, int n) {
                        int[] arr = new int[n];
                        String[] p = line.trim().split("\\\\s+");
                        for (int i = 0; i < n; i++) arr[i] = Integer.parseInt(p[i]);
                        return arr;
                    }
                """;

        String mainBody = switch (problemId) {
            case "dsa-1" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] nums = parseIntArray(nextNonEmpty(br), n);
                        int target = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] ans = new Solution().twoSum(nums, target);
                        StringBuilder sb = new StringBuilder();
                        for (int i = 0; i < ans.length; i++) { if (i > 0) sb.append(' '); sb.append(ans[i]); }
                        System.out.println(sb.toString());
                    """;
            case "dsa-2" -> """
                        String line = br.readLine();
                        System.out.println(new Solution().isValid(line == null ? "" : line.trim()) ? "true" : "false");
                    """;
            case "dsa-3" -> """
                        int capacity = Integer.parseInt(nextNonEmpty(br).trim());
                        LRUCache cache = new LRUCache(capacity);
                        StringBuilder out = new StringBuilder();
                        String line;
                        while ((line = br.readLine()) != null) {
                            String t = line.trim();
                            if (t.isEmpty()) continue;
                            String[] p = t.split("\\\\s+");
                            if ("put".equals(p[0]) && p.length >= 3) cache.put(Integer.parseInt(p[1]), Integer.parseInt(p[2]));
                            else if ("get".equals(p[0]) && p.length >= 2) {
                                if (out.length() > 0) out.append('\\n');
                                out.append(cache.get(Integer.parseInt(p[1])));
                            }
                        }
                        System.out.println(out.toString());
                    """;
            case "dsa-4" -> """
                        String line = br.readLine();
                        System.out.println(new Solution().lengthOfLongestSubstring(line == null ? "" : line.trim()));
                    """;
            case "dsa-5" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[][] intervals = new int[n][2];
                        for (int i = 0; i < n; i++) intervals[i] = parseIntArray(nextNonEmpty(br), 2);
                        int[][] ans = new Solution().merge(intervals);
                        StringBuilder sb = new StringBuilder();
                        for (int i = 0; i < ans.length; i++) {
                            if (i > 0) sb.append('\\n');
                            sb.append(ans[i][0]).append(' ').append(ans[i][1]);
                        }
                        System.out.println(sb.toString());
                    """;
            case "dsa-6" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] nums = parseIntArray(nextNonEmpty(br), n);
                        System.out.println(new Solution().maxSubArray(nums));
                    """;
            case "dsa-7" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] nums = parseIntArray(nextNonEmpty(br), n);
                        int target = Integer.parseInt(nextNonEmpty(br).trim());
                        System.out.println(new Solution().search(nums, target));
                    """;
            case "dsa-8" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        System.out.println(new Solution().climbStairs(n));
                    """;
            case "dsa-9" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] coins = parseIntArray(nextNonEmpty(br), n);
                        int amount = Integer.parseInt(nextNonEmpty(br).trim());
                        System.out.println(new Solution().coinChange(coins, amount));
                    """;
            case "dsa-10" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] nums = parseIntArray(nextNonEmpty(br), n);
                        int k = Integer.parseInt(nextNonEmpty(br).trim());
                        System.out.println(new Solution().findKthLargest(nums, k));
                    """;
            case "dsa-11" -> """
                        int[] head = parseIntArray(nextNonEmpty(br), 2);
                        int numCourses = head[0], m = head[1];
                        int[][] prereq = new int[m][2];
                        for (int i = 0; i < m; i++) prereq[i] = parseIntArray(nextNonEmpty(br), 2);
                        System.out.println(new Solution().canFinish(numCourses, prereq) ? "true" : "false");
                    """;
            case "dsa-12" -> """
                        int n = Integer.parseInt(nextNonEmpty(br).trim());
                        int[] h = parseIntArray(nextNonEmpty(br), n);
                        System.out.println(new Solution().trap(h));
                    """;
            default -> {
                if (sanitized.contains("solve(")) {
                    yield """
                            StringBuilder __all = new StringBuilder();
                            String __ln;
                            while ((__ln = br.readLine()) != null) {
                                if (__all.length() > 0) __all.append('\\n');
                                __all.append(__ln);
                            }
                            Object __res = new Solution().solve(__all.toString());
                            System.out.println(__res == null ? "" : String.valueOf(__res));
                        """;
                }
                yield "";
            }
        };

        if (mainBody.isEmpty()) return userCode;
        return imports + "\n" + sanitized + "\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n"
                + "        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n"
                + mainBody + "    }\n" + helper + "}\n";
    }

    private String wrapCpp(String problemId, String userCode) {
        boolean usesSolutionClass = userCode.matches("(?s).*\\bclass\\s+Solution\\b.*");
        String prefix = usesSolutionClass ? "Solution()." : "";
        String headers = """
                #include <iostream>
                #include <vector>
                #include <string>
                #include <sstream>
                #include <unordered_map>
                #include <unordered_set>
                #include <stack>
                #include <queue>
                #include <list>
                #include <algorithm>
                #include <climits>
                using namespace std;
                """;

        String mainBody = switch (problemId) {
            case "dsa-1" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> nums(n); for (int i = 0; i < n; i++) cin >> nums[i];
                        int target; cin >> target;
                        vector<int> ans = %stwoSum(nums, target);
                        for (size_t i = 0; i < ans.size(); i++) { if (i > 0) cout << ' '; cout << ans[i]; }
                        cout << '\\n';
                    """.formatted(prefix);
            case "dsa-2" -> """
                        string s; getline(cin, s);
                        while (!s.empty() && (s.back() == '\\r' || s.back() == '\\n' || s.back() == ' ')) s.pop_back();
                        cout << (%sisValid(s) ? "true" : "false") << '\\n';
                    """.formatted(prefix);
            case "dsa-3" -> """
                        int cap; if (!(cin >> cap)) return 0;
                        LRUCache cache(cap);
                        string op; bool first = true;
                        while (cin >> op) {
                            if (op == "put") { int k, v; cin >> k >> v; cache.put(k, v); }
                            else if (op == "get") { int k; cin >> k; if (!first) cout << '\\n'; cout << cache.get(k); first = false; }
                        }
                        cout << '\\n';
                    """;
            case "dsa-4" -> """
                        string s; getline(cin, s);
                        while (!s.empty() && (s.back() == '\\r' || s.back() == '\\n')) s.pop_back();
                        cout << %slengthOfLongestSubstring(s) << '\\n';
                    """.formatted(prefix);
            case "dsa-5" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<vector<int>> iv(n, vector<int>(2));
                        for (int i = 0; i < n; i++) cin >> iv[i][0] >> iv[i][1];
                        auto ans = %s(iv);
                        for (size_t i = 0; i < ans.size(); i++) cout << ans[i][0] << ' ' << ans[i][1] << '\\n';
                    """.formatted(usesSolutionClass ? "Solution().merge" : (userCode.contains("mergeIntervals") ? "mergeIntervals" : "merge"));
            case "dsa-6" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> nums(n); for (int i = 0; i < n; i++) cin >> nums[i];
                        cout << %smaxSubArray(nums) << '\\n';
                    """.formatted(prefix);
            case "dsa-7" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> nums(n); for (int i = 0; i < n; i++) cin >> nums[i];
                        int target; cin >> target;
                        cout << %ssearch(nums, target) << '\\n';
                    """.formatted(prefix);
            case "dsa-8" -> """
                        int n; if (!(cin >> n)) return 0;
                        cout << %sclimbStairs(n) << '\\n';
                    """.formatted(prefix);
            case "dsa-9" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> coins(n); for (int i = 0; i < n; i++) cin >> coins[i];
                        int amt; cin >> amt;
                        cout << %scoinChange(coins, amt) << '\\n';
                    """.formatted(prefix);
            case "dsa-10" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> nums(n); for (int i = 0; i < n; i++) cin >> nums[i];
                        int k; cin >> k;
                        cout << %sfindKthLargest(nums, k) << '\\n';
                    """.formatted(prefix);
            case "dsa-11" -> """
                        int numC, m; if (!(cin >> numC >> m)) return 0;
                        vector<vector<int>> pre(m, vector<int>(2));
                        for (int i = 0; i < m; i++) cin >> pre[i][0] >> pre[i][1];
                        cout << (%scanFinish(numC, pre) ? "true" : "false") << '\\n';
                    """.formatted(prefix);
            case "dsa-12" -> """
                        int n; if (!(cin >> n)) return 0;
                        vector<int> h(n); for (int i = 0; i < n; i++) cin >> h[i];
                        cout << %strap(h) << '\\n';
                    """.formatted(prefix);
            default -> "";
        };

        if (mainBody.isEmpty()) return userCode;
        return headers + "\n" + userCode + "\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n"
                + mainBody + "    return 0;\n}\n";
    }

    private String wrapPython(String problemId, String userCode) {
        String resolver = """
                import sys as __ip_sys
                def __ip_resolve(*names):
                    for nm in names:
                        if nm in globals(): return globals()[nm]
                    if "Solution" in globals():
                        sol = Solution()
                        for nm in names:
                            if hasattr(sol, nm): return getattr(sol, nm)
                    raise RuntimeError("Expected solution function: " + "/".join(names))
                """;
        String body = switch (problemId) {
            case "dsa-1" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __nums = list(map(int, __lines[1].split()))[:__n]; __t = int(__lines[2])
                        print(" ".join(str(__x) for __x in __ip_resolve("two_sum", "twoSum")(__nums, __t)))
                    """;
            case "dsa-2" -> """
                        __raw = __ip_sys.stdin.read().strip()
                        print("true" if bool(__ip_resolve("is_valid", "isValid")(__raw)) else "false")
                    """;
            case "dsa-3" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __cache = LRUCache(int(__lines[0])); __out = []
                        for __line in __lines[1:]:
                            __p = __line.split()
                            if __p[0] == "put": __cache.put(int(__p[1]), int(__p[2]))
                            elif __p[0] == "get": __out.append(str(__cache.get(int(__p[1]))))
                        print("\\n".join(__out))
                    """;
            case "dsa-4" -> """
                        __raw = __ip_sys.stdin.read().strip()
                        print(__ip_resolve("length_of_longest_substring", "lengthOfLongestSubstring")(__raw))
                    """;
            case "dsa-5" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __iv = [list(map(int, __lines[i+1].split())) for i in range(__n)]
                        __res = __ip_resolve("merge", "merge_intervals")(__iv)
                        print("\\n".join(f"{r[0]} {r[1]}" for r in __res))
                    """;
            case "dsa-6" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __nums = list(map(int, __lines[1].split()))[:__n]
                        print(__ip_resolve("max_sub_array", "maxSubArray")(__nums))
                    """;
            case "dsa-7" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __nums = list(map(int, __lines[1].split()))[:__n]; __t = int(__lines[2])
                        print(__ip_resolve("search")(__nums, __t))
                    """;
            case "dsa-8" -> """
                        __n = int(__ip_sys.stdin.read().strip())
                        print(__ip_resolve("climb_stairs", "climbStairs")(__n))
                    """;
            case "dsa-9" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __coins = list(map(int, __lines[1].split()))[:__n]; __amt = int(__lines[2])
                        print(__ip_resolve("coin_change", "coinChange")(__coins, __amt))
                    """;
            case "dsa-10" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __nums = list(map(int, __lines[1].split()))[:__n]; __k = int(__lines[2])
                        print(__ip_resolve("find_kth_largest", "findKthLargest")(__nums, __k))
                    """;
            case "dsa-11" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __nc, __m = map(int, __lines[0].split())
                        __pre = [list(map(int, __lines[i+1].split())) for i in range(__m)]
                        print("true" if bool(__ip_resolve("can_finish", "canFinish")(__nc, __pre)) else "false")
                    """;
            case "dsa-12" -> """
                        __lines = [__l.strip() for __l in __ip_sys.stdin.read().splitlines() if __l.strip()]
                        __n = int(__lines[0]); __h = list(map(int, __lines[1].split()))[:__n]
                        print(__ip_resolve("trap")(__h))
                    """;
            default -> {
                if (userCode.contains("def solve(")) {
                    yield """
                            __raw = __ip_sys.stdin.read()
                            __ans = __ip_resolve("solve")(__raw)
                            if __ans is not None:
                                print(__ans)
                        """;
                }
                yield "";
            }
        };

        if (body.isEmpty()) return userCode;
        return userCode + "\n\n" + resolver + "if __name__ == \"__main__\":\n" + body;
    }

    private String wrapJavaScript(String problemId, String userCode, boolean isTypeScript) {
        String fsDecl = isTypeScript ? "import * as __ipFs from 'node:fs';\n" : "const __ipFs = require('fs');\n";
        String cleanedCode = isTypeScript
                ? userCode.replaceAll("(?m)^\\s*export\\s+(default\\s+)?(?=function|class|const|let|var)", "")
                : userCode;
        String body = switch (problemId) {
            case "dsa-1" -> """
                      const __n = parseInt(__lines[0], 10);
                      const __nums = __lines[1].split(/\\s+/).slice(0, __n).map(Number);
                      const __ans = twoSum(__nums, parseInt(__lines[2], 10));
                      console.log(Array.isArray(__ans) ? __ans.join(' ') : String(__ans));
                    """;
            case "dsa-2" -> """
                      console.log(isValid(__raw.trim()) ? 'true' : 'false');
                    """;
            case "dsa-3" -> """
                      const __cache = new LRUCache(parseInt(__lines[0], 10));
                      const __out = [];
                      for (let __i = 1; __i < __lines.length; __i++) {
                        const __p = __lines[__i].split(/\\s+/);
                        if (__p[0] === 'put') __cache.put(parseInt(__p[1], 10), parseInt(__p[2], 10));
                        else if (__p[0] === 'get') __out.push(String(__cache.get(parseInt(__p[1], 10))));
                      }
                      console.log(__out.join('\\n'));
                    """;
            case "dsa-4" -> "  console.log(lengthOfLongestSubstring(__raw.trim()));\n";
            case "dsa-5" -> """
                      const __n = parseInt(__lines[0], 10);
                      const __iv = [];
                      for (let __i = 0; __i < __n; __i++) __iv.push(__lines[__i + 1].split(/\\s+/).map(Number));
                      const __ans = merge(__iv);
                      console.log(__ans.map((r) => r[0] + ' ' + r[1]).join('\\n'));
                    """;
            case "dsa-6" -> """
                      const __n = parseInt(__lines[0], 10);
                      console.log(maxSubArray(__lines[1].split(/\\s+/).slice(0, __n).map(Number)));
                    """;
            case "dsa-7" -> """
                      const __n = parseInt(__lines[0], 10);
                      console.log(search(__lines[1].split(/\\s+/).slice(0, __n).map(Number), parseInt(__lines[2], 10)));
                    """;
            case "dsa-8" -> "  console.log(climbStairs(parseInt(__lines[0], 10)));\n";
            case "dsa-9" -> """
                      const __n = parseInt(__lines[0], 10);
                      console.log(coinChange(__lines[1].split(/\\s+/).slice(0, __n).map(Number), parseInt(__lines[2], 10)));
                    """;
            case "dsa-10" -> """
                      const __n = parseInt(__lines[0], 10);
                      console.log(findKthLargest(__lines[1].split(/\\s+/).slice(0, __n).map(Number), parseInt(__lines[2], 10)));
                    """;
            case "dsa-11" -> """
                      const [__nc, __m] = __lines[0].split(/\\s+/).map(Number);
                      const __pre = [];
                      for (let __i = 0; __i < __m; __i++) __pre.push(__lines[__i + 1].split(/\\s+/).map(Number));
                      console.log(canFinish(__nc, __pre) ? 'true' : 'false');
                    """;
            case "dsa-12" -> """
                      const __n = parseInt(__lines[0], 10);
                      console.log(trap(__lines[1].split(/\\s+/).slice(0, __n).map(Number)));
                    """;
            default -> {
                if (cleanedCode.contains("function solve(") || cleanedCode.contains("solve =")) {
                    yield """
                      const __ans = solve(__raw);
                      if (__ans !== undefined && __ans !== null) console.log(String(__ans));
                    """;
                }
                yield "";
            }
        };

        if (body.isEmpty()) return cleanedCode;
        String wrapper = """
                (() => {
                  const __raw = __ipFs.readFileSync(0, 'utf8');
                  const __lines = __raw.trim().split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean);
                %s
                })();
                """.formatted(body);
        if (isTypeScript) {
            wrapper = wrapper
                    .replace("(l) =>", "(l: string) =>")
                    .replace("(r) =>", "(r: number[]) =>")
                    .replace("const __out = [];", "const __out: string[] = [];")
                    .replace("const __iv = [];", "const __iv: number[][] = [];")
                    .replace("const __pre = [];", "const __pre: number[][] = [];");
        }
        return fsDecl + "\n" + cleanedCode + "\n\n" + wrapper;
    }
}
