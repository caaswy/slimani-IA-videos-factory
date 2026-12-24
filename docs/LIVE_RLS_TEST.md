# Live Supabase RLS isolation test

The automated Node test suite includes an opt-in integration test at
`services/api/test/supabase-rls.integration.test.js`.

## What it verifies

Using two distinct authenticated Supabase users, the test:

1. Creates a temporary project owned by test user A.
2. Confirms test user B cannot read that project.
3. Confirms test user B cannot update or delete it.
4. Confirms test user B cannot insert a project while claiming user A as its owner.
5. Deletes the temporary project using test user A, even if an assertion fails after creation.

The test does not use a service-role key. It uses the public Supabase key and the two users' short-lived access tokens. Tokens are read only from process environment variables and are never printed by the test.

## Run it

Use two disposable test accounts in the Supabase Auth project. Sign in as each account and obtain its access token through the Supabase Auth API or a trusted local test client. Do not commit tokens, put them in source files, or share them in chat.

Set these environment variables in a trusted local shell or CI secret store:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_TEST_USER_A_TOKEN`
- `SUPABASE_TEST_USER_B_TOKEN`

Then run:

```sh
node --test services/api/test/supabase-rls.integration.test.js
```

The test is skipped by the ordinary CI suite when the two test tokens are not configured. A skipped test is not evidence that live RLS isolation passed. Run it with two real test accounts and retain the successful test result before treating database isolation as verified.

Use disposable accounts and test data only. Never use a service-role key or a real user's account for this test.

## Run the live test in GitHub Actions

The workflow also supports a manual `workflow_dispatch` run. To use it:

1. Create two disposable users in Supabase Authentication.
2. Sign in as each user using a trusted local test client and obtain each user's access token. Use fresh tokens because they expire.
3. In the GitHub repository, open **Settings → Secrets and variables → Actions** and add these repository secrets:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_TEST_USER_A_TOKEN`
   - `SUPABASE_TEST_USER_B_TOKEN`
4. Open **Actions → Clean rebuild CI → Run workflow** and select the `rebuild/clean-foundation` branch.
5. Inspect the **Live two-account Supabase RLS test** step. It must pass; a missing secret causes an explicit failure rather than a skipped live test.

Only use disposable test accounts. Never add a service-role key, database password, or personal account token. Do not paste access tokens into issues, commits, workflow logs, or chat. Remove the test-token secrets after the test if you do not need them again.
