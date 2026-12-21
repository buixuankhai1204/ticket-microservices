# Task evidence

Each task's **Evidence** line in `tasks.md` names what must be shown, in backticks:
`METHOD /route status` for an API call, a kebab-case name for a screenshot, or `none` with a reason.
Proof lives in `docs/epics/<id>/evidence/T<k>/` on the task branch and reaches the epic PR from there.

## API calls

Write `scenario.json` in the task's evidence folder and run it in the task's environment:

```json
{
  "title": "T3: book a seat",
  "steps": [
    {"name": "register", "method": "POST", "path": "/api/v1/auth/register",
     "body": {"email": "e2e-{{uid}}@example.com", "password": "Passw0rd-{{uid}}"}, "expect": 201},
    {"name": "log in", "method": "POST", "path": "/api/v1/auth/login",
     "body": {"email": "e2e-{{uid}}@example.com", "password": "Passw0rd-{{uid}}"}, "expect": 200,
     "save": {"user": "token"}},
    {"name": "booking is held", "method": "GET", "path": "/api/v1/bookings/{{booking}}", "as": "user",
     "expect": 200, "match": {"status": "held"}, "within": 90}
  ]
}
```

Take field names from the handlers, not from this example. `as` is `admin` or the name of a saved
token. `save` and `match` take dotted paths into the response. `within` polls for that many seconds,
for a saga. Draw each failure branch the task builds as its own step with the error status.

```bash
eval "$(python3 scripts/ticket-env.py env <env id>)"
python3 scripts/evidence.py run docs/epics/<id>/evidence/T<k>/scenario.json
```

## Screenshots

Call `await evidence(page, '<name>')` (`web/e2e/support/evidence.ts`) in the Playwright flow at the
moment the state is on screen, extending the existing specs, then:

```bash
E2E_ENV=<env id> E2E_EVIDENCE_DIR="$PWD/docs/epics/<id>/evidence/T<k>" scripts/run-web-e2e.sh
```

## Finish

`python3 scripts/evidence.py check --epic <id> --task T<k>` must pass. Commit `scenario.json`,
`api.json`, `api.md` and the named images only. Never commit a trace, a video, a key or a token.
