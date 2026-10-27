# Foundation verification（担当作業時点の途中記録）

最終の検証結果は[実装・検証報告](verification/implementation-report.md)を参照。以下の失敗・未実装・依存監査の記載は基礎担当の作業時点の記録であり、その後の修正前です。

Task 1 content contract test was written before the content implementation. The first test invocation could not start because dependencies were not installed (`vitest: command not found`). The first install attempt exposed that npm 11 rejects the `workspace:*` URL; workspace package dependencies now use matching `^0.1.0` versions so npm links the local workspaces. A second install succeeded and generated `package-lock.json`. Node 24.18.1 / npm 11.5.2 resolved and installed the requested workspace dependencies.

Verification performed:

- `npm test -- packages/content/test/config.test.ts packages/protocol/test/commands.test.ts` — passed, 2 test files and 13 tests. Content tests cover scenario policy references and budget, district and voter ratios, resident rating bounds, news timing and organization references, and distinct issue priorities. Protocol tests accept a valid envelope and reject malformed/unknown/oversized inputs.
- `npm run build --workspace @politics/content` — passed.
- `npm test` — latest run passed 23 tests and failed 12. Content, protocol, support, tally, server clock, and repository tests passed. Remaining failures are unfinished game-core step stubs (`actions` and `boundaries`) and the missing `apps/server/src/runtime.js` import. These are parallel task files, outside the content ownership.
- `npm run typecheck` — currently reaches the server package and reports only the missing `apps/server/src/runtime.js` import. Content, game-core, protocol, and web package typechecks passed. Rerun after the server runtime is added.

The lockfile install reported 4 dependency audit findings (1 moderate, 1 high, 2 critical). No automatic audit fix was run because it can introduce breaking dependency changes.
