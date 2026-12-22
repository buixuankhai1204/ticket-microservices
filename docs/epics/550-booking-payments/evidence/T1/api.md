# T1: payment-service probes on its published port

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| service is alive | `GET /healthz` | anonymous | 200 | 200 | ✅ |
| service is ready | `GET /readyz` | anonymous | 200 | 200 | ✅ |

<details>
<summary>service is alive: GET /healthz → 200</summary>

```json
{
  "request": null,
  "response": null
}
```

</details>

<details>
<summary>service is ready: GET /readyz → 200</summary>

```json
{
  "request": null,
  "response": null
}
```

</details>

# T1: payment-service behind Kong

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| payments need a token | `GET /api/v1/payments` | anonymous | 401 | 401 | ✅ |

<details>
<summary>payments need a token: GET /api/v1/payments → 401</summary>

```json
{
  "request": null,
  "response": {
    "message": "Unauthorized"
  }
}
```

</details>

## Reproduce

```bash
eval "$(python3 scripts/ticket-env.py env 550-booking-payments-t1)"
rm -f docs/epics/550-booking-payments/evidence/T1/api.json docs/epics/550-booking-payments/evidence/T1/api.md
E2E_BASE_URL=http://127.0.0.1:$TICKET_ENV_PAYMENT_SERVICE_PORT python3 scripts/evidence.py run docs/epics/550-booking-payments/evidence/T1/scenario-direct.json --append
python3 scripts/evidence.py run docs/epics/550-booking-payments/evidence/T1/scenario.json --append
```

The first run goes to the published service port (8088 in a default stack, $TICKET_ENV_PAYMENT_SERVICE_PORT in a ticket environment) because Kong does not route the probes. The second goes through Kong.
