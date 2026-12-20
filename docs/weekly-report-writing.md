# Weekly report writing

The report builder uses the existing configured chat model. This change improves its instructions and supplies anonymous writing examples; it does not fine-tune model weights or upload athlete reports as a training dataset.

`server/reportWritingGuide.ts` is the shared writing standard for drafting, rewriting and translation. Its examples were distilled from Kent's report style and the December 2026 edits. They teach phrasing, bilingual fidelity and source handling. Their exercise targets and observations must never become defaults for other reports.

The standard covers concise coaching prose, standard exercise terminology, separation of reported symptoms from diagnoses, preservation of training quantities and uncertainty, explicit corrections overriding older records, and clean report copy without editorial notes. Section-specific structure remains in `server/reportAi.ts`. The editor passes the actual report date separately from the training period so relative dates can be interpreted without assuming the report was written on the last training day.

Maintain the examples when Kent approves a new writing preference. Use invented, anonymous facts in examples and evaluations. Do not add private reports, names or health records to the system prompt.

## Verification

Run the report unit tests with `node node_modules/vitest/vitest.mjs run tests/unit/server/reportAi.test.ts tests/unit/logic/weeklyReport.test.ts --maxWorkers=1`.

For a deliberate model evaluation with the app's configured AI provider, run `node --env-file=.env --import tsx scripts/evaluateWeeklyReportWriting.ts <output.json>`. This makes five model requests with synthetic facts and does not read or write the application database. Review both the assertions and the generated prose. A passing numeric check alone does not establish good writing; model outputs can vary between runs.

The evaluation checks measured progress without physiological overclaims or filler, corrected timed holds and repetitions, report-date handling, incomplete prescriptions without guessed targets, and Chinese exercise terminology. Its different 30-second and 35-second holds also check that the examples' 45-second target is not copied indiscriminately.

## Maintenance learning

Problem: Generic report prompts produced padded prose, guessed meanings for max and malformed exercise lists.
Root cause: Minimum paragraph counts encourage filler, and a paragraph-only response example biases session output.
What worked: Give anonymous bilingual examples, permit short summaries, preserve max literally and show the sessions response shape explicitly.
Recurs when: Adding an AI report section or changing a writing example; evaluate the actual model output as well as unit-test plumbing.
